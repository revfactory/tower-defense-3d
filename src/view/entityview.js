/**
 * @module view/entityview (entity-dev) ── 3D 신규
 * 로직 엔티티 → 씬 동기화. 계약 §5.4·§8. **three 사용 계층(로직은 여기 없음).**
 *
 * 책임:
 *  - 스폰/사망 이벤트 구독 → 메쉬 스폰/제거. id 기준 로직개체↔Object3D 매핑 유지.
 *    towers/enemies/zones는 스폰 이벤트(payload의 엔티티 참조)로, projectiles는 스폰 이벤트가 없어
 *    combat.projectiles 컬렉션을 매 sync에 대조(reconcile)해 생성/제거한다(§5.4).
 *  - sync(dt): 각 로직 개체 pos{x,z}·dir → 대응 Object3D transform 복사(y=바닥, 타워/투사체 높이는 뷰 상수/아치).
 *    믹서를 dt(×배속)로 진행 — 시각 전용.
 *  - AnimationMixer 상태머신(§8): 타워 anim.seq 증가 → attack LoopOnce(clamp) 후 idle 크로스페이드 복귀.
 *    적 walk timeScale = walkScale(발 미끄럼 방지 AC-36). 개체별 위상 랜덤 오프셋.
 *  - 클립 부재 폴백: 내부 절차 트윈(idle 미세 바운스·attack 반동·사망 축소)로 강등 — 스폰 실패 금지.
 *    (fx 파티클·광기둥은 fx-dev가 동일 이벤트를 독립 구독 — 본 모듈은 fx를 import하지 않아 단독 로드 가능.)
 *  - 포탑 조준: 발사 시 타워 메쉬(있으면 'turret' 하위 노드)를 dir로 회전(AC-35).
 *  - 진화(tower:upgraded): 구 레벨 메쉬 축소 제거 + 신 레벨 메쉬 팝인 + 스케일 펀치(광기둥은 fx). 즉시 신규 수치.
 *  - HP 바: 적 머리 위 빌보드(공유 지오메트리·머티리얼, 개체별 2쿼드). hp<maxHp일 때만 표시.
 *
 * 구독: enemy:spawned·enemy:killed·enemy:escaped·tower:placed·tower:upgraded·tower:sold·zone:created·zone:expired.
 * 모델은 core/assets.getModel(폴백 보장). 자기 그룹('entities') 밖 오브젝트를 건드리지 않는다.
 * 자기 모듈 없이도 게임 로직은 크래시하지 않는다(뷰는 표현 계층).
 *
 * 정면 규격(§4.1): 모델 정면 = MODEL_FRONT(로컬 -Z). dir=0 = 월드 +X. 뷰는 quaternion.setFromUnitVectors(
 *   MODEL_FRONT, 방향벡터)로 정렬 — 정면 축이 바뀌면 이 상수 하나만 조정하면 된다(asset-modeler 확정 대기).
 */

import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { on } from '../core/events.js';
import { getModel } from '../core/assets.js';
import { projectiles as liveProjectiles } from '../systems/combat.js';

// ── 뷰 상수 (밸런스 아님 — 표현 전용) ────────────────────────────────
/** 모델 정면 로컬 축 (계약 §4.1 = -Z). asset-modeler 정면 규약 확정 시 여기만 조정. */
const MODEL_FRONT = new THREE.Vector3(0, 0, -1);
/** 포탑 조준 하위 노드 후보명(있으면 그 노드만 회전, 없으면 루트 회전). */
const TURRET_NODE_NAMES = ['turret', 'head', 'top', 'barrel'];
/**
 * 조준 서브노드 사용 여부 — ON(asset-modeler 리그 규약 확정·12타워 재export 완료).
 * 노드 계층: `{key}`(루트) → `{key}_base`(정적) → `{key}_turret`(★조준 피벗, 애니 채널 0) → `{key}_anim`(클립).
 * `{key}_turret`은 애니 채널이 없어(12키 전수 확인) AnimationMixer가 구동하는 `{key}_anim`과 완전 독립 —
 * `_turret`에 setFromUnitVectors(dir)를 매 프레임 걸어도 idle 회전·attack 리코일이 그대로 재생된다(§8·AC-35).
 * 'turret' 검색이 `_turret`(비애니 피벗)만 매칭, `_anim`은 검색어 미포함이라 오매칭 없음. 루트는 identity 유지.
 * arrow/cannon만 상부가 타겟으로 돌고 frost/arcane 상단은 방사대칭이라 무해.
 */
