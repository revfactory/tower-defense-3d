/**
 * @module core/events (engine-dev) ── 원본 그대로 이식 (../tower-defense/src/core/events.js)
 * 이벤트 버스 — 모듈 간 유일한 쓰기(상태 변경) 결합 수단. 3D 무변(좌표는 페이로드 소관).
 * 계약: _workspace/02_architect_architecture.md §6 (총 43종).
 *
 * 구현 규약(원본 계승):
 *  - 구독자는 등록 순서로 동기 호출.
 *  - 구독자 예외는 버스에서 격리(console.error 후 다음 구독자 진행) — fx/audio 고장이 전투를 못 멈춤.
 *  - emit 중 on/off가 일어나도 안전하도록 스냅샷 순회.
 */
// ported from ../tower-defense/src/core/events.js (adapted: none)

/** @type {Map<string, Array<(payload: object) => void>>} */
const listeners = new Map();

/**
 * 이벤트 구독.
 * @param {string} name - 계약 §6 이벤트 이름 (예: 'enemy:killed')
 * @param {(payload: object) => void} fn
 */
export function on(name, fn) {
  if (typeof fn !== 'function') {
    console.error(`[events] on('${name}'): fn이 함수가 아님`, fn);
    return;
  }
  let arr = listeners.get(name);
  if (!arr) {
    arr = [];
    listeners.set(name, arr);
  }
  if (!arr.includes(fn)) arr.push(fn);
}

/**
 * 구독 해제. on에 넘긴 동일 참조여야 한다.
 * @param {string} name
 * @param {(payload: object) => void} fn
 */
export function off(name, fn) {
  const arr = listeners.get(name);
  if (!arr) return;
  const i = arr.indexOf(fn);
  if (i !== -1) arr.splice(i, 1);
}

/**
 * 이벤트 발행. 구독자는 등록 순서로 동기 호출.
 * @param {string} name
 * @param {object} [payload] - 계약 §6 페이로드 shape과 문자 단위 일치 (좌표는 {x, z})
 */
export function emit(name, payload = {}) {
  const arr = listeners.get(name);
  if (!arr || arr.length === 0) return;
  for (const fn of arr.slice()) {
    try {
      fn(payload);
    } catch (err) {
      console.error(`[events] '${name}' 구독자 예외 (격리됨):`, err);
    }
  }
}
