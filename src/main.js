/**
 * @module main (engine-dev) ── Phase 3 통합 완료: 부트스트랩 + 상태 머신 + 전 모듈 조립 + window.GAME.
 * 계약 §5.5·§6·§6.10·§10. (Wave A 단독 부트 → Phase 3에서 map·entities·systems·view·ui·fx·audio 조립.)
 *
 * 상태: 'loading' → 'title' → 'stage-select' → 'playing' ⇄ 'paused' → 'victory' | 'defeat'
 *   · 결과·게임중 나가기 → 'stage-select'  · 재도전(현재 스테이지) → 'playing'
 *   · 'playing' 이탈 시 tween.pauseAll(), 진입 시 resumeAll() (anime 벽시계 구동 — fx-dev 계약)
 *
 * 부트 순서: renderer→camera→lights→input → 에셋(폴백) → view(map/entity) → fx(tween/particles/floaters)
 *   → systems(economy·score·progress·combat·waves) → ui(safeInit 격리) → audio → runtime 등록
 *   → 오케스트레이션 구독 → window.GAME → 타이틀 배경(LEVELS[0] 지형) → 루프 → 'title'.
 *
 * update(dt): playing에서만 runtime.updates(웨이브→전투→파티클→플로터) 고정 스텝 실행(예외 격리).
 * frameRender(): runtime.syncs(entity/map/fx 뷰 동기화) + renderer.render. 상태 변경 금지(§5.5).
 *
 * 스테이지 진입(§6.10): ui:stage-selected → buildStageWorld(grid/path/terrain/tint) → stage:started(먼저) → game:started.
 * 승패(§10.3): wave:cleared(index≥total) → game:won{kills,livesLeft,goldLeft} / lives≤0 → game:over{waveReached,kills}.
 *
 * 디버그 훅(제거 금지, §10.2): window.GAME = {state,gold,lives,wave,speed,stageIndex,score,progress,
 *   towers,enemies,projectiles,zones,emit,renderInfo,data{...}, pause/resume/togglePause, _runtime/_scene/_groups}.
 */

import * as THREE from 'three';

import { on, emit } from './core/events.js';
import { startLoop, setSpeed, getSpeed } from './core/loop.js';
import { loadModels, loadIcons } from './core/assets.js';
import { initInput } from './core/input.js';

import { initRenderer, render as renderScene, resize as resizeRenderer, getRenderInfo } from './scene/renderer.js';
import * as camera from './scene/camera.js';
import { initLights, applyTint } from './scene/lights.js';

import { initGrid } from './map/grid.js';
import { initPath } from './map/path.js';

import { initMapView, buildTerrain, syncMapView } from './view/mapview.js';
import { initEntityView, syncEntityView } from './view/entityview.js';

import { initCombat, updateCombat, towers, enemies, projectiles, zones } from './systems/combat.js';
import { initWaves, updateWaves, getCurrentWave } from './systems/waves.js';
import { initEconomy, getGold, getLives } from './systems/economy.js';
import { initScore, getScore } from './systems/score.js';
import { initProgress, getSnapshot } from './systems/progress.js';

import { initTween, pauseAll, resumeAll } from './fx/tween.js';
import { initParticles, updateParticles, syncParticles } from './fx/particles.js';
import { initFloaters, updateFloaters, syncFloaters } from './fx/floaters.js';

import { initHud } from './ui/hud.js';
import { initShop } from './ui/shop.js';
import { initPanel, repositionPanel } from './ui/panel.js';
import { initScreens } from './ui/screens.js';
import { initStageSelect } from './ui/stageselect.js';
import { initPlacement } from './ui/placement.js';

import { initSound } from './audio/sound.js';

import { MODELS, ICONS } from '../assets/manifest.js';
import { TOWERS } from './data/towers.js';
import { ENEMIES } from './data/enemies.js';
import { WAVES, STAGE_WAVES } from './data/waves.js';
import { BALANCE, STAGE_BALANCE } from './data/balance.js';
import { LEVELS } from './data/levels.js';
import { SCORING } from './data/scoring.js';

