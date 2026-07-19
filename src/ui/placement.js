/**
 * @module ui/placement (ui-dev) ── 3D 신규 (원본 ui/placement.js를 레이캐스트 픽킹으로 재작성)
 * 배치 모드 — 3D 고스트 타워 + 바닥 사거리 링(씬 'ghost' 그룹). 계약 §5.4·§6.8·§9. **three 사용(ui 허용 계층).**
 *
 * - 픽킹: input:move/click {x, z, col, row, button, pointerType}(core/input 레이캐스트) 구독.
 *   고스트를 포인터 지면 타일 중심으로 이동, isBuildable 가부색(초록/빨강) + 바닥 사거리 링(초록/빨강).
 * - 확정: 마우스=1클릭 확정 / 터치·펜=1탭 프리뷰 고정 → 같은 타일 2탭째 확정(AC-46 오조작 방지).
 *   확정 시 ui:build-requested {towerType, col, row}. 건설 판정은 map/grid.isBuildable만 소비(자체 판정 금지).
 * - 취소: input:cancel(우클릭/ESC)·#btn-cancel-placement·동일 카드 재탭(shop).
 * - 선택: 비배치 상태에서 건설 타워 타일 클릭 → tower:selected + 파란 사거리 링(ghost 그룹, panel과 공유).
 *
 * 씬 소유권(§5.4): 'ghost' 그룹만 접근. 자기 그룹 밖 오브젝트 추가/제거/변형 금지.
 * 발행: ui:build-requested {towerType, col, row} / tower:selected {tower} / tower:deselected {} / ui:error {reason:'placement'}
 * 구독: input:move / input:click / input:cancel / build:rejected / tower:placed / tower:sold / tower:upgraded / game:started
 * 내부 API(shop 직접 호출 — 같은 ui 결합 허용): enterPlacementMode(type) / cancelPlacementMode().
 */

import * as THREE from 'three';
import { on, emit } from '../core/events.js';
import { getModel } from '../core/assets.js';
import { isBuildable, inBounds, gridToWorld } from '../map/grid.js';
import { towers } from '../systems/combat.js';
import { TOWERS } from '../data/towers.js';

/** 불가 확정/build:rejected 후 빨강 유지 시간(ms) — 이후 자동 재평가. */
const REJECT_FLASH_MS = 350;
/** 사거리 링 분할 수(디스크·라인루프 공통). */
const RING_SEG = 72;

// ── 주입·DOM ─────────────────────────────────────────────────────────────────────
/** @type {THREE.Group|null} engine-dev가 부트스트랩에서 주입하는 'ghost' 그룹. */
let ghostGroup = null;
let stageEl = null;
let btnCancelEl = null; // #btn-cancel-placement — 배치 모드 중에만 노출(§9)

// ── 배치 상태 ────────────────────────────────────────────────────────────────────
let placing = null;       // 배치 모드의 타워 타입 (null = 비활성)
let previewCell = null;   // 현재 프리뷰 셀 {col,row} (마우스 hover 또는 터치 고정)
let touchPreview = null;  // 터치/펜 1탭으로 고정된 셀 {col,row} (2탭 확정 판정용)
let selected = null;      // 선택된 설치 타워 (파란 사거리 링용)
let rejectUntil = 0;      // 이 시각(performance.now ms)까지 빨강 유지
let rejectTimer = 0;      // 빨강 자동 해제 타이머 핸들

// ── 씬 리소스(ghost 그룹 하위 — init에서 1회 구성) ───────────────────────────────
/** @type {THREE.Group|null} */ let previewRoot = null;   // 고스트+프리뷰 링(타일 중심으로 이동)
/** @type {THREE.Group|null} */ let selectedRoot = null;  // 선택 타워 사거리 링
/** @type {THREE.Group|null} */ let ghostHolder = null;   // 고스트 메쉬 컨테이너
/** @type {THREE.Object3D|null} */ let ghostObj = null;   // 현재 고스트 클론
/** @type {THREE.Mesh[]} */ let ghostMeshes = [];         // 고스트 메쉬(색 스왑 대상)
let ghostType = null;
let previewRing = null;   // {group, fill, edge}
let selectedRing = null;  // {group, fill, edge}

