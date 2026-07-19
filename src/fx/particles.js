/**
 * @module fx/particles (fx-dev) ── 3D 신규 (원본 fx/particles.js·flashes.js·glint.js 흡수 재작성)
 * 3D 파티클·시그니처 이펙트. 계약 §5.4·§6·§6.9. **이벤트 구독만(읽기 API 금지) — 통째로 빼도 게임 동작.**
 *
 * 구성:
 *  - 파티클: 단일 커스텀 셰이더 THREE.Points 풀(드로우콜 1) — 폭발 파편·피격 스파크·사망 연기·슬로우 서리·
 *    건설 먼지·머즐 섬광·화염 지대 잉걸·상승 파티클. additive·부드러운 원형(gl_PointCoord). 풀 고갈 시
 *    가장 오래된 슬롯 재활용(조용한 강등).
 *  - 시그니처 메쉬 풀: 프로스트 3D 냉기 링 / 캐논 지면 반구 충격파 / 아케인 수직 마력 버스트 / 진화 광기둥
 *    (원기둥+additive+페이드). 프로시저럴 지오메트리만 — **GLB 의존 0**(계약 §7.3, asset-modeler 무부하).
 *  - 화면 효과: boss:spawned 카메라 1회 흔들림(GDD §8 허용) / lives 감소 시 짧은 적색 플래시. 짧고 드물게.
 *
 * dt 구동 풀 — updateParticles(dt)는 main.update(고정 스텝·'playing' 한정)에서 호출되어 일시정지·배속에
 *   자동 정합(anime 미사용). syncParticles(dt)는 render 단계(카메라 셰이크 적용·셰이더 뷰포트 갱신).
 *
 * 구독(계약 §6): tower:fired · projectile:hit · enemy:killed · enemy:slowed · tower:placed · tower:upgraded ·
 *   zone:created · zone:expired · frost:nova · boss:spawned · lives:changed. 자기 그룹('fx') 밖 금지.
 */

import * as THREE from 'three';
import { on } from '../core/events.js';

// ═══════════════════════ 튜닝 상수 (연출 강도 — playtester 대응 지점) ═══════════════════════
const POINT_CAP = 700;          // 동시 파티클 상한(풀 크기)
const RING_POOL = 16;           // 링/반구/기둥 공용 메쉬 풀 (kind별 재활용)

// 이벤트별 파티클 수(강도). 웨이브 후반 대량 사망 대비 보수적.
const N = {
  spark: 8, explosion: 22, smoke: 7, death: 12, frostHit: 9, dust: 10, muzzle: 5, ember: 4, rise: 14,
};

// 색상(hex) — 타워/적 타입별 구별.
const COL = {
  arrow: 0xffe6a0, cannon: 0xff7b2e, frost: 0x8fe8ff, arcane: 0xc08bff,
  smoke: 0x4a4a4a, dust: 0xc7a878, ember: 0xff8a3a, pillar: 0xffd66b, frostRing: 0x9fedff,
  spark: 0xfff2c4, lifeFlash: 0xff2a2a,
};
const ENEMY_COL = {
  goblin: 0x7cc36b, orc: 0x9b6b3a, steel_brute: 0x9aa4ad, wasp_runner: 0xe0d15a, stone_golem: 0xd66a3a,
};

// 카메라 셰이크(boss) — 짧고 1회.
const BOSS_SHAKE = { amp: 0.28, dur: 0.45 };
// 라이프 감소 적색 플래시 — 짧고 은은.
const LIFE_FLASH = { peak: 0.24, dur: 0.32 };
// 머즐/발사 높이(로직에 y 없음 — 뷰 상수. entityview 기본 머즐과 정합).
const MUZZLE_Y = 0.9;
const HIT_Y = 0.3; // entityview HIT_HEIGHT와 정합(entity-dev: 투사체 착탄 ≈0.3u)

// ═══════════════════════ 모듈 상태 ═══════════════════════
/** @type {THREE.Group|null} 'fx' 그룹(engine-dev 주입). */
let fxGroup = null;
/** @type {THREE.Camera|null} 셰이크 대상(선택 — 없으면 셰이크 강등). */
let cam = null;