const AIM_SUBNODE = true;
/** 투사체 포물선 아치 정점 높이(u). */
const PROJECTILE_ARC = 0.8;
/** 투사체 착탄 대상 대략 높이(u) — 아치 종점. */
const HIT_HEIGHT = 0.3;
/** 발사 머즐 높이 배율(타워 박스 높이 대비). */
const MUZZLE_RATIO = 0.72;
/** HP 바 규격(u). */
const HP_BAR_WIDTH = 0.8;
const HP_BAR_THICK = 0.1;
const HP_BAR_GAP = 0.22; // 머리 위 여유
/** 애니 전환/연출 시간(초, 시각 전용). */
const ATTACK_FADE = 0.08;
const RECOIL_TIME = 0.18;
const DEATH_TIME = 0.32;
const ESCAPE_TIME = 0.22;
const EVOLVE_TIME = 0.34;
const PUNCH_TIME = 0.3;

// ── 모듈 상태 ────────────────────────────────────────────────────────
/** @type {THREE.Group|null} 'entities' 그룹 (engine-dev가 주입). */
let group = null;
/** @type {THREE.Camera|null} 빌보드 지향용(선택). */
let camera = null;

/** id → 타워 뷰 레코드. @type {Map<string, TowerRec>} */
const towerViews = new Map();
/** id → 적 뷰 레코드. @type {Map<string, EnemyRec>} */
const enemyViews = new Map();
/** 투사체 → 뷰 레코드(로직 객체 키). @type {Map<object, ProjRec>} */
const projViews = new Map();
/** id → 지대 뷰 레코드. @type {Map<string, ZoneRec>} */
const zoneViews = new Map();

// 공유 자원 (지연 생성, 앱 수명 동안 유지).
let hpGeo = null;
let hpBgMat = null;
let hpFillMats = null; // [green, yellow, red]
let zoneGeo = null;
let zoneMat = null;

// per-frame 임시(할당 절감).
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _box = new THREE.Box3();

/**
 * 엔티티 뷰 초기화. main이 씬 그래프 'entities' 그룹을(선택적으로 카메라를) 주입.
 * @param {THREE.Group} entitiesGroup
 * @param {THREE.Camera} [cam] - HP 바 빌보드 지향용(없으면 고정 상향 유지)
 */
export function initEntityView(entitiesGroup, cam = null) {
  group = entitiesGroup;
  camera = cam;
  ensureSharedResources();

  on('tower:placed', ({ tower }) => spawnTower(tower));
  on('tower:upgraded', ({ tower }) => evolveTower(tower));
  on('tower:sold', ({ tower }) => retireTower(tower && tower.id));

  on('enemy:spawned', ({ enemy }) => spawnEnemy(enemy));
  on('enemy:killed', ({ enemy }) => retireEnemy(enemy && enemy.id, DEATH_TIME, true));
  on('enemy:escaped', ({ enemy }) => retireEnemy(enemy && enemy.id, ESCAPE_TIME, false));

  on('zone:created', ({ zone }) => spawnZone(zone));
  on('zone:expired', ({ zone }) => retireZone(zone && zone.id));

  on('game:started', clearAll);
}

/**
 * 로직 상태 → 씬 동기화(트랜스폼 복사 + 믹서 진행). render 단계에서 호출(게임 상태 변경 금지).
 * @param {number} dt - 프레임 델타 × 배속(시각 전용 — 물리 아님)
 */
export function syncEntityView(dt) {
  if (!group) return;
  const d = dt > 0 ? dt : 0;
  syncTowers(d);
  syncEnemies(d);
  reconcileProjectiles();
  syncProjectiles(d);
  syncZones(d);
}

