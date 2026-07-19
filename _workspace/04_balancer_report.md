# 밸런스 데이터 이식 리포트 — 크리스탈 가드 3D

- 작성: wave-balancer / 2026-07-19
- 태스크: #5 — 밸런스 데이터 이식 + sim 등가성 검증
- 입력: `_workspace/02_architect_architecture.md`(§1 단위 환산·§3 스키마), 원본 `../tower-defense/src/data/`·`scripts/sim.mjs`(읽기 전용), `td3d-balance-design` §0 이식 절차
- 결론: **원본의 검증된 밸런스를 훼손 없이 이식. `node scripts/sim.mjs` exit 0 + 원본과 전 결과 등가(기계 증명).**

---

## 0. 요약 (TL;DR)

원본 2D 밸런스는 백지 설계가 아니라 **이식 대상**이다. 계약 §1대로 **거리·속도·반경 필드만 ÷64**(1타일=1unit) 환산하고, HP·데미지·비용·보상·무단위 상수·웨이브·경제·점수는 **문자 단위 그대로** 복사했다. 로직이 단위 불가지이므로(모든 판정이 비율 또는 그리드 좌표) ÷64는 분자·분모에서 상쇄되어 시뮬 결과가 불변이어야 한다 — 이를 `sim.mjs` 재실행으로 검증했고, **원본과 실패 웨이브·골드 수지·킬존 밴드·점수 비중이 전부 동일**했다.

- 환산 계수: **÷64** (원본 TILE_SIZE=64px = 1타일 = 1unit). team-lead·아키텍트·디렉터 합의 확정. 스킬 §0의 "1/48"은 원본이 code-standards 기본 48px를 64px로 오버라이드했으므로 정정된 값.
- 3D 고유 차분 재보정: **없음.** 경로 기하(waypoints)·레벨 구성이 원본과 문자 단위 동일(map-designer 이식)이라 §3 모델 재보정이 불필요. 순수 이식으로 등가 달성.

---

## 1. 단위 환산 표 (전수 — 계약 §1)

### 1.1 `data/towers.js` — 거리·속도·반경 ÷64

| 타워 | 필드 | 원본(px) | 3D(unit) |
|---|---|---|---|
| arrow | projectile.speed | 480 | 7.5 |
| arrow | Lv1 range | 160 | 2.5 |
| arrow | Lv2 range | 168 | 2.625 |
| arrow | Lv3 range | 176 | 2.75 |
| cannon | projectile.speed | 300 | 4.6875 |
| cannon | projectile.splashRadius | 72 | 1.125 |
| cannon | Lv1 range | 130 | 2.03125 |
| cannon | Lv2 range | 138 | 2.15625 |
| cannon | Lv2 splashRadius | 90 | 1.40625 |
| cannon | Lv3 range | 145 | 2.265625 |
| cannon | Lv3 splashRadius | 104 | 1.625 |
| cannon | mechanism.radius (burning_ground) | 84 | 1.3125 |
| frost | projectile.speed | 360 | 5.625 |
| frost | Lv1 range | 150 | 2.34375 |
| frost | Lv2 range | 155 | 2.421875 |
| frost | Lv3 range | 160 | 2.5 |
| frost | mechanism.radius (frost_nova) | 96 | 1.5 |
| arcane | projectile.speed | 420 | 6.5625 |
| arcane | Lv1 range | 230 | 3.59375 |
| arcane | Lv2 range | 265 | 4.140625 |
| arcane | Lv3 range | 300 | 4.6875 |

### 1.2 `data/enemies.js` — 속도·반경 ÷64

| 적 | speed(px→unit) | radius(px→unit) |
|---|---|---|
| goblin | 90 → 1.40625 | 13 → 0.203125 |
| orc | 65 → 1.015625 | 15 → 0.234375 |
| steel_brute | 45 → 0.703125 | 17 → 0.265625 |
| wasp_runner | 140 → 2.1875 | 13 → 0.203125 |
| stone_golem | 36 → 0.5625 | 28 → 0.4375 |

*모든 값이 64=2⁶로 나뉜 정수라 유한소수로 정확히 떨어짐 — 부동소수 오차 없음.*

### 1.3 폐지 필드 (뷰 소관 — 로직 미사용, 계약 §1)
- `towers.js` `projectile.size`(4종), `enemies.js` `size`(5종) 제거. 3D 시각 스케일은 GLB 지오메트리 + GDD 높이표(§4)에서 온다.

### 1.4 환산 안 함 (무단위 — 문자 단위 그대로)
- towers/enemies: cost, damage, cooldown, hp, armor, reward, livesCost, slowResist, isBoss, mechanism의 duration/tickInterval/tickDamage/chargeTime/maxBonus/maxStacks/stackFactor/damageType.
- `data/waves.js`(WAVES + STAGE_WAVES), `data/balance.js`(BALANCE + STAGE_BALANCE), `data/scoring.js`(SCORING) — **전 필드 무단위. 원본 그대로 복사.**

### 1.5 `scripts/sim.mjs` — 단위 일관 이식(px 리터럴 3곳만 단위 상대값으로)
sim은 판정이 비율(effPerGold·exposure=pathLen/speed·enemyEhp)이거나 그리드 좌표라 ÷64가 상쇄된다. px를 직접 담던 리터럴 3곳만 단위 상대값으로 이식 — **원본(tileSize 64)에서 이전 값과 정확히 동일, 3D(tileSize 1)에서 자동 환산**:

| 위치 | 원본 리터럴 | 이식 후 | 원본 평가 | 3D 평가 |
|---|---|---|---|---|
| `pathLenOf` 폴백 | `40 * 64` | `40 * (level?.tileSize ?? 1)` | 40×64 | 40×1 |
| `buildScatterQueue` 샘플 스텝 | `seg / 32` | `seg / (ts / 2)` | seg/32 | seg/0.5 |
| `buildScatterQueue` 커버 반경 | `160 * 160` | `covR*covR`, `covR = TOWERS.arrow.levels[0].range` | 160² | 2.5² |

그 외 봇 액션 큐(SCATTER/KILLZONE/스테이지별)는 전부 그리드 col/row(무단위) — 불변. 경로 길이 표시 라벨만 `px` → `unit`로 변경(1728px → 27unit).

---

## 2. 원본 대조 — 등가성 검증 (기계 증명)

`../tower-defense && node scripts/sim.mjs`(원본)와 `tower-defense-3d && node scripts/sim.mjs`(3D)를 각각 실행해 전 항목 대조. **모든 판정값 동일.**

| 항목 | 원본 | 3D | 일치 |
|---|---|---|---|
| Part1 무전략 상한 비율 W1~10 | 1.11/1.19/1.14/0.86/0.82/0.83/0.60/0.56/0.52/0.83 | 동일 | ✓ |
| Part1 킬존 상한 비율 W1~10 | 1.98/2.12/2.02/1.53/1.45/1.71/1.28/0.99/0.99/1.57 | 동일 | ✓ |
| **Part2 A 산개 무전략 실패 웨이브** | **W6** (누수 2/6/1/4/5) | **W6** (동일 누수) | ✓ |
| Part2 B 도배 무업글 실패 웨이브 | W8 | W8 | ✓ |
| **Part2 C 킬존 최적** | **클리어 잔여 11/20** (W8누수5·W9누수3) | **클리어 11/20** (동일) | ✓ |
| Part4 bramble_fork 킬존 C | 클리어 70% | 70% | ✓ |
| Part4 twin_snake 킬존 C | 클리어 60% | 60% | ✓ |
| Part4 narrow_gate 킬존 C | 클리어 60% | 60% | ✓ |
| Part4 last_ridge 킬존 C | 클리어 50% | 50% | ✓ |
| Part4 무전략 A 실패(S2~5) | W2/W2/W3/W2 | 동일 | ✓ |
| **Part2 골드 수지 — 킬존 C 잔여 골드** | **258** | **258** | ✓ |
| Part3 검증 항목 | 48/48 PASS, exit 0 | 48/48 PASS, exit 0 | ✓ |
| Part5 점수 total(무피해 20라·258골드) | 2713 (처치1463/웨이브612/라이프600/골드38) | 2713 (동일) | ✓ |
| 스테이지 1 경로 길이 | 1728px | 27unit (= 1728÷64, 등가) | ✓ |

**결론:** ÷64 환산 후 시뮬 결과가 원본과 완전 일치. 실패 웨이브·골드 수지·킬존 밴드·점수 배점 전부 동일 → 환산 오류 없음, 검증된 밸런스 무손실 이식 확인.

---

## 3. 완료 게이트 (계약 §10.4)

```
$ node --check src/data/{towers,enemies,waves,balance,scoring}.js scripts/sim.mjs → 전부 OK
$ grep -rl "from 'three'" src/data → (없음) 로직·뷰 분리 게이트 통과
$ node scripts/sim.mjs; echo $? → ✔ 전 항목 통과 (48항목) / EXIT=0
```

## 4. 튜닝 이력

**없음 (순수 이식).** 3D 고유 차분(경로 길이 변화·신규 레벨) 부재로 재보정 불필요. 원본 밸런스를 단위 환산만으로 이식했고 sim 등가성으로 무변이 확인. 향후 playtester 실플레이 체감이 수치 모델보다 우선하며, 체감 리포트 수신 시 `td3d-balance-design` §6 이터레이션 규칙(1~2축·전→후·사유·시뮬)으로 대응한다.

## 5. 산출물

- `src/data/towers.js` — TOWERS 4종 (거리·속도·반경 ÷64, size 폐지)
- `src/data/enemies.js` — ENEMIES 5종 (속도·반경 ÷64, size 폐지)
- `src/data/waves.js` — WAVES + STAGE_WAVES (무단위 그대로)
- `src/data/balance.js` — BALANCE + STAGE_BALANCE (무단위 그대로)
- `src/data/scoring.js` — SCORING (무단위 그대로)
- `scripts/sim.mjs` — 헤드리스 시뮬 (단위 일관 이식, 실엔진 구동, exit 0)

## 6. 의존 관계 메모

- sim Part 2/4(실엔진 봇)는 `src/systems/{combat,waves,economy}`·`src/entities/*`(entity-dev, 태스크 #4)와 `src/map/{grid,path}`·`src/data/levels.js`(map-designer, 태스크 #3)를 헤드리스 구동한다. 검증 시점 두 이식 모두 가용·정상 동작 → 실엔진 봇이 원본과 동일 결과 산출. 이후 이들 모듈 변경 시 `node scripts/sim.mjs` exit 0을 밸런스 회귀 게이트로 재확인해야 함(계약 §10.4-5).
