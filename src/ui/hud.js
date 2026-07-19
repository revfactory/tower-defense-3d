/**
 * @module ui/hud (ui-dev) ── 그대로 이식 (../tower-defense/src/ui/hud.js, adapted: #btn-to-stages 나가기 배선)
 * 상단 HUD 바 (DOM — #hud, 계약 §9): 골드/라이프/웨이브(n/10)/점수/카운트다운,
 * 웨이브 시작·배속(1x/2x)·음소거·스테이지 선택(나가기) 버튼.
 *
 * 구독: game:started {} / gold:changed {gold, delta} / lives:changed {lives, delta}
 *      wave:started {index, total} / wave:cleared {index, bonus} / wave:countdown {remaining}
 *      score:changed {score, delta, source} — 실시간 누적 점수 표시
 * 발행: ui:wave-start-requested {} (#btn-wave-start)
 *      ui:speed-changed {multiplier: 1|2} (#btn-speed 토글)
 *      ui:mute-changed {muted} (#btn-mute 토글)
 *      ui:stage-select-requested {} (#btn-to-stages — 게임 중 스테이지 선택 복귀)
 * 자기 모듈 없이도 게임 로직 무크래시. 마지막 유효 값 유지 — NaN/undefined 노출 금지.
 */
// ported from ../tower-defense/src/ui/hud.js (adapted: #btn-to-stages 배선, 좌표 무관 — DOM 무변)
import { on, emit } from '../core/events.js';
import { getGold, getLives } from '../systems/economy.js';
import { WAVES } from '../data/waves.js';
import { countUp, snapCount } from './anim.js';

/** 이 값 이하이면 라이프 표시가 경고(점멸) 상태가 된다. */
const LOW_LIVES = 5;

let goldValueEl, livesValueEl, waveValueEl, scoreValueEl, countdownEl;
let btnWave, btnSpeed, btnMute, btnToStages, btnRotateL, btnRotateR;

let lastGold = 0;       // 마지막 유효 값 유지 — NaN/undefined 노출 금지
let lastLives = 0;
let lastScore = 0;
let waveTotal = 10;
let multiplier = 1;
let muted = false;

// 표시 전용 카운트업 상태 — 실제 골드/점수 값은 lastGold/lastScore(이벤트 값)가 진실이고,
// 아래 shown은 화면에 굴러가는 표시 카운터일 뿐이다(순수 시각).
const goldCounter = { shown: 0, tween: null };
const scoreCounter = { shown: 0, tween: null };

/** 점수 천단위 구분 표기(카운트업 포맷터). */
function fmtScore(n) {
  return n.toLocaleString('ko-KR');
}

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

