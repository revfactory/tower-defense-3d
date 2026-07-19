/**
 * @module core/assets (engine-dev) ── 3D 신규 (원본 core/assets.js 전면 재작성)
 * GLB 로더 + 프리미티브 폴백 + 클립 강등. 계약 §4.7. **three 사용 계층(core지만 뷰 지원)**.
 *
 * getModel(key)는 **항상 씬에 넣을 수 있는 것**을 반환한다:
 *   1. GLB 성공 → { scene(복제용 템플릿 Object3D), clips: {name: THREE.AnimationClip} }
 *   2. 로드 실패/부재 → 카테고리 프리미티브(§manifest 폴백 표) + clips:{} + 콘솔 경고(요약 1회)
 *   3. 요청 클립(매니페스트 clips[]) 부재 → 해당 클립 없이 반환(뷰가 절차 트윈 강등)
 * 인스턴스 복제는 SkeletonUtils.clone()(three/addons) — 뷰가 수행. 여기선 템플릿·클립만 보관.
 *
 * 폴백 접두사(§manifest 폴백 표): tower_*=파란 박스 스택(레벨↑높이↑) / enemy_*=빨간 캡슐(크기 위계) /
 *   proj_*=노란 구 / deco_*·goal_*·cave_*=회색 박스(크리스탈=청록 발광).
 *   (타일 9키는 D2 판정으로 매니페스트 프루닝 — mapview 직접 처리, 폴백 분기 없음.)
 * 모든 폴백은 **바닥 중심 피벗**(지면 y=0 접촉) — GLB 규격과 동일(계약 §4.1·§4.2).
 *
 * 이유: 에셋 제작(asset-modeler)과 코드가 병렬 — 코드가 에셋 도착을 기다리면 안 된다(AC-41).
 * 참고: 이 파일은 three를 import하지만 core/(뷰 지원 계층)이라 로직·뷰 분리 게이트(§10.4-4) 대상이 아니다.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** @typedef {{ scene: THREE.Object3D, clips: Record<string, THREE.AnimationClip> }} ModelHandle */

/** @type {Map<string, ModelHandle>} key → 복제용 템플릿 + 클립. getModel은 여기서만 반환. */
const modelStore = new Map();
/** @type {Map<string, string>} 아이콘 키 → 검증된 URL(로드 성공분만). getIcon 소스. */
const iconStore = new Map();
/** 폴백/실패 경고를 스팸하지 않기 위한 1회 플래그 집합. */
const warnedKeys = new Set();

const loader = new GLTFLoader();

// ── 공유 지오메트리·머티리얼 캐시 (성능 예산 §: 키별 1회 생성 후 공유) ──────────────
/** @type {Map<string, THREE.BufferGeometry>} */
const geoCache = new Map();
/** @type {Map<string, THREE.Material>} */
const matCache = new Map();

/** @param {string} id @param {() => THREE.BufferGeometry} make */
function geo(id, make) {
  let g = geoCache.get(id);
  if (!g) { g = make(); geoCache.set(id, g); }
  return g;
}

/** @param {number} color @param {{emissive?:number, rough?:number}} [opts] */
function mat(color, opts = {}) {
  const id = `${color}|${opts.emissive ?? ''}|${opts.rough ?? ''}`;
  let m = matCache.get(id);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.85,
      metalness: 0.0,
      flatShading: true,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissive ? 0.6 : 0,
    });
    matCache.set(id, m);
  }
  return m;
}

// ── 카테고리 판별 + 폴백 파라미터 ────────────────────────────────────────────────
/** 타워 레벨별 높이(계약 §4.1). */
const TOWER_H = { 1: 1.2, 2: 1.6, 3: 2.0 };
/** 적 키별 높이(계약 §4.2) — 크기 위계 한눈에. */
const ENEMY_H = {
  enemy_goblin: 0.5, enemy_orc: 0.8, enemy_steel_brute: 1.0,
  enemy_wasp_runner: 0.6, enemy_stone_golem: 1.6,
};

/**
 * 키 접두사로 카테고리 프리미티브 템플릿을 만든다. 항상 바닥 중심 피벗(y=0 접촉).
 * @param {string} key
 * @returns {THREE.Object3D}
 */
