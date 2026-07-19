/**
 * @module scene/camera (engine-dev) ── 3D 신규
 * 고정 쿼터뷰 PerspectiveCamera. 계약 §5.2. GDD D3·AC-28 — 자유 궤도·회전·팬 금지.
 *
 * - fov 45, up (0,1,0), 타깃 = 맵 중심 (7.5, 0, 5), 앙각 ≈55°.
 *   제안 시작 위치 (7.5, 14, 15) → 타깃 바라봄(앙각 ≈54.5°). 5스테이지 전부 15×10라 한 카메라 커버.
 * - 줌: 뷰축 방향 도리 ±15%만(휠/핀치). 회전·팬 없음.
 * - 리사이즈 시 aspect 갱신. 픽킹용 Ray 제공(core/input이 사용).
 */

import * as THREE from 'three';

/** 맵 중심(15×10 필드) — 카메라·조명·픽킹의 공통 기준점. */
const TARGET = new THREE.Vector3(7.5, 0, 5);
/** 계약 §5.2 제안 시작 위치 → 타깃까지의 오프셋(뷰축). 줌은 이 벡터를 스칼라 배한다. */
const OFFSET = new THREE.Vector3(7.5, 14, 15).sub(TARGET); // = (0, 14, 10)

const ZOOM_MIN = 0.85; // 뷰축 도리 ±15%
const ZOOM_MAX = 1.15;
const ZOOM_STEP = 0.1;

/** @type {THREE.PerspectiveCamera|null} */
let camera = null;
let zoomF = 1;

const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

/** 현재 zoomF로 위치를 재계산하고 타깃을 바라본다(회전/팬 없음). */
function applyPose() {
  camera.position.copy(TARGET).addScaledVector(OFFSET, zoomF);
  camera.lookAt(TARGET);
  camera.updateMatrixWorld(); // 픽킹 Ray가 최신 world 행렬을 쓰도록 즉시 갱신
}

/**
 * 카메라 초기화.
 * @param {number} aspect - 초기 종횡비
 * @returns {THREE.PerspectiveCamera}
 */
export function initCamera(aspect) {
  camera = new THREE.PerspectiveCamera(45, aspect || 16 / 9, 0.1, 100);
  camera.up.set(0, 1, 0);
  applyPose();
  return camera;
}

/** @returns {THREE.PerspectiveCamera} */
export function getCamera() {
  return camera;
}

/**
 * 줌(뷰축 도리 ±15% 클램프). 휠/핀치 델타를 ui/input이 전달.
 * @param {number} delta - 양수=줌인 방향(타깃에 가까워짐)
 */
export function zoom(delta) {
  if (!camera || !Number.isFinite(delta)) return;
  zoomF = THREE.MathUtils.clamp(zoomF - delta * ZOOM_STEP, ZOOM_MIN, ZOOM_MAX);
  applyPose();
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
