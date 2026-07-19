/**
 * @module view/mapview (map-designer) ── 3D 신규 (원본 map/tilemap.js를 3D 지형으로 재작성)
 * 지형 씬 그래프('terrain' 그룹) 구성. 계약 §5.4·§3.6. **three 사용 계층(로직은 map/grid·path).**
 *
 * 책임(정적 — 스테이지 진입 시 1회 재구성):
 *  - 바닥 타일: LEVELS[i].tiles + terrain 패밀리 → 셀별 '표면' 결정 → 표면 종류별 InstancedMesh 1개
 *    (드로우콜 ≤ ~12). 잔디 변형(grass/clover/flower)은 (col,row) 결정적 해시. **높이 단차·색으로**
 *    길(가라앉은 흙길)·건설 가능(밝은 잔디+그리드 거터)·건설 불가(길·장식·물·절벽·용암)를 프리뷰 전에 읽히게 한다.
 *  - 장식: decoTiles의 key(deco_*) 메쉬 배치. idle 클립 있는 GLB(deco_bush·deco_crystal_shard)는 믹서 자동 재생,
 *    클립 부재 시 절차 트윈(글린트/미세 회전)으로 강등. 솔리드 지형(water/cliff/lava) 셀은 지형이 곧 시각 → 장식 생략.
 *  - 오브젝트: goal_crystal(도착점, 전 5맵 광채)·cave_entrance(입구=waypoints[0]) 배치.
 *  - 모델은 core/assets.getModel(폴백 보장). **에셋 미도착 시 자체 단색 프리미티브로 진행**(asset-modeler 대기 금지).
 *  - tint는 scene/lights.applyTint(engine-dev) 소관 — main이 stage:started에서 호출. mapview는 지형 기하만 소유.
 *  - 재구성 시 이전 지형 dispose. 자기 그룹('terrain') 밖 금지.
 *
 * 이식 주해: 원본 tilemap.js의 결정적 해시 잔디 변형·PATH 방향 판별·decoTiles/terrain 검증 개념을 계승하되
 *   2D 캔버스 캐시 → 3D InstancedMesh/메쉬로 표현 재작성. 좌표는 grid.gridToWorld(단일 소유) 사용.
 */

import * as THREE from 'three';
import { COLS, ROWS, TILE, gridToWorld } from '../map/grid.js';
import { getModel } from '../core/assets.js';

/** DECO 셀에서 정적 장식을 대체하는 솔리드 패밀리(지형이 곧 시각). 원본 SOLID_FAMILIES 계승. */
const SOLID_FAMILIES = new Set(['water', 'cliff', 'lava']);

/**
 * 팔레트 락(AC-32 census) — 수정 골짜기 테마 앵커 hex(td3d-blender-pipeline bpy_helpers.PALETTE와 1:1).
 * 바닥·프리미티브 폴백의 모든 색·emissive는 이 값에서만 고른다(임의 hex 금지 — 에셋 census 스타일 통일).
 */
const PAL = {
  grass: 0x6dbb58, grassDark: 0x4e9a41, path: 0xc9a66b, pathDark: 0xa9854f,
  rock: 0x8d8d99, rockDark: 0x5f5f6b, wood: 0x8b5a33,
  crystal: 0x59d6e6, crystalDeep: 0x2e8fbf,
  cannon: 0xd6743e, gold: 0xf2c14e, danger: 0xd64545, arcane: 0xa45ae0
};

/**
 * 표면 종류 → 시각 파라미터. color/emissive는 PAL(팔레트 락). H=박스 Y스케일(두께), top=윗면 Y(월드),
 * gutter=건설 셀 그리드 거터 노출. 높이·색 대비가 게임플레이 정보(길/건설 가능/불가)를 프리뷰 전에 전달한다(계약 §4.4·GDD §7.2).
 */
