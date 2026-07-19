/**
 * @module ui/panel (ui-dev) ── 로직 이식 (../tower-defense/src/ui/panel.js, adapted: 위치=카메라 투영, 거리=칸, 사거리 링→ghost)
 * 타워 정보 패널 (DOM — #tower-panel, #btn-upgrade, #btn-sell, 계약 §9).
 * 표시: 현재 레벨/능력치(TOWERS[type].levels[level-1] — 레벨별 splashRadius/slow 오버라이드 반영),
 *      다음 레벨 미리보기(변경 축만 diff로), Lv3 메커니즘 이름·설명(mechanism.nameKo/desc),
 *      업그레이드 비용, 판매 환불액 = floor(invested * BALANCE.sellRatio).
 * 3D 차분:
 *  - 위치: 타워 월드 좌표 {x,z}를 카메라로 화면에 투영해 #stage 안에 클램프 배치(반응형).
 *  - 거리(사거리/스플래시): world unit = 1타일이므로 "N.N칸"으로 표기(원본 px 표기 대체).
 *  - 사거리 링은 DOM이 아니라 씬 'ghost' 그룹(ui/placement가 tower:selected로 표시) — panel은 DOM만.
 * 비활성 조건: 골드 부족 또는 레벨 3 (AC-10). 비활성 버튼은 pointer-events:none —
 * 클릭이 #tower-panel로 통과하므로 좌표로 버튼을 찾아 ui:error 발행.
 *
 * 구독: tower:selected {tower} — 패널 표시 / tower:deselected {} — 숨김
 *      tower:upgraded {tower} — 갱신 / tower:sold {} — 숨김
 *      gold:changed {gold} — 버튼 활성 갱신 / game:started {} — 숨김
 * 발행: ui:upgrade-requested {towerId} / ui:sell-requested {towerId}
 *      ui:error {reason: 'gold'|'max-level'}
 *
 * 참고: 화면 투영을 위해 scene/camera(getCamera)를 읽는다(read-only). ui는 three import 허용 계층.
 */
// ported from ../tower-defense/src/ui/panel.js (adapted: positionNear=카메라 투영, 거리 px→칸)
import * as THREE from 'three';
import { on, emit } from '../core/events.js';
import { getGold } from '../systems/economy.js';
import { getCamera } from '../scene/camera.js';
import { TOWERS } from '../data/towers.js';
import { BALANCE } from '../data/balance.js';
import { slideIn, slideOut, shakeX } from './anim.js';

const MARGIN = 8;       // 패널-스테이지 가장자리 최소 간격 px
const OFFSET = 52;      // 타워 화면 위치-패널 가로 간격 px
/** 타워 화면 투영 시 앵커 높이(u) — 바닥이 아니라 타워 상부 근처를 가리키게. */
const ANCHOR_Y = 1.0;

let panelEl, infoEl, btnUp, btnSell, stageEl;
let current = null;     // 표시 중인 타워 (tower:selected 페이로드 참조)
let lastGold = 0;

const _proj = new THREE.Vector3();

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function fmt(v) {
  return Number.isFinite(v) ? String(v) : '?';
}

/** world unit = 1타일 → 소수 1자리 "N.N칸". 비유한수는 '?'. */
function fmtDist(v) {
  return Number.isFinite(v) ? `${Math.round(v * 10) / 10}칸` : '?';
}

function statRow(label, value) {
  return `<div class="panel-stat"><span>${label}</span><b>${value}</b></div>`;
}

/** 레벨별 slow 오버라이드 반영값 (없으면 projectile 기본값). */
function slowOf(def, spec) {
  return spec?.slow ?? def.projectile?.slow ?? null;
}

/** 레벨별 splashRadius 오버라이드 반영값. */
function splashOf(def, spec) {
  return Number.isFinite(spec?.splashRadius)
    ? spec.splashRadius
    : num(def.projectile?.splashRadius, 0);
}

function fmtRate(cooldown) {
  return Number.isFinite(cooldown) && cooldown > 0
    ? `${(1 / cooldown).toFixed(1)}/초`
    : '?';
}