// 파티클 풀(병렬 배열 — GC 최소화).
let points = null;               // THREE.Points
let posAttr = null; let colAttr = null; let sizeAttr = null; let alphaAttr = null;
let posArr = null; let colArr = null; let sizeArr = null; let alphaArr = null;
let velArr = null;               // Float32 3*N
let lifeArr = null; let maxLifeArr = null; let gravArr = null; let dragArr = null;
let baseSizeArr = null; let growArr = null;
let head = 0;                    // 링 할당 포인터
let anyAlive = false;

// 시그니처 메쉬 풀.
const signs = [];                // {mesh, mat, active, kind, t, dur, startR, maxR, peak}
let ringGeo = null; let domeGeo = null; let colGeo = null;

// 화면 효과 상태.
const shake = { t: 0, dur: 0, amp: 0, offset: new THREE.Vector3(), last: new THREE.Vector3() };
let flashMesh = null; let flashMat = null; const flash = { t: 0, dur: 0, peak: 0 };
const _fwd = new THREE.Vector3();

// 활성 화염 지대(잉걸 앰비언트) — {x,z,radius,emitAcc}.
const zones = new Map();
const ZONE_EMBER_INTERVAL = 0.12;

// 셰이더 뷰포트 높이(px) — gl_PointSize world→pixel 환산. sync에서 갱신.
let viewportH = 800;

// ═══════════════════════ 초기화 ═══════════════════════
/**
 * 파티클 초기화. main이 'fx' 그룹과(선택) 카메라를 주입.
 * @param {THREE.Group} fxGroupIn
 * @param {THREE.Camera} [camera] - 카메라 셰이크·화면 플래시용(없으면 해당 효과 강등)
 */
export function initParticles(fxGroupIn, camera = null) {
  fxGroup = fxGroupIn || null;
  cam = camera || null;
  if (!fxGroup) return;

  buildPoints();
  buildSignPool();
  buildFlash();
  subscribe();
}

function buildPoints() {
  const geo = new THREE.BufferGeometry();
  posArr = new Float32Array(POINT_CAP * 3);
  colArr = new Float32Array(POINT_CAP * 3);
  sizeArr = new Float32Array(POINT_CAP);
  alphaArr = new Float32Array(POINT_CAP);
  velArr = new Float32Array(POINT_CAP * 3);
  lifeArr = new Float32Array(POINT_CAP);
  maxLifeArr = new Float32Array(POINT_CAP);
  gravArr = new Float32Array(POINT_CAP);
  dragArr = new Float32Array(POINT_CAP);
  baseSizeArr = new Float32Array(POINT_CAP);
  growArr = new Float32Array(POINT_CAP);

  posAttr = new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage);
  colAttr = new THREE.BufferAttribute(colArr, 3).setUsage(THREE.DynamicDrawUsage);
  sizeAttr = new THREE.BufferAttribute(sizeArr, 1).setUsage(THREE.DynamicDrawUsage);
  alphaAttr = new THREE.BufferAttribute(alphaArr, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);

  const mat = new THREE.ShaderMaterial({
    uniforms: { uViewportH: { value: viewportH } },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uViewportH;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float depth = max(-mv.z, 0.001);
        gl_PointSize = aSize * projectionMatrix[1][1] * 0.5 * uViewportH / depth;
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r2 = dot(d, d);
        if (r2 > 0.25) discard;
        float soft = 1.0 - r2 * 4.0;
        soft = soft * soft;
        gl_FragColor = vec4(vColor, vAlpha * soft);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  points = new THREE.Points(geo, mat);
  points.frustumCulled = false; // 파티클이 원점 근처만 잡혀 잘리는 것 방지
  points.renderOrder = 5;
  fxGroup.add(points);
}

function buildSignPool() {
  ringGeo = new THREE.RingGeometry(0.62, 1.0, 40);         // 단위 링(반경 스케일)
  domeGeo = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5); // 상반구 셸
  colGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true); // 개방 원기둥(높이·반경 스케일)

  for (let i = 0; i < RING_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(ringGeo, mat); // 기본 geo는 활성 시 교체
    mesh.visible = false;
    mesh.renderOrder = 4;
    fxGroup.add(mesh);
    signs.push({ mesh, mat, active: false, kind: 'ring', t: 0, dur: 1, startR: 0.1, maxR: 1, peak: 0.8 });
  }
}

