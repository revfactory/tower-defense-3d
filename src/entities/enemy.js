/**
 * @module entities/enemy (entity-dev) ── 로직 이식 (../tower-defense/src/entities/enemy.js)
 *   adapted: draw/animTime/vis 제거 → anim 의도 + walkScale + dir. 좌표 {x,y}→{x,z}. **three 금지.**
 * 적 엔티티. 수치는 전부 src/data/enemies.js.
 * 런타임 shape(§3.7): id, type, pos{x,z}, x, z, dir, hp, maxHp, progress, slowed, walkScale, anim, isBoss, alive.
 * 이동: progress(unit) 누적 → map/path.positionAt(progress)로 위치. done이면 누수(combat이 처리).
 * 규칙(§10.3): 물리 실피해 max(1, damage-armor), magic은 armor 무시. 슬로우 비중첩(지속 갱신·강한 factor),
 *   유효 factor = factor + (1-factor)*slowResist.
 *
 * 3D 차분:
 *  - draw()·animTime·vis 제거 — 뷰가 walk 클립을 자체 믹서로 재생(walkScale로 timeScale 비례).
 *  - `anim = {name:'walk', oneShot:false, seq:0}` 의도 상태(update에서만 변경). 사망 연출('death')은 뷰가 enemy:killed로 트리거.
 *  - `walkScale` = 현재 이동속도/기본 speed(= slowFactor) — 뷰 walk 클립 timeScale(발 미끄럼 방지 AC-36).
 *  - `dir` = 진행 방향 rad(이동 벡터에서 갱신 — 뷰 회전). dir=0 = +X.
 */

import { ENEMIES } from '../data/enemies.js';
import { positionAt } from '../map/path.js';

let seq = 0;

export class Enemy {
  /** false면 컬렉션에서 일괄 제거됨. */
  alive = true;

  /**
   * @param {string} type - ENEMIES 키 (goblin | orc | steel_brute | wasp_runner | stone_golem)
   * @param {number} hpMultiplier - 현재 웨이브 HP 배수 × 스테이지 hpScale (waves가 곱해 전달)
   */
  constructor(type, hpMultiplier) {
    const def = ENEMIES[type];
    if (!def) throw new Error(`[enemy] 정의되지 않은 적 타입: ${type}`);
    this.id = 'e' + (++seq);
    this.type = type;
    this.def = def;

    this.maxHp = Math.max(1, Math.round(def.hp * hpMultiplier));
    this.hp = this.maxHp;
    this.armor = def.armor;
    this.speed = def.speed;
    this.reward = def.reward;
    this.livesCost = def.livesCost;
    this.slowResist = def.slowResist;
    this.radius = def.radius;
    this.isBoss = !!def.isBoss;

    /** 경로 누적 이동 거리 unit — 타겟팅 First 기준. */
    this.progress = 0;
    /** 도착점 도달 플래그 — 누수 처리(enemy:escaped)는 combat이 담당. */
    this.reachedEnd = false;

    /** 유효 슬로우 배수(slowResist 반영 후). 1 = 슬로우 없음. */
    this.slowFactor = 1;
    this.slowTimer = 0;

    /** 진행 방향 rad — 뷰 회전용. 이동 전 기본 0(+X 향). */
    this.dir = 0;
    /** anim 의도 상태(§3.7) — 뷰 상태머신 입력. update에서만 변경. */
    this.anim = { name: 'walk', oneShot: false, seq: 0 };

    const start = positionAt(0);
    /** 월드 평면 좌표(계약 §3.7 — pos canonical, x/z proxy). */
    this.pos = { x: start.x, z: start.z };
  }

  get x() { return this.pos.x; }
  set x(v) { this.pos.x = v; }
  get z() { return this.pos.z; }
  set z(v) { this.pos.z = v; }

  /** @returns {boolean} 슬로우 활성 여부 — fx 청색 틴트(§3.7 계약 필드) */
  get slowed() {
    return this.slowTimer > 0;
  }

  /**
   * @returns {number} 현재 이동속도/기본 speed(0~1) — 뷰 walk 클립 timeScale(AC-36).
   *   물리는 이미 slowFactor로 반영됨. 뷰가 발 미끄럼 없이 걸음 속도를 맞추는 용도.
   */
  get walkScale() {
    return this.slowFactor;
  }

  /**
   * 경로 이동(슬로우 반영)·슬로우 타이머 감소·dir 갱신. 도착 판정은 combat이 처리.
   * three/DOM 접근 금지.
   * @param {number} dt - 고정 스텝(초)
   */
  update(dt) {
    if (!this.alive || this.reachedEnd) return;

    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) {
        this.slowTimer = 0;
        this.slowFactor = 1;
      }
    }

    const prevX = this.x;
    const prevZ = this.z;
    this.progress += this.speed * this.slowFactor * dt;
    const pos = positionAt(this.progress);
    this.x = pos.x;
    this.z = pos.z;
    if (pos.done) this.reachedEnd = true;

    if (this.x !== prevX || this.z !== prevZ) {
      this.dir = Math.atan2(this.z - prevZ, this.x - prevX);
    }
  }

  /**
   * 피해 적용. 사망 판정(hp≤0 → enemy:killed)은 combat이 담당.
   * @param {number} amount - 원 피해량
   * @param {'physical'|'magic'} damageType - magic은 armor 무시
   * @returns {number} 실제 적용된 피해
   */
  takeDamage(amount, damageType) {
    if (!this.alive || this.hp <= 0) return 0;
    const applied = damageType === 'magic' ? amount : Math.max(1, amount - this.armor);
    this.hp -= applied;
    return applied;
  }

  /**
   * 슬로우 적용/갱신. 비중첩 — 더 강한(낮은) factor 유지, 지속시간은 긴 쪽으로 갱신.
   * enemy:slowed 발행은 combat 책임.
   * @param {number} factor - 속도 배수 0~1 (slowResist 반영 전)
   * @param {number} duration - 초
   */
  applySlow(factor, duration) {
    const effective = factor + (1 - factor) * this.slowResist;
    this.slowFactor = this.slowTimer > 0 ? Math.min(this.slowFactor, effective) : effective;
    this.slowTimer = Math.max(this.slowTimer, duration);
  }
}