function fmtSlow(slow) {
  return `${Math.round((1 - num(slow.factor, 1)) * 100)}% · ${fmt(slow.duration)}초`;
}

function render() {
  if (!current) return;
  const def = TOWERS[current.type] ?? {};
  const level = num(current.level, 1);
  const spec = def.levels?.[level - 1] ?? {};
  const next = def.levels?.[level]; // undefined = 최대 레벨
  const mech = def.mechanism;

  let html = `<div class="panel-title">${def.nameKo ?? current.type}` +
    `<span class="panel-level">Lv.${level}</span></div>`;
  html += statRow('피해', fmt(spec.damage));
  html += statRow('사거리', fmtDist(spec.range));
  html += statRow('공속', fmtRate(spec.cooldown));
  const slow = slowOf(def, spec);
  if (slow) html += statRow('감속', fmtSlow(slow));
  const splash = splashOf(def, spec);
  if (splash > 0) html += statRow('스플래시', fmtDist(splash));

  if (!next && mech) {
    // 현재 Lv3 — 고유 메커니즘 활성 표기 (AC-28)
    html += `<div class="panel-mech"><b>${mech.nameKo ?? mech.type}</b> — ${mech.desc ?? ''}</div>`;
  }

  if (next) {
    // 변경되는 축만 diff — Lv2 비대칭 축(공속/스플래시/감속/사거리)이 드러난다 (AC-28)
    const parts = [];
    if (next.damage !== spec.damage) {
      parts.push(`피해 ${fmt(spec.damage)} → ${fmt(next.damage)}`);
    }
    if (next.range !== spec.range) {
      parts.push(`사거리 ${fmtDist(spec.range)} → ${fmtDist(next.range)}`);
    }
    if (next.cooldown !== spec.cooldown) {
      parts.push(`공속 ${fmtRate(spec.cooldown)} → ${fmtRate(next.cooldown)}`);
    }
    const nextSplash = splashOf(def, next);
    if (nextSplash !== splash) {
      parts.push(`스플래시 ${fmtDist(splash)} → ${fmtDist(nextSplash)}`);
    }
    const nextSlow = slowOf(def, next);
    if (nextSlow && (!slow ||
        nextSlow.factor !== slow.factor || nextSlow.duration !== slow.duration)) {
      parts.push(`감속 ${slow ? fmtSlow(slow) + ' → ' : ''}${fmtSlow(nextSlow)}`);
    }
    if (parts.length) {
      html += `<div class="panel-next">다음 레벨: ${parts.join(' · ')}</div>`;
    }
    if (level + 1 === 3 && mech) {
      // Lv2 → Lv3 업그레이드 예고 — 무엇이 해금되는지 버튼 누르기 전에 보여준다 (AC-28)
      html += `<div class="panel-mech unlock"><b>Lv3 해금 — ${mech.nameKo ?? mech.type}</b>` +
        `: ${mech.desc ?? ''}</div>`;
    }
  }
  infoEl.innerHTML = html;

  if (next) {
    btnUp.textContent = `업그레이드 ${fmt(next.cost)} G`;
    btnUp.disabled = !Number.isFinite(next.cost) || lastGold < next.cost;
    btnUp.dataset.reason = 'gold';
  } else {
    btnUp.textContent = '최대 레벨';
    btnUp.disabled = true;
    btnUp.dataset.reason = 'max-level';
  }

  const refund = Math.floor(num(current.invested, 0) * num(BALANCE.sellRatio, 0.7));
  btnSell.textContent = `판매 +${refund} G`;
  btnSell.disabled = false;
}

/**
 * 타워 월드 좌표 {x,z}를 #stage 화면 픽셀로 투영. 카메라/스테이지 미준비 시 null(중앙 폴백).
 * @param {number} x @param {number} z @returns {{sx:number, sy:number}|null}
 */
