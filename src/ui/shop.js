/**
 * @module ui/shop (ui-dev) ── 로직 이식 (../tower-defense/src/ui/shop.js, adapted: 아이콘 = 3D 렌더 아이콘 getIcon)
 * 하단 타워 상점 바 (DOM — #shop, .shop-item[data-tower], 계약 §9).
 * 아이콘은 core/assets.getIcon(tower_{type}_lv1) → 렌더된 PNG URL. 부재 시 이니셜 문자 뱃지로 강등(§4.6).
 * 가격은 TOWERS[type].levels[0].cost.
 * 골드 부족 시 disabled 속성 (AC-07). 비활성은 CSS pointer-events:none이므로
 * 클릭이 #shop 컨테이너로 통과 → 좌표로 버튼을 찾아 ui:error 발행 + 흔들림.
 * #btn-cancel-placement 클릭 = 배치 취소 + 하이라이트 해제 (표시/숨김은 placement.js 소관, 같은 ui 결합 허용).
 *
 * 구독: gold:changed {gold} — 버튼 활성/비활성 갱신
 *      game:started {} — 선택 해제 + 활성 갱신
 *      tower:placed {} / input:cancel {} — 선택 하이라이트 해제
 * 발행: ui:error {reason: 'gold'} (비활성 버튼 클릭)
 *      (배치 모드 진입/취소는 placement.js 직접 호출 — 같은 ui 디렉토리 내 결합 허용)
 */
// ported from ../tower-defense/src/ui/shop.js (adapted: 아이콘 소스 = getIcon(PNG), 스프라이트 아틀라스 크롭 제거)
import { on, emit } from '../core/events.js';
import { getIcon } from '../core/assets.js';
import { getGold } from '../systems/economy.js';
import { TOWERS } from '../data/towers.js';
import { enterPlacementMode, cancelPlacementMode } from './placement.js';
import { shakeX } from './anim.js';

/** 카드 툴팁용 역할 한 줄 (UI 카피 — 수치 아님). */
const ROLE_HINT = {
  arrow: '빠른 단일 공격',
  cannon: '광역 폭발',
  frost: '적 이동 감속',
  arcane: '장거리 고위력'
};

let items = [];          // .shop-item 버튼 4개
let selectedType = null; // 배치 모드로 진입한 타워 타입
let lastGold = 0;

function num(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function costOf(type) {
  return TOWERS[type]?.levels?.[0]?.cost;
}

/**
 * 상점 아이콘 요소 — getIcon 성공 시 렌더 PNG <img>, 부재 시 이니셜 문자 뱃지(§4.6 강등).
 * @param {string} type @param {object} def
 * @returns {HTMLElement}
 */
function buildIcon(type, def) {
  const key = def?.assetKeys?.[0] ?? `tower_${type}_lv1`;
  const url = getIcon(key);
  if (url) {
    const img = document.createElement('img');
    img.className = 'shop-icon';
    img.src = url;
    img.alt = def?.nameKo ?? type;
    img.draggable = false;
    // 런타임 로드 실패(경합 등) 시에도 이니셜 뱃지로 강등 — 깨진 이미지 노출 금지.
    img.addEventListener('error', () => {
      const fallback = initialBadge(def?.nameKo?.[0] ?? type[0].toUpperCase());
      img.replaceWith(fallback);
    });
    return img;
  }
  return initialBadge(def?.nameKo?.[0] ?? type[0].toUpperCase());
}

/** 아이콘 부재 폴백 — 타워명 첫 글자 뱃지. */
function initialBadge(ch) {
  const badge = document.createElement('span');
  badge.className = 'shop-icon shop-icon-fallback';
  badge.textContent = ch;
  return badge;
}

function buildCard(btn) {
  const type = btn.dataset.tower;
  const def = TOWERS[type];
  const cost = costOf(type);

  btn.textContent = '';
  const icon = buildIcon(type, def);

  const info = document.createElement('span');
  info.className = 'shop-info';
  const name = document.createElement('span');
  name.className = 'shop-name';
  name.textContent = def?.nameKo ?? type;
  const costEl = document.createElement('span');
  costEl.className = 'shop-cost';
  costEl.textContent = Number.isFinite(cost) ? `${cost} G` : '? G';
  info.append(name, costEl);

  btn.append(icon, info);
  btn.title = `${def?.nameKo ?? type} — ${ROLE_HINT[type] ?? ''}`;
}

function refresh(gold) {
  lastGold = num(gold, lastGold);
  for (const btn of items) {
    const cost = costOf(btn.dataset.tower);
    btn.disabled = !Number.isFinite(cost) || lastGold < cost;
  }
}

function select(type) {
  selectedType = type;
  for (const b of items) b.classList.toggle('selected', b.dataset.tower === type);
  enterPlacementMode(type);
}

function deselect() {
  if (selectedType === null) return;
  selectedType = null;
  for (const b of items) b.classList.remove('selected');
}

function buttonAt(x, y) {
  return items.find((b) => {
    const r = b.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
}

function onShopClick(e) {
  const btn =
    (e.target instanceof Element && e.target.closest('.shop-item')) ||
    buttonAt(e.clientX, e.clientY);
  if (!btn) return;

  if (btn.disabled) {
    emit('ui:error', { reason: 'gold' });
    shakeX(btn); // 골드 부족 흔들림 — anime.js 탄성 감쇠
    return;
  }

  const type = btn.dataset.tower;
  if (selectedType === type) {
    // 같은 카드 재클릭 = 배치 모드 취소
    cancelPlacementMode();
    deselect();
  } else {
    select(type);
  }
}

/** DOM 바인딩 + 구독 등록. main이 1회 호출. */
export function initShop() {
  const shopEl = document.getElementById('shop');
  items = [...shopEl.querySelectorAll('.shop-item')];
  items.forEach(buildCard);
  refresh(num(getGold(), 0));

  shopEl.addEventListener('click', onShopClick);

  // 배치 취소 버튼 — 취소 로직은 상점의 "같은 카드 재탭" 분기와 동일 경로
  document.getElementById('btn-cancel-placement')?.addEventListener('click', () => {
    cancelPlacementMode();
    deselect();
  });

  on('gold:changed', ({ gold } = {}) => refresh(gold));
  on('game:started', () => {
    deselect();
    refresh(num(getGold(), lastGold));
  });
  on('tower:placed', deselect);
  on('input:cancel', deselect);
}
