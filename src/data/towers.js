/**
 * @module data/towers (wave-balancer) ── 로직 이식 (../tower-defense/src/data/towers.js, adapted: 거리·속도 ÷64)
 * 타워 4종 정의. 스키마·필드명은 계약 §3.1 — 문자 단위 준수, 변경 불가. 매직 넘버 거주지.
 *
 * 단위(§1): 거리·속도만 원본 px ÷ 64 → world unit. damage/cost/cooldown/시간은 무단위(그대로).
 *   환산 대상: levels[].range, levels[].splashRadius, projectile.speed, projectile.splashRadius, mechanism.radius.
 *   폐지: projectile.size(뷰 소관).
 *
 * @typedef {Object} TowerLevelSpec
 * @property {number} cost      [0]=건설, [1][2]=업그레이드 비용
 * @property {number} damage    발사 1회 피해(frost 0 허용)
 * @property {number} range     사거리 반경 unit (원본 px ÷ 64)
 * @property {number} cooldown  발사 간격 초(공속=1/cooldown)
 * @property {number} [splashRadius] (선택) 레벨 오버라이드 unit — cannon Lv2 축
 * @property {{factor:number, duration:number}} [slow] (선택) 레벨 오버라이드 — frost 축
 *
 * @typedef {Object} MechanismSpec  Lv3 해금 메커니즘(level===3만 활성). type별 union.
 *   rapid_volley{maxStacks, stackFactor} / burning_ground{duration, radius(÷64), tickInterval, tickDamage, damageType} /
 *   frost_nova{radius(÷64)} / overcharge{chargeTime, maxBonus}. nameKo·desc(패널 1줄) 포함.
 *
 * @typedef {Object} TowerDef
 * @property {'arrow'|'cannon'|'frost'|'arcane'} id
 * @property {string} name @property {string} nameKo
 * @property {[string,string,string]} assetKeys  tower_{id}_lv{n} (§4 GLB 키)
 * @property {'physical'|'magic'} damageType      magic은 armor 무시
 * @property {{assetKey:string, speed:number, splashRadius:number, slow:object|null}} projectile
 * @property {[TowerLevelSpec,TowerLevelSpec,TowerLevelSpec]} levels
 * @property {MechanismSpec} mechanism
 *
 * GDD 구속(불변): arrow=최저가·최고 공속 / cannon=스플래시 / frost=슬로우 / arcane=최고가·최장 사거리·magic (AC-09).
 * 이식 지침: 원본 값 복사 후 거리·속도 필드만 ÷64. sim.mjs exit 0으로 등가 검증.
 */

