/**
 * @module entities/projectile (entity-dev) ── 로직 이식 (../tower-defense/src/entities/projectile.js)
 *   adapted: draw/get(assets) 제거. 좌표 {x,y}→{x,z}. angle→dir. **three 금지.**
 * 투사체 엔티티. 스펙은 TOWERS[type].projectile + {damage, damageType, towerType, mechanism}.
 * 명중 처리(피해·스플래시·슬로우·메커니즘)와 projectile:hit 발행은 combat — 투사체는 비행·도달 판정까지만.
 * 비행 규칙: 타겟 생존 중 유도(재조준), 사망 시 마지막 위치로 직진. 도달: 남은 거리 ≤ 스텝 이동량 + 타겟 반경.
 *
 * 3D 차분: 명중 판정은 XZ 평면(로직). 발사 높이·궤적 아치는 뷰/데이터 상수(로직 무관).
 *   런타임 shape(§3.7): pos{x,z}, x, z, dir, target, spec, alive.
 */

export class Projectile {
  /** false면 컬렉션에서 일괄 제거됨. */
  alive = true;

  /**
   * @param {object} spec - projectile 스펙 + {damage, damageType, towerType, mechanism}(발사 시점 수치)
   *   (§4.1) towerType은 발원 타워 타입 — combat이 명중 시 projectile:hit 페이로드로 전달.
   * @param {number} x @param {number} z - 발사 위치(타워 바닥 중심)
   * @param {any} target - 추적 대상(사망 시 마지막 위치로 직진)
   */
  constructor(spec, x, z, target) {
    this.spec = spec;
    /** 월드 평면 좌표(계약 §3.7 — pos가 canonical, x/z는 proxy). */
    this.pos = { x, z };
    this.target = target;
    /** 조준점 — 타겟 생존 중엔 매 스텝 재조준, 사망 시 마지막 위치로 고정. */
    this.aimX = target.x;
    this.aimZ = target.z;
    /** 진행 방향 rad(뷰 회전용). dir=0 = +X. */
    this.dir = Math.atan2(target.z - z, target.x - x);
  }

  get x() { return this.pos.x; }
  set x(v) { this.pos.x = v; }
  get z() { return this.pos.z; }
  set z(v) { this.pos.z = v; }

  /**
   * 타겟 추적 비행. 도달 시 명중 정보 반환 + alive=false.
   * @param {number} dt - 고정 스텝(초)
   * @returns {{target: any|null, x:number, z:number} | null} 도달 시 명중 정보(target null=헛방 도달), 아니면 null
   */
  update(dt) {
    if (!this.alive) return null;

    const tracking = this.target && this.target.alive && !this.target.reachedEnd;
    if (tracking) {
      this.aimX = this.target.x;
      this.aimZ = this.target.z;
    }

    const dx = this.aimX - this.x;
    const dz = this.aimZ - this.z;
    const dist = Math.hypot(dx, dz);
    const step = this.spec.speed * dt;
    const hitDist = tracking ? this.target.radius : 0;

    if (dist <= step + hitDist) {
      this.x = this.aimX;
      this.z = this.aimZ;
      this.alive = false;
      return { target: tracking ? this.target : null, x: this.x, z: this.z };
    }

    this.dir = Math.atan2(dz, dx);
    this.x += (dx / dist) * step;
    this.z += (dz / dist) * step;
    return null;
  }
}