function worldToScreen(x, z) {
  const cam = getCamera && getCamera();
  const w = stageEl?.clientWidth || 0;
  const h = stageEl?.clientHeight || 0;
  if (!cam || !w || !h || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  _proj.set(x, ANCHOR_Y, z).project(cam);
  // NDC(-1..1) → #stage 픽셀. #game-canvas는 #stage를 꽉 채우므로 좌표계 동일.
  return { sx: (_proj.x * 0.5 + 0.5) * w, sy: (-_proj.y * 0.5 + 0.5) * h };
}

function positionNear(tower) {
  const stageW = stageEl?.clientWidth || 0;
  const stageH = stageEl?.clientHeight || 0;
  const w = panelEl.offsetWidth;
  const h = panelEl.offsetHeight;
  const scr = worldToScreen(num(tower.x, 7.5), num(tower.z, 5));
  const cx = scr ? scr.sx : stageW / 2;
  const cy = scr ? scr.sy : stageH / 2;

  let left = cx + OFFSET;
  if (left + w > stageW - MARGIN) left = cx - OFFSET - w;
  left = Math.max(MARGIN, Math.min(stageW - w - MARGIN, left));
  const top = Math.max(MARGIN, Math.min(stageH - h - MARGIN, cy - h / 2));

  panelEl.style.left = `${left}px`;
  panelEl.style.top = `${top}px`;
}

/**
 * 표시 중인 패널을 현재 카메라 기준으로 재투영(§5.2.c v1.2 — 회전·줌 시 스테일 해소).
 * main이 매 프레임 호출 — 가시 상태일 때만 동작(비가시 시 no-op, 비용 0에 수렴).
 */
export function repositionPanel() {
  if (!current || !panelEl || panelEl.classList.contains('hidden')) return;
  positionNear(current);
}

function show(tower) {
  current = tower;
  panelEl.classList.remove('hidden');
  render();
  positionNear(tower);
  slideIn(panelEl); // 슬라이드 인(outExpo) — 표현만, 표시 상태는 위 classList로 확정
}

function hide() {
  current = null;
  if (!panelEl || panelEl.classList.contains('hidden')) return;
  // 슬라이드 아웃 후 .hidden 부착 — 종료 상태는 onDone에서 확정(트윈 실패해도 즉시 숨김)
  slideOut(panelEl, () => panelEl.classList.add('hidden'));
}

function buttonAt(x, y) {
  for (const b of [btnUp, btnSell]) {
    const r = b.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return b;
  }
  return null;
}

function onPanelClick(e) {
  if (!current) return;
  const btn =
    (e.target instanceof Element && e.target.closest('button')) ||
    buttonAt(e.clientX, e.clientY);

  if (btn === btnUp) {
    if (btnUp.disabled) {
      emit('ui:error', {
        reason: btnUp.dataset.reason === 'max-level' ? 'max-level' : 'gold'
      });
      shakeX(btnUp); // 골드 부족/최대 레벨 배치 불가 피드백
      return;
    }
    emit('ui:upgrade-requested', { towerId: current.id });
  } else if (btn === btnSell && !btnSell.disabled) {
    emit('ui:sell-requested', { towerId: current.id });
  }
}

/** DOM 바인딩 + 구독 등록. main이 1회 호출. */
export function initPanel() {
  panelEl = document.getElementById('tower-panel');
  stageEl = document.getElementById('stage');
  btnUp = document.getElementById('btn-upgrade');
  btnSell = document.getElementById('btn-sell');

  infoEl = document.createElement('div');
  infoEl.id = 'panel-info';
  panelEl.insertBefore(infoEl, btnUp);

  panelEl.addEventListener('click', onPanelClick);

  on('tower:selected', ({ tower } = {}) => {
    if (!tower) return;
    lastGold = num(getGold(), lastGold);
    show(tower);
  });

  on('tower:deselected', hide);
  on('tower:sold', hide);
  on('game:started', hide);

  on('tower:upgraded', ({ tower } = {}) => {
    if (current && tower && tower.id === current.id) {
      current = tower;
      render();
      positionNear(tower);
    }
  });

  on('gold:changed', ({ gold } = {}) => {
    lastGold = num(gold, lastGold);
    if (current) render();
  });
}