/** @type {Record<'arrow'|'cannon'|'frost'|'arcane', TowerDef>} */
export const TOWERS = {
  // 기준 타워 — DPS/골드 효율 1.0 기준점. 최저가·최고 공속 (AC-09)
  // v2 축=공속: cd 0.70→0.50→0.45 — Lv2 공속 +40% > 데미지 +25% (축이 수치로 읽히도록).
  // 레벨별 DPS 11.4/20.0/33.3 = v1 등가 (AC-37 회귀 보존)
  arrow: {
    id: 'arrow',
    name: 'Arrow Tower',
    nameKo: '애로우 타워',
    assetKeys: ['tower_arrow_lv1', 'tower_arrow_lv2', 'tower_arrow_lv3'],
    damageType: 'physical',
    projectile: {
      assetKey: 'proj_arrow',
      speed: 7.5,          // 480px ÷ 64
      splashRadius: 0,
      slow: null
    },
    levels: [
      { cost: 50, damage: 8,  range: 2.5,   cooldown: 0.7 },   // range 160px ÷ 64
      { cost: 40, damage: 10, range: 2.625, cooldown: 0.5 },   // range 168px ÷ 64
      { cost: 60, damage: 15, range: 2.75,  cooldown: 0.45 }   // range 176px ÷ 64
    ],
    // 최대 가속 DPS 15/(0.45×0.88⁴) = 55.6 — arcane Lv3 상시 69.5 미만 (§12.1 저격 침범 금지).
    // 스택은 대상 변경·사망 시 초기화 → 물량전에선 발동 자체가 어렵다 (단일딜 정체성)
    mechanism: {
      type: 'rapid_volley',
      nameKo: '속사 가속',
      desc: '같은 적 연속 명중마다 공속 증가 (최대 4중첩), 대상이 바뀌면 초기화',
      maxStacks: 4,
      stackFactor: 0.88
    }
  },
  // 물량전 카운터 — v2 축=스플래시 반경: 72→90→104 (단일 DPS는 완만 19.4/32,
  // 면적 배율 반영 시 크라우드 DPS는 v1 등가). Lv3 직격을 v1보다 낮춰 화염 지대 몫 확보
  cannon: {
    id: 'cannon',
    name: 'Cannon Tower',
    nameKo: '캐논 타워',
    assetKeys: ['tower_cannon_lv1', 'tower_cannon_lv2', 'tower_cannon_lv3'],
    damageType: 'physical',
    projectile: {
      assetKey: 'proj_cannonball',
      speed: 4.6875,        // 300px ÷ 64
      splashRadius: 1.125,  // 72px ÷ 64
      slow: null
    },
    levels: [
      { cost: 90,  damage: 22, range: 2.03125,   cooldown: 1.6 },                            // range 130px ÷ 64
      { cost: 72,  damage: 30, range: 2.15625,   cooldown: 1.55, splashRadius: 1.40625 },    // range 138px, splash 90px ÷ 64
      { cost: 108, damage: 48, range: 2.265625,  cooldown: 1.5,  splashRadius: 1.625 }       // range 145px, splash 104px ÷ 64
    ],
    // 틱 DPS 4/0.5 = 8 < 직격 DPS 48/1.5 = 32 (§12.1 — 주 딜은 착탄).
    // damageType 'magic': 정액 armor 감산이 저틱 피해를 잠식하는 것 방지 (브루트 위에서도 장판이 유효)
    mechanism: {
      type: 'burning_ground',
      nameKo: '화염 지대',
      desc: '착탄 지점에 3초간 불장판 — 위를 지나는 적에게 지속 피해',
      duration: 3.0,
      radius: 1.3125,       // 84px ÷ 64
      tickInterval: 0.5,
      tickDamage: 4,
      damageType: 'magic'
    }
  },
  // 군중 제어 — v2 축=슬로우 오버라이드: {0.5,2.0}→{0.45,2.6}→{0.4,3.2}. 딜·공속은 거의 정체
  // (붙잡는 힘이 자라는 서포터 정체성 — GDD §12.1)
  frost: {
    id: 'frost',
    name: 'Frost Tower',
    nameKo: '프로스트 타워',
    assetKeys: ['tower_frost_lv1', 'tower_frost_lv2', 'tower_frost_lv3'],
    damageType: 'physical',
    projectile: {
      assetKey: 'proj_frost_orb',
      speed: 5.625,         // 360px ÷ 64
      splashRadius: 0,
      slow: { factor: 0.5, duration: 2.0 }
    },
    levels: [
      { cost: 60, damage: 2, range: 2.34375,   cooldown: 1.0 },                                          // range 150px ÷ 64
      { cost: 48, damage: 2, range: 2.421875,  cooldown: 0.95, slow: { factor: 0.45, duration: 2.6 } },  // range 155px ÷ 64
      { cost: 72, damage: 3, range: 2.5,       cooldown: 0.9,  slow: { factor: 0.4,  duration: 3.2 } }   // range 160px ÷ 64
    ],
    // 반경 1.5 ≤ cannon Lv3 splashRadius 1.625 (§12.1 구속, 원본 96 ≤ 104 px). 단일 투사체 CC의 열차 한계
    // (v1 리포트 실증: 9마리 중 2마리만 유지)를 Lv3 투자로 해소 — slowResist 규칙(§8) 그대로
    mechanism: {
      type: 'frost_nova',
      nameKo: '빙결 파동',
      desc: '명중 시 주변 적 전체에 슬로우 확산',
      radius: 1.5           // 96px ÷ 64
    }
  },
  // 중갑 카운터 — v2 축=사거리: 230→265→300 (최장 사거리 정체성 — AC-09).
  // Lv3 기본 데미지를 120으로 낮춰 과충전 상시 보정(+27.5%) 포함 시 v1 등가(≈69.5 DPS)
  arcane: {
    id: 'arcane',
    name: 'Arcane Tower',
    nameKo: '아케인 타워',
    assetKeys: ['tower_arcane_lv1', 'tower_arcane_lv2', 'tower_arcane_lv3'],
    damageType: 'magic',
    projectile: {
      assetKey: 'proj_arcane_bolt',
      speed: 6.5625,        // 420px ÷ 64
      splashRadius: 0,
      slow: null
    },
    levels: [
      { cost: 140, damage: 60,  range: 3.59375,   cooldown: 2.4 },   // range 230px ÷ 64
      { cost: 112, damage: 88,  range: 4.140625,  cooldown: 2.3 },   // range 265px ÷ 64
      { cost: 168, damage: 120, range: 4.6875,    cooldown: 2.2 }    // range 300px ÷ 64
    ],
    // 상시 왜곡 상한: 연사 중 idle=cooldown 2.2 → 보정 = min(2.2/8, 1)×1.0 = +27.5% (≤35% 상한).
    // 완충 첫 발 = 240 (연사 중 153 대비 1.57배 — AC-26 육안 판정 가능). 다중 타겟화 없음 (§12.1)
    mechanism: {
      type: 'overcharge',
      nameKo: '과충전',
      desc: '대기 시간에 비례해 다음 발 피해 증폭 (최대 2배)',
      chargeTime: 8.0,
      maxBonus: 1.0
    }
  }
};