// ── 게임 상태 ────────────────────────────────────────────────────────────────────
/** @type {'loading'|'title'|'stage-select'|'playing'|'paused'|'victory'|'defeat'} */
let state = 'loading';
let stageIndex = 0;

// 승패 판정 캐시(§10.3).
let kills = 0;
let waveReached = 0;
let activeTotal = 10; // 활성 웨이브 total(wave:started로 갱신).

let lastFrame = performance.now();

/** 시스템/뷰/fx가 등록하는 통합 레지스트리 — window.GAME 게터의 데이터 소스. */
const runtime = {
  towers, enemies, projectiles, zones, // combat의 라이브 배열 참조(제자리 변형)
  getGold, getLives, getScore,
  getWave: getCurrentWave,
  getProgress: getSnapshot,
  /** @type {Array<(dt:number)=>void>} playing 고정 스텝: 웨이브→전투→파티클→플로터. */
  updates: [],
  /** @type {Array<(dt:number)=>void>} 매 프레임: entity/map/fx 뷰 동기화. */
  syncs: [],
};

/**
 * 상태 전이. 'playing' 이탈 시 tween.pauseAll(), 진입 시 resumeAll()(fx-dev 계약 — anime 벽시계).
 * @param {typeof state} next
 */
function setState(next) {
  const was = state;
  if (next === was) return;
  state = next;
  if (was === 'playing' && next !== 'playing') safe(pauseAll, 'pauseAll');
  if (was !== 'playing' && next === 'playing') safe(resumeAll, 'resumeAll');
}

/** side-effect init/호출 격리 — fx/ui/audio가 고장나도 코어 부트를 막지 않음(§부분 재실행). */
function safe(fn, label) {
  try { fn(); } catch (err) { console.error(`[main] ${label} 실패(격리):`, err); }
}

// ── 스테이지 월드 구성 ─────────────────────────────────────────────────────────────
/**
 * 지형 로직·뷰를 스테이지 i로 재구성(이벤트 미발행 — 타이틀 배경/진입 공용).
 * grid→path→terrain 순서는 mapview 계약(같은 level 객체). tint는 main이 lights로 적용.
 * @param {number} i @returns {object|null} LevelDef
 */
function buildStageWorld(i) {
  const level = LEVELS[i];
  if (!level) { console.warn(`[main] LEVELS[${i}] 없음 — 지형 빌드 건너뜀`); return null; }
  initGrid(level);
  initPath(level);
  buildTerrain(level);
  applyTint(level.tint || null);
  return level;
}

/**
 * 스테이지 진입 오케스트레이션(§6.10). stage:started가 반드시 game:started보다 먼저.
 * @param {number} i - 0~4
 */
function enterStage(i) {
  stageIndex = Math.max(0, Math.min(LEVELS.length - 1, i | 0));
  kills = 0; waveReached = 0; activeTotal = 10;
  const level = buildStageWorld(stageIndex);
  emit('stage:started', { stageIndex, stageId: (level && level.id) || `stage_${stageIndex}` }); // 먼저
  emit('game:started', {}); // 나중(리셋)
  setState('playing');
}

