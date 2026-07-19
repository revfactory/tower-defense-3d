/**
 * @module fx/tween (fx-dev) ── 3D 신규 (원본 fx/tween.js를 Object3D 트랜스폼 트윈으로 재작성)
 * 절차 트윈 파사드 — anime.js 은닉. 계약 §8 절차 트윈 규약 / td3d-code-standards "절차적 트윈 규약".
 *
 * **anime.js 직접 import는 이 파일과 ui/*만 허용**(계약 §8.4). entities/systems/map/core/data는
 *   anime를 import하지 않는다(헤드리스 sim 안전 — 트윈=시각 전유). 경계 게이트:
 *   grep -rl "vendor/anime" src/entities src/systems src/map src/core src/data → 빈 출력.
 *
 * 트윈 대상 = **시각 상태만**(계약 §8.4·§10.3): 뷰 Object3D의 scale/position 오프셋, 머티리얼 opacity.
 *   게임플레이 상태(HP·progress·쿨다운·골드) 트윈 금지 — 로직의 유일 시계는 update(dt).
 *
 * 소비자: fx 그룹 소유 시각 개체(광기둥·시그니처 등)와 ui/*. entityview는 클립 부재 강등 시 이 프리셋을
 *   쓸 수 있으나(계약 §8) 현재는 자체 절차 트윈을 사용 — 본 파사드는 통째로 빠져도 게임이 성립한다.
 *
 * 공개 API (계약 §8.4 시그니처 — 문자 단위 확정 + team-lead 요청 shake):
 *   popIn(obj)  / deathOut(obj,onDone) / punch(obj,scale) / recoil(obj,dir) / shake(obj)
 *   pauseAll()  / resumeAll() / killTweens(obj) / initTween()
 *
 * anime 부재·API 불일치 시: 프리셋은 최종 상태로 즉시 정착(조용한 강등) — 게임은 정상 렌더.
 * 파사드가 트윈하는 채널(scale/position/opacity)은 트윈 진행 동안 파사드가 소유한다 — 소비자는
 *   해당 채널을 매 프레임 덮어쓰지 않는다(entities 그룹처럼 매 프레임 트랜스폼을 세팅하는 오브젝트에는
 *   본 프리셋 대신 소비자 자체 절차 트윈을 쓴다).
 */

import { on } from '../core/events.js';
import { animate } from '../../vendor/anime.esm.min.js';

// ─────────────────────────────────────────────────────────────
// 튜닝 상수 — 지속시간(ms)·강도. 이징 톤은 계약 고정(linear 금지):
//   등장 outBack · 소멸 inQuad · 펀치/반동 outElastic. (playtester 피드백 대응 지점)
// ─────────────────────────────────────────────────────────────
const POP_IN = { dur: 340, ease: 'outBack', from: 0.55 };        // 등장 스케일-인
const DEATH_OUT = { dur: 300, ease: 'inQuad', to: 0.6 };         // 소멸 수축 + 페이드
const PUNCH = { up: 110, down: 300, upEase: 'outQuad', downEase: 'outElastic', scale: 1.18 }; // 레벨업 펀치
const RECOIL = { dur: 260, ease: 'outElastic', kick: 0.14 };     // 발사 반동(world unit)
const SHAKE = { dur: 220, ease: 'outQuad', amp: 0.06 };          // 피격 지터(world unit)

// 동시 트윈 상한 — 초과 시 가장 오래된 것부터 즉시 완료(조용한 강등, 콘솔 스팸·드랍 금지).
const MAX_ACTIVE = 96;
const HAS_ANIME = typeof animate === 'function';

// ─────────────────────────────────────────────────────────────
// 활성 트윈 레지스트리 — 일시정지·상한·채널 충돌 해소용 직접 추적.
// (전역 anime engine을 멈추면 ui 트랜지션까지 얼어 사용하지 않는다 — 자체 추적만 정지.)
// 채널(aspect): 'scale' | 'pos' | 'opacity'. 같은 obj+aspect는 하나만 — 새 트윈이 기존을 승계 종료.
// ─────────────────────────────────────────────────────────────
/** @type {{obj:object, aspect:string, anim:object|null, finalize:(()=>void)|null, onDone:(()=>void)|null, done:boolean}[]} */
const active = [];
let paused = false;

/** obj의 material(들)을 모아 반환(array material 포함). 트윈용으로 transparent 보장. */
function collectMaterials(obj) {
  const out = [];
  if (!obj || typeof obj.traverse !== 'function') {
    const m = obj && obj.material;
    if (m) (Array.isArray(m) ? out.push(...m) : out.push(m));
    return out;
  }
  obj.traverse((o) => {
    const m = o.material;
    if (!m) return;
    if (Array.isArray(m)) { for (const mm of m) if (mm && !out.includes(mm)) out.push(mm); }
    else if (!out.includes(m)) out.push(m);
  });
  return out;
}

