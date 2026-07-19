/**
 * @module entities/tower (entity-dev) ── 로직 이식 (../tower-defense/src/entities/tower.js)
 *   adapted: draw/animClock/attackStart/animPhase/vis/_frameOf/_blit/_animKey 제거 → anim 의도 + dir.
 *   좌표 {x,y}→{x,z}. gridToPx→gridToWorld. getAnim import 제거. **three 금지.**
 * 타워 엔티티. 수치는 전부 src/data/towers.js — 매직 넘버 금지.
 * 런타임 shape(계약 §3.7): id, type, col, row, pos{x,z}, x, z, dir, level, invested, anim, alive.
 * 타겟팅 First — 사거리 내 progress 최대 적. 사거리 판정: 중심 거리 ≤ range + enemy.radius (unit).
 *
 * 3D 차분:
 *  - 스프라이트 상태머신(animClock/attackStart/_frameOf/vis)·draw() **전부 제거** — 뷰(entityview)가 AnimationMixer로 재생.
 *  - `anim = {name:'idle'|'attack', oneShot, seq}` 의도 상태만 소유(update에서만 변경). 발사 시 name='attack'·oneShot=true·seq++.
 *    클립 재생·믹서는 뷰 전유 — 로직은 클립 존재조차 모른다.
 *  - `dir`(포탑 조준 rad) — 발사 시 타겟 방향으로 갱신(뷰가 포탑 회전에 사용 — AC-35). dir=0 = +X.
 *  - 진화 크로스페이드 타이밍(EVOLVE_DURATION/evolveTimer/evolvePrevLevel)은 뷰 소관(tower:upgraded 구독) — 로직에서 제거.
 *    upgrade()는 즉시 신규 수치만 반영(연출은 뷰). 발사 위치는 pos{x,z}(바닥), 발사 높이·아치는 뷰/데이터 상수.
 * 유지(원본 로직 불변): 타겟팅 전략, Lv3 메커니즘(rapid_volley/burning_ground/frost_nova/overcharge),
 *   Lv2 축 오버라이드(splashRadius/slow getter), notifyHit/notifyEnemyKilled, overcharge idleTime.
 */

import { TOWERS } from '../data/towers.js';
import { BALANCE } from '../data/balance.js';
import { gridToWorld } from '../map/grid.js';
import { Projectile } from './projectile.js';

const MAX_LEVEL = 3;

let seq = 0;

/**
 * 교체 가능한 타겟팅 전략. (candidates, tower) → Enemy.
 * candidates는 사거리 내 생존 적 1마리 이상 보장 (필터는 Tower가 수행).
 * 기본값은 first (계약 §10.3 확정 — 타겟 모드 전환 UI는 MVP 제외).
 */
export const TARGETING = {
  /** 경로 진행도 최대 (최전방) */
  first: (candidates) =>
    candidates.reduce((a, b) => (b.progress > a.progress ? b : a)),
  /** 경로 진행도 최소 (최후방) */
  last: (candidates) =>
    candidates.reduce((a, b) => (b.progress < a.progress ? b : a)),
  /** 타워 중심에서 최근접 */
  nearest: (candidates, tower) =>
    candidates.reduce((a, b) =>
      (b.x - tower.x) ** 2 + (b.z - tower.z) ** 2 <
      (a.x - tower.x) ** 2 + (a.z - tower.z) ** 2
        ? b
        : a
    ),
  /** 현재 HP 최대 */
  strongest: (candidates) =>
    candidates.reduce((a, b) => (b.hp > a.hp ? b : a)),
};

export class Tower {
  /** false면 컬렉션에서 일괄 제거됨. */
  alive = true;

