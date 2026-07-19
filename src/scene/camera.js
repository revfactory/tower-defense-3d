/**
 * @module scene/camera (engine-dev) ── 3D 신규
 * 고정 쿼터뷰 PerspectiveCamera. 계약 §5.2 v1.2 — 방위각 90° 스냅 좌/우 회전 허용, 자유 궤도·팬 금지.
 *
 * - fov 45, up (0,1,0), 타깃 = 맵 중심 (7.5, 0, 5), 앙각 ≈55°.
 *   기준 위치 (7.5, 14, 15) → 타깃 바라봄(앙각 ≈54.5°). 5스테이지 전부 15×10라 한 카메라 커버.
 * - 줌: 뷰축 방향 도리 ±15%만(휠/핀치). 회전은 rotate(dir) 90° 스냅 + update(dt) 트윈(~0.3s).
 * - 카메라 포즈 기록은 update(dt)로 일원화(§5.2.a 단일 기록자) — 절대 대입 금지, 가산 델타만
 *   (fx applyShake의 sub(last)/add(offset)와 순서 무관 합성 — §5.2.b).
 * - 리사이즈 시 aspect 갱신. 픽킹용 Ray 제공(core/input이 사용 — 라이브 카메라라 회전 자동 정합).
 */

import * as THREE from 'three';

/** 맵 중심(15×10 필드) — 카메라·조명·픽킹의 공통 기준점. */
const TARGET = new THREE.Vector3(7.5, 0, 5);
/** 계약 §5.2 기준 위치 → 타깃까지의 오프셋(뷰축). 줌은 이 벡터를 스칼라 배, 회전은 Y축 Ry 회전. */
const OFFSET = new THREE.Vector3(7.5, 14, 15).sub(TARGET); // = (0, 14, 10)

const ZOOM_MIN = 0.85; // 뷰축 도리 ±15%
const ZOOM_MAX = 1.15;
const ZOOM_STEP = 0.1;
/** 회전 트윈 감쇠 계수 — 스텝당 ~0.3s에 시각적 정착(지수 ease-out). */
const ROT_EASE = 12;
/** 목표와의 잔차가 이보다 작으면 스냅 — 미세 진동 방지. */
const ROT_SNAP_EPS = 0.0005;

/** @type {THREE.PerspectiveCamera|null} */
let camera = null;
let zoomF = 1;
let azimuthStep = 0;  // 목표 방위(90° 스텝 누적 정수 — 연타는 누적, 락아웃 없음)
let azimuthRad = 0;   // 현재 방위(트윈 중간값)

const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _prevBase = new THREE.Vector3(); // 직전 프레임 베이스 포즈(가산 델타 기준)
const _newBase = new THREE.Vector3();

/** 현재 zoomF·azimuthRad 기준 베이스 포즈 계산 → out. */
function computeBase(out) {
  out.copy(OFFSET).multiplyScalar(zoomF);
  out.applyAxisAngle(THREE.Object3D.DEFAULT_UP, azimuthRad);
  return out.add(TARGET);
}

/**
 * 좌/우 90° 스냅 회전 목표 누적. 연타 락아웃/드롭 없음 — 목표만 옮기고 트윈은 update가 수행.
 * @param {number} dir - -1(좌) | 1(우)
 */
export function rotate(dir) {
  if (dir !== -1 && dir !== 1) return;
  azimuthStep += dir;
}

/**
 * 매 프레임 회전 트윈 + 베이스 포즈 기록(단일 기록자). frameRender 최선두에서 호출.
 * 절대 대입 금지 — 가산 델타(pos.sub(prevBase).add(newBase))로 fx 셰이크와 합성한다.
 * @param {number} dt - 실시간 초(realDt — 일시정지와 무관한 시각 전용)
 */
export function update(dt) {
  if (!camera) return; // uninit no-op
  const target = azimuthStep * (Math.PI / 2);
  const diff = target - azimuthRad;
  if (Math.abs(diff) < ROT_SNAP_EPS) {
    azimuthRad = target;
  } else {
    azimuthRad = target - diff * Math.exp(-ROT_EASE * Math.max(dt, 0));
  }
  computeBase(_newBase);
  camera.position.sub(_prevBase).add(_newBase);
  _prevBase.copy(_newBase);
  camera.lookAt(TARGET);
  camera.updateMatrixWorld(); // 픽킹 Ray·빌보드가 당프레임 최신 행렬을 쓰도록
}

/**
 * 카메라 초기화.
 * @param {number} aspect - 초기 종횡비
 * @returns {THREE.PerspectiveCamera}
 */
export function initCamera(aspect) {
  camera = new THREE.PerspectiveCamera(45, aspect || 16 / 9, 0.1, 100);
  camera.up.set(0, 1, 0);
  zoomF = 1; azimuthStep = 0; azimuthRad = 0;
  computeBase(_prevBase);
  camera.position.copy(_prevBase);
  camera.lookAt(TARGET);
  camera.updateMatrixWorld();
  return camera;
}

/** @returns {THREE.PerspectiveCamera} */
export function getCamera() {
  return camera;
}

/**
 * 줌(뷰축 도리 ±15% 클램프). 휠/핀치 델타를 ui/input이 전달.
 * zoomF만 갱신 — 포즈 기록은 update(dt)로 일원화(§5.2.a, 셰이크 클로버 방지).
 * @param {number} delta - 양수=줌인 방향(타깃에 가까워짐)
 */
export function zoom(delta) {
  if (!camera || !Number.isFinite(delta)) return;
  zoomF = THREE.MathUtils.clamp(zoomF - delta * ZOOM_STEP, ZOOM_MIN, ZOOM_MAX);
}

/**
 * 리사이즈 — aspect 갱신 + updateProjectionMatrix.
 * @param {number} aspect
 */
export function resizeCamera(aspect) {
  if (!camera || !aspect || !Number.isFinite(aspect)) return;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

/**
 * 포인터 NDC → 지면(y=0) 픽킹용 Ray. core/input이 월드 {x,z} 교차에 사용.
 * @param {{x:number, y:number}} ndc - -1~1 정규화 장치 좌표
 * @returns {THREE.Ray|null} 복제된 Ray(호출자가 자유 변형). 카메라 미초기화 시 null.
 */
export function getRayFromPointer(ndc) {
  if (!camera || !ndc) return null;
  raycaster.setFromCamera(_ndc.set(ndc.x, ndc.y), camera);
  return raycaster.ray.clone();
}