const SURFACES = {
  grass:        { color: PAL.grass,     H: 0.30, top: 0.00, gutter: true },  // 건설 가능 — 잔디 기본
  grass_clover: { color: PAL.grassDark, H: 0.30, top: 0.00, gutter: true },  // 잔디 변형/음영(결정적 해시)
  grass_flower: { color: PAL.grass,     H: 0.30, top: 0.00, gutter: true },  // 잔디 변형(기본톤 — 팔레트 2톤)
  dirt:         { color: PAL.pathDark,  H: 0.30, top: -0.01, gutter: true }, // 코스메틱 지면(건설 가능 유지 — 거터·y0로 길과 구분)
  path:         { color: PAL.path,      H: 0.26, top: -0.07, gutter: false },// 가라앉은 흙길(3D에서 길 명확)
  path_lava:    { color: PAL.cannon, emissive: PAL.gold, ei: 0.55, H: 0.26, top: -0.04, gutter: false },
  path_cliff:   { color: PAL.rock,      H: 0.26, top: -0.02, gutter: false },
  deco:         { color: PAL.rockDark,  H: 0.30, top: -0.02, gutter: false },// 건설 불가 거친 지면(암석 톤)
  water:        { color: PAL.crystalDeep, emissive: PAL.crystalDeep, ei: 0.2, H: 0.24, top: -0.14, gutter: false }, // 가라앉은 물
  cliff:        { color: PAL.rock,      H: 0.72, top: 0.44, gutter: false }, // 융기한 절벽 벽
  lava:         { color: PAL.cannon, emissive: PAL.gold, ei: 0.7, H: 0.30, top: -0.02, gutter: false }
};

/** 잔디 변형 비율(원본 계승): 민무늬 60% / 클로버 25% / 들꽃 15%. */
const GRASS_VARIANTS = [
  { key: 'grass', below: 60 },
  { key: 'grass_clover', below: 85 },
  { key: 'grass_flower', below: 100 }
];

// ── 뷰 상태 (모듈 단일 소유) ──
/** @type {THREE.Group|null} */
let group = null;
/** dispose 추적 — 재구성 시 이전 지형 정리. */
let geometries = [];
let materials = [];
/** @type {{mixer:THREE.AnimationMixer}[]} 장식/목표 idle 클립 믹서 */
let mixers = [];
/** @type {{obj:THREE.Object3D, mat:THREE.MeshStandardMaterial|null, kind:string, phase:number, baseY:number, baseEi:number}[]} 절차 트윈(클립 부재 강등) */
let animated = [];
/** 절차 트윈 누적 시계(초). */
let clock = 0;

/**
 * (col,row) → [0,100) 결정적 해시. Math.imul 32비트 고정 — 플랫폼·로드 무관 동일 결과(원본 계승).
 * @param {number} col @param {number} row @returns {number} 0~99
 */