function buildFlash() {
  const geo = new THREE.PlaneGeometry(2, 2);
  flashMat = new THREE.MeshBasicMaterial({
    color: COL.lifeFlash, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  flashMesh = new THREE.Mesh(geo, flashMat);
  flashMesh.visible = false;
  flashMesh.renderOrder = 9999;
  flashMesh.frustumCulled = false;
  fxGroup.add(flashMesh);
}

// ═══════════════════════ 이벤트 구독 (계약 §6) ═══════════════════════
function subscribe() {
  // 발사 섬광 — 타워 바닥 중심(x,z)·머즐 높이.
  on('tower:fired', guard(({ towerType, x, z }) => {
    if (!fin(x)) return;
    burst(x, MUZZLE_Y, z, N.muzzle, {
      color: COL[towerType] || COL.spark, sizeMin: 0.09, sizeMax: 0.18,
      speedMin: 0.6, speedMax: 1.6, life: 0.18, grav: 0.4, drag: 4, up: 0.2, grow: -0.5,
    });
  }));

  // 명중 — 스플래시면 폭발(파편+연기+지면 링), 아니면 스파크. damage 0(헛방)은 생략.
  on('projectile:hit', guard(({ towerType, x, z, splashRadius, damage }) => {
    if (!fin(x) || (damage != null && damage <= 0)) return;
    const c = COL[towerType] || COL.spark;
    if (splashRadius && splashRadius > 0.3) {
      burst(x, HIT_Y, z, N.explosion, { color: c, sizeMin: 0.12, sizeMax: 0.3, speedMin: 1.5, speedMax: 4.5, life: 0.42, grav: 3.5, drag: 3, up: 0.5, grow: -0.3 });
      burst(x, HIT_Y, z, N.smoke, { color: COL.smoke, sizeMin: 0.25, sizeMax: 0.5, speedMin: 0.4, speedMax: 1.2, life: 0.7, grav: -0.6, drag: 2, up: 0.9, grow: 1.1 });
      spawnDome(x, z, { maxR: Math.max(0.8, splashRadius), color: c, dur: 0.42, peak: 0.65 }); // 시그니처: 캐논 지면 반구 충격파
    } else if (towerType === 'frost') {
      burst(x, HIT_Y, z, N.frostHit, { color: COL.frost, sizeMin: 0.1, sizeMax: 0.22, speedMin: 0.8, speedMax: 2.4, life: 0.5, grav: 1.2, drag: 3, up: 0.4, grow: -0.2 });
    } else if (towerType === 'arcane') {
      spawnColumn(x, z, COL.arcane); // 시그니처: 수직 마력 버스트
      burst(x, HIT_Y, z, N.spark, { color: COL.arcane, sizeMin: 0.09, sizeMax: 0.2, speedMin: 0.8, speedMax: 2.6, life: 0.4, grav: 0.5, drag: 3, up: 1.2, grow: -0.2, spread: 0.5 });
    } else {
      burst(x, HIT_Y, z, N.spark, { color: c, sizeMin: 0.08, sizeMax: 0.18, speedMin: 1.2, speedMax: 3.2, life: 0.25, grav: 2, drag: 4, up: 0.3, grow: -0.5 });
    }
  }));

  // 사망 파티클 팝(로직 사망과 분리 — 시체 메쉬 연출은 entityview 소유). 타입별 색.
  on('enemy:killed', guard(({ enemy, x, z }) => {
    if (!fin(x)) return;
    const type = enemy && enemy.type;
    const c = (type && ENEMY_COL[type]) || 0xdcdcdc;
    const boss = !!(enemy && enemy.isBoss);
    const n = boss ? N.death * 2 : N.death;
    burst(x, 0.35, z, n, { color: c, sizeMin: 0.12, sizeMax: 0.28, speedMin: 1.0, speedMax: boss ? 4 : 2.8, life: 0.55, grav: 3, drag: 3, up: 0.6, grow: -0.2 });
    burst(x, 0.4, z, N.smoke, { color: COL.smoke, sizeMin: 0.2, sizeMax: 0.42, speedMin: 0.3, speedMax: 1, life: 0.6, grav: -0.4, drag: 2, up: 0.9, grow: 1 });
  }));

  // 슬로우 — 적을 감싸는 청색 서리 셸(architect §6.3 확정: 청색 색감은 fx 단독 소관, entityview 미틴트).
  //   combat이 프로스트 명중마다 enemy:slowed 재발행 → 슬로우 지속 동안 발사율에 맞춰 반복 발동(로직 폴링 없이 지속 단서).
  on('enemy:slowed', guard(({ enemy }) => {
    const x = enemy && (enemy.x ?? (enemy.pos && enemy.pos.x));
    const z = enemy && (enemy.z ?? (enemy.pos && enemy.pos.z));
    if (!fin(x)) return;
    burst(x, 0.45, z, 9, { color: COL.frost, sizeMin: 0.09, sizeMax: 0.2, speedMin: 0.2, speedMax: 0.9, life: 0.6, grav: -0.3, drag: 2.4, up: 0.9, grow: 0.2, spread: 0.5 });
  }));

  // 건설 먼지.
  on('tower:placed', guard(({ tower }) => {
    const x = tower && (tower.x ?? (tower.pos && tower.pos.x));
    const z = tower && (tower.z ?? (tower.pos && tower.pos.z));
    if (!fin(x)) return;
    burst(x, 0.1, z, N.dust, { color: COL.dust, sizeMin: 0.15, sizeMax: 0.3, speedMin: 0.6, speedMax: 1.6, life: 0.5, grav: 0.8, drag: 3, up: 0.25, grow: 0.6 });
  }));

  // 진화 광기둥(원기둥+additive+페이드) + 상승 파티클. **화면 셰이크 금지**(계약 §8).
  on('tower:upgraded', guard(({ tower }) => {
    const x = tower && (tower.x ?? (tower.pos && tower.pos.x));
    const z = tower && (tower.z ?? (tower.pos && tower.pos.z));
    if (!fin(x)) return;
    spawnPillar(x, z);
    burst(x, 0.2, z, N.rise, { color: COL.pillar, sizeMin: 0.1, sizeMax: 0.22, speedMin: 1.5, speedMax: 3.2, life: 0.8, grav: -1.2, drag: 1.2, up: 2.2, grow: -0.2, spread: 0.35 });
  }));

  // 화염 지대(캐논 Lv3) — 지면 반구 충격파 + 잉걸(지속). entityview가 장판 디스크 소유(중복 방지).
  on('zone:created', guard(({ zone, x, z, radius }) => {
    const zx = fin(x) ? x : (zone && (zone.x ?? (zone.pos && zone.pos.x)));
    const zz = fin(z) ? z : (zone && (zone.z ?? (zone.pos && zone.pos.z)));
    const r = radius || (zone && zone.radius) || 1;
    if (!fin(zx)) return;
    spawnDome(zx, zz, { maxR: Math.max(0.8, r), color: COL.cannon, dur: 0.4, peak: 0.6 });
    const id = zone && zone.id != null ? zone.id : `${Math.round(zx)},${Math.round(zz)}`;
    zones.set(id, { x: zx, z: zz, radius: r, acc: 0 });
  }));
  on('zone:expired', guard(({ zone }) => {
    if (!zone) return;
    const id = zone.id != null ? zone.id : `${Math.round(zone.x)},${Math.round(zone.z)}`;
    zones.delete(id);
  }));

  // 프로스트 Lv3 — 3D 냉기 링 + 서리 파편.
  on('frost:nova', guard(({ x, z, radius }) => {
    if (!fin(x)) return;
    spawnRing(x, z, { maxR: Math.max(1, radius || 1.5), color: COL.frostRing, dur: 0.55, peak: 0.85 });
    burst(x, 0.3, z, 14, { color: COL.frost, sizeMin: 0.1, sizeMax: 0.24, speedMin: 1.2, speedMax: 3.2, life: 0.5, grav: 1, drag: 3, up: 0.4, grow: -0.2, spread: 1 });
  }));

  // 보스 등장 — 카메라 1회 흔들림(GDD §8 허용).
  on('boss:spawned', guard(() => { triggerShake(BOSS_SHAKE.amp, BOSS_SHAKE.dur); }));

  // 라이프 감소 — 짧은 적색 플래시(짧고 드물게).
  on('lives:changed', guard(({ delta }) => { if (delta != null && delta < 0) triggerFlash(LIFE_FLASH.peak, LIFE_FLASH.dur); }));

  // 재시작 — 전 효과 정리.
  on('game:started', guard(() => { resetAll(); }));
}

// ═══════════════════════ 파티클 스폰 ═══════════════════════
/**
 * 파티클 버스트. 풀 슬롯을 head부터 순차 할당(고갈 시 오래된 것 재활용 — 조용한 강등).
 * @param {number} cx @param {number} cy @param {number} cz
 * @param {number} count
 * @param {{color:number,sizeMin:number,sizeMax:number,speedMin:number,speedMax:number,life:number,grav:number,drag:number,up:number,grow:number,spread?:number}} o
 */
function burst(cx, cy, cz, count, o) {
  if (!points) return;
  const col = new THREE.Color(o.color);
  const spread = o.spread != null ? o.spread : 1;
  for (let k = 0; k < count; k++) {
    const i = head;
    head = (head + 1) % POINT_CAP;
    const i3 = i * 3;
    // 방향: 랜덤 구면 + 위쪽 바이어스.
    let dx = (Math.random() * 2 - 1) * spread;
    let dy = (Math.random() * 2 - 1) * spread + o.up;
    let dz = (Math.random() * 2 - 1) * spread;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    const sp = o.speedMin + Math.random() * (o.speedMax - o.speedMin);
    velArr[i3] = dx * sp; velArr[i3 + 1] = dy * sp; velArr[i3 + 2] = dz * sp;
    posArr[i3] = cx; posArr[i3 + 1] = cy; posArr[i3 + 2] = cz;
    colArr[i3] = col.r; colArr[i3 + 1] = col.g; colArr[i3 + 2] = col.b;
    const life = o.life * (0.7 + Math.random() * 0.6);
    lifeArr[i] = life; maxLifeArr[i] = life;
    gravArr[i] = o.grav; dragArr[i] = o.drag; growArr[i] = o.grow;
    const bs = o.sizeMin + Math.random() * (o.sizeMax - o.sizeMin);
    baseSizeArr[i] = bs; sizeArr[i] = bs; alphaArr[i] = 1;
  }
  anyAlive = true;
}

// ═══════════════════════ 시그니처 메쉬 ═══════════════════════
/** 풀에서 비활성 슬롯(또는 가장 오래된 것)을 확보. */
function allocSign() {
  for (const s of signs) if (!s.active) return s;
  // 고갈 — 가장 진행된(오래된) 것 재활용.
  let oldest = signs[0];
  for (const s of signs) if (s.t / s.dur > oldest.t / oldest.dur) oldest = s;
  return oldest;
}

/** 지면 확산 링(프로스트 노바·명중 충격 링). */
function spawnRing(x, z, { maxR, color, dur, peak }) {
  const s = allocSign();
  s.mesh.geometry = ringGeo;
  s.mesh.rotation.set(-Math.PI / 2, 0, 0);
  s.mesh.position.set(x, 0.06, z);
  s.mat.color.setHex(color);
  s.active = true; s.kind = 'ring'; s.t = 0; s.dur = dur; s.startR = 0.15; s.maxR = maxR; s.peak = peak;
  s.mesh.scale.set(s.startR, s.startR, 1);
  s.mat.opacity = peak;
  s.mesh.visible = true;
}

/** 지면 반구 충격파(캐논 착탄·zone 생성). */
function spawnDome(x, z, { maxR, color, dur, peak }) {
  const s = allocSign();
  s.mesh.geometry = domeGeo;
  s.mesh.rotation.set(0, 0, 0);
  s.mesh.position.set(x, 0.02, z);
  s.mat.color.setHex(color);
  s.active = true; s.kind = 'dome'; s.t = 0; s.dur = dur; s.startR = 0.2; s.maxR = maxR; s.peak = peak;
  s.mesh.scale.setScalar(s.startR);
  s.mat.opacity = peak;
  s.mesh.visible = true;
}

/** 진화 광기둥(수직 원기둥 — 성장 후 페이드). */
function spawnPillar(x, z) {
  const s = allocSign();
  s.mesh.geometry = colGeo;
  s.mesh.rotation.set(0, 0, 0);
  s.mat.color.setHex(COL.pillar);
  s.active = true; s.kind = 'pillar'; s.t = 0; s.dur = 0.9; s.startR = 0.3; s.maxR = 2.6; s.peak = 0.8;
  s.mesh.scale.set(s.startR, 0.2, s.startR);
  s.mesh.position.set(x, 0.1, z);
  s.mat.opacity = s.peak;
  s.mesh.visible = true;
}

/** 아케인 수직 마력 버스트(빠른 상승 원기둥). */
function spawnColumn(x, z, color) {
  const s = allocSign();
  s.mesh.geometry = colGeo;
  s.mesh.rotation.set(0, 0, 0);
  s.mat.color.setHex(color);
  s.active = true; s.kind = 'column'; s.t = 0; s.dur = 0.5; s.startR = 0.16; s.maxR = 1.6; s.peak = 0.9;
  s.mesh.scale.set(s.startR, 0.1, s.startR);
  s.mesh.position.set(x, 0.05, z);
  s.mat.opacity = s.peak;
  s.mesh.visible = true;
}

// ═══════════════════════ 화면 효과 ═══════════════════════
function triggerShake(amp, dur) {
  if (!cam) return;
  shake.amp = amp; shake.dur = dur; shake.t = dur;
}

function triggerFlash(peak, dur) {
  if (!flashMesh) return;
  flash.peak = peak; flash.dur = dur; flash.t = dur;
}

// ═══════════════════════ 업데이트(고정 스텝·'playing') ═══════════════════════
/**
 * 파티클·이펙트 진행. main.update에서 호출(예외 시 fx만 비활성).
 * @param {number} dt - 고정 스텝(초)
 */
export function updateParticles(dt) {
  if (!points || dt <= 0) return;
  advancePoints(dt);
  advanceSigns(dt);
  advanceZones(dt);
  advanceShake(dt);
  advanceFlash(dt);
}

function advancePoints(dt) {
  if (!anyAlive) return;
  let alive = false;
  for (let i = 0; i < POINT_CAP; i++) {
    let life = lifeArr[i];
    if (life <= 0) { if (alphaArr[i] !== 0) { alphaArr[i] = 0; sizeArr[i] = 0; } continue; }
    life -= dt;
    const i3 = i * 3;
    if (life <= 0) { lifeArr[i] = 0; alphaArr[i] = 0; sizeArr[i] = 0; continue; }
    lifeArr[i] = life;
    // 적분: drag 감쇠 + gravity.
    const dr = Math.max(0, 1 - dragArr[i] * dt);
    velArr[i3] *= dr; velArr[i3 + 1] = velArr[i3 + 1] * dr - gravArr[i] * dt; velArr[i3 + 2] *= dr;
    posArr[i3] += velArr[i3] * dt;
    posArr[i3 + 1] += velArr[i3 + 1] * dt;
    posArr[i3 + 2] += velArr[i3 + 2] * dt;
    if (posArr[i3 + 1] < 0.01) posArr[i3 + 1] = 0.01; // 지면 관통 방지
    const lf = life / maxLifeArr[i];               // 1→0
    alphaArr[i] = Math.min(1, lf * 1.6);
    sizeArr[i] = Math.max(0, baseSizeArr[i] * (1 + growArr[i] * (1 - lf)));
    alive = true;
  }
  anyAlive = alive;
  posAttr.needsUpdate = true; colAttr.needsUpdate = true; sizeAttr.needsUpdate = true; alphaAttr.needsUpdate = true;
}

function advanceSigns(dt) {
  for (const s of signs) {
    if (!s.active) continue;
    s.t += dt;
    let k = s.t / s.dur; // 0→1
    if (k >= 1) { s.active = false; s.mesh.visible = false; s.mat.opacity = 0; continue; }
    const easeOut = 1 - (1 - k) * (1 - k); // outQuad
    if (s.kind === 'ring') {
      const r = s.startR + (s.maxR - s.startR) * easeOut;
      s.mesh.scale.set(r, r, 1);
      s.mat.opacity = s.peak * (1 - k) * (1 - k);
    } else if (s.kind === 'dome') {
      const r = s.startR + (s.maxR - s.startR) * easeOut;
      s.mesh.scale.setScalar(r);
      s.mat.opacity = s.peak * (1 - k);
    } else if (s.kind === 'pillar') {
      const grow = Math.min(1, k * 2.5);            // 앞부분에서 빠르게 성장
      const h = 0.2 + (s.maxR - 0.2) * grow;
      const r = s.startR * (1 - k * 0.4);
      s.mesh.scale.set(r, h, r);
      s.mesh.position.y = h * 0.5;
      s.mat.opacity = s.peak * (1 - k * k);
    } else if (s.kind === 'column') {
      const grow = Math.min(1, k * 3);
      const h = 0.1 + (s.maxR - 0.1) * grow;
      s.mesh.scale.set(s.startR, h, s.startR);
      s.mesh.position.y = h * 0.5;
      s.mat.opacity = s.peak * (1 - k);
    }
  }
}

function advanceZones(dt) {
  if (zones.size === 0) return;
  for (const z of zones.values()) {
    z.acc += dt;
    while (z.acc >= ZONE_EMBER_INTERVAL) {
      z.acc -= ZONE_EMBER_INTERVAL;
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * z.radius;
      burst(z.x + Math.cos(a) * rr, 0.05, z.z + Math.sin(a) * rr, N.ember, {
        color: COL.ember, sizeMin: 0.08, sizeMax: 0.18, speedMin: 0.3, speedMax: 1.1, life: 0.6, grav: -1.4, drag: 1.5, up: 2, grow: -0.3, spread: 0.2,
      });
    }
  }
}

function advanceShake(dt) {
  if (shake.t <= 0) { shake.offset.set(0, 0, 0); return; }
  shake.t -= dt;
  const k = Math.max(0, shake.t / shake.dur); // 감쇠
  const a = shake.amp * k;
  shake.offset.set((Math.random() * 2 - 1) * a, (Math.random() * 2 - 1) * a * 0.6, (Math.random() * 2 - 1) * a);
}

function advanceFlash(dt) {
  if (flash.t <= 0) { if (flashMesh && flashMesh.visible) { flashMesh.visible = false; flashMat.opacity = 0; } return; }
  flash.t -= dt;
  const k = Math.max(0, flash.t / flash.dur);
  flashMat.opacity = flash.peak * k;
  flashMesh.visible = flashMat.opacity > 0.002;
}

// ═══════════════════════ 렌더 동기(카메라 셰이크·뷰포트) ═══════════════════════
/**
 * 시각 갱신. render 단계에서 호출. 카메라 셰이크 오프셋을 가감(camera 소유권 침범 없이 순수 델타).
 * @param {number} _dt
 */
export function syncParticles(_dt) {
  // 셰이더 뷰포트(gl_PointSize 환산) — 리사이즈 추종.
  if (points && typeof window !== 'undefined') {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const h = (window.innerHeight || 800) * dpr;
    if (h !== viewportH) { viewportH = h; points.material.uniforms.uViewportH.value = h; }
  }
  applyShake();
  faceFlash();
}

/** 이전 프레임 오프셋을 되돌리고 현재 오프셋을 더한다 — 카메라 base(줌 등) 보존. */
function applyShake() {
  if (!cam) return;
  cam.position.sub(shake.last);
  cam.position.add(shake.offset);
  shake.last.copy(shake.offset);
}

/** 적색 플래시 쿼드를 카메라 정면에 배치(풀스크린). */
function faceFlash() {
  if (!flashMesh || !flashMesh.visible || !cam) return;
  cam.getWorldDirection(_fwd);
  flashMesh.position.copy(cam.position).addScaledVector(_fwd, 0.3);
  flashMesh.quaternion.copy(cam.quaternion);
}

// ═══════════════════════ 정리·유틸 ═══════════════════════
function resetAll() {
  // 파티클.
  if (lifeArr) { lifeArr.fill(0); alphaArr.fill(0); sizeArr.fill(0); }
  anyAlive = false;
  if (posAttr) { posAttr.needsUpdate = true; sizeAttr.needsUpdate = true; alphaAttr.needsUpdate = true; }
  // 시그니처.
  for (const s of signs) { s.active = false; s.mesh.visible = false; s.mat.opacity = 0; }
  // 지대·화면 효과.
  zones.clear();
  shake.t = 0; shake.offset.set(0, 0, 0);
  applyShake(); shake.last.set(0, 0, 0);
  flash.t = 0;
  if (flashMesh) { flashMesh.visible = false; flashMat.opacity = 0; }
}

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

let warned = false;
/** 이벤트 핸들러 예외 격리(트윈/파티클 예외가 전투 emit을 끊지 않게). */
function guard(fn) {
  return (payload) => {
    try { fn(payload || {}); } catch (e) {
      if (!warned) { warned = true; console.warn('[fx/particles] 강등:', e); }
    }
  };
}