// ═══════════════════════ 공유 자원 ═══════════════════════
function ensureSharedResources() {
  if (!hpGeo) {
    hpGeo = new THREE.PlaneGeometry(1, 1);
    hpBgMat = new THREE.MeshBasicMaterial({ color: 0x101418, transparent: true, opacity: 0.72, depthTest: false });
    hpFillMats = [
      new THREE.MeshBasicMaterial({ color: 0x4caf50, depthTest: false }), // >50%
      new THREE.MeshBasicMaterial({ color: 0xffc107, depthTest: false }), // >25%
      new THREE.MeshBasicMaterial({ color: 0xf44336, depthTest: false }), // 낮음
    ];
  }
  if (!zoneGeo) {
    zoneGeo = new THREE.CircleGeometry(1, 28);
    zoneMat = new THREE.MeshBasicMaterial({
      color: 0xff7a2a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false,
    });
  }
}

// ═══════════════════════ 타워 ═══════════════════════
/**
 * @typedef {Object} TowerRec
 * @property {object} entity  로직 타워
 * @property {THREE.Object3D} obj  현재 레벨 메쉬(entities 그룹 직속)
 * @property {THREE.Object3D|null} aimNode  회전 대상(turret 하위 노드 또는 obj)
 * @property {THREE.AnimationMixer|null} mixer
 * @property {Record<string, THREE.AnimationAction>} actions
 * @property {boolean} hasIdle @property {boolean} hasAttack
 * @property {number} lastSeq @property {number} baseY @property {number} muzzle
 * @property {number} phase @property {number} recoil  절차 반동 잔여(초)
 * @property {number} punch  스케일 펀치 잔여(초)
 * @property {THREE.Object3D|null} fading  진화 시 축소 제거 중인 구 메쉬
 * @property {number} fadeT
 */

function spawnTower(tower) {
  if (!tower || towerViews.has(tower.id) || !group) return;
  const rec = buildTowerRec(tower);
  towerViews.set(tower.id, rec);
}

/** 현재 레벨 assetKey로 메쉬·믹서 구성. */
function buildTowerRec(tower) {
  const key = tower.def.assetKeys ? tower.def.assetKeys[tower.level - 1] : tower.def.assetKey;
  const { obj, mixer, actions, phase } = instantiate(key);
  measureBox(obj);
  const h = _box.max.y - _box.min.y;
  obj.position.set(tower.x, 0, tower.z);
  group.add(obj);
  const rec = {
    entity: tower, obj, aimNode: findTurret(obj) || obj,
    mixer, actions, hasIdle: !!actions.idle, hasAttack: !!actions.attack,
    lastSeq: tower.anim ? tower.anim.seq : 0,
    baseY: 0, muzzle: (h > 0 ? h : 1.4) * MUZZLE_RATIO,
    phase, recoil: 0, punch: 0, fading: null, fadeT: 0,
  };
  startIdle(rec);
  if (mixer) attachAttackReturn(rec);
  return rec;
}

/** attack LoopOnce 종료 시 idle 크로스페이드 복귀 리스너. */
function attachAttackReturn(rec) {
  rec.mixer.addEventListener('finished', (e) => {
    if (rec.actions.attack && e.action === rec.actions.attack && rec.actions.idle) {
      const idle = rec.actions.idle;
      idle.reset(); idle.enabled = true; idle.setEffectiveWeight(1); idle.fadeIn(ATTACK_FADE); idle.play();
      rec.actions.attack.fadeOut(ATTACK_FADE);
    }
  });
}

function startIdle(rec) {
  if (rec.hasIdle) {
    const idle = rec.actions.idle;
    idle.reset(); idle.setLoop(THREE.LoopRepeat, Infinity); idle.play();
    if (rec.mixer) rec.mixer.setTime(rec.phase); // 위상 디싱크
  }
}