function hash2(col, row) {
  let h = (Math.imul(col, 374761393) + Math.imul(row, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 100;
}

/**
 * 잔디 변형 표면 키. 순수 결정적.
 * @param {number} col @param {number} row @returns {'grass'|'grass_clover'|'grass_flower'}
 */
function grassVariant(col, row) {
  const h = hash2(col, row);
  for (const v of GRASS_VARIANTS) if (h < v.below) return v.key;
  return 'grass';
}

/**
 * 셀의 최종 표면 키 결정. tiles(건설 규칙) + terrain 패밀리(순수 시각)를 합성.
 * PATH는 항상 길로 남고(lava/cliff는 길 스킨), GRASS/DECO 지면만 패밀리로 대체.
 * @param {import('../data/levels.js').LevelDef} level
 * @param {number} col @param {number} row
 * @param {Map<string,string>} famMap 'col,row'→family
 * @returns {string} SURFACES 키
 */
function surfaceKey(level, col, row, famMap) {
  const t = level.tiles[row][col];
  const fam = famMap.get(col + ',' + row);
  if (t === TILE.PATH) {
    if (fam === 'lava') return 'path_lava';
    if (fam === 'cliff') return 'path_cliff';
    return 'path';
  }
  // GRASS 또는 DECO 지면
  if (fam === 'water') return 'water';
  if (fam === 'cliff') return 'cliff';
  if (fam === 'lava') return 'lava';
  if (fam === 'dirt') return 'dirt';
  if (t === TILE.DECO) return 'deco';
  return grassVariant(col, row);
}

/** level.terrain → 'col,row'→family 맵(선택 필드). */
function buildFamilyMap(level) {
  const m = new Map();
  for (const tr of level.terrain || []) m.set(tr.col + ',' + tr.row, tr.family);
  return m;
}

/** level.decoTiles → 'col,row'→key 맵(미목록 DECO는 deco_rock 폴백). */
function buildDecoMap(level) {
  const m = new Map();
  for (const d of level.decoTiles || []) m.set(d.col + ',' + d.row, d.key);
  return m;
}

/** dispose 목록에 지오/머티리얼 1개씩 등록(재구성 시 정리용). */
function track(geo, mat) {
  if (geo) geometries.push(geo);
  if (mat) materials.push(mat);
}

/**
 * 맵 뷰 초기화. main이 'terrain' 그룹 주입(부트스트랩).
 * @param {THREE.Group} terrainGroup
 */
export function initMapView(terrainGroup) {
  group = terrainGroup;
}

/**
 * 이전 지형 정리 — 그룹 비우고 추적한 지오/머티리얼 dispose. 재구성 시 누수 방지.
 */
function disposeTerrain() {
  if (group) {
    for (let i = group.children.length - 1; i >= 0; i--) group.remove(group.children[i]);
  }
  for (const g of geometries) g.dispose?.();
  for (const m of materials) m.dispose?.();
  geometries = [];
  materials = [];
  mixers = [];
  animated = [];
  clock = 0;
}

/**
 * 스테이지 지형 재구성(진입 시 1회). LEVELS[i]로 바닥 타일·장식·경로·목표/입구 배치.
 * @param {import('../data/levels.js').LevelDef} level
 */
export function buildTerrain(level) {
  if (!group) {
    console.error('[view/mapview] initMapView(terrainGroup) 미호출 — 지형을 배치할 그룹이 없음');
    return;
  }
  disposeTerrain();

  const famMap = buildFamilyMap(level);
  const decoMap = buildDecoMap(level);

  buildFloor(level, famMap);
  buildDecorations(level, famMap, decoMap);
  buildObjects(level);
}

/**
 * 바닥 — 셀을 표면 종류별로 버킷팅해 InstancedMesh 1개씩 생성. 건설 셀은 거터(0.94)로 그리드가 읽히고,
 * 길/불가 지형은 연속(1.0). 어두운 베이스 플레이트가 거터 틈으로 비쳐 건설 격자를 형성한다.
 * @param {import('../data/levels.js').LevelDef} level
 * @param {Map<string,string>} famMap
 */
function buildFloor(level, famMap) {
  // 어두운 베이스 플레이트 — 거터 틈이 이 위로 비쳐 건설 격자선이 된다. 그림자 수신.
  const baseGeo = new THREE.BoxGeometry(COLS + 0.5, 0.4, ROWS + 0.5);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2b2a26, roughness: 1, metalness: 0 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.set(COLS / 2, -0.42, ROWS / 2);
  base.receiveShadow = true;
  group.add(base);
  track(baseGeo, baseMat);

  // 표면 키 → 셀 목록
  const buckets = new Map();
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const key = surfaceKey(level, col, row, famMap);
      let arr = buckets.get(key);
      if (!arr) buckets.set(key, (arr = []));
      arr.push({ col, row });
    }
  }

  // 거터/연속 두 기반 지오만 생성 후 공유(인스턴스 행렬로 Y스케일·위치). 지오 2개.
  const geoGutter = new THREE.BoxGeometry(0.94, 1, 0.94);
  const geoFull = new THREE.BoxGeometry(1.0, 1, 1.0);
  geometries.push(geoGutter, geoFull);

  const m = new THREE.Matrix4();
  for (const [key, cells] of buckets) {
    const s = SURFACES[key] || SURFACES.grass;
    const geo = s.gutter ? geoGutter : geoFull;
    const mat = new THREE.MeshStandardMaterial({
      color: s.color,
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
      emissive: s.emissive ?? 0x000000,
      emissiveIntensity: s.ei ?? 0
    });
    materials.push(mat);

    const inst = new THREE.InstancedMesh(geo, mat, cells.length);
    inst.receiveShadow = true;
    inst.castShadow = s.top > 0.1; // 융기한 절벽만 그림자 캐스트
    let i = 0;
    for (const c of cells) {
      const w = gridToWorld(c);
      m.makeScale(1, s.H, 1);
      m.setPosition(w.x, s.top - s.H / 2, w.z);
      inst.setMatrixAt(i++, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.name = 'floor_' + key;
    group.add(inst);
  }
}

/**
 * 장식 — DECO 셀에 deco_* 메쉬. 솔리드 지형(water/cliff/lava) 셀은 생략(지형이 곧 시각).
 * @param {import('../data/levels.js').LevelDef} level
 * @param {Map<string,string>} famMap
 * @param {Map<string,string>} decoMap
 */
function buildDecorations(level, famMap, decoMap) {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if (level.tiles[row][col] !== TILE.DECO) continue;
      const fam = famMap.get(col + ',' + row);
      if (SOLID_FAMILIES.has(fam)) continue; // 지형 스킨이 대신 표시
      const key = decoMap.get(col + ',' + row) || 'deco_rock';
      const obj = makeDeco(key);
      const w = gridToWorld({ col, row });
      obj.position.set(w.x, 0, w.z);
      group.add(obj);
    }
  }
}