  /**
   * @param {'arrow'|'cannon'|'frost'|'arcane'} type - TOWERS 키
   * @param {number} col @param {number} row - 그리드 위치 (점유는 combat이 grid.occupy로)
   */
  constructor(type, col, row) {
    const def = TOWERS[type];
    if (!def) throw new Error(`[tower] 정의되지 않은 타워 타입: ${type}`);
    this.id = 't' + (++seq);
    this.type = type;
    this.def = def;
    this.col = col;
    this.row = row;
    const w = gridToWorld({ col, row });
    /** 월드 평면 좌표(타일 중심, 계약 §3.7 — pos canonical, x/z proxy). */
    this.pos = { x: w.x, z: w.z };

    this.level = 1;
    /** 총 투자 골드 (건설+업그레이드 누계) — 환불 계산 근거 (§3.7). */
    this.invested = def.levels[0].cost;

    this.cooldownTimer = 0;
    /** 교체 가능 — TARGETING의 함수 참조를 할당. */
    this.targeting = TARGETING.first;

    /** overcharge: 마지막 발사 후 경과 시간 (매 발사 시 0 리셋). */
    this.idleTime = 0;
    /** rapid_volley: 연속 명중 스택·추적 대상 id — combat이 notifyHit/notifyEnemyKilled로 갱신. */
    this.volleyStacks = 0;
    this.volleyTargetId = null;

    /** 포탑 조준 방향 rad — 발사 시 타겟 방향으로 갱신(뷰가 포탑 회전에 사용 — AC-35). */
    this.dir = 0;
    /** anim 의도 상태(§3.7) — 뷰 AnimationMixer 상태머신 입력. update에서만 변경.
     *  base='idle'(루프), 발사 시 name='attack'·oneShot=true·seq++(뷰가 LoopOnce 재생 후 idle 복귀). */
    this.anim = { name: 'idle', oneShot: false, seq: 0 };
  }

  get x() { return this.pos.x; }
  set x(v) { this.pos.x = v; }
  get z() { return this.pos.z; }
  set z(v) { this.pos.z = v; }

  /** @returns {{cost:number, damage:number, range:number, cooldown:number}} 현재 레벨 수치 (+선택 오버라이드) */
  get stats() {
    return this.def.levels[this.level - 1];
  }

  /** @returns {number} 현재 사거리 unit — ui/placement·panel의 사거리 원용 */
  get range() {
    return this.stats.range;
  }

  /** @returns {object|null} Lv3에서만 활성인 고유 메커니즘 (§3.1). 데이터에 없으면 null */
  get mechanism() {
    return this.level === MAX_LEVEL ? this.def.mechanism ?? null : null;
  }

  /** @returns {number} 유효 스플래시 반경 — levels[i].splashRadius 오버라이드 우선 (cannon Lv2 축) */
  get splashRadius() {
    return this.stats.splashRadius ?? this.def.projectile.splashRadius;
  }

  /** @returns {{factor:number, duration:number}|null} 유효 슬로우 — levels[i].slow 오버라이드 우선 (frost 축) */
  get slow() {
    return this.stats.slow ?? this.def.projectile.slow;
  }

  /** @returns {number|null} 다음 레벨 비용. 레벨 3이면 null (업그레이드 불가) */
  get upgradeCost() {
    return this.level < MAX_LEVEL ? this.def.levels[this.level].cost : null;
  }

  /** @returns {number} 판매 환불액 = floor(invested * BALANCE.sellRatio) */
  get sellRefund() {
    return Math.floor(this.invested * BALANCE.sellRatio);
  }

  /** 레벨 +1, invested 누적. 비용 검증은 combat 책임. 전투 수치 즉시 반영(진화 연출은 뷰 tower:upgraded 구독). */
  upgrade() {
    if (this.level >= MAX_LEVEL) return;
    this.invested += this.def.levels[this.level].cost;
    this.level += 1;
  }

  /**
   * (Lv3 rapid_volley) 이 타워의 투사체가 직격 대상에 명중 — combat이 호출 (AC-23).
   * 현재 스택 대상과 일치하는 명중마다 +1스택(상한 maxStacks).
   * 대상 귀속·변경 초기화는 발사 시점(update)이 단일 소유 — 대상 전환 후 도착한
   * 이전 대상행 투사체가 스택 귀속을 바꾸지 않는다.
   * @param {any} target - 직격 대상 (명중 시점 생존)
   */
  notifyHit(target) {
    const mech = this.mechanism;
    if (!mech || mech.type !== 'rapid_volley' || !target) return;
    if (target.id === this.volleyTargetId) {
      this.volleyStacks = Math.min(this.volleyStacks + 1, mech.maxStacks);
    }
  }