function evolveTower(tower) {
  const rec = towerViews.get(tower && tower.id);
  if (!rec || !group) return;
  // 구 메쉬를 축소 제거 대상으로, 신 레벨 메쉬를 새로 구성해 팝인 + 펀치.
  if (rec.fading) removeObj(rec.fading, rec); // 이전 진화가 진행 중이면 즉시 정리
  rec.fading = rec.obj;
  rec.fadeT = EVOLVE_TIME;
  const fresh = buildTowerRec(tower);
  // buildTowerRec가 group에 add + towerViews에는 미등록 — 필드만 승계.
  rec.obj = fresh.obj; rec.aimNode = fresh.aimNode; rec.mixer = fresh.mixer;
  rec.actions = fresh.actions; rec.hasIdle = fresh.hasIdle; rec.hasAttack = fresh.hasAttack;
  rec.muzzle = fresh.muzzle; rec.phase = fresh.phase; rec.lastSeq = tower.anim ? tower.anim.seq : 0;
  rec.recoil = 0; rec.punch = PUNCH_TIME;
  rec.obj.scale.setScalar(0.6); // 팝인 시작
}

function retireTower(id) {
  const rec = towerViews.get(id);
  if (!rec) return;
  if (rec.fading) removeObj(rec.fading, rec);
  removeObj(rec.obj, rec);
  towerViews.delete(id);
}

function syncTowers(dt) {
  for (const rec of towerViews.values()) {
    const t = rec.entity;
    // 진화 구 메쉬 축소 제거.
    if (rec.fading) {
      rec.fadeT -= dt;
      const k = Math.max(0, rec.fadeT / EVOLVE_TIME);
      rec.fading.scale.setScalar(0.6 * k);
      rec.fading.position.set(t.x, 0, t.z);
      if (rec.fadeT <= 0) { removeObj(rec.fading, rec); rec.fading = null; }
    }
    // attack one-shot 트리거(seq 증가).
    if (t.anim && t.anim.seq !== rec.lastSeq) {
      rec.lastSeq = t.anim.seq;
      triggerAttack(rec);
    }
    if (rec.mixer) rec.mixer.update(dt);
    // 위치(진화 팝인 스케일 복원 포함).
    let sy = 1;
    if (rec.punch > 0) {
      rec.punch -= dt;
      const p = 1 - Math.max(0, rec.punch / PUNCH_TIME); // 0→1
      sy = 1 + Math.sin(Math.min(1, p) * Math.PI) * 0.16; // 펀치 오버슛
    }
    const grow = rec.fading ? THREE.MathUtils.lerp(0.6, 1, 1 - rec.fadeT / EVOLVE_TIME) : 1;
    rec.obj.scale.setScalar(Math.max(grow, 0.6) * (rec.punch > 0 ? sy : 1));
    if (rec.punch <= 0 && !rec.fading) rec.obj.scale.setScalar(1);
    // 절차 idle 바운스(클립 없을 때만).
    let by = rec.baseY;
    if (!rec.hasIdle) by += Math.sin((performanceNow() + rec.phase * 1000) * 0.003) * 0.03;
    // 절차 반동(attack 클립 없을 때만).
    let back = 0;
    if (rec.recoil > 0) { rec.recoil -= dt; back = Math.sin((rec.recoil / RECOIL_TIME) * Math.PI) * 0.12; }
    rec.obj.position.set(t.x, by, t.z);
    // 절차 반동: 방금 세팅한 위치에 dir 반대 월드 오프셋(누적 없음).
    if (back !== 0) { rec.obj.position.x -= Math.cos(t.dir) * back; rec.obj.position.z -= Math.sin(t.dir) * back; }
    // 포탑 조준: dir → aimNode 회전(믹서 후 적용 = 조준 우선).
    faceHorizontal(rec.aimNode, t.dir);
  }
}

function triggerAttack(rec) {
  if (rec.hasAttack) {
    const a = rec.actions.attack;
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    a.enabled = true; a.setEffectiveWeight(1); a.fadeIn(ATTACK_FADE); a.play();
    if (rec.hasIdle) rec.actions.idle.fadeOut(ATTACK_FADE);
  } else {
    rec.recoil = RECOIL_TIME; // 절차 반동 폴백
  }
}