/** 도착 수정·동굴 입구 배치. */
function buildObjects(level) {
  const g = makeGoal();
  const gw = gridToWorld(level.goal);
  g.position.set(gw.x, 0, gw.z);
  group.add(g);

  const e = makeEntrance();
  const ew = gridToWorld(level.entrance);
  e.position.set(ew.x, 0, ew.z);
  group.add(e);
}

/**
 * GLB 템플릿을 인스턴스화(폴백 안전). 성공 시 클론 + 크기 정규화 + idle 믹서. 실패 시 null.
 * @param {string} key @param {number} fit 수평 목표 크기(u)
 * @returns {THREE.Object3D|null}
 */
function instantiateGLB(key, fit) {
  let entry;
  try { entry = getModel && getModel(key); } catch { entry = null; }
  if (!entry || !entry.scene) return null;
  const obj = entry.scene.clone(true); // 트랜스폼 키프레임 GLB(본 없음, D7) — scene.clone 안전
  // 크기 정규화: 수평 최대변을 fit으로, 바닥을 y=0으로
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxH = Math.max(size.x, size.z) || 1;
  const scale = fit / maxH;
  obj.scale.setScalar(scale);
  obj.position.y = -box.min.y * scale;
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  // idle 클립 있으면 믹서 자동 재생(위상 랜덤 오프셋으로 동기 맥동 방지)
  const clip = entry.clips && entry.clips.idle;
  if (clip) {
    const mixer = new THREE.AnimationMixer(obj);
    mixer.clipAction(clip).play();
    mixer.setTime(Math.random() * 2);
    mixers.push({ mixer });
  }
  return obj;
}

/** 장식 메쉬 — GLB 우선, 실패 시 종류별 프리미티브 폴백. */
function makeDeco(key) {
  const glb = instantiateGLB(key, key === 'deco_crystal_shard' ? 0.5 : 0.7);
  if (glb) return glb;

  const wrap = new THREE.Group();
  if (key === 'deco_bush') {
    const mat = new THREE.MeshStandardMaterial({ color: PAL.grassDark, roughness: 1, flatShading: true });
    const geo = new THREE.IcosahedronGeometry(0.34, 0);
    const s1 = new THREE.Mesh(geo, mat); s1.position.set(0, 0.30, 0); s1.scale.set(1, 0.8, 1);
    const s2 = new THREE.Mesh(geo, mat); s2.position.set(0.18, 0.22, 0.1); s2.scale.setScalar(0.7);
    s1.castShadow = s2.castShadow = true;
    wrap.add(s1, s2);
    track(geo, mat);
  } else if (key === 'deco_flowers') {
    const stemMat = new THREE.MeshStandardMaterial({ color: PAL.grassDark, roughness: 1, flatShading: true });
    const moundGeo = new THREE.IcosahedronGeometry(0.26, 0);
    const mound = new THREE.Mesh(moundGeo, stemMat); mound.position.y = 0.13; mound.scale.set(1, 0.5, 1); mound.castShadow = true;
    wrap.add(mound); track(moundGeo, stemMat);
    const petalGeo = new THREE.IcosahedronGeometry(0.07, 0);
    const cols = [PAL.danger, PAL.gold, PAL.arcane]; // 팔레트 락 3색 꽃
    for (let i = 0; i < 3; i++) {
      const pm = new THREE.MeshStandardMaterial({ color: cols[i], roughness: 0.8, emissive: cols[i], emissiveIntensity: 0.15, flatShading: true });
      const p = new THREE.Mesh(petalGeo, pm);
      p.position.set(Math.cos(i * 2.1) * 0.14, 0.30, Math.sin(i * 2.1) * 0.14);
      p.castShadow = true; wrap.add(p); materials.push(pm);
    }
    geometries.push(petalGeo);
  } else if (key === 'deco_crystal_shard') {
    const mat = new THREE.MeshStandardMaterial({ color: PAL.crystal, emissive: PAL.crystalDeep, emissiveIntensity: 0.7, roughness: 0.4, metalness: 0.1, flatShading: true });
    const geo = new THREE.OctahedronGeometry(0.24, 0);
    const c = new THREE.Mesh(geo, mat); c.position.y = 0.34; c.scale.set(1, 1.7, 1); c.castShadow = true;
    wrap.add(c); track(geo, mat);
    // 클립 부재 강등: 글린트(emissive 맥동) + 미세 회전
    animated.push({ obj: c, mat, kind: 'shard', phase: Math.random() * 6.28, baseY: 0.34, baseEi: 0.7 });
  } else {
    // deco_rock 및 기타 — 암석 톤(팔레트 rock)
    const mat = new THREE.MeshStandardMaterial({ color: PAL.rock, roughness: 1, flatShading: true });
    const geo = new THREE.DodecahedronGeometry(0.32, 0);
    const r = new THREE.Mesh(geo, mat); r.position.y = 0.24; r.scale.set(1, 0.85, 1);
    r.rotation.set(0.3, 0.8, 0.1); r.castShadow = true;
    wrap.add(r); track(geo, mat);
  }
  return wrap;
}

