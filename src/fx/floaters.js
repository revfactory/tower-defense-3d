/**
 * @module fx/floaters (fx-dev) ── 3D 신규 (원본 fx/floaters.js를 빌보드 스프라이트로 재작성)
 * 플로팅 텍스트 — 데미지 숫자·골드 획득. 계약 §6. **이벤트 구독만 — 통째로 빼도 게임 동작.**
 *
 * 풀 기반 THREE.Sprite(스프라이트는 항상 카메라 정면 — 빌보드 orientation 안전). 각 슬롯은 자체 캔버스
 *   텍스처를 갖고 스폰 시에만 다시 그린다(텍스트 렌더 비용 = 스폰 시 1회, 상한 = 풀 크기 = 드로우콜 상한).
 *   지면 월드 좌표(x,z)에서 위로 상승 + 페이드. 풀 고갈 시 가장 오래된 슬롯 재활용(조용한 강등).
 *
 * 구독(계약 §6.3·§6.4): projectile:hit {damage,x,z}(damage 0 헛방은 생략) · enemy:killed {reward,x,z}.
 *   score:changed는 HUD가 표기하므로 화면 혼잡 방지 위해 미표시(계약 선택 항목). 자기 그룹('fx') 밖 금지.
 *
 * 헤드리스/캔버스 부재(document 없음) 시 전체 no-op으로 강등 — 게임은 정상.
 */

import * as THREE from 'three';
import { on } from '../core/events.js';

// ═══════════════════════ 튜닝 상수 (연출 강도) ═══════════════════════
const POOL = 24;                 // 동시 플로터 상한 = 드로우콜 상한(스프라이트당 1)
const LIFE = 0.9;                // 수명(초)
const RISE = 1.1;                // 상승 거리(world unit)
const START_Y = 0.7;             // 스폰 높이(적 몸통 부근)
const CANVAS_W = 128;
const CANVAS_H = 64;
const DMG_SCALE = { x: 1.0, y: 0.5 };   // 데미지 스프라이트 월드 크기
const GOLD_SCALE = { x: 1.05, y: 0.525 };
const COLOR = { damage: '#ffffff', gold: '#ffd86b' };

// ═══════════════════════ 모듈 상태 ═══════════════════════
/** @type {THREE.Group|null} */
let fxGroup = null;
const pool = [];                 // {sprite, mat, tex, ctx, active, age, x, z, sy}
let head = 0;
let ok = false;                  // 캔버스 가용(문서 존재) 여부

// ═══════════════════════ 초기화 ═══════════════════════
/**
 * 플로터 초기화. main이 'fx' 그룹을 주입(카메라는 스프라이트 자동 빌보드라 불필요 — API 호환용 선택).
 * @param {THREE.Group} fxGroupIn
 * @param {THREE.Camera} [_camera]
 */
export function initFloaters(fxGroupIn, _camera = null) {
  fxGroup = fxGroupIn || null;
  ok = typeof document !== 'undefined' && !!document.createElement;
  if (!fxGroup || !ok) return;

  for (let i = 0; i < POOL; i++) pool.push(makeSlot());
  subscribe();
}

function makeSlot() {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W; canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter; // mipmap 없는 동적 텍스처
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.visible = false;
  sprite.renderOrder = 1000; // 엔티티 위
  fxGroup.add(sprite);
  return { sprite, mat, tex, ctx, active: false, age: 0, x: 0, z: 0, sy: START_Y };
}

// ═══════════════════════ 구독 ═══════════════════════
function subscribe() {
  on('projectile:hit', guard(({ damage, x, z }) => {
    if (!fin(x) || damage == null || damage <= 0) return;
    spawn(String(Math.round(damage)), COLOR.damage, x, z, DMG_SCALE);
  }));
  on('enemy:killed', guard(({ reward, x, z }) => {
    if (!fin(x) || reward == null || reward <= 0) return;
    spawn('+' + Math.round(reward), COLOR.gold, x, z, GOLD_SCALE);
  }));
  on('game:started', guard(() => resetAll()));
}

// ═══════════════════════ 스폰·렌더 ═══════════════════════
function spawn(text, color, x, z, scale) {
  const s = pool[head];
  head = (head + 1) % POOL;
  drawText(s.ctx, text, color);
  s.tex.needsUpdate = true;
  s.active = true; s.age = 0; s.x = x; s.z = z;
  s.sy = START_Y + (Math.random() * 0.15 - 0.05); // 겹침 완화
  s.sprite.position.set(x, s.sy, z);
  s.sprite.scale.set(scale.x, scale.y, 1);
  s.mat.opacity = 1;
  s.sprite.visible = true;
}

function drawText(ctx, text, color) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(text, CANVAS_W / 2, CANVAS_H / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, CANVAS_W / 2, CANVAS_H / 2);
}

// ═══════════════════════ 업데이트(고정 스텝·'playing') ═══════════════════════
/**
 * 플로터 진행(상승·페이드·회수). main.update에서 호출.
 * @param {number} dt
 */
export function updateFloaters(dt) {
  if (!ok || dt <= 0) return;
  for (const s of pool) {
    if (!s.active) continue;
    s.age += dt;
    const k = s.age / LIFE; // 0→1
    if (k >= 1) { s.active = false; s.sprite.visible = false; s.mat.opacity = 0; continue; }
    const ease = 1 - (1 - k) * (1 - k); // outQuad 상승
    s.sprite.position.set(s.x, s.sy + RISE * ease, s.z);
    s.mat.opacity = k < 0.15 ? k / 0.15 : (1 - (k - 0.15) / 0.85); // 짧은 등장 → 페이드
  }
}

/**
 * 빌보드 정렬 — 스프라이트는 자동 카메라 정면이라 no-op(API 계약 유지).
 * @param {number} _dt
 */
export function syncFloaters(_dt) { /* 스프라이트 자동 빌보드 — 별도 정렬 불필요 */ }

// ═══════════════════════ 정리·유틸 ═══════════════════════
function resetAll() {
  for (const s of pool) { s.active = false; s.sprite.visible = false; s.mat.opacity = 0; }
  head = 0;
}

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

let warned = false;
function guard(fn) {
  return (payload) => {
    try { fn(payload || {}); } catch (e) {
      if (!warned) { warned = true; console.warn('[fx/floaters] 강등:', e); }
    }
  };
}