// ═══════════════════════ 적 ═══════════════════════
/**
 * @typedef {Object} EnemyRec
 * @property {object} entity @property {THREE.Object3D} obj
 * @property {THREE.AnimationMixer|null} mixer @property {Record<string,THREE.AnimationAction>} actions
 * @property {boolean} hasWalk @property {boolean} hasDeath @property {number} phase @property {number} height
 * @property {THREE.Object3D} bar @property {THREE.Mesh} barBg @property {THREE.Mesh} barFill
 * @property {number} retire  >0이면 제거 연출 잔여(초) @property {number} retireDur
 */

function spawnEnemy(enemy) {
  if (!enemy || enemyViews.has(enemy.id) || !group) return;
  const key = enemy.def ? enemy.def.assetKey : enemy.type;
  const { obj, mixer, actions, phase } = instantiate(key);
  measureBox(obj);
  const height = Math.max(0.3, _box.max.y - _box.min.y);
  obj.position.set(enemy.x, 0, enemy.z);
  group.add(obj);
  const bar = makeHpBar();
  group.add(bar);
  const rec = {
    entity: enemy, obj, mixer, actions,
    hasWalk: !!actions.walk, hasDeath: !!actions.death, phase, height,
    bar, barBg: bar.children[0], barFill: bar.children[1], retire: 0, retireDur: 0,
  };
  if (rec.hasWalk) {
    const w = rec.actions.walk;
    w.reset(); w.setLoop(THREE.LoopRepeat, Infinity); w.play();
    if (mixer) mixer.setTime(phase);
  }
  enemyViews.set(enemy.id, rec);
}

/** 제거 연출 시작(사망=death 클립 또는 축소, 누수=빠른 축소). withDeathClip이면 death 클립 우선. */
function retireEnemy(id, dur, withDeathClip) {
  const rec = enemyViews.get(id);
  if (!rec || rec.retire > 0) return;
  rec.retire = dur; rec.retireDur = dur;
  if (rec.bar) rec.bar.visible = false;
  if (withDeathClip && rec.hasDeath && rec.mixer) {
    const dth = rec.actions.death;
    dth.reset(); dth.setLoop(THREE.LoopOnce, 1); dth.clampWhenFinished = true;
    if (rec.hasWalk) rec.actions.walk.fadeOut(ATTACK_FADE);
    dth.fadeIn(ATTACK_FADE); dth.play();
    rec.retire = Math.max(dur, dth.getClip().duration);
    rec.retireDur = rec.retire;
  }
}

function syncEnemies(dt) {
  for (const [id, rec] of enemyViews) {
    const e = rec.entity;
    // walk timeScale = walkScale(발 미끄럼 방지 AC-36).
    if (rec.hasWalk) rec.actions.walk.setEffectiveTimeScale(Math.max(0.05, e.walkScale ?? 1));
    if (rec.mixer) rec.mixer.update(dt);
    // 위치·방향.
    let y = 0;
    if (!rec.hasWalk && rec.retire <= 0) y = Math.abs(Math.sin((performanceNow() + rec.phase * 900) * 0.006)) * 0.05; // 절차 걸음 바운스
    rec.obj.position.set(e.x, y, e.z);
    faceHorizontal(rec.obj, e.dir);
    // 제거 연출.
    if (rec.retire > 0) {
      rec.retire -= dt;
      const k = Math.max(0, rec.retire / rec.retireDur);
      if (!rec.hasDeath) rec.obj.scale.setScalar(k); // death 클립 없으면 축소
      if (rec.retire <= 0) { disposeEnemy(id, rec); }
      continue;
    }
    // HP 바.
    updateHpBar(rec, e);
  }
}

function disposeEnemy(id, rec) {
  removeObj(rec.obj, rec);
  if (rec.bar) group.remove(rec.bar);
  enemyViews.delete(id);
}

// ═══════════════════════ 투사체 ═══════════════════════
/**
 * @typedef {Object} ProjRec
 * @property {object} entity @property {THREE.Object3D} obj
 * @property {number} sx @property {number} sz  발사 지점(아치 계산용)
 * @property {number} px @property {number} py @property {number} pz  직전 3D 위치(지향용)
 */