// ── 부트스트랩 ────────────────────────────────────────────────────────────────────
async function boot() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game-canvas'));
  if (!canvas) throw new Error('[main] #game-canvas 없음 — index.html DOM 계약 확인');

  // 1. 렌더러·씬·그룹 → 카메라 → 조명 → 입력
  const { scene, groups } = initRenderer(canvas);
  const aspect = resizeRenderer() || 16 / 9;
  camera.initCamera(aspect);
  initLights(scene);
  initInput(canvas, camera);

  // 2. 에셋(폴백 보장 — 실패해도 진행)
  const modelResult = await loadModels(MODELS);
  await loadIcons(ICONS);
  console.info(`[main] 모델 로드: 성공 ${modelResult.loaded} / 폴백 ${modelResult.failed.length}`);

  // 3. 뷰(로직→씬 동기화). 카메라는 HP바 빌보드·파티클 정렬용.
  initMapView(groups.terrain);
  initEntityView(groups.entities, camera.getCamera());

  // 4. fx(이벤트 구독 + 트윈 파사드). 통째로 빠져도 게임은 굴러야 함 — safeInit 격리.
  safe(initTween, 'initTween');
  safe(() => initParticles(groups.fx, camera.getCamera()), 'initParticles');
  safe(() => initFloaters(groups.fx, camera.getCamera()), 'initFloaters');

  // 5. systems — 이벤트 구독 순서상 여기서 등록해야 main 핸들러가 마지막(최종 원장값 읽기).
  initEconomy(); initScore(); initProgress(); initCombat(); initWaves();

  // 6. ui(side-effect-free init — safeInit 격리) + placement(ghost 그룹)
  safe(initHud, 'initHud');
  safe(initShop, 'initShop');
  safe(initPanel, 'initPanel');
  safe(initScreens, 'initScreens');
  safe(initStageSelect, 'initStageSelect');
  safe(() => initPlacement(groups.ghost), 'initPlacement');

  // 7. audio(구독 전용)
  safe(initSound, 'initSound');

  // 8. runtime 등록 — 고정 스텝 update / 매 프레임 sync 콜백.
  runtime.updates.push(updateWaves, updateCombat, updateParticles, updateFloaters);
  runtime.syncs.push(syncEntityView, syncMapView, syncParticles, syncFloaters);

  // 9. 오케스트레이션 구독 + 디버그 훅
  wireOrchestration();
  installDebugHook(scene, groups);

  // 10. 타이틀 배경 지형(LEVELS[0]) — 이벤트 미발행(게임 리셋 아님).
  buildStageWorld(0);

  // 11. 입력 보조: 휠 줌 / 리사이즈 / 일시정지 토글
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camera.zoom(-Math.sign(e.deltaY)); // 위로 스크롤 = 줌인
  }, { passive: false });
  window.addEventListener('resize', () => {
    const a = resizeRenderer();
    if (a > 0) camera.resizeCamera(a);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') togglePause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGame(); else resumeGame(); // 탭 이탈 자동 일시정지
  });

  // 12. 루프 → 타이틀
  startLoop(update, frameRender);
  lastFrame = performance.now();
  setState('title');
  console.info('[main] Phase 3 통합 부트 완료 — state=title');
}

/**
 * 고정 스텝 로직(dt=STEP). playing에서만 웨이브→전투→파티클→플로터 순서로 실행. 예외 격리(§부분 재실행).
 * @param {number} dt
 */
function update(dt) {
  if (state !== 'playing') return;
  for (const fn of runtime.updates) {
    try { fn(dt); } catch (err) { console.error('[main] update 콜백 예외(격리):', err); }
  }
}

/** 매 프레임 뷰 동기화 + 렌더. 상태 변경 금지(§5.5). paused는 시각도 정지(dt=0). */
function frameRender() {
  const now = performance.now();
  const realDt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  camera.update(realDt); // §5.2 v1.2 — 회전 트윈·포즈 기록(단일 기록자). syncs·render 이전 최선두.
  const dtScaled = state === 'paused' ? 0 : realDt * getSpeed(); // 믹서/트윈용(시각 전용)
  for (const fn of runtime.syncs) {
    try { fn(dtScaled); } catch (err) { console.error('[main] sync 콜백 예외(격리):', err); }
  }
  try { repositionPanel?.(); } catch (err) { console.error('[main] 패널 재투영 예외(격리):', err); } // 회전·줌 스테일 해소(§5.2.c)
  renderScene(camera.getCamera());
}