/** 도착 수정 — 전 5맵 광채. GLB(idle) 우선, 폴백은 절차 광채(맥동+회전+부유). */
function makeGoal() {
  const glb = instantiateGLB('goal_crystal', 0.9);
  if (glb) return glb;

  const wrap = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.42, 0.5, 0.16, 6);
  const baseMat = new THREE.MeshStandardMaterial({ color: PAL.rockDark, roughness: 0.8, flatShading: true });
  const b = new THREE.Mesh(baseGeo, baseMat); b.position.y = 0.08; b.castShadow = true; b.receiveShadow = true;
  wrap.add(b); track(baseGeo, baseMat);

  const crMat = new THREE.MeshStandardMaterial({ color: PAL.crystal, emissive: PAL.crystal, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.15, flatShading: true });
  const crGeo = new THREE.OctahedronGeometry(0.34, 0);
  const cr = new THREE.Mesh(crGeo, crMat); cr.position.y = 0.72; cr.scale.set(1, 1.7, 1); cr.castShadow = true;
  wrap.add(cr); track(crGeo, crMat);
  animated.push({ obj: cr, mat: crMat, kind: 'goal', phase: 0, baseY: 0.72, baseEi: 0.9 });
  return wrap;
}

/** 동굴 입구(스폰 지점) — GLB 우선, 폴백은 어두운 아치 박스. */
function makeEntrance() {
  const glb = instantiateGLB('cave_entrance', 0.9);
  if (glb) return glb;

  const wrap = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: PAL.rockDark, roughness: 1, flatShading: true });
  const bodyGeo = new THREE.BoxGeometry(0.86, 0.66, 0.5);
  const body = new THREE.Mesh(bodyGeo, rockMat); body.position.y = 0.33; body.castShadow = true; body.receiveShadow = true;
  wrap.add(body); track(bodyGeo, rockMat);
  // 어두운 입 — 동굴 내부 그림자(구조적 암부, 팔레트 표면 아님)
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 1 });
  const mouthGeo = new THREE.BoxGeometry(0.5, 0.44, 0.3);
  const mouth = new THREE.Mesh(mouthGeo, mouthMat); mouth.position.set(0, 0.28, 0.18);
  wrap.add(mouth); track(mouthGeo, mouthMat);
  return wrap;
}

/**
 * 장식 idle 클립 믹서 + 절차 트윈(클립 부재 강등) 진행. render 단계에서 호출.
 * @param {number} dt - 프레임 델타 × 배속
 */
export function syncMapView(dt) {
  if (!dt) return;
  clock += dt;
  for (const mx of mixers) mx.mixer.update(dt);
  for (const a of animated) {
    const t = clock + a.phase;
    if (a.kind === 'goal') {
      a.obj.rotation.y = t * 0.8;
      a.obj.position.y = a.baseY + Math.sin(t * 1.6) * 0.06;
      if (a.mat) a.mat.emissiveIntensity = a.baseEi + Math.sin(t * 2.2) * 0.35;
    } else if (a.kind === 'shard') {
      a.obj.rotation.y = t * 0.4;
      if (a.mat) a.mat.emissiveIntensity = a.baseEi + Math.sin(t * 3.0) * 0.3;
    }
  }
}