/** combat.projectiles와 projViews 대조 — 신규 생성, 소멸분 제거. */
function reconcileProjectiles() {
  if (!group) return;
  for (const p of liveProjectiles) {
    if (!projViews.has(p)) {
      const key = p.spec && p.spec.assetKey ? p.spec.assetKey : 'proj_arrow';
      const { obj } = instantiate(key);
      obj.position.set(p.x, HIT_HEIGHT, p.z);
      group.add(obj);
      projViews.set(p, { entity: p, obj, sx: p.x, sz: p.z, px: p.x, py: HIT_HEIGHT, pz: p.z });
    }
  }
  for (const [p, rec] of projViews) {
    if (!p.alive || liveProjectiles.indexOf(p) === -1) {
      removeObj(rec.obj, null);
      projViews.delete(p);
    }
  }
}

function syncProjectiles(_dt) {
  for (const rec of projViews.values()) {
    const p = rec.entity;
    // 아치 높이: 발사→현재 진행비 t로 머즐→착탄 높이 보간 + sin 아치.
    const aimX = p.aimX ?? p.x;
    const aimZ = p.aimZ ?? p.z;
    const d0 = Math.hypot(p.x - rec.sx, p.z - rec.sz);
    const dTot = Math.hypot(aimX - rec.sx, aimZ - rec.sz) || 1e-6;
    const t = Math.min(1, d0 / dTot);
    const muzzle = launchHeightFor(p);
    const y = THREE.MathUtils.lerp(muzzle, HIT_HEIGHT, t) + Math.sin(t * Math.PI) * PROJECTILE_ARC;
    rec.obj.position.set(p.x, y, p.z);
    // 3D 속도 벡터로 지향(정면 -Z를 이동 방향에 정렬 — 아치 피치 포함).
    _dir.set(p.x - rec.px, y - rec.py, p.z - rec.pz);
    if (_dir.lengthSq() > 1e-8) rec.obj.quaternion.setFromUnitVectors(MODEL_FRONT, _dir.normalize());
    rec.px = p.x; rec.py = y; rec.pz = p.z;
  }
}

/** 발원 타워 뷰의 머즐 높이(있으면), 없으면 기본. */
function launchHeightFor(p) {
  const src = p.sourceTower;
  if (src) {
    const rec = towerViews.get(src.id);
    if (rec) return rec.muzzle;
  }
  return 0.9;
}

// ═══════════════════════ 지대 ═══════════════════════
/** @typedef {Object} ZoneRec @property {object} entity @property {THREE.Mesh} obj */
function spawnZone(zone) {
  if (!zone || zoneViews.has(zone.id) || !group) return;
  const disc = new THREE.Mesh(zoneGeo, zoneMat);
  disc.rotation.x = -Math.PI / 2; // XZ 평면에 눕힘
  disc.position.set(zone.x, 0.02, zone.z);
  disc.scale.setScalar(zone.radius || 1);
  group.add(disc);
  zoneViews.set(zone.id, { entity: zone, obj: disc });
}

function retireZone(id) {
  const rec = zoneViews.get(id);
  if (!rec) return;
  group.remove(rec.obj); // 공유 지오/머티는 dispose 금지
  zoneViews.delete(id);
}

function syncZones(_dt) {
  for (const rec of zoneViews.values()) {
    const z = rec.entity;
    // 만료 페이드(남은/전체 비율로 opacity는 공유 머티라 개별 불가 — 스케일 맥동으로 잔여 표현).
    const k = z.duration ? Math.max(0, z.remaining / z.duration) : 1;
    rec.obj.scale.setScalar((z.radius || 1) * (0.92 + 0.08 * k));
  }
}

// ═══════════════════════ HP 바 ═══════════════════════
function makeHpBar() {
  const bar = new THREE.Group();
  const bg = new THREE.Mesh(hpGeo, hpBgMat);
  bg.scale.set(HP_BAR_WIDTH, HP_BAR_THICK, 1);
  const fill = new THREE.Mesh(hpGeo, hpFillMats[0]);
  fill.scale.set(HP_BAR_WIDTH, HP_BAR_THICK, 1);
  fill.position.z = 0.001; // bg 앞
  bar.add(bg, fill);
  bar.visible = false;
  bar.renderOrder = 999;
  return bar;
}