function buildFallback(key) {
  const group = new THREE.Group();
  group.name = `fallback:${key}`;
  group.userData.fallback = true;

  if (key.startsWith('tower_')) {
    const lv = /_lv(\d)/.exec(key);
    const h = TOWER_H[lv ? Number(lv[1]) : 1] || 1.2;
    const m = mat(0x4a80d0);
    const base = new THREE.Mesh(geo(`box|0.62|${h * 0.6}`, () => new THREE.BoxGeometry(0.62, h * 0.6, 0.62)), m);
    base.position.y = h * 0.3;
    const cap = new THREE.Mesh(geo(`box|0.42|${h * 0.4}`, () => new THREE.BoxGeometry(0.42, h * 0.4, 0.42)), m);
    cap.position.y = h * 0.8;
    for (const mesh of [base, cap]) { mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); }
    return group;
  }

  if (key.startsWith('enemy_')) {
    const h = ENEMY_H[key] || 0.7;
    const r = Math.min(0.22, h * 0.32);
    const len = Math.max(0.01, h - 2 * r);
    const emissive = key === 'enemy_stone_golem' ? 0x662200 : (key === 'enemy_steel_brute' ? 0x550000 : 0);
    const capsule = new THREE.Mesh(
      geo(`cap|${r}|${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10)),
      mat(0xd04a4a, { emissive })
    );
    capsule.position.y = h / 2;
    capsule.castShadow = true;
    group.add(capsule);
    return group;
  }

  if (key.startsWith('proj_')) {
    const ball = new THREE.Mesh(geo('sph|0.12', () => new THREE.SphereGeometry(0.12, 10, 8)), mat(0xf0d040));
    ball.castShadow = true;
    group.add(ball); // 발사 높이는 뷰가 y 오프셋으로 부여(로직은 y 없음)
    return group;
  }

  if (key.startsWith('deco_') || key.startsWith('goal_') || key.startsWith('cave_')) {
    return buildProp(key, group);
  }

  // 미분류 — 회색 박스(안전 폴백)
  const box = new THREE.Mesh(geo('box|0.6|0.6', () => new THREE.BoxGeometry(0.6, 0.6, 0.6)), mat(0x9a9a9a));
  box.position.y = 0.3; box.castShadow = true; box.receiveShadow = true;
  group.add(box);
  return group;
}

/** 장식·오브젝트 폴백(deco_/goal_/cave_) — 바닥 중심 회색 박스(크리스탈은 청록 발광).
 *  (타일 9키는 D2 판정으로 매니페스트에서 프루닝 — mapview가 getModel 경유 없이 직접 처리하므로 폴백 불요.) */
function buildProp(key, group) {
  const isCrystal = key === 'goal_crystal' || key === 'deco_crystal_shard';
  const box = new THREE.Mesh(
    geo('box|0.4|0.5', () => new THREE.BoxGeometry(0.4, 0.5, 0.4)),
    isCrystal ? mat(0x6ad0e0, { emissive: 0x1a6070 }) : mat(0x9a9a9a)
  );
  box.position.y = 0.25; box.castShadow = true; box.receiveShadow = true;
  group.add(box);
  return group;
}

/** GLB 로드 성공 시 castShadow/receiveShadow를 메쉬에 부여(폴백과 동일 렌더 규약). */
function markShadows(root) {
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

/**
 * 매니페스트(MODELS) 전체를 로드. 실패는 폴백으로 흡수하고 실패 키 목록을 반환.
 * 실패해도 reject하지 않는다 — 실패 항목은 폴백으로 진행하고 목록만 반환(asset-modeler 전달용).
 * @param {Record<string, {url:string, clips:string[]}>} models - assets/manifest.js MODELS
 * @returns {Promise<{loaded:number, failed:string[]}>}
 */
export async function loadModels(models) {
  const entries = Object.entries(models || {});
  /** @type {string[]} */
  const failed = [];
  let loaded = 0;

  await Promise.all(entries.map(async ([key, spec]) => {
    const url = spec && spec.url;
    const wantClips = (spec && spec.clips) || [];
    if (!url) { modelStore.set(key, { scene: buildFallback(key), clips: {} }); failed.push(key); return; }
    try {
      const gltf = await loader.loadAsync(url);
      const template = gltf.scene || gltf.scenes?.[0];
      if (!template) throw new Error('GLB에 scene 없음');
      markShadows(template);
      /** @type {Record<string, THREE.AnimationClip>} */
      const clips = {};
      const anims = gltf.animations || [];
      for (const name of wantClips) {
        const clip = anims.find((c) => c.name === name);
        if (clip) clips[name] = clip; // 부재 클립은 조용히 생략(뷰가 절차 트윈 강등 — §4.7-3)
      }
      modelStore.set(key, { scene: template, clips });
      loaded++;
    } catch {
      modelStore.set(key, { scene: buildFallback(key), clips: {} });
      failed.push(key);
    }
  }));

  if (failed.length > 0) {
    // 요약 경고 1회(키당 스팸 금지 — §4.7-2). 목록은 asset-modeler에게 전달된다.
    console.warn(`[assets] GLB ${failed.length}/${entries.length}건 로드 실패 — 프리미티브 폴백 진행(AC-41): ${failed.join(', ')}`);
  }
  return { loaded, failed };
}

/**
 * 키의 모델 템플릿·클립을 반환(항상 유효 — 폴백 보장). 미로드 키는 즉석 폴백을 만들어 캐시한다.
 * @param {string} key - MODELS 키
 * @returns {ModelHandle}
 */
export function getModel(key) {
  let handle = modelStore.get(key);
  if (!handle) {
    if (!warnedKeys.has(key)) {
      warnedKeys.add(key);
      console.warn(`[assets] getModel('${key}'): 미로드 키 — 즉석 프리미티브 폴백`);
    }
    handle = { scene: buildFallback(key), clips: {} };
    modelStore.set(key, handle);
  }
  return handle;
}

/**
 * 이미지 1장을 프리로드(존재 검증). 성공 resolve, 실패 reject.
 * @param {string} url @returns {Promise<void>}
 */
function probeImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}

/**
 * 아이콘(ICONS) 로드. 부재 키는 저장하지 않는다(getIcon이 null 반환 → ui 텍스트 강등).
 * 실패해도 reject하지 않는다(아이콘 없이도 상점 동작 — §4.6).
 * @param {Record<string, string>} icons - assets/manifest.js ICONS
 * @returns {Promise<void>}
 */
export async function loadIcons(icons) {
  const entries = Object.entries(icons || {});
  const missing = [];
  await Promise.all(entries.map(async ([key, url]) => {
    try { await probeImage(url); iconStore.set(key, url); }
    catch { missing.push(key); }
  }));
  if (missing.length > 0) {
    console.warn(`[assets] 아이콘 ${missing.length}/${entries.length}건 부재 — ui 텍스트/색 강등(§4.6): ${missing.join(', ')}`);
  }
}

/**
 * 상점/패널 아이콘 URL 또는 null.
 * @param {string} key - ICONS 키 (tower_{type}_lv{n})
 * @returns {string|null}
 */
export function getIcon(key) {
  return iconStore.get(key) ?? null;
}