/** 같은 클래스로 CSS 애니메이션을 재시작한다 (reflow 트릭). */
function flash(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function makeStat(container, label) {
  container.classList.add('hud-stat');
  container.innerHTML =
    `<span class="hud-label">${label}</span><span class="hud-value">0</span>`;
  return container.querySelector('.hud-value');
}

function setGold(gold, snap = false) {
  lastGold = num(gold, lastGold);
  // 표시만 카운트업(outCubic). 판 시작(snap)은 이전 판 값에서 굴리지 않고 즉시 반영.
  if (snap) snapCount(goldValueEl, goldCounter, lastGold, String);
  else countUp(goldValueEl, goldCounter, lastGold, String);
}

function setLives(lives) {
  lastLives = num(lives, lastLives);
  livesValueEl.textContent = String(lastLives);
  livesValueEl.classList.toggle('danger', lastLives <= LOW_LIVES);
}

function setWave(index) {
  waveValueEl.textContent = `${num(index, 0)}/${waveTotal}`;
}

function setScore(score, snap = false) {
  if (!scoreValueEl) return;
  lastScore = num(score, lastScore);
  if (snap) snapCount(scoreValueEl, scoreCounter, lastScore, fmtScore);
  else countUp(scoreValueEl, scoreCounter, lastScore, fmtScore);
}

function setWaveButton(ready) {
  btnWave.disabled = !ready;
  btnWave.textContent = ready ? '웨이브 시작' : '진행 중…';
}

/** DOM 바인딩 + 구독 등록. main이 1회 호출. */
export function initHud() {
  goldValueEl = makeStat(document.getElementById('hud-gold'), '골드');
  livesValueEl = makeStat(document.getElementById('hud-lives'), '라이프');
  waveValueEl = makeStat(document.getElementById('hud-wave'), '웨이브');

  // 점수 표시(계약 §9). index.html #hud-score 재사용. 부재 시 웨이브 뒤에 생성해 스스로 언블록.
  let scoreHost = document.getElementById('hud-score');
  if (!scoreHost) {
    scoreHost = document.createElement('span');
    scoreHost.id = 'hud-score';
    const waveHost = document.getElementById('hud-wave');
    if (waveHost && waveHost.parentNode) {
      waveHost.parentNode.insertBefore(scoreHost, waveHost.nextSibling);
    } else {
      (document.getElementById('hud') || document.body).appendChild(scoreHost);
    }
  }
  scoreValueEl = makeStat(scoreHost, '점수');

  countdownEl = document.getElementById('hud-countdown');
  btnWave = document.getElementById('btn-wave-start');
  btnSpeed = document.getElementById('btn-speed');
  btnMute = document.getElementById('btn-mute');
  btnToStages = document.getElementById('btn-to-stages');
  btnRotateL = document.getElementById('btn-rotate-left');
  btnRotateR = document.getElementById('btn-rotate-right');

  waveTotal = WAVES.length || 10;
  setWave(0);
  setScore(0, true);
  setWaveButton(true);
  btnSpeed.textContent = '배속 1x';
  btnMute.textContent = '소리 켬';
  btnMute.setAttribute('aria-pressed', 'false');
  if (btnToStages) btnToStages.textContent = '스테이지 선택';

  btnWave.addEventListener('click', () => {
    if (btnWave.disabled) return;
    emit('ui:wave-start-requested', {});
  });

  btnSpeed.addEventListener('click', () => {
    multiplier = multiplier === 1 ? 2 : 1;
    btnSpeed.textContent = `배속 ${multiplier}x`;
    btnSpeed.classList.toggle('active', multiplier === 2);
    emit('ui:speed-changed', { multiplier });
  });

  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? '소리 끔' : '소리 켬';
    btnMute.classList.toggle('active', muted);
    btnMute.setAttribute('aria-pressed', String(muted));
    emit('ui:mute-changed', { muted });
  });

  // 나가기(계약 §9 선택 버튼) — 게임 중 스테이지 선택 화면으로 복귀. main이 상태 전환.
  if (btnToStages) {
    btnToStages.addEventListener('click', () => emit('ui:stage-select-requested', {}));
  }

  // 맵 좌우 회전(계약 §6.7·§9 v1.2) — 발행만, 회전 수행은 scene/camera 소관.
  if (btnRotateL) {
    btnRotateL.textContent = '↺ 좌회전';
    btnRotateL.setAttribute('aria-label', '맵 좌회전');
    btnRotateL.addEventListener('click', () => emit('ui:camera-rotate', { dir: -1 }));
  }
  if (btnRotateR) {
    btnRotateR.textContent = '우회전 ↻';
    btnRotateR.setAttribute('aria-label', '맵 우회전');
    btnRotateR.addEventListener('click', () => emit('ui:camera-rotate', { dir: 1 }));
  }

  on('game:started', () => {
    setGold(num(getGold(), lastGold), true); // 판 시작 골드는 스냅(이전 판에서 굴리지 않음)
    setLives(num(getLives(), lastLives));
    setWave(0);
    setScore(0, true); // 스테이지 진입마다 점수 0 리셋 — score.js와 동일 트리거
    if (countdownEl) countdownEl.textContent = '';
    setWaveButton(true);
    if (btnToStages) btnToStages.classList.remove('hidden'); // 게임 중 나가기 노출
  });

  // 실시간 점수 — score.js가 처치/웨이브 가산마다 발행. delta>0에 획득 펄스.
  on('score:changed', ({ score, delta } = {}) => {
    setScore(score);
    flash(scoreValueEl, num(delta, 0) < 0 ? 'pulse-spend' : 'pulse-gain');
  });

  on('gold:changed', ({ gold, delta } = {}) => {
    setGold(gold);
    flash(goldValueEl, num(delta, 0) < 0 ? 'pulse-spend' : 'pulse-gain');
  });

  on('lives:changed', ({ lives, delta } = {}) => {
    setLives(lives);
    if (num(delta, 0) < 0) flash(livesValueEl, 'pulse-hit');
  });

  on('wave:started', ({ index, total } = {}) => {
    waveTotal = num(total, waveTotal);
    setWave(index);
    countdownEl.textContent = '';
    setWaveButton(false);
  });

  on('wave:cleared', () => {
    setWaveButton(true);
  });

  on('wave:countdown', ({ remaining } = {}) => {
    const r = num(remaining, 0);
    countdownEl.textContent = r > 0 ? `다음 웨이브 ${r}초 전` : '';
  });
}
