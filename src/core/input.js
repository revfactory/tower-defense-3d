/**
 * @module core/input (engine-dev) ── 3D 신규 (원본 core/input.js 전면 재작성 — 레이캐스트 픽킹)
 * Pointer Events → 지면(y=0) 레이캐스트 → 그리드 좌표 → input:* 발행. 계약 §6.8.
 *
 * - **Pointer Events만** 사용(pointerdown/move/up/cancel — mouse/touch 이중 리스너 금지).
 * - 카메라 Ray(scene/camera.getRayFromPointer)로 무한 지면 평면(y=0) 교차 → 월드 {x,z}.
 *   worldToGrid(map/grid)로 col/row 파생. 지면은 항상 교차(하향 카메라) — 픽킹 미스 없음.
 * - 탭 판정: pointerup 시 누적 이동 < 8 CSS px → input:click.
 * - DPR·리사이즈는 renderer 소관. 입력은 CSS 표시 좌표 → NDC → Ray.
 *
 * 발행: input:click {x, z, col, row, button, pointerType}
 *      input:move  {x, z, col, row, pointerType}
 *      input:cancel {} (우클릭/ESC/pointercancel)
 *
 * 참고: 이 파일은 three를 import하지만 core/(뷰 지원 계층)이라 로직·뷰 분리 게이트(§10.4-4) 대상이 아니다.
 */

import * as THREE from 'three';
import { emit } from './events.js';
import { worldToGrid } from '../map/grid.js';

/** 무한 지면 평면 y=0 (법선 +Y). 하향 카메라 Ray는 항상 이 평면과 교차. */
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();

/** 탭 판정 임계 — 누적 이동 < 8 CSS px = 탭(계약 §6.8). */
const TAP_MAX_TRAVEL = 8;

let bound = false;
/** @type {{id:number, travel:number, cx:number, cy:number}|null} 진행 중 탭 후보. */
let tap = null;
/** contextmenu에는 pointerType이 없어 직전 pointerdown 타입으로 판별. */
let lastPointerType = 'mouse';

/**
 * 입력 초기화. main이 캔버스·카메라를 주입.
 * @param {HTMLCanvasElement} canvas
 * @param {import('../scene/camera.js')} camera - getRayFromPointer 제공자(모듈 네임스페이스)
 */
export function initInput(canvas, camera) {
  if (!canvas || typeof canvas.addEventListener !== 'function') {
    throw new Error('[input] initInput: 유효한 캔버스가 아님');
  }
  if (!camera || typeof camera.getRayFromPointer !== 'function') {
    throw new Error('[input] initInput: camera.getRayFromPointer 제공자가 필요');
  }
  if (bound) {
    console.warn('[input] initInput 중복 호출 — 무시');
    return;
  }
  bound = true;

  /**
   * 포인터 이벤트 → 지면 월드 {x,z}. 캔버스 밖·평면 미교차 시 null.
   * @param {PointerEvent} e @returns {{x:number, z:number}|null}
   */
  const toGround = (e) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const ray = camera.getRayFromPointer({ x: ndcX, y: ndcY });
    if (!ray) return null;
    const p = ray.intersectPlane(GROUND, _hit);
    if (!p) return null;
    return { x: p.x, z: p.z };
  };

  /** 월드 {x,z} → 그리드 셀. worldToGrid 우선, 비정상 반환 시 floor 폴백. */
  const cellOf = (pt) => {
    const c = worldToGrid(pt);
    if (c && Number.isFinite(c.col) && Number.isFinite(c.row)) return c;
    return { col: Math.floor(pt.x), row: Math.floor(pt.z) };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.isPrimary === false) return; // 멀티터치 보조 포인터 무시
    lastPointerType = e.pointerType || 'mouse';
    if (e.button !== 0) return; // 우클릭 취소는 contextmenu 경로
    if (!toGround(e)) { tap = null; return; }
    tap = { id: e.pointerId, travel: 0, cx: e.clientX, cy: e.clientY };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.isPrimary === false) return;
    if (tap && e.pointerId === tap.id) {
      tap.travel += Math.hypot(e.clientX - tap.cx, e.clientY - tap.cy);
      tap.cx = e.clientX;
      tap.cy = e.clientY;
    }
    const pt = toGround(e);
    if (!pt) return;
    const cell = cellOf(pt);
    emit('input:move', {
      x: pt.x, z: pt.z, col: cell.col, row: cell.row,
      pointerType: e.pointerType || 'mouse',
    });
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.isPrimary === false || e.button !== 0) return;
    const t = tap;
    tap = null;
    if (!t || e.pointerId !== t.id) return;
    const travel = t.travel + Math.hypot(e.clientX - t.cx, e.clientY - t.cy);
    if (travel >= TAP_MAX_TRAVEL) return; // 드래그 — 탭 아님
    const pt = toGround(e);
    if (!pt) return;
    const cell = cellOf(pt);
    emit('input:click', {
      x: pt.x, z: pt.z, col: cell.col, row: cell.row, button: 0,
      pointerType: e.pointerType || 'mouse',
    });
  });

  canvas.addEventListener('pointercancel', () => {
    tap = null; // 스크롤/제스처 인계 — 탭 후보 폐기
    emit('input:cancel', {});
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault(); // 메뉴 억제는 포인터 종류 무관
    // 터치 롱프레스 contextmenu는 우클릭이 아니다 — cancel 미발행(§6.8 시맨틱 유지).
    if (lastPointerType === 'touch') return;
    emit('input:cancel', {});
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') emit('input:cancel', {});
  });
}
