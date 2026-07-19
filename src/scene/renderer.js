/**
 * @module scene/renderer (engine-dev) ── 3D 신규
 * WebGLRenderer·scene·씬 그래프 그룹·리사이즈·그림자. 계약 §5.4·§5.5.
 *
 * - WebGLRenderer({ antialias:true }), setPixelRatio(min(devicePixelRatio,2)), outputColorSpace=SRGBColorSpace.
 * - 그림자: PCFSoftShadowMap (DirectionalLight 1개만 캐스트 — lights 소관).
 * - 씬 그래프 그룹(계약 §5.4)을 부트스트랩에서 생성해 각 뷰 init에 주입:
 *     terrain(mapview) / entities(entityview) / fx(fx-dev) / ghost(ui/placement).
 * - 배경색 + Fog로 깊이감. #stage에 맞춘 반응형(고정 캔버스 크기 없음).
 */

import * as THREE from 'three';

/** 하늘색 배경 — Fog 색과 동일(원경이 배경으로 자연스럽게 녹음). */
const BG_COLOR = 0x9fc3e8;

/** @type {THREE.WebGLRenderer|null} */
let renderer = null;
/** @type {THREE.Scene|null} */
let scene = null;
/** @type {{terrain:THREE.Group, entities:THREE.Group, fx:THREE.Group, ghost:THREE.Group}|null} */
let groups = null;

/**
 * 렌더러·씬·그룹 초기화.
 * @param {HTMLCanvasElement} canvas - #game-canvas
 * @returns {{ scene: THREE.Scene, groups: {terrain:THREE.Group, entities:THREE.Group, fx:THREE.Group, ghost:THREE.Group} }}
 */
export function initRenderer(canvas) {
  if (!canvas) throw new Error('[renderer] initRenderer: canvas 필요');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // 디렉터 어드바이저리 — 모바일 과열/필레이트 폭발 방지. DPR 상한 2.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_COLOR);
  scene.fog = new THREE.Fog(BG_COLOR, 24, 48);

  groups = {
    terrain: new THREE.Group(),
    entities: new THREE.Group(),
    fx: new THREE.Group(),
    ghost: new THREE.Group(),
  };
  groups.terrain.name = 'terrain';
  groups.entities.name = 'entities';
  groups.fx.name = 'fx';
  groups.ghost.name = 'ghost';
  scene.add(groups.terrain, groups.entities, groups.fx, groups.ghost);

  resize();
  return { scene, groups };
}

/** 씬 그래프 그룹 참조(각 뷰 init 주입용). @returns {{terrain:THREE.Group, entities:THREE.Group, fx:THREE.Group, ghost:THREE.Group}} */
export function getGroups() {
  return groups;
}

/** 씬 루트 참조(engine-dev 부트스트랩·조명 부착용). @returns {THREE.Scene|null} */
export function getScene() {
  return scene;
}

/**
 * 한 프레임 렌더. main의 render 콜백이 view.sync() 후 호출.
 * @param {THREE.Camera} camera
 */
export function render(camera) {
  if (renderer && scene && camera) renderer.render(scene, camera);
}

/**
 * 뷰포트 리사이즈 대응(카메라 aspect 갱신은 camera 소관 — main이 반환 aspect로 호출).
 * 캔버스를 #stage 컨테이너 크기에 맞춘다.
 * @returns {number} 새 aspect(width/height). 크기 0이면 이전 값 유지 후 0 반환.
 */
export function resize() {
  if (!renderer) return 0;
  const canvas = renderer.domElement;
  const host = canvas.parentElement || document.documentElement;
  const w = host.clientWidth || window.innerWidth;
  const h = host.clientHeight || window.innerHeight;
  if (!w || !h) return 0;
  renderer.setSize(w, h, true);
  return w / h;
}

/** @returns {{drawCalls:number, triangles:number}} renderer.info.render — window.GAME.renderInfo(AC-42) */
export function getRenderInfo() {
  if (!renderer) return { drawCalls: 0, triangles: 0 };
  const r = renderer.info.render;
  return { drawCalls: r.calls, triangles: r.triangles };
}