// ── 오케스트레이션(스테이지 진입·승패 — §6.10·§10.3) ─────────────────────────────────
function wireOrchestration() {
  on('ui:start-requested', () => setState('stage-select'));       // 시작 → 스테이지 선택 재지향(§6.10)
  on('ui:stage-select-requested', () => setState('stage-select'));
  on('ui:stage-selected', (p) => enterStage((p && p.stageIndex) || 0));
  on('ui:restart-requested', () => enterStage(stageIndex));       // 현재 스테이지 재진입
  on('ui:speed-changed', (p) => setSpeed((p && p.multiplier) || 1)); // §6.7 → loop.setSpeed
  on('ui:camera-rotate', (p) => camera.rotate((p && p.dir) === -1 ? -1 : 1)); // §6.7 v1.2 → 90° 스냅 회전

  on('wave:started', (p) => {
    waveReached = (p && p.index) || waveReached;
    if (p && p.total) activeTotal = p.total;
  });
  on('enemy:killed', () => { kills += 1; });

  on('wave:cleared', (p) => {
    const idx = (p && p.index) || 0;
    if (state === 'playing' && idx >= activeTotal) {
      setState('victory'); // playing 이탈 → pauseAll
      emit('game:won', { kills, livesLeft: getLives(), goldLeft: getGold() });
    }
  });
  on('lives:changed', (p) => {
    if (state === 'playing' && p && p.lives <= 0) {
      setState('defeat');
      emit('game:over', { waveReached, kills });
    }
  });
}

// ── 일시정지 ──────────────────────────────────────────────────────────────────────
function pauseGame() { if (state === 'playing') setState('paused'); }
function resumeGame() { if (state === 'paused') setState('playing'); }
function togglePause() {
  if (state === 'playing') pauseGame();
  else if (state === 'paused') resumeGame();
}

// ── 좌표 투영 헬퍼(디버그/픽킹 검증용 — playtester 실클릭 좌표 산출) ─────────────────────
const _proj = new THREE.Vector3();
/** 월드 지면 좌표 {x,z} → 캔버스 CSS 픽셀 {x,y}. Input.dispatchMouseEvent 등 실클릭 좌표 산출용. */
function worldToScreen(x, z) {
  const cam = camera.getCamera();
  const canvas = document.getElementById('game-canvas');
  if (!cam || !canvas) return null;
  _proj.set(x, 0, z).project(cam);
  const rect = canvas.getBoundingClientRect();
  return {
    x: rect.left + (_proj.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-_proj.y * 0.5 + 0.5) * rect.height,
    onScreen: _proj.x >= -1 && _proj.x <= 1 && _proj.y >= -1 && _proj.y <= 1 && _proj.z <= 1,
  };
}
/** 그리드 셀 {col,row} 중심 → 캔버스 CSS 픽셀. */
function cellToScreen(col, row) { return worldToScreen(col + 0.5, row + 0.5); }

// ── 디버그 훅(제거 금지 — playtester/qa 유일 통로, §10.2) ─────────────────────────────
function installDebugHook(scene, groups) {
  window.GAME = {
    get state() { return state; },
    get gold() { return runtime.getGold(); },
    get lives() { return runtime.getLives(); },
    get wave() { return runtime.getWave(); },
    get speed() { return getSpeed(); },
    get stageIndex() { return stageIndex; },
    get score() { return runtime.getScore(); },
    get progress() { return runtime.getProgress(); },
    get towers() { return runtime.towers; },
    get enemies() { return runtime.enemies; },
    get projectiles() { return runtime.projectiles; },
    get zones() { return runtime.zones; },
    emit,
    get renderInfo() { return getRenderInfo(); }, // AC-42
    data: { TOWERS, ENEMIES, WAVES, BALANCE, LEVELS, STAGE_WAVES, STAGE_BALANCE, SCORING, MODELS },
    // 제어 훅(playtester/qa 검증용)
    pause: pauseGame,
    resume: resumeGame,
    togglePause,
    worldToScreen, // 월드{x,z}→캔버스 CSS 픽셀(playtester 실클릭 좌표)
    cellToScreen,  // 그리드{col,row}→캔버스 CSS 픽셀
    _runtime: runtime,
    _scene: scene,
    _groups: groups,
  };
}

// 부트 실행 — 실패는 콘솔에 남기되 페이지는 살려둔다.
boot().catch((err) => {
  console.error('[main] 부트스트랩 실패:', err);
});