  /**
   * (Lv3 rapid_volley) 이 타워의 투사체로 적 사망 — combat이 호출.
   * 추적 대상 사망 시 스택 0으로 초기화 (AC-23).
   * @param {any} enemy
   */
  notifyEnemyKilled(enemy) {
    if (enemy && enemy.id === this.volleyTargetId) {
      this.volleyStacks = 0;
      this.volleyTargetId = null;
    }
  }

  /**
   * 쿨다운 진행·타겟 선정. 발사가 일어나면 생성할 투사체를 반환하고 anim.name='attack'·seq++·dir 갱신.
   * three/DOM/에셋 접근 금지. 발사 스펙에 towerType·mechanism·effectiveDamage 실기(combat이 착탄 해석).
   * @param {number} dt - 고정 스텝 (초)
   * @param {any[]} enemies - 생존 적 (combat이 전달)
   * @returns {import('./projectile.js').Projectile | null} 발사 시 투사체, 아니면 null
   */
  update(dt, enemies) {
    this.idleTime += dt;
    this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    if (this.cooldownTimer > 0) return null;

    const { range, damage, cooldown } = this.stats;
    const candidates = [];
    for (const e of enemies) {
      if (!e.alive || e.reachedEnd) continue;
      const reach = range + e.radius;
      if ((e.x - this.x) ** 2 + (e.z - this.z) ** 2 <= reach * reach) {
        candidates.push(e);
      }
    }
    if (candidates.length === 0) return null;

    const target = this.targeting(candidates, this);

    // Lv3 메커니즘 반영 (§3.1 공식 — 수치는 전부 data)
    const mech = this.mechanism;
    let effectiveCooldown = cooldown;
    let effectiveDamage = damage;
    if (mech && mech.type === 'rapid_volley') {
      // 대상 변경 초기화는 발사 시점 — 명중 시점까지 미루면 이전 대상의 스택이
      // 새 대상 첫 발 간격에 이월된다 (AC-23: 대상 변경/사망 시 기본 공속 복귀).
      if (target.id !== this.volleyTargetId) {
        this.volleyTargetId = target.id;
        this.volleyStacks = 0;
      }
      effectiveCooldown = cooldown * mech.stackFactor ** this.volleyStacks;
    } else if (mech && mech.type === 'overcharge') {
      effectiveDamage = Math.round(
        damage * (1 + Math.min(this.idleTime / mech.chargeTime, 1) * mech.maxBonus)
      );
    }

    this.cooldownTimer = effectiveCooldown;
    this.idleTime = 0;

    // 포탑 조준: 발사 순간 타겟 방향으로 dir 갱신 (뷰가 포탑 상부를 회전 — AC-35).
    this.dir = Math.atan2(target.z - this.z, target.x - this.x);
    // anim 의도: attack one-shot 트리거 — seq++로 뷰가 처음부터 재생(연사 AC-35), 종료 후 뷰가 idle 복귀.
    this.anim.name = 'attack';
    this.anim.oneShot = true;
    this.anim.seq += 1;

    const proj = new Projectile(
      {
        ...this.def.projectile,
        splashRadius: this.splashRadius,
        slow: this.slow,
        damage: effectiveDamage,
        damageType: this.def.damageType,
        towerType: this.type, // §4.1 — projectile:hit.towerType 발원. combat이 페이로드로 전달
        mechanism: mech, // null = 메커니즘 없음. 착탄 해석은 combat
      },
      this.x,
      this.z,
      target
    );
    proj.sourceTower = this; // rapid_volley 명중 통지용 역참조 (내부 필드 — 비계약)
    return proj;
  }
}