/** 공유 지오메트리(바닥 원판·원 라인). */
let discGeo = null;
let loopGeo = null;
/** 공유 머티리얼(가/부/선택 × 고스트/필/엣지). */
let MAT = null;

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

/** 탭 상태 머신을 타는 포인터인가(§6.8 — 'touch'|'pen'). 미지정은 마우스로 간주. */
function isTapPointer(pointerType) {
  return pointerType === 'touch' || pointerType === 'pen';
}

function rangeOf(type, level) {
  return num(TOWERS[type]?.levels?.[num(level, 1) - 1]?.range, 0);
}

function setCancelButtonVisible(visible) {
  btnCancelEl?.classList.toggle('hidden', !visible);
}

// ── 씬 리소스 구성 ────────────────────────────────────────────────────────────────

function makeMaterials() {
  return {
    // 고스트 본체 — 반투명 홀로그램(가=초록 / 부=빨강). 그림자 미캐스트.
    goodGhost: new THREE.MeshStandardMaterial({
      color: 0x58d68d, emissive: 0x2e9e63, emissiveIntensity: 0.35,
      transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.6, metalness: 0,
    }),
    badGhost: new THREE.MeshStandardMaterial({
      color: 0xf05454, emissive: 0xa01818, emissiveIntensity: 0.35,
      transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.6, metalness: 0,
    }),
    // 바닥 사거리 원판(필) — 낮은 불투명도.
    goodFill: new THREE.MeshBasicMaterial({ color: 0x58d68d, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    badFill: new THREE.MeshBasicMaterial({ color: 0xf05454, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
    selFill: new THREE.MeshBasicMaterial({ color: 0x69c0ff, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false }),
    // 사거리 테두리(라인루프).
    goodEdge: new THREE.LineBasicMaterial({ color: 0x58d68d, transparent: true, opacity: 0.95 }),
    badEdge: new THREE.LineBasicMaterial({ color: 0xf05454, transparent: true, opacity: 0.95 }),
    selEdge: new THREE.LineBasicMaterial({ color: 0x69c0ff, transparent: true, opacity: 0.9 }),
  };
}

/** 단위 반지름 원판(XZ 평면, +Y 향). scale.x/z로 사거리에 맞춘다. */
function makeDiscGeo() {
  const g = new THREE.CircleGeometry(1, RING_SEG);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 단위 반지름 원 라인(XZ 평면) — LineLoop이 마지막↔첫 점을 잇는다. */
function makeLoopGeo() {
  const pts = [];
  for (let i = 0; i < RING_SEG; i++) {
    const a = (i / RING_SEG) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

/** 사거리 링 1세트(필 원판 + 테두리 라인). 그룹 scale로 반지름 조절. */
function buildRingVisual() {
  const group = new THREE.Group();
  const fill = new THREE.Mesh(discGeo, MAT.goodFill);
  fill.position.y = 0.02;
  fill.renderOrder = 2;
  const edge = new THREE.LineLoop(loopGeo, MAT.goodEdge);
  edge.position.y = 0.03;
  edge.renderOrder = 3;
  group.add(fill, edge);
  return { group, fill, edge };
}

function setRingRadius(ring, r) {
  if (!ring) return;
  if (!(r > 0)) { ring.group.visible = false; return; }
  ring.group.visible = true;
  ring.group.scale.set(r, 1, r);
}

function setRingColor(ring, fillMat, edgeMat) {
  if (!ring) return;
  ring.fill.material = fillMat;
  ring.edge.material = edgeMat;
}

/** 'ghost' 그룹 하위에 프리뷰·선택 링 컨테이너를 1회 구성. ghostGroup 주입 시에만. */
function buildVisuals() {
  MAT = makeMaterials();
  discGeo = makeDiscGeo();
  loopGeo = makeLoopGeo();

  previewRoot = new THREE.Group();
  previewRoot.name = 'placement-preview';
  previewRoot.visible = false;
  ghostHolder = new THREE.Group();
  previewRing = buildRingVisual();
  previewRoot.add(ghostHolder, previewRing.group);

  selectedRoot = new THREE.Group();
  selectedRoot.name = 'placement-selected';
  selectedRoot.visible = false;
  selectedRing = buildRingVisual();
  selectedRoot.add(selectedRing.group);

  ghostGroup.add(previewRoot, selectedRoot);
}

// ── 고스트 메쉬 ──────────────────────────────────────────────────────────────────

function clearGhostMesh() {
  if (ghostObj && ghostHolder) ghostHolder.remove(ghostObj);
  ghostObj = null;
  ghostMeshes = [];
  ghostType = null;
}

/**
 * 배치 타워의 Lv1 모델을 복제해 반투명 고스트로 만든다(재질은 공유 고스트 머티리얼로 교체 —
 * 원본 템플릿 재질은 건드리지 않는다). 클립·믹서 없음(정적 프리뷰).
 * @param {'arrow'|'cannon'|'frost'|'arcane'} type
 */
function buildGhostFor(type) {
  clearGhostMesh();
  if (!ghostHolder) return;
  const key = TOWERS[type]?.assetKeys?.[0] ?? `tower_${type}_lv1`;
  let template = null;
  try { template = getModel(key).scene; } catch (_) { template = null; }
  if (!template) return;

  const obj = template.clone(true); // 비스키닝(트랜스폼 키프레임) — clone(true) 안전
  ghostMeshes = [];
  obj.traverse((o) => {
    if (o.isMesh) {
      o.material = MAT.badGhost; // 초기색; updatePreview가 가부로 즉시 갱신
      o.castShadow = false;
      o.receiveShadow = false;
      ghostMeshes.push(o);
    }
  });
  ghostObj = obj;
  ghostType = type;
  ghostHolder.add(obj);
}

function setGhostValidity(good) {
  const gm = good ? MAT.goodGhost : MAT.badGhost;
  for (const m of ghostMeshes) m.material = gm;
  setRingColor(previewRing, good ? MAT.goodFill : MAT.badFill, good ? MAT.goodEdge : MAT.badEdge);
}

// ── 프리뷰/선택 갱신 ──────────────────────────────────────────────────────────────

/** 프리뷰(고스트+링)를 previewCell로 이동·색칠·표시. 상태 변경 없음(시각만). */
function updatePreview() {
  if (!ghostGroup || !previewRoot) return;
  if (!placing || !previewCell || !inBounds(previewCell)) {
    previewRoot.visible = false;
    return;
  }
  const { x, z } = gridToWorld(previewCell);
  previewRoot.position.set(x, 0, z);
  setRingRadius(previewRing, rangeOf(placing, 1));
  const good = !!isBuildable(previewCell) && performance.now() >= rejectUntil;
  setGhostValidity(good);
  previewRoot.visible = true;
}

function showSelectedRing(tower) {
  if (!ghostGroup || !selectedRoot || !tower) return;
  const c = gridToWorld({ col: tower.col, row: tower.row });
  selectedRoot.position.set(num(tower.x, c.x), 0, num(tower.z, c.z));
  setRingRadius(selectedRing, rangeOf(tower.type, tower.level));
  setRingColor(selectedRing, MAT.selFill, MAT.selEdge);
  selectedRoot.visible = true;
}

function hideSelectedRing() {
  if (selectedRoot) selectedRoot.visible = false;
}

function clearSelection() {
  if (!selected) return;
  selected = null;
  hideSelectedRing();
  emit('tower:deselected', {});
}

/** 빨강 유지가 끝나면 프리뷰 색을 재평가(여전히 배치 중일 때만). */
function scheduleRejectRefresh() {
  clearTimeout(rejectTimer);
  rejectTimer = setTimeout(() => { if (placing) updatePreview(); }, REJECT_FLASH_MS + 20);
}

// ── 초기화 ───────────────────────────────────────────────────────────────────────

/**
 * 배치 뷰 초기화. main이 'ghost' 그룹을 주입(§5.4). 그룹 미주입 시 시각은 비활성이되
 * 배치/선택 이벤트는 정상 발행(로직 무크래시).
 * @param {THREE.Group} [ghostGroupArg]
 */
export function initPlacement(ghostGroupArg) {
  stageEl = document.getElementById('stage');
  btnCancelEl = document.getElementById('btn-cancel-placement');
  ghostGroup = ghostGroupArg || null;
  if (ghostGroup) buildVisuals();
  else console.warn('[placement] ghost 그룹 미주입 — 고스트/사거리 링 비활성(배치 이벤트는 정상 발행)');

  // 마우스: hover로 프리뷰 이동. 터치/펜: hover 무시(탭으로만 이동 — 오조작 방지).
  on('input:move', (p = {}) => {
    if (!placing || isTapPointer(p.pointerType)) return;
    if (!Number.isFinite(p.col) || !Number.isFinite(p.row)) return;
    previewCell = { col: p.col, row: p.row };
    updatePreview();
  });

  on('input:click', (p = {}) => {
    if (p.button !== 0 || !Number.isFinite(p.col) || !Number.isFinite(p.row)) return;
    const cell = { col: p.col, row: p.row };

    if (placing) {
      // 터치/펜: 1탭(또는 다른 타일 탭) = 프리뷰 고정/이동. 확정은 동일 타일 2탭째(AC-46).
      if (isTapPointer(p.pointerType) &&
          (!touchPreview || touchPreview.col !== cell.col || touchPreview.row !== cell.row)) {
        touchPreview = cell;
        previewCell = cell;
        updatePreview();
        return;
      }
      // 마우스는 1클릭 확정(클릭 타일 기준).
      if (!isTapPointer(p.pointerType)) { touchPreview = null; previewCell = cell; }

      if (isBuildable(cell)) {
        emit('ui:build-requested', { towerType: placing, col: cell.col, row: cell.row });
      } else {
        rejectUntil = performance.now() + REJECT_FLASH_MS;
        emit('ui:error', { reason: 'placement' });
        updatePreview();
        scheduleRejectRefresh();
      }
      return;
    }

    // 비배치: 건설된 타워 타일 클릭 → 선택 + 사거리 링. 빈 타일 → 선택 해제.
    const hit = towers.find(
      (t) => t.alive !== false && t.col === cell.col && t.row === cell.row
    );
    if (hit) {
      selected = hit;
      emit('tower:selected', { tower: hit });
      showSelectedRing(hit);
    } else {
      clearSelection();
    }
  });

  on('input:cancel', () => {
    cancelPlacementMode();
    clearSelection();
  });

  on('build:rejected', () => {
    rejectUntil = performance.now() + REJECT_FLASH_MS;
    updatePreview();
    scheduleRejectRefresh();
  });

  on('tower:placed', () => {
    cancelPlacementMode();
  });

  on('tower:sold', ({ tower } = {}) => {
    if (selected && tower && tower.id === selected.id) clearSelection();
  });

  on('tower:upgraded', ({ tower } = {}) => {
    if (selected && tower && tower.id === selected.id) {
      selected = tower;
      showSelectedRing(tower); // 사거리 변동 반영
    }
  });

  on('game:started', () => {
    placing = null;
    previewCell = null;
    touchPreview = null;
    selected = null;
    rejectUntil = 0;
    clearTimeout(rejectTimer);
    clearGhostMesh();
    if (previewRoot) previewRoot.visible = false;
    hideSelectedRing();
    stageEl?.classList.remove('placing');
    setCancelButtonVisible(false);
  });
}

// ── 내부 API(shop 직접 호출 — 같은 ui 디렉토리 결합 허용) ────────────────────────

/**
 * 상점에서 타워 선택 시 배치 모드 진입.
 * @param {'arrow'|'cannon'|'frost'|'arcane'} towerType
 */
export function enterPlacementMode(towerType) {
  clearSelection();
  placing = towerType;
  touchPreview = null;
  previewCell = null;
  buildGhostFor(towerType);
  if (previewRoot) previewRoot.visible = false; // 첫 hover/탭 전엔 숨김
  stageEl?.classList.add('placing');
  setCancelButtonVisible(true);
}

/** 배치 모드 취소(고스트·프리뷰 링 정리). shop 토글/취소 버튼/취소 입력에서 호출. */
export function cancelPlacementMode() {
  placing = null;
  touchPreview = null;
  previewCell = null;
  clearTimeout(rejectTimer);
  clearGhostMesh();
  if (previewRoot) previewRoot.visible = false;
  stageEl?.classList.remove('placing');
  setCancelButtonVisible(false);
}