function removeRec(rec) {
  const i = active.indexOf(rec);
  if (i !== -1) active.splice(i, 1);
}

/** 같은 obj+aspect의 기존 트윈을 승계 종료(새 트윈이 대체). 최종 상태로 정착시켜 중간값 방치를 막는다. */
function cancelAspect(obj, aspect) {
  for (let i = active.length - 1; i >= 0; i--) {
    const rec = active[i];
    if (rec.obj === obj && rec.aspect === aspect) settleForced(rec);
  }
}

/** 강제 완료(승계·상한·killTweens 제외) — anime 취소 + 최종 상태 정착 + onDone 1회. */
function settleForced(rec) {
  if (rec.done) return;
  rec.done = true;
  removeRec(rec);
  if (rec.anim && typeof rec.anim.cancel === 'function') { try { rec.anim.cancel(); } catch (e) { /* 무해 */ } }
  if (rec.finalize) { try { rec.finalize(); } catch (e) { /* 격리 */ } }
  if (rec.onDone) { try { rec.onDone(); } catch (e) { /* fx 예외 격리 */ } }
}

/** 상한 초과 시 가장 오래된 것부터 즉시 완료. */
function enforceCap() {
  while (active.length > MAX_ACTIVE) settleForced(active[0]);
}

/**
 * 트윈 생성의 단일 통로. 채널 승계 → anime 생성(실패/부재 시 강등 정착) → 상한 유지.
 * @param {object} obj - 대상 Object3D
 * @param {string} aspect - 채널
 * @param {(onComplete:()=>void)=>object} factory - anime 인스턴스 생성기(onComplete 주입)
 * @param {()=>void} finalize - 최종 정착값 적용(강제 완료·강등 공통, idempotent)
 * @param {(()=>void)|null} onDone - 완료 콜백(deathOut만 사용)
 */
function track(obj, aspect, factory, finalize, onDone) {
  cancelAspect(obj, aspect);
  const rec = { obj, aspect, anim: null, finalize: finalize || null, onDone: onDone || null, done: false };
  if (HAS_ANIME) {
    try {
      rec.anim = factory(() => {
        // 자연 완료 — anime가 이미 최종값. 레지스트리 제거 + onDone.
        if (rec.done) return;
        rec.done = true;
        removeRec(rec);
        if (rec.finalize) { try { rec.finalize(); } catch (e) { /* 격리 */ } }
        if (rec.onDone) { try { rec.onDone(); } catch (e) { /* 격리 */ } }
      });
      if (paused && rec.anim && typeof rec.anim.pause === 'function') { try { rec.anim.pause(); } catch (e) { /* 무해 */ } }
      active.push(rec);
      enforceCap();
      return rec;
    } catch (e) {
      rec.anim = null; // API 불일치 → 강등 경로.
    }
  }
  // 강등: 즉시 최종 상태 + onDone.
  rec.done = true;
  if (rec.finalize) { try { rec.finalize(); } catch (e) { /* 격리 */ } }
  if (rec.onDone) { try { rec.onDone(); } catch (e) { /* 격리 */ } }
  return rec;
}

// ─────────────────────────────────────────────────────────────
// 프리셋 — 계약 §8.4 공개 시그니처.
// ─────────────────────────────────────────────────────────────

/** 등장: scale from→1 (outBack 오버슈트). @param {import('three').Object3D} obj */
export function popIn(obj) {
  if (!obj || !obj.scale) return;
  obj.scale.setScalar(POP_IN.from);
  track(
    obj, 'scale',
    (onComplete) => animate(obj.scale, { x: 1, y: 1, z: 1, duration: POP_IN.dur, ease: POP_IN.ease, onComplete }),
    () => obj.scale.setScalar(1),
    null,
  );
}

/** 소멸: scale→to 수축 + 머티리얼 opacity→0 (inQuad). 완료 시 onDone 1회. onDone은 scale 트랙에 귀속. */
export function deathOut(obj, onDone) {
  if (!obj || !obj.scale) { if (onDone) { try { onDone(); } catch (e) { /* 격리 */ } } return; }
  track(
    obj, 'scale',
    (onComplete) => animate(obj.scale, { x: DEATH_OUT.to, y: DEATH_OUT.to, z: DEATH_OUT.to, duration: DEATH_OUT.dur, ease: DEATH_OUT.ease, onComplete }),
    () => obj.scale.setScalar(DEATH_OUT.to),
    onDone || null,
  );
  const mats = collectMaterials(obj);
  if (mats.length) {
    for (const m of mats) m.transparent = true;
    const proxy = { o: typeof mats[0].opacity === 'number' ? mats[0].opacity : 1 };
    track(
      obj, 'opacity',
      (onComplete) => animate(proxy, {
        o: 0, duration: DEATH_OUT.dur, ease: DEATH_OUT.ease,
        onUpdate: () => { for (const m of mats) m.opacity = proxy.o; },
        onComplete,
      }),
      () => { for (const m of mats) m.opacity = 0; },
      null,
    );
  }
}

