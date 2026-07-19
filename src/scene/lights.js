/**
 * @module scene/lights (engine-dev) ── 3D 신규
 * 조명 + 스테이지 색조(tint). 계약 §5.3. GDD §8.
 *
 * - HemisphereLight(하늘/바닥 앰비언트) + DirectionalLight(태양, **유일 그림자 캐스터**,
 *   PCFSoftShadowMap, 맵 전체 덮는 shadow camera). 추가 광원은 성능 계측 후에만.
 * - 스테이지 tint(levels.js {color, alpha}|null) → 조명 색조/강도로 시간대 표현
 *   (대낮→오후→흐림→저녁→밤). 지형 기하 불변 — 조명·틴트만 변화(3D 리뉴얼 이점).
 */

import * as THREE from 'three';

/** 기본(대낮 원색) 조명 파라미터 — applyTint(null)로 복귀하는 기준값. */
const BASE = {
  hemiSky: 0xbfdcff,
  hemiGround: 0x6a5a44,
  hemiIntensity: 0.9,
  dirColor: 0xfff2d8,
  dirIntensity: 1.15,
};

/** 맵 중심(camera.js TARGET과 일치) — 그림자 카메라가 15×10을 덮도록 조준. */
const MAP_CENTER = new THREE.Vector3(7.5, 0, 5);

/** @type {THREE.HemisphereLight|null} */
let hemi = null;
/** @type {THREE.DirectionalLight|null} */
let dir = null;

/**
 * 조명 초기화(씬에 추가).
 * @param {THREE.Scene} scene
 */
export function initLights(scene) {
  if (!scene) throw new Error('[lights] initLights: scene 필요');

  hemi = new THREE.HemisphereLight(BASE.hemiSky, BASE.hemiGround, BASE.hemiIntensity);
  hemi.position.set(0, 20, 0);

  dir = new THREE.DirectionalLight(BASE.dirColor, BASE.dirIntensity);
  // 맵 중심 기준 남동상방에서 비춤 — 쿼터뷰에서 실루엣·그림자 방향이 읽히도록.
  dir.position.set(MAP_CENTER.x + 8, 22, MAP_CENTER.z + 12);
  dir.target.position.copy(MAP_CENTER);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);

  // 그림자 카메라(ortho)를 15×10 맵 전체 + 타워 높이 여유로 확장.
  const sc = dir.shadow.camera;
  sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14;
  sc.near = 1; sc.far = 70;
  sc.updateProjectionMatrix();
  dir.shadow.bias = -0.0004; // shadow acne 완화

  scene.add(hemi, dir, dir.target);
}

/**
 * 스테이지 색조 적용. main/mapview가 stage:started에서 호출. 순수 시각(밸런스 무관).
 * tint.alpha가 클수록 색조를 강하게 섞고 전체를 어둑하게(흐림→저녁→밤) 만든다.
 * @param {{color:string, alpha:number}|null} tint - null=기본(대낮 원색)
 */
export function applyTint(tint) {
  if (!hemi || !dir) return;
  if (!tint) {
    hemi.color.setHex(BASE.hemiSky);
    hemi.groundColor.setHex(BASE.hemiGround);
    hemi.intensity = BASE.hemiIntensity;
    dir.color.setHex(BASE.dirColor);
    dir.intensity = BASE.dirIntensity;
    return;
  }
  const c = new THREE.Color(tint.color || '#ffffff');
  const a = THREE.MathUtils.clamp(Number(tint.alpha) || 0, 0, 1);
  hemi.color.setHex(BASE.hemiSky).lerp(c, a * 0.6);
  dir.color.setHex(BASE.dirColor).lerp(c, a * 0.6);
  const dim = 1 - a * 0.35;
  hemi.intensity = BASE.hemiIntensity * dim;
  dir.intensity = BASE.dirIntensity * dim;
}
