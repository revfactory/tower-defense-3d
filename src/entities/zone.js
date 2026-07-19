/**
 * @module entities/zone (entity-dev) ── 로직 이식 (../tower-defense/src/entities/zone.js)
 *   adapted: draw 제거. 좌표 {x,y}→{x,z}. **three 금지.**
 * 지대 엔티티 — 캐논 Lv3 '화염 지대'(burning_ground) 장판. 계약 §3.7·§6.9.
 * 수치(duration/radius/tickInterval/tickDamage/damageType)는 전부 TOWERS[type].mechanism — 하드코딩 금지.
 * 틱 피해는 이벤트 미발행(스팸 방지, §6.9). 틱 사망은 combat이 enemy:killed 정상 발행. 시각은 fx(zone:created 구독).
 * 런타임 shape(§3.7): id, kind, pos{x,z}, x, z, radius, remaining, alive.
 */

let seq = 0;

export class Zone {
  /** false면 컬렉션에서 일괄 제거됨 (제거 직전 combat이 zone:expired 발행). */
  alive = true;

  /**
   * @param {'burning'} kind - 현재 'burning'만 존재
   * @param {number} x @param {number} z - 착탄 중심(unit)
   * @param {object} spec - TOWERS[type].mechanism 참조 {duration, radius, tickInterval, tickDamage, damageType}
   */
  constructor(kind, x, z, spec) {
    this.id = 'z' + (++seq);
    this.kind = kind;
    /** 월드 평면 좌표(계약 §3.7). */
    this.pos = { x, z };
    this.radius = spec.radius;
    this.duration = spec.duration;
    /** 남은 지속 시간 초 (§3.7 계약 필드). */
    this.remaining = spec.duration;
    this.tickInterval = spec.tickInterval;
    this.tickDamage = spec.tickDamage;
    this.damageType = spec.damageType;
    this.tickTimer = spec.tickInterval; // 첫 틱은 생성 tickInterval초 후
  }

  get x() { return this.pos.x; }
  set x(v) { this.pos.x = v; }
  get z() { return this.pos.z; }
  set z(v) { this.pos.z = v; }

  /**
   * 지속시간·틱 타이머 진행. 틱 도래 시 반환값으로 combat에 알린다 —
   * 범위 내 적 탐색·피해 적용·사망 처리는 combat 소관(entities는 systems를 모른다).
   * @param {number} dt - 고정 스텝(초)
   * @returns {boolean} 이번 스텝 피해 틱 발생 여부
   */
  update(dt) {
    if (!this.alive) return false;
    this.remaining -= dt;
    if (this.remaining <= 0) {
      this.remaining = 0;
      this.alive = false;
      return false;
    }
    this.tickTimer -= dt;
    if (this.tickTimer <= 0) {
      this.tickTimer += this.tickInterval;
      return true;
    }
    return false;
  }
}