/** 레벨업 펀치: scale 1→s→1 (빠른 상승 outQuad → 탄성 복귀 outElastic). @param {number} [s] */
export function punch(obj, s = PUNCH.scale) {
  if (!obj || !obj.scale) return;
  obj.scale.setScalar(1);
  const kf = [{ to: s, duration: PUNCH.up, ease: PUNCH.upEase }, { to: 1, duration: PUNCH.down, ease: PUNCH.downEase }];
  track(
    obj, 'scale',
    (onComplete) => animate(obj.scale, { x: kf, y: kf, z: kf, onComplete }),
    () => obj.scale.setScalar(1),
    null,
  );
}

/** 발사 반동: 발사각(dir) 반대로 position 킥백 후 원위치 복귀(outElastic 스프링). @param {number} dir rad */
export function recoil(obj, dir) {
  if (!obj || !obj.position || !Number.isFinite(dir)) return;
  const baseX = obj.position.x;
  const baseZ = obj.position.z;
  obj.position.x = baseX - Math.cos(dir) * RECOIL.kick;
  obj.position.z = baseZ - Math.sin(dir) * RECOIL.kick;
  track(
    obj, 'pos',
    (onComplete) => animate(obj.position, { x: baseX, z: baseZ, duration: RECOIL.dur, ease: RECOIL.ease, onComplete }),
    () => { obj.position.x = baseX; obj.position.z = baseZ; },
    null,
  );
}

/** 피격 지터: position 짧은 랜덤 진동 후 원위치. 선택 프리셋(team-lead 요청). @param {import('three').Object3D} obj */
export function shake(obj) {
  if (!obj || !obj.position) return;
  const baseX = obj.position.x;
  const baseZ = obj.position.z;
  const a = SHAKE.amp;
  const r = () => (Math.random() * 2 - 1) * a;
  track(
    obj, 'pos',
    (onComplete) => animate(obj.position, {
      x: [{ to: baseX + r() }, { to: baseX + r() * 0.6 }, { to: baseX }],
      z: [{ to: baseZ + r() }, { to: baseZ + r() * 0.6 }, { to: baseZ }],
      duration: SHAKE.dur, ease: SHAKE.ease, onComplete,
    }),
    () => { obj.position.x = baseX; obj.position.z = baseZ; },
    null,
  );
}

// ─────────────────────────────────────────────────────────────
// 수명·전역 제어.
// ─────────────────────────────────────────────────────────────

/** 해당 obj의 잔여 트윈 즉시 종료 + scale/opacity를 identity로 리셋(유령 트윈 차단). onDone/finalize 미발화. */
export function killTweens(obj) {
  if (!obj) return;
  for (let i = active.length - 1; i >= 0; i--) {
    const rec = active[i];
    if (rec.obj !== obj) continue;
    rec.done = true;
    active.splice(i, 1);
    if (rec.anim && typeof rec.anim.cancel === 'function') { try { rec.anim.cancel(); } catch (e) { /* 무해 */ } }
  }
  if (obj.scale && typeof obj.scale.setScalar === 'function') obj.scale.setScalar(1);
  const mats = collectMaterials(obj);
  for (const m of mats) if (m.transparent && typeof m.opacity === 'number') m.opacity = 1;
}

/** 전체 일시정지(main이 'playing' 이탈 직후 호출). 자체 추적 트윈만 정지 — 전역 anime는 건드리지 않는다. */
export function pauseAll() {
  paused = true;
  for (const rec of active) {
    if (rec.anim && typeof rec.anim.pause === 'function') { try { rec.anim.pause(); } catch (e) { /* 무해 */ } }
  }
}

/** 전체 재개(main이 'playing' 진입 직전 호출). */
export function resumeAll() {
  paused = false;
  for (const rec of active) {
    if (!rec.anim) continue;
    const fn = rec.anim.resume || rec.anim.play;
    if (typeof fn === 'function') { try { fn.call(rec.anim); } catch (e) { /* 무해 */ } }
  }
}

/** 파사드 초기화. main이 1회 호출(safeInit). game:started에서 잔여 트윈 정리(재시작 유령 트윈 차단). */
export function initTween() {
  on('game:started', () => {
    for (let i = active.length - 1; i >= 0; i--) {
      const rec = active[i];
      rec.done = true;
      if (rec.anim && typeof rec.anim.cancel === 'function') { try { rec.anim.cancel(); } catch (e) { /* 무해 */ } }
    }
    active.length = 0;
    paused = false;
  });
}