function updateHpBar(rec, e) {
  const bar = rec.bar;
  if (e.hp >= e.maxHp || e.hp <= 0) { bar.visible = false; return; }
  bar.visible = true;
  bar.position.set(e.x, rec.height + HP_BAR_GAP, e.z);
  if (camera) bar.quaternion.copy(camera.quaternion); // 빌보드
  const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
  const fill = rec.barFill;
  fill.scale.x = HP_BAR_WIDTH * ratio;
  fill.position.x = -HP_BAR_WIDTH * (1 - ratio) * 0.5; // 좌측 정렬
  fill.material = ratio > 0.5 ? hpFillMats[0] : ratio > 0.25 ? hpFillMats[1] : hpFillMats[2];
}

// ═══════════════════════ 공통 유틸 ═══════════════════════
/** 모델 키 → 인스턴스(클론)·믹서·액션·위상. getModel 폴백 보장. */
function instantiate(key) {
  const model = getModel(key); // { scene, clips }
  const src = model && model.scene ? model.scene : new THREE.Object3D();
  const obj = skeletonClone(src);
  obj.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; }
  });
  const clips = model && model.clips ? model.clips : {};
  const names = Object.keys(clips);
  let mixer = null;
  const actions = {};
  if (names.length > 0) {
    mixer = new THREE.AnimationMixer(obj);
    for (const n of names) {
      const clip = clips[n];
      if (clip) actions[n] = mixer.clipAction(clip);
    }
  }
  const phase = Math.random() * 3.0;
  return { obj, mixer, actions, phase };
}

/** turret 하위 노드 탐색(있으면 그 노드만 조준 회전). HOLD 중이면 루트 회전(null 반환). */
function findTurret(obj) {
  if (!AIM_SUBNODE) return null; // asset-modeler 리그 재구성 대기 — 루트 조준(클립과 안전 합성)
  let found = null;
  obj.traverse((o) => {
    if (found) return;
    const nm = (o.name || '').toLowerCase();
    if (TURRET_NODE_NAMES.some((k) => nm.includes(k))) found = o;
  });
  return found;
}

/** 정면(MODEL_FRONT)을 수평 방향각 dir(0=+X)으로 정렬. */
function faceHorizontal(obj, dir) {
  const a = typeof dir === 'number' ? dir : 0;
  _dir.set(Math.cos(a), 0, Math.sin(a));
  obj.quaternion.setFromUnitVectors(MODEL_FRONT, _dir);
}

/** obj의 로컬 바운딩박스를 _box에 적재. */
function measureBox(obj) {
  obj.updateMatrixWorld(true);
  _box.setFromObject(obj);
  if (!isFinite(_box.max.y) || !isFinite(_box.min.y)) _box.set(_v1.set(-0.4, 0, -0.4), _v2.set(0.4, 1, 0.4));
}

/** 그룹에서 제거 + 믹서 정리(공유 지오/머티는 dispose하지 않는다 — 템플릿과 공유). */
function removeObj(obj, rec) {
  if (rec && rec.mixer && rec.obj === obj) { rec.mixer.stopAllAction(); rec.mixer.uncacheRoot(obj); }
  if (group && obj) group.remove(obj);
}

function clearAll() {
  for (const rec of towerViews.values()) { if (rec.fading) removeObj(rec.fading, null); removeObj(rec.obj, rec); }
  towerViews.clear();
  for (const [id, rec] of enemyViews) disposeEnemy(id, rec);
  enemyViews.clear();
  for (const rec of projViews.values()) removeObj(rec.obj, null);
  projViews.clear();
  for (const rec of zoneViews.values()) group && group.remove(rec.obj);
  zoneViews.clear();
}

/** performance.now 안전 래퍼(헤드리스 대비 — 뷰는 브라우저 전용이나 방어). */
function performanceNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}
