# 아키텍처 계약 문서 — 크리스탈 가드 3D (Crystal Guard 3D)

- 작성: system-architect / 2026-07-19
- 입력: `_workspace/01_director_gdd.md` (GDD v1.0, D1~D8, AC-01~46), `_workspace/00_input.md`, `td3d-code-standards` 스킬, 원본 코드베이스 `../tower-defense/`(읽기 전용) + 원본 계약 `../tower-defense/_workspace/02_architect_architecture.md`
- 상태: v1.0 확정. **이 문서는 모든 모듈 경계의 단일 출처다. 여기 없는 결합은 버그로 간주한다.**
- 변경 절차: 인터페이스 변경이 필요하면 system-architect에게 요청 → 본 문서 갱신 + 영향 에이전트 통지 후에만 구현. §계약 변경 이력에 기록.

**핵심 원칙 (GDD 계승 vs 리뉴얼):** 규칙·수치·밸런스·경로 기하·점수·저장은 **원본 그대로 계승**(로직·데이터·sim 이식). 표현 — 지오메트리·시점·조명·그림자·애니메이션·이펙트 — 만 **진짜 3D로 리뉴얼**. 로직·뷰 분리가 제1 불변식이다.

---

## 0. 핵심 확정 사항 (요약)

| 항목 | 확정값 | 사유 |
|---|---|---|
| 좌표계 | **XZ 평면 바닥, Y가 위**(three.js 표준). 로직 위치 = `{x, z}` 스칼라 | td3d-code-standards. 로직은 순수 JS — three 불가지 |
| 그리드 | **15열 × 10행, 1타일 = 1 world unit** | GDD·code-standards. 원본 15×10 계승 |
| 원점 | 그리드 (0,0) 타일의 **좌상단 모서리** = world (0,0). 필드는 x∈[0,15], z∈[0,10] | code-standards 기본. 타일 중심 = (col+0.5, row+0.5) |
| **단위 환산 계수** | **px → unit = ÷ 64** (원본 1타일 64px = 1 unit). **1/48 아님** | 원본은 code-standards 기본값(48px)을 64px로 오버라이드함(원본 §2). "1타일=1unit"이 이 계수를 강제. team-lead 지시 "1/48"은 착오로 판정 — §단위 환산 참조 |
| 카메라 | **쿼터뷰 PerspectiveCamera**, fov 45, 앙각 ≈55°(불변), **방위각 90° 스냅 회전 좌/우**(연출 트윈 ~0.3s), ±15% 줌만 | GDD D3·AC-28(v1.2 개정). 자유 궤도·팬 금지 — 스냅 회전만. 조명·그림자는 월드 고정 |
| 게임 루프 | 고정 타임스텝 1/60초, 배속은 누적량에 곱함 | 원본 계승(불변). sim ≡ 실플레이 |
| 로직·뷰 분리 | `map`·`entities`·`systems`·`data`는 three import 0건 | 제1 불변식. sim 재사용·부분 재실행(AC-44) |
| 애니메이션 | GLB 내장 트랜스폼 클립(idle/attack/walk). 클립 부재 시 절차 트윈 강등 | GDD D7. 뷰가 AnimationMixer 소유 |
| 에셋 폴백 | GLB 부재 → 프리미티브, 클립 부재 → 절차 트윈. 게임은 에셋 없이 실행 | GDD D7·AC-41 |
| 이벤트 계약 | 원본 43종 계승 + **3D 신규 1종(`ui:camera-rotate`)** = **44종**. 변경 7종(좌표 `x,y`→`x,z`) | 규칙 이벤트 불변. 카메라 회전은 뷰 제어(v1.2) |
| 실행 | `python3 -m http.server 8000` → `http://localhost:8000` | ES 모듈 CORS |
| 배포 | GitHub Pages — 상대 경로만(선행 `/` 금지), 루트 `.nojekyll`, 소문자 snake_case | AC-45 |

---

## 1. 단위 환산 (원본 px → 3D world unit) — wave-balancer 필독

**계수: `unit = px / 64`** (원본 TILE_SIZE=64px = 1타일 = 1 unit).

로직은 단위 불가지다 — 모든 거리·속도가 **같은 단위**이면 게임은 동일하게 굴러간다. 따라서 데이터의 거리/속도 필드만 ÷64로 환산하면 원본 밸런스가 그대로 보존된다(비율 불변 → sim 결과 동일).

**환산 대상 (÷64):**

| 파일 | 필드 |
|---|---|
| `data/towers.js` | `levels[].range`, `levels[].splashRadius`, `projectile.speed`, `projectile.splashRadius`, `mechanism.radius`(burning_ground·frost_nova) |
| `data/enemies.js` | `speed`, `radius` |

**환산 안 함 (단위 없음 — 그대로):** damage, cost, cooldown, HP, armor, reward, livesCost, slowResist, hpMultiplier, count, interval(초), delay(초), duration(초), chargeTime(초), tickInterval(초), tickDamage, stackFactor, maxStacks, maxBonus, bonus, startGold, startLives, sellRatio, 점수 배점 전체.

**폐지 (뷰 소관 — 로직 미사용):** `projectile.size`, `enemy.size`(원본의 스프라이트 드로우 크기 px). 3D 시각 스케일은 GLB 지오메트리 + GDD 높이표(§4)에서 온다. 데이터에서 제거하거나 뷰 폴백 힌트로만 남긴다(로직은 참조 금지).

**환산 예시 (검산):** arrow Lv1 range 160px → **2.5u** / goblin speed 90px/s → **1.406u/s** / cannon splash 72px → **1.125u** / goblin radius 13px → **0.203u** / crystal_valley 경로 1728px → **27u**. 모두 15×10 필드에서 합리적.

**sim 불변 보장:** sim.mjs Part 1(이론 모델)은 `effPerGold`(무단위)·`exposure = pathLen/speed`(÷64가 분자·분모 상쇄)로 **비율 불변**. Part 2/4(실엔진 봇)는 환산된 data + 이식된 entities/systems를 그대로 구동 → 킬존 밴드 동일. wave-balancer가 `node scripts/sim.mjs` exit 0로 회귀 무변이를 기계 증명.

---

## 2. 모듈 맵 (①) — 디렉토리·책임·소유

```
tower-defense-3d/
├── index.html               # 진입점 + import map + DOM 컨테이너 (architect 소유 — §DOM ID)
├── .nojekyll                # Pages Jekyll 비활성 (architect)
├── css/style.css            # 레이아웃 시드 (architect 제공 → ui-dev 소유)
├── vendor/                  # three.module.min.js + three/addons/(GLTFLoader,SkeletonUtils) + anime.esm.min.js (engine-dev)
├── assets/
│   ├── manifest.js          # GLB 키→경로·클립·아이콘 단일 출처 (architect 소유, §4와 1:1)
│   ├── models/{towers,enemies,projectiles,map,deco}/*.glb   # (asset-modeler)
│   └── icons/*.png          # 타워 12 상점 아이콘 렌더 (asset-modeler)
├── src/
│   ├── main.js              # 부트스트랩 + 상태 머신 + 스테이지 오케스트레이션 + window.GAME (engine-dev)
│   ├── core/
│   │   ├── loop.js          # 고정 타임스텝 루프·배속 (engine-dev) ── 원본 그대로 이식
│   │   ├── events.js        # 이벤트 버스 on/off/emit (engine-dev) ── 원본 그대로 이식
│   │   ├── assets.js        # GLB 로더 + 프리미티브 폴백 + 클립 강등 (engine-dev) ── 3D 신규
│   │   ├── input.js         # Pointer Events → 레이캐스트 지면 픽킹 → input:* (engine-dev) ── 3D 신규
│   │   └── storage.js       # localStorage 저수준 I/O·폴백 (engine-dev) ── 원본 그대로 이식
│   ├── scene/               # ★ three.js 거주 계층 (engine-dev) ── 전부 3D 신규
│   │   ├── renderer.js      # WebGLRenderer·scene·그룹·리사이즈·그림자
│   │   ├── camera.js        # 고정 쿼터뷰 카메라·줌 클램프·레이캐스트 지원
│   │   └── lights.js        # hemisphere + directional(그림자) + 스테이지 tint
│   ├── map/                 # ★ 순수 로직 — three import 금지 (map-designer)
│   │   ├── grid.js          # 좌표 변환(gridToWorld/worldToGrid)·타일 조회·점유 ── 로직 이식(단위 환산)
│   │   └── path.js          # 웨이포인트 경로 progress→{x,z} ── 로직 이식(단위 환산)
│   ├── entities/            # ★ 순수 로직 — three import 금지 (entity-dev) ── 로직 이식(draw 제거)
│   │   ├── tower.js         # Tower: 타겟팅·발사·업그레이드·Lv3 메커니즘·anim 의도·dir
│   │   ├── enemy.js         # Enemy: 이동·슬로우·피해·anim 의도·dir
│   │   ├── projectile.js    # Projectile: 비행·명중 판정
│   │   └── zone.js          # Zone: 화염 지대 틱·만료
│   ├── systems/             # ★ 순수 로직 — three import 금지 (entity-dev·engine-dev)
│   │   ├── combat.js        # 엔티티 컬렉션·건설/업글/판매·전투 스텝 (entity-dev) ── 로직 이식(draw 제거)
│   │   ├── waves.js         # 스폰 스케줄·카운트다운·클리어 판정 (entity-dev) ── 원본 그대로 이식
│   │   ├── economy.js       # 골드/라이프 원장 (engine-dev) ── 원본 그대로 이식
│   │   ├── score.js         # 종합 점수 집계 원장 (engine-dev) ── 원본 그대로 이식
│   │   └── progress.js      # 해금·최고점 도메인 상태 (engine-dev) ── 원본 그대로 이식
│   ├── view/                # ★ 로직 → 씬 동기화 (three 사용) ── 전부 3D 신규
│   │   ├── entityview.js    # 타워·적·투사체·지대 메쉬 스폰/제거·트랜스폼 동기·AnimationMixer 상태머신 (entity-dev)
│   │   └── mapview.js       # 지형 그룹·타일 인스턴싱·장식·경로·목표/입구·tint (map-designer)
│   ├── ui/                  # DOM 오버레이 (ui-dev)
│   │   ├── hud.js           # 골드/라이프/웨이브/점수/배속/음소거/시작 ── 이식 이식
│   │   ├── shop.js          # 타워 4 버튼(3D 아이콘)·골드 비활성 ── 이식(아이콘 적응)
│   │   ├── placement.js     # 배치 모드: ghost 그룹 고스트+사거리 링·레이캐스트 확정 ── 3D 신규
│   │   ├── panel.js         # 타워 정보 패널·업글/판매·사거리 링 ── 이식(링 적응)
│   │   ├── screens.js       # 타이틀/승리/패배·점수 분해·신기록 ── 그대로 이식
│   │   ├── stageselect.js   # 스테이지 선택 5카드·미니맵(2D 캔버스)·잠금·최고점 ── 그대로 이식
│   │   └── anim.js          # ui 트랜지션 헬퍼(카운트업·슬라이드·페이드·흔들림, anime.js) ── 그대로 이식 (hud/panel/screens/stageselect 공유)
│   ├── fx/                  # 이벤트 구독만 (읽기 API 금지) (fx-dev) ── 전부 3D 신규
│   │   ├── particles.js     # 폭발·피격·사망·서리 (InstancedMesh/Points 풀)
│   │   ├── tween.js         # 절차 트윈 파사드(anime.js 은닉) — Object3D 트랜스폼·머티리얼 트윈
│   │   └── floaters.js      # 데미지/골드/점수 플로팅 텍스트(빌보드)
│   ├── audio/               # 이벤트 구독만 (audio-dev) ── 원본 그대로 이식
│   │   ├── synth.js         # Web Audio 합성 프리미티브
│   │   └── sound.js         # 이벤트 → SFX/BGM·음소거
│   └── data/                # ★ 수치의 유일한 거주지 — 매직 넘버 금지
│       ├── towers.js        # TOWERS (§3.1) ── 로직 이식(거리·속도 ÷64) (wave-balancer)
│       ├── enemies.js       # ENEMIES (§3.2) ── 로직 이식(속도·반경 ÷64) (wave-balancer)
│       ├── waves.js         # WAVES + STAGE_WAVES ── 원본 그대로 이식 (wave-balancer)
│       ├── balance.js       # BALANCE + STAGE_BALANCE ── 원본 그대로 이식 (wave-balancer)
│       ├── levels.js        # LEVELS 5개 ── 로직 이식(tileSize 64→1, animDecos 폐지) (map-designer)
│       └── scoring.js       # SCORING ── 원본 그대로 이식 (wave-balancer)
└── scripts/sim.mjs          # 헤드리스 밸런스 시뮬 ── 원본 그대로 이식(단위 일관) (wave-balancer)
```

**의존 규칙 (원본 계승):**
- **쓰기(상태 변경) 결합은 이벤트 버스로만.** 디렉토리 경계를 넘는 직접 쓰기 금지.
- 동일 소유자 디렉토리 내부 직접 호출 허용(예: `ui/shop`→`ui/placement`). 계약 대상 아님.
- 읽기 화살표: 모든 모듈→`core/events`·`data/*`. `view/*`·`ui/*`·`fx/*`→`core/assets`(get). `systems`·`entities`→`map/grid`·`map/path`. `ui/*`→`systems/economy`·`combat` 읽기 API, `map/grid`(worldToGrid), **`scene/camera`(getCamera, read-only — 월드 {x,z}→화면 픽셀 투영, panel DOM 배치·placement 픽킹. 카메라 미준비 시 화면 중앙 폴백)**. `main`→전부.
  - (v1.1 기록 — ui-dev 제기): `ui/panel`·`ui/placement`는 `scene/camera`를 **읽기 전용**으로만 참조(투영·픽킹). ui는 뷰 계층이라 three 접근 허용(로직·뷰 분리 대상 아님). `ui/anim.js`는 `vendor/anime.esm.min.js` 직접 import(§8 허용 범위 = fx/tween·ui/*).
  - (v1.2 기록 — 카메라 회전): `main`이 `ui:camera-rotate` 구독→`camera.rotate(dir)` 라우팅, **매 프레임 `camera.update(realDt)` 구동(render 단계 최선두)** + **`panel.repositionPanel()` 매 프레임 호출**(가시 시에만 재투영). `ui/hud`→`core/events`(발행)만 — 카메라 직접 접근 없음(main 경유). `ui/panel`은 `repositionPanel()` 신설 export(scene/camera 읽기는 기존 범위 내 — 신규 결합 없음, 호출 빈도만 매 프레임).
- **`fx/*`·`audio/*`→이벤트 구독만**(읽기 API도 금지 — 통째로 빼도 게임이 돌아야 함).
- **`entities`·`systems`·`map`·`data`→three import 절대 금지**(제1 불변식). 뷰 동기화는 `view/*`가 이벤트 구독 + 컬렉션 읽기로 수행.
- `systems/progress`→`core/storage`. 순환 import 금지.

---

## 3. 데이터 스키마 (③) — 원본 계승, 필드명·의미 불변

**단위만 §1대로 환산.** 필드명·shape·의미는 원본과 문자 단위 동일. 아래는 3D 차분만 명시.

### 3.1 `data/towers.js` — `export const TOWERS` (wave-balancer, 거리·속도 ÷64)

원본 스키마 그대로: `{id, name, nameKo, assetKeys:[3], damageType, projectile, levels:[3], mechanism}`.
- `assetKeys[level-1]` = `tower_{id}_lv{n}` (§4 GLB 키). 원본과 동일.
- `projectile`: `{assetKey, speed(÷64), size(폐지/뷰), splashRadius(÷64), slow}`.
- `levels[i]`: `{cost, damage, range(÷64), cooldown, splashRadius?(÷64), slow?}`.
- `mechanism`: type별 union. `rapid_volley{maxStacks, stackFactor}` / `burning_ground{duration, radius(÷64), tickInterval, tickDamage, damageType}` / `frost_nova{radius(÷64)}` / `overcharge{chargeTime, maxBonus}`.
- GDD 구속 불변: arrow=최저가·최고 공속 / cannon=스플래시 / frost=슬로우 / arcane=최고가·최장 사거리·magic(AC-09).

### 3.2 `data/enemies.js` — `export const ENEMIES` (wave-balancer, 속도·반경 ÷64)

원본 그대로: `{id, name, nameKo, assetKey(§4), hp, speed(÷64), armor, reward, livesCost, slowResist, radius(÷64), size(폐지/뷰), isBoss}`. boss=stone_golem(slowResist 0.5, livesCost 5).

### 3.3 `data/waves.js` (원본 그대로) — `WAVES`(길이 10) + `STAGE_WAVES`(5키). 전부 무단위.
### 3.4 `data/balance.js` (원본 그대로) — `BALANCE{startGold,startLives,sellRatio,interWaveCountdown}` + `STAGE_BALANCE`(5키, hpScale). 무단위.
### 3.5 `data/scoring.js` (원본 그대로) — `SCORING{killPoints, waveClearBonus, waveScale, lifeBonusPerLife, goldBonusPer}`. 무단위.
### 3.6 `data/levels.js` — `export const LEVELS`(길이 5) (map-designer)

원본 `LevelDef` 그대로, **3D 차분 3건**:
- `tileSize`: **64 → 1** (1타일=1unit). `tiles`·`waypoints`·`entrance`·`goal`·`decoTiles`(그리드 좌표)는 **문자 단위 불변** — 좌표는 무단위라 환산 없음. crystal_valley waypoints 원본 동일(AC-21).
- `animDecos` 필드 **폐지**: 3D는 GLB에 idle 클립이 있으면 뷰가 자동 재생(별도 `_anim` 키 불필요). mapview가 `deco_bush`·`deco_crystal_shard`·`goal_crystal`의 idle 클립을 자동 재생.
- `tint`(선택), `terrain`(water/cliff/lava/dirt 스킨) **유지**: 순수 시각. tint→lights 전역 색조, terrain→mapview 타일 GLB 선택. 건설 판정 무영향(§AC-08 정합).

### 3.7 런타임 엔티티 shape (②의 페이로드 `tower`/`enemy`/`zone`가 보장하는 필드)

fx/ui/view는 페이로드/컬렉션 객체에서 **아래 필드만** 읽는다(그 외 비계약).

```js
// Tower — 로직(entities/tower.js). x,y 폐지 → x,z.
{ id, type,          // 'arrow'|'cannon'|'frost'|'arcane'
  col, row,          // 그리드 위치
  pos: {x, z},       // 월드 평면 좌표(타일 중심)
  x, z,              // pos의 접근 편의(= pos.x/pos.z)
  dir,               // 포탑 조준 방향 rad(발사 시 타겟 방향으로 갱신 — 뷰 회전용)
  level,             // 1|2|3
  invested,          // 총 투자 골드
  anim: {name, oneShot, seq},  // 'idle'|'attack' — 뷰 상태머신 입력(update에서만 변경)
  alive }

// Enemy — x,y 폐지 → x,z.
{ id, type,
  pos: {x, z}, x, z, // 매 스텝 갱신
  dir,               // 진행 방향 rad(뷰 회전용)
  hp, maxHp,
  progress,          // 경로 누적 이동 거리 unit — 타겟팅 First = progress 최대
  slowed,            // boolean(fx 청색 틴트)
  walkScale,         // 현재 이동속도/기본 speed(0~1) — 뷰 walk 클립 timeScale(발 미끄럼 방지 — AC-36)
  anim: {name, oneShot, seq},  // 'walk'(+선택 'death')
  isBoss, alive }

// Zone (zone:created/expired 페이로드) — x,y 폐지 → x,z.
{ id, kind,          // 'burning'
  pos: {x, z}, x, z, radius,  // 중심·반경 unit
  remaining, alive }

// Projectile (window.GAME·뷰 컬렉션) — x,y 폐지 → x,z.
{ pos: {x, z}, x, z, dir, target, spec, alive }
```

- **엔티티 인터페이스 규약(code-standards):** `alive` 플래그, `update(dt)` — three/DOM/에셋 접근 금지. `anim`은 "지금 무슨 동작인가"만 문자열로 소유(클립·믹서는 뷰 전유). 제거는 `alive=false` 후 일괄 필터.
- **높이(y)는 로직에 없다.** 발사 높이·투사체 궤적 아치·타워 층수·적 덩치는 전부 뷰/데이터 상수(§5 씬 그래프, §카메라). 투사체 명중 판정은 XZ 평면에서(로직), 뷰가 아치로 들어올린다.

---

## 4. GLB 키·클립 표 (④) — `assets/manifest.js`와 1:1 (총 27 키, 필수 클립 29)

> **v1.1 판정 D2 (2026-07-19):** 바닥 타일은 GLB가 아니다 — 프로시저럴 InstancedMesh(§4.4). GLB는 실루엣 있는 개별 오브젝트(타워·적·투사체·장식·목표·입구) 27키만. 타일 9키 프루닝(§11).

키 규칙: `카테고리접두사_이름`, 전부 소문자 snake_case(Pages 대소문자 구분). 접두사가 프리미티브 폴백 모양 결정. **키·클립 추가·변경은 architect 승인 필수.**

### 4.1 타워 (12) — clips `['idle','attack']`. 레벨↑=높이↑ (GDD D6·AC-30)

| 키 | 높이 | idle | attack | Lv3 암시(emissive) |
|---|---|---|---|---|
| `tower_arrow_lv1/2/3` | 1.2 / 1.6 / 2.0u | 석궁 좌우 미세 조준 스윙 + 깃발 펄럭 | 시위 당김→발사→반동→복귀 | lv3: 화살통 다발 |
| `tower_cannon_lv1/2/3` | 1.3 / 1.7 / 2.0u | 포신 미세 상하 + 옅은 연기 | 후퇴 장전→대폭발→강반동→복귀 | lv3: 포신 잔불 발광 |
| `tower_frost_lv1/2/3` | 1.3 / 1.7 / 2.1u | 결정 회전·발광 맥동 | 냉기 응축→방출→흐려짐→복귀 | lv3: 정상 파동 링 |
| `tower_arcane_lv1/2/3` | 1.4 / 1.9 / 2.2u | 수정 부유·룬 발광 맥동 | 마력 충전→볼트 발사→암전→복귀 | lv3: 응축 코어 발광 |

- 공통: 단색 flat-shaded 로우폴리, 바닥 중심 피벗, **정면 = 로컬 -Z**(§정면·회전 규격), 폴리 ≤ 3,000 tris. 레벨 간 실루엣·색계 일관(오인 금지).
- **풋프린트 규격 (v1.1 명확화 — qa 회차8 관찰):** "풋프린트 지름 ≤ 0.8u"는 **바닥 접지면(base 접촉)** 제약이다 — 그리드 정합·이웃 타워 base 충돌 방지용. **상부·회전 구조물(포신·포탑·부유 수정·깃발·화살통)은 타일 위 공중으로 오버행 허용** — GDD D6 실루엣 성장·대형 포신(Lv3)이 이를 요구한다. 소프트 상한: 회전/상부 파츠의 수평 swept 범위 ≤ **1.2u 지름**(중심 반경 ≤0.6u)으로 이웃 타일 공중 침범을 소폭(≤0.1u)으로 유지. **cannon Lv2/Lv3(bbox 깊이 1.03/1.16u)은 회전 포신 = 설계 정합, 조치 불요**(base는 ≤0.8u 유지 확인). 나머지 타워(arcane 부유 수정·arrow Lv3 화살통)도 base ≤0.8u + swept ≤1.2u 준수.

> **정면·회전 규격 (v1.1 정정 — entity-dev·qa-engineer 제기, asset-modeler 실측 확정):**
> - **정본(런타임) = three.js 로컬 -Z, 직립(Y-up).** 로직 `dir=0` = 월드 **+X**. 이동/조준 방향 벡터 = `(cos dir, 0, sin dir)`.
> - **GDD §5/§6 "정면 -Y"와 불일치 아님 — 좌표 프레임 표기 차이(R1 판정):** GDD의 -Y는 "Blender 모델링 프롬프트의 씨앗"(Blender 저작 프레임 표기). 이 프로젝트의 glTF **Y-up 익스포트**를 거치면 런타임 three 프레임에서 **-Z**가 된다 — **asset-modeler가 실제 GLB 파싱으로 -Z 실측 확인**. 따라서 GDD(-Y, Blender)와 계약(-Z, three)은 같은 물리적 정면의 다른 프레임 표기이며, **계약 정본은 런타임 three -Z**. GDD 수정 불요(이미 Blender 프레임 명시).
> - **asset-modeler 검수 게이트:** 익스포트 GLB를 three에 로드 → ① 정면이 -Z ② **직립(Y-up, 눕지 않음)** ③ 바닥 중심 피벗. Blender 정면 -Y 저작을 유지하되, 익스포트 후 이 3점을 실측 확인(현 파이프라인이 -Z를 산출함 — 검증됨, 재작업 불요).
> - 뷰 회전(entityview): **`quaternion.setFromUnitVectors(FRONT=(0,0,-1), (cos dir, 0, sin dir))`** (구성상 정확 — 권장). 오일러 등가식은 **`rotation.y = -dir - π/2`** (기존 `rotation.y = -dir`는 π/2 오프셋 누락 오류였음 — 정정). 6각도 수치 검증 통과(entity-dev).
> - 정면 축이 향후 바뀌면 entityview의 `MODEL_FRONT` 상수 1줄만 조정 — **단, 수평(yaw) 오정렬만 흡수. 눕는 축 오류(직립 실패)는 흡수 불가라 위 검수 게이트 ②가 필수.** 이 규격은 dir로 회전하는 모든 뷰(entityview)에 적용 — 타워 포탑 조준(AC-35)·적 진행 방향(AC-36) 공통.
- **발사 순간 포탑 상부가 타겟 방향(entity.dir)으로 회전** — 뷰가 attack 클립과 별개로 `dir`를 반영(AC-35).

### 4.2 적 (5) — clips `['walk']` (+선택 `'death'`). 크기 위계 한눈에 (AC-31)

| 키 | 높이 | walk 모션 |
|---|---|---|
| `enemy_goblin` | 0.5u | 빠른 종종걸음·몸통 바운스 |
| `enemy_orc` | 0.8u | 묵직한 성큼걸음 |
| `enemy_steel_brute` | 1.0u | 느린 둔중·좌우 흔들림, 투구 붉은 눈 emissive |
| `enemy_wasp_runner` | 0.6u | 매우 빠른 질주·낮은 자세 |
| `enemy_stone_golem`(보스) | 1.6u | 느린 진각·땅 울림, 용암 균열 emissive |

- 공통: 단색 flat-shaded, 바닥 중심 피벗, 정면 -Z, 폴리 ≤ 1,500 tris(보스 포함). walk는 이동속도 비례 `timeScale`(뷰가 `entity.walkScale` 반영 — 슬로우 시 발 미끄럼 없음 AC-36). 방향 전환은 뷰가 `dir`로 회전(방향별 시트 불필요).

### 4.3 투사체 (4) — clips `[]`. 폴리 ≤ 300 tris
`proj_arrow`(화살) / `proj_cannonball`(구체 포탄) / `proj_frost_orb`(반투명 냉기 구슬) / `proj_arcane_bolt`(자주 다이아몬드 emissive). 발사 높이에서 3D 궤적(뷰/데이터 상수), 트레일은 fx.

### 4.4 바닥 타일 = GLB 아님 (판정 D2) — `view/mapview.js` 프로시저럴 InstancedMesh
바닥은 GLB 키를 두지 않는다. mapview가 셀을 표면 종류(잔디/길/물/절벽/용암/흙)로 버킷팅해 **표면당 InstancedMesh 1개**(프로시저럴 BoxGeometry)로 구성한다. 건설 셀=거터(0.94, 그리드 가독) / 솔리드 지형(water/cliff/lava)=풀 박스(1.0, 높이·emissive로 건설 불가 시각 — GDD §7.2·AC-08). 표면 색·높이·emissive 머티리얼은 flat-shaded·팔레트 락(AC-32 census 충족).
- **판정 근거:** ① 드로우콜 예산(AC-42) — 150타일을 표면당 1 InstancedMesh(~7 드로우콜) / ② 건설 가부 가독성(AC-08)은 코드 제어 높이가 병렬 제작 GLB보다 신뢰도 높음 / ③ 어떤 AC도 타일 GLB 로드를 강제 안 함(AC-41 프리미티브 허용) / ④ flat-shaded 박스가 스타일 census 통과. **GLB = 실루엣 있는 개별 오브젝트만**(타워·적·투사체·장식·목표·입구).
- 향후 GDD §12 '스테이지별 테마 타일셋'(후순위) 착수 시에만 §변경 절차로 tile_* 키 재도입.

### 4.5 장식·오브젝트 (6) — 일부 선택 `['idle']`
`deco_rock`(정적) / `deco_bush`(idle 흔들림 선택) / `deco_flowers`(정적) / `deco_crystal_shard`(idle 글린트 선택) / `goal_crystal`(idle 광채 맥동 — 전 5맵 도착점) / `cave_entrance`(정적 — 스폰 지점). 폴리 ≤ 500 tris.

### 4.6 아이콘 (12) — `ICONS[tower_{type}_lv{n}]` → `assets/icons/{key}.png`
256px 투명 3/4 뷰 렌더. shop은 lv1 4종, panel은 현재 레벨. 부재 시 ui 텍스트/색 강등.

### 4.7 로더 폴백·클립 강등 계약 (`core/assets.js`)

`getModel(key)`는 **항상 씬에 넣을 수 있는 것**을 반환:
1. GLB 성공 → `{ scene(복제용 템플릿 Object3D), clips: {name: AnimationClip} }`
2. 로드 실패/부재 → 카테고리 프리미티브(§manifest 폴백 표) + `clips: {}` + 콘솔 경고 1회
3. 요청 클립(매니페스트 `clips[]`) 부재 → 해당 클립만 없이 반환. 뷰는 클립 부재 시 절차 트윈(idle 미세 바운스/회전, attack 반동 트윈)으로 강등 — 스폰 실패 금지.
- 인스턴스 복제는 `SkeletonUtils.clone()`(three/addons). GLB가 트랜스폼 키프레임(본 없음, D7)이라도 안전.
- `getIcon(key)` → 아이콘 이미지 URL 또는 null(ui 강등).

---

## 5. 좌표계·카메라·씬 그래프

### 5.1 좌표 변환 (`map/grid.js` 단일 소유)
- `gridToWorld({col,row})` → `{x: col+0.5, z: row+0.5}` (타일 중심, y=0 암묵).
- `worldToGrid({x,z})` → `{col: Math.floor(x), row: Math.floor(z)}`.
- `TILE_SIZE = 1`, `COLS = 15`, `ROWS = 10`. `TILE = {GRASS:0, PATH:1, DECO:2}`. `isBuildable`·`occupy`·`release`·`tileAt`·`inBounds`는 원본 동일(그리드 좌표 무단위).

### 5.2 카메라 (`scene/camera.js`, engine-dev) — 쿼터뷰 + 방위각 90° 스냅 회전 (AC-28, v1.2 개정)
- `PerspectiveCamera(fov=45, aspect, near=0.1, far=100)`. `up=(0,1,0)`.
- 타깃 = 맵 중심 `(7.5, 0, 5)`. 앙각 ≈55°(**불변**). 방위각 0° 기준 오프셋 `OFFSET=(0,14,10)` → 시작 위치 `(7.5,14,15)`(앙각 ≈54.5°). 5스테이지 전부 동일 15×10라 한 카메라가 전부 커버.
- **줌:** 뷰축 방향 도리 ±15%만(휠/핀치). `getRayFromPointer(ndc)` → 지면(y=0) 교차용 Ray 제공(core/input이 픽킹에 사용).
- 리사이즈 시 aspect 갱신. `renderer.outputColorSpace=SRGBColorSpace`.
- **리사이즈 소유권(v1.1):** `renderer.resize()`가 #stage 부모 크기의 단일 소유자로 캔버스 사이즈를 갱신하고 **계산한 `aspect`(number)를 반환** → main이 그 값으로 `camera.resizeCamera(aspect)` 호출(중복 계산·불일치 방지). 반환값 무시 가능(하위 호환). engine-dev 제기·team-lead 수용.

#### 5.2.a 회전 규격 (v1.2 신설 — AC-28 개정) — engine-dev
**허용 = 맵 중심 기준 방위각(azimuth) 90° 스텝 좌/우 스냅 회전. 금지 = 자유 궤도·팬·앙각/거리 변경.** 회전은 오프셋 벡터의 **수평 성분만 Y축 둘레로 90° 배수 회전**시키므로 **앙각·뷰축 거리·줌 클램프는 자동 불변**(수직 성분·벡터 길이 보존). 4개 직교 방위(0°/90°/180°/270°)만 정지 상태로 허용.

- **카메라 상태 = `{ zoomF, azimuthStep(정수), azimuthRad(현재, 트윈됨) }`.** 정지 시 `azimuthRad == azimuthStep·90°`. 베이스 포즈 = `TARGET + Ry(azimuthRad)·OFFSET·zoomF`, 방향 = `lookAt(TARGET)`.
- **단일 기록자 원칙(v1.2 신불변식):** `scene/camera.js`가 카메라 월드 트랜스폼(position/quaternion)의 **유일 기록자**다. `zoom()`·`rotate()`는 상태만 변경하고 **포즈 기록은 `update(dt)` 한 곳**에서만 한다(기존 `zoom()`의 `applyPose()` 직접 호출은 제거 — `zoomF`만 갱신).
- **`rotate(dir)`** (`dir:-1=좌 | 1=우`): `azimuthStep += dir`(목표 방위각 누적). **연타 시 락아웃·드롭 없이 목표만 누적** — 트윈이 뒤따라 수렴. `azimuthStep`은 정수라 부동소수 드리프트 없음(표시 각 = `step·90°`).
- **`update(dt)`**(매 프레임, render 단계): `azimuthRad`를 `azimuthStep·90°`로 지수 감쇠/ease-out 접근(**~0.3s/90° 스텝**; 트윈 중 재타깃되면 새 목표로 매끄럽게 이어감), 그 후 베이스 포즈를 **가산 델타로 기록**(§5.2.b 셰이크 합성). 카메라 미초기화 시 no-op. **시각 전용 — 고정 스텝 `update()`(로직) 아님. 카메라는 로직 상태에 영향 없음.**
- **조명·그림자 월드 고정:** `scene/lights`의 태양 방향·그림자 카메라는 회전에 불참(월드 좌표계 고정 — 회전해도 그림자 방향 일관). tint도 불변.
- **프레이밍 보장:** 앙각·거리 불변 + 필드 중심 고정이라 4방위 모두 15×10을 담는다. 측면 방위(90°/270°)는 가로 10·깊이 15로 가로 여유가 **더 크다**(정면 방위 가로 15가 최악 프레이밍이었음) → 회전이 프레이밍을 악화시키지 않음. playtester가 4방위 스크린샷으로 확인.

#### 5.2.b 셰이크 합성 규약 (v1.2 신설) — engine-dev 구현 제약, fx-dev 무변(검증 항목)
`fx/particles`의 카메라 셰이크(`boss:spawned` 1회)는 `cam.position`을 **자기-되돌림 델타**(`sub(last); add(offset)`)로 변형한다(현행 유지). 회전 트윈의 베이스 포즈 기록이 **절대 대입**이면 이 델타를 클로버(over-subtract)한다. 따라서:
- **`update(dt)`의 베이스 포즈 기록도 가산 델타로 한다:** `cam.position.sub(prevBase); cam.position.add(newBase)`(자기 `prevBase` 저장·되돌림). 두 델타(베이스·셰이크)는 각자 자기 이전 기여만 되돌리므로 **순서 무관하게 `pos = newBase + shakeOffset`으로 합성**된다(가산 교환). 방향(lookAt)은 카메라 전유·셰이크는 position만(현행) — 충돌 없음.
- **프레임 순서(main.frameRender):** `camera.update(realDt)` → `runtime.syncs`(entityview 빌보드가 갱신된 `camera.quaternion` 폴링, particles `applyShake`가 그 위에 가산, `repositionPanel` 재투영) → `renderScene`. 이 순서로 빌보드·회전 모두 **당프레임 최신**(스테일 0).
- **fx-dev 조치 불요**(applyShake 무변). 단 델타 합성 전제가 성립하는지 QA 통합 스모크에서 회전+보스셰이크 동시 시나리오로 검증.

#### 5.2.c 회전 영향 분석 (v1.2 — team-lead 필수 확인 항목) — 실코드 근거
회전 후에도 무결한 구조인지 실코드로 판정한 결과. **결론: 월드 공간 앵커·라이브 카메라 폴링 구조는 자동 정합(무변). DOM 투영 1건만 개정.**

| 대상 | 실코드 근거 | 회전 정합성 | 조치 |
|---|---|---|---|
| **픽킹**(input `getRayFromPointer`) | `camera.js:80` `raycaster.setFromCamera(ndc, camera)` + `input.js:62` 매 포인터 이벤트 `getRayFromPointer` 호출 | **자동 정합** — 매 호출 라이브 카메라 world 행렬로 Ray 산출. 회전 중 포인터의 지면 교차가 렌더 프레임과 항상 일치(별도 캐시 행렬 없음) | 무변 |
| **HP바 빌보드**(entityview) | `entityview.js:470` `bar.quaternion.copy(camera.quaternion)` — sync 매 프레임 | **자동 추종** — 라이브 카메라 쿼터니언 폴링. 회전 시 즉시 재정렬 | 무변 |
| **placement 고스트·사거리 링** | `placement.js:219` `previewRoot.position=gridToWorld(previewCell)`, `:229` 선택 링 world 배치 (ghost 그룹, 월드 공간) | **자동 추종** — 고스트·링은 그리드 타일(월드)에 핀. 회전해도 타일 위 고정. 픽킹이 라이브라 다음 `input:move`에 새 방위 기준으로 셀 재산출 | 무변 |
| **worldToScreen/cellToScreen 디버그 훅**(main §10.2) | `main.js:274~287` — 호출 시 라이브 카메라로 `project()` | **자동 정합**(라이브) — 단 산출 좌표는 **호출 순간 포즈** 반영. 트윈 진행 중엔 프레임마다 이동 | 무변. playtester: 회전 트윈 정착 후 클릭 좌표 산출(§검증) |
| **타워 패널 DOM 투영**(panel) | `panel.js:170` `positionNear`는 **show/upgraded 시점에만** `worldToScreen` 호출 — 매 프레임 재투영 안 함 | **스테일** — 회전(및 줌)으로 타워 화면 위치가 이동해도 패널이 따라가지 않음(선택 이후 고정) | **개정** — `repositionPanel()` 신설, main이 매 프레임 호출(가시 시에만 재투영). 줌 드리프트도 동시 해소 |

**파괴 시나리오 검증 항목(QA·playtester 정의):**
1. **회전 연타:** 좌/우 버튼 빠르게 N회 → `azimuthStep` 누적, 트윈이 최종 방위로 수렴. 상태 무한 증가 없음(step 정수, 표시 각 mod 360). 크래시·픽킹 desync 없음.
2. **회전 중 배치:** 트윈 진행 중 상점 타워 선택→고스트가 월드 타일 추종·픽킹 라이브 정합 확인. 트윈 중 `ui:build-requested`(grid 좌표, 카메라 무관)로 정확한 셀 건설. 회전이 배치 모드를 취소하지 않음.
3. **회전 중 배치 확정·업그레이드·판매:** 각 이벤트 페이로드는 grid/towerId(카메라 무관) → 회전 무영향 확인.
4. **회전+보스 셰이크 동시:** 보스 스폰 셰이크 중 회전 연타 → 카메라 위치가 `베이스(회전)+셰이크`로 합성, 발산·튐 없음(§5.2.b).
5. **회전 중 패널 개방:** 타워 선택 후 회전 → 패널이 타워를 따라 이동(`repositionPanel`), 스테일 없음. 회전 후 업그레이드/판매 버튼 히트 정합.
6. **4방위 프레이밍·그림자:** 4방위 각각 15×10 전 필드 프레임 유지, 그림자 방향 월드 고정(회전해도 일관).

### 5.3 조명 (`scene/lights.js`, engine-dev)
- HemisphereLight(하늘/바닥 앰비언트) + DirectionalLight(태양, **유일 그림자 캐스터**, PCFSoftShadowMap, 맵 전체 덮는 shadow camera). 추가 광원은 성능 계측 후에만.
- 스테이지 `tint`(levels.js) → 조명 색조/강도 조정으로 시간대 표현(지형 기하 불변 — 3D 리뉴얼 이점). `applyTint(tint)` 노출, mapview 또는 main이 `stage:started`에서 호출.

### 5.4 씬 그래프 소유권 (⑦) — engine-dev가 부트스트랩에서 그룹 생성·주입

```
scene
├── (lights, camera rig)     — engine-dev (scene/*)
├── Group "terrain"          — mapview (타일·장식·경로·목표/입구·물/절벽/용암 스킨)
├── Group "entities"         — entityview (타워·적·투사체·지대 메쉬 + 믹서)
├── Group "fx"               — fx-dev (파티클·이펙트·플로터·트윈 대상 시각 개체)
└── Group "ghost"            — ui-dev/placement (배치 프리뷰 고스트·사거리 링)
```
**자기 그룹 밖 오브젝트를 추가/제거/변형하지 않는다.** 그룹 참조는 engine-dev가 각 뷰 init에 주입.

### 5.5 게임 루프·렌더 (원본 계승, code-standards)
```js
const STEP = 1/60;
// acc += min((now-last)/1000, 0.25) * speed;  while(acc>=STEP){ update(STEP); acc-=STEP; }
// view.sync(); renderer.render(scene, camera);   // 뷰 동기화는 render 단계
```
- `update(dt)`의 dt는 항상 STEP. 배속(1x/2x)은 누적량에 곱함(결정성 — AC-17). `view.sync()`·render에서 게임 상태 변경 금지.
- main이 매 프레임 `entityview.sync()`(트랜스폼·믹서)·`mapview` 정적(1회)·fx update를 호출. 믹서 `update(dt*speed)`는 render 단계에서(시각 전용).

---

## 6. 이벤트 계약 표 (②) — 총 44종 (원본 43 계승 + 3D 신규 1). **변경 7(좌표 x,y→x,z)**

이벤트 이름 `도메인:kebab-case`. 페이로드는 **문자 단위로** 이 표를 따른다. 추가·변경은 architect 승인 후 이 표에 먼저 반영.
**3D 변경 원칙:** 위치 담는 페이로드는 `{x, z}` 월드 좌표(픽셀 `x,y` 아님). 아래 표에서 **★**는 원본 `x,y`→`x,z` 변경 이벤트, **⊕**는 3D 신규 이벤트.
**3D 신규(1종, v1.2):** `ui:camera-rotate`(§6.7) — 카메라 방위각 스냅 회전. 순수 뷰 제어(로직·규칙 무영향).

### 6.1 게임 흐름 (5)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `ui:start-requested` | `{}` | ui/screens | main |
| `ui:restart-requested` | `{}` | ui/screens | main |
| `game:started` | `{}` | main(시작·재시작, 리셋 완료 후) | systems·view·ui·fx·audio |
| `game:won` | `{kills, livesLeft, goldLeft}` | main(마지막 웨이브 클리어) | ui/screens, audio, systems/score |
| `game:over` | `{waveReached, kills}` | main(lives≤0) | ui/screens, audio |

### 6.2 웨이브 (5)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `ui:wave-start-requested` | `{}` | ui/hud | systems/waves |
| `wave:started` | `{index, total}` (index 1부터) | systems/waves | ui, audio, main |
| `wave:cleared` | `{index, bonus}` | systems/waves | main, economy, ui, audio |
| `wave:countdown` | `{remaining}` (정수 초, 0=자동시작) | systems/waves | ui/hud |
| `boss:spawned` | `{enemy}` | systems/waves(추가) | fx(카메라 1회 흔들림 — GDD §8 허용), audio |

### 6.3 적 (4)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `enemy:spawned` | `{enemy}` | systems/waves | systems/combat, view/entityview |
| ★`enemy:killed` | `{enemy, reward, x, z}` | systems/combat | economy, score, fx, audio, view, main |
| `enemy:escaped` | `{enemy, livesCost}` | systems/combat | economy, fx, audio, view |
| `enemy:slowed` | `{enemy, factor, duration}` | systems/combat | fx(청색/서리 오버레이) |

### 6.4 전투 (2)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| ★`tower:fired` | `{towerType, x, z, target}` (x,z=타워 바닥 중심, target=적 참조) | entities/tower(combat 경유) | fx(섬광·트레일), audio(타워별 4종) |
| ★`projectile:hit` | `{target, damage, x, z, splashRadius, towerType}` — target=`Enemy\|null`(헛방 시 null·damage 0) | entities/projectile(combat 경유) | fx(폭발·피격·데미지), audio |

### 6.5 타워 생애주기 (9)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `ui:build-requested` | `{towerType, col, row}` | ui/placement | systems/combat |
| `ui:upgrade-requested` | `{towerId}` | ui/panel | systems/combat |
| `ui:sell-requested` | `{towerId}` | ui/panel | systems/combat |
| `build:rejected` | `{towerType, col, row, reason:'gold'\|'tile'\|'occupied'}` | systems/combat | ui, audio |
| `tower:placed` | `{tower, cost}` | systems/combat | economy, ui, fx(먼지), audio, view |
| `tower:upgraded` | `{tower, cost}` | systems/combat | economy, ui/panel, fx(진화 광기둥·크로스페이드), audio, view |
| `tower:sold` | `{tower, refund}` | systems/combat | economy, ui, audio, view |
| `tower:selected` | `{tower}` | ui/placement | ui/panel(패널+사거리 링), audio |
| `tower:deselected` | `{}` | ui | ui/panel |

### 6.6 경제 (2)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `gold:changed` | `{gold, delta}` | systems/economy | ui/hud·shop·panel |
| `lives:changed` | `{lives, delta}` | systems/economy | main, ui/hud, fx, audio |

### 6.7 컨트롤 (4)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `ui:speed-changed` | `{multiplier}` (1\|2) | ui/hud | main→loop.setSpeed, audio |
| `ui:mute-changed` | `{muted}` | ui/hud | audio |
| `ui:error` | `{reason:'gold'\|'placement'\|'max-level'}` | ui | audio |
| ⊕`ui:camera-rotate` | `{dir:-1\|1}` (-1=좌, 1=우) | ui/hud | main→camera.rotate(dir) |

- `ui:camera-rotate`는 **뷰 제어 전용**(로직·sim·밸런스 무영향). main이 구독해 `scene/camera.rotate(dir)`로 라우팅(§6.7 `ui:speed-changed`와 동일 패턴 — hud 발행, main 경유 대상 모듈 API 호출). 방위각 90° 스냅·트윈·연타 누적 규격은 §5.2.a. audio가 회전 클릭 SFX를 원하면 추가 구독 가능(선택 — 신규 이벤트 아님).

### 6.8 입력 (3) — core/input이 Pointer Events를 레이캐스트 지면 픽킹으로 변환
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| ★`input:click` | `{x, z, col, row, button, pointerType}` — x,z=지면(y=0) 레이캐스트 교차, col/row=worldToGrid, button 0=좌, pointerType 'mouse'\|'touch'\|'pen' | core/input | ui/placement |
| ★`input:move` | `{x, z, col, row, pointerType}` | core/input | ui/placement |
| `input:cancel` | `{}` (우클릭/ESC/pointercancel) | core/input | ui/placement, ui/shop |

- 지면은 무한 평면(y=0)이라 하향 카메라에서 항상 교차 — 픽킹 미스 없음. 그리드 밖은 `inBounds`가 처리(placement가 빨강 프리뷰). 탭 판정: pointerup 시 누적 이동 < 8 CSS px → `input:click`.

### 6.9 Lv3 메커니즘 (3)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| ★`zone:created` | `{zone, x, z, radius, duration, kind:'burning'}` | systems/combat(캐논 Lv3 착탄) | fx(장판·반구 충격파), audio, view |
| `zone:expired` | `{zone}` | systems/combat | fx(정리), view |
| ★`frost:nova` | `{x, z, radius}` | systems/combat(프로스트 Lv3 명중) | fx(3D 냉기 링), audio |

- zone 틱 피해는 이벤트 미발행(스팸 방지). 틱 사망은 `enemy:killed` 정상 발행. 속사 가속·과충전은 신규 이벤트 없음(`tower:fired` 리듬·`projectile:hit` damage로 표현).

### 6.10 스테이지·점수·영속 (7) — 원본 v3 계승 (좌표 없음 — 변경 없음)
| 이벤트 | 페이로드 | 발행 | 구독 |
|---|---|---|---|
| `ui:stage-select-requested` | `{}` | ui/screens·hud | main(→'stage-select') |
| `ui:stage-selected` | `{stageIndex}` (0~4) | ui/stageselect | main(진입 오케스트레이션) |
| `stage:started` | `{stageIndex, stageId}` | main(레벨 스왑 직후, **game:started 직전**) | economy·waves·score·ui/hud·audio·mapview·lights(tint) |
| `score:changed` | `{score, delta, source:'kill'\|'wave'}` | systems/score | ui/hud, fx(선택 팝) |
| `score:finalized` | `{stageIndex, outcome:'won'\|'over', kill, wave, life, gold, total}` | systems/score | ui/screens, systems/progress |
| `stage:record-updated` | `{stageIndex, best, isNewBest}` | systems/progress | ui/screens, ui/stageselect, audio |
| `stage:unlocked` | `{stageIndex}` | systems/progress | ui/stageselect, audio |

**흐름·순서 계약(원본 §14 계승):**
- **진입:** 카드 클릭 → `ui:stage-selected` → main이 `LEVELS[i]`로 grid/path/mapview 재초기화 → `stage:started`(컨텍스트 캐시) → `game:started`(리셋). **stage:started가 반드시 game:started보다 먼저.**
- **종료:** main 승패 판정 → `game:won/over` → score가 라이프·골드 보너스 확정 → `score:finalized` → progress가 최고점·해금 처리 → `stage:record-updated`(+신규 해금 시 `stage:unlocked`). 전 캐스케이드 동기.
- **리셋:** score 누적 `game:started`에서 0. stageIndex는 `stage:started`에서 캐시. finalized·record-updated는 판당 1회.
- `ui:start-requested`는 `'stage-select'` 진입으로 재지향. `ui:restart-requested`는 캐시한 현재 stageIndex 재진입.

---

## 7. 이식 지도 (⑤) — 원본 파일별 분류·담당

원본 `../tower-defense`는 **읽기 전용**(수정 금지). 분류: **그대로 이식**(경로/import만) / **로직 이식**(단위·좌표·draw 변경) / **3D 신규**.

### 7.1 그대로 이식 (17) — 로직·데이터 무변, import 경로만 조정
| 3D 파일 | 원본 | 담당 | 비고 |
|---|---|---|---|
| `core/events.js` | `core/events.js` | engine-dev | 이벤트 버스 — 무변 |
| `core/loop.js` | `core/loop.js` | engine-dev | 고정 타임스텝 — 무변 |
| `core/storage.js` | `core/storage.js` | engine-dev | localStorage — 무변 |
| `systems/economy.js` | `systems/economy.js` | engine-dev | 골드/라이프 원장 — 무단위 |
| `systems/waves.js` | `systems/waves.js` | entity-dev | 스폰 스케줄 — 무단위 |
| `systems/score.js` | `systems/score.js` | engine-dev | 점수 집계 — 무단위 |
| `systems/progress.js` | `systems/progress.js` | engine-dev | 해금·최고점 — 무변 |
| `data/waves.js` | `data/waves.js` | wave-balancer | WAVES·STAGE_WAVES — 무단위 |
| `data/balance.js` | `data/balance.js` | wave-balancer | BALANCE·STAGE_BALANCE — 무단위 |
| `data/scoring.js` | `data/scoring.js` | wave-balancer | SCORING — 무단위 |
| `audio/synth.js` | `audio/synth.js` | audio-dev | Web Audio 합성 — 무변 |
| `audio/sound.js` | `audio/sound.js` | audio-dev | 이벤트→SFX. 좌표 미사용 확인(패닝 시 x,z) |
| `ui/hud.js` | `ui/hud.js` | ui-dev | DOM HUD — 무변 |
| `ui/screens.js` | `ui/screens.js` | ui-dev | 타이틀/승패·점수 분해 — 무변 |
| `ui/stageselect.js` | `ui/stageselect.js` | ui-dev | 5카드·2D 미니맵 — 무변 |
| `ui/anim.js` | `ui/anim.js` | ui-dev | ui 트랜지션 헬퍼(anime.js) — 무변. hud/panel/screens/stageselect 공유 |
| `scripts/sim.mjs` | `scripts/sim.mjs` | wave-balancer | 헤드리스 sim — 단위 일관(비율 불변), exit 0 재검증 |

> **소유권 명확화 (v1.1 — entity-dev 제기):** `economy.js`·`score.js`·`progress.js`는 **소유자-of-record = engine-dev**(§7.1 불변, 향후 편집·헤더 주석 유지). 그러나 이 3파일이 combat/sim 링크 경로를 막아 **entity-dev가 이미 원본 그대로 이식 완료**(무단위·무변). **engine-dev는 재이식하지 말 것**(이중 작업·덮어쓰기 방지) — 완료분을 소유·검수만. 이식 정합성은 QA 경계면 검증 + `node scripts/sim.mjs` exit 0으로 확인. (task 할당 vs 계약 소유 불일치는 team-lead 조정 사항.)

### 7.2 로직 이식 (13) — update 로직 유지, 단위 환산·좌표 x,y→x,z·draw 제거
| 3D 파일 | 원본 | 담당 | 변경 요지 |
|---|---|---|---|
| `data/towers.js` | `data/towers.js` | wave-balancer | 거리·속도 ÷64(§1). size 폐지 |
| `data/enemies.js` | `data/enemies.js` | wave-balancer | 속도·반경 ÷64. size 폐지 |
| `data/levels.js` | `data/levels.js` | map-designer | tileSize 64→1, animDecos 폐지, tint/terrain 유지. 좌표 불변(AC-21) |
| `map/grid.js` | `map/grid.js` | map-designer | TILE_SIZE 1, gridToWorld/worldToGrid → {x,z} |
| `map/path.js` | `map/path.js` | map-designer | positionAt → {x,z,done}, gridToWorld 사용 |
| `entities/tower.js` | `entities/tower.js` | entity-dev | draw/animClock/vis/_frameOf 제거 → `anim`·`dir`. x,y→x,z |
| `entities/enemy.js` | `entities/enemy.js` | entity-dev | draw/animTime/vis 제거 → `anim`·`walkScale`·`dir`. x,y→x,z |
| `entities/projectile.js` | `entities/projectile.js` | entity-dev | draw 제거. x,y→x,z. `dir` |
| `entities/zone.js` | `entities/zone.js` | entity-dev | draw 제거. x,y→x,z |
| `systems/combat.js` | `systems/combat.js` | entity-dev | drawEntities 제거. 발행 페이로드 x,y→x,z(4종) |
| `ui/shop.js` | `ui/shop.js` | ui-dev | 아이콘 소스 = 3D 렌더 아이콘(getIcon) |
| `ui/panel.js` | `ui/panel.js` | ui-dev | 사거리 링 = ghost 그룹(3D)로 위임 |
| `main.js` | `main.js` | engine-dev | 상태머신·오케스트레이션 계승. 부트스트랩(scene/camera/lights/view init·레이어→뷰 sync) 3D 재작성 |

### 7.3 3D 신규 (13) — 원본 대응 없음(또는 표현 계층 전면 재작성)
| 3D 파일 | 담당 | 대응 원본(참고) | 책임 |
|---|---|---|---|
| `scene/renderer.js` | engine-dev | `core/renderer.js`(폐기) | WebGLRenderer·scene·그룹·리사이즈·그림자 |
| `scene/camera.js` | engine-dev | — | 고정 쿼터뷰·줌·픽킹 Ray |
| `scene/lights.js` | engine-dev | — | hemisphere+directional·tint |
| `core/assets.js` | engine-dev | `core/assets.js`(전면 재작성) | GLTFLoader·프리미티브 폴백·클립 강등 |
| `core/input.js` | engine-dev | `core/input.js`(전면 재작성) | Pointer→레이캐스트 지면→input:* |
| `view/entityview.js` | entity-dev | (entities draw) | 메쉬 스폰/제거·트랜스폼 동기·AnimationMixer 상태머신 |
| `view/mapview.js` | map-designer | `map/tilemap.js` | 지형 그룹·타일 인스턴싱·장식·경로·목표/입구·tint |
| `ui/placement.js` | ui-dev | `ui/placement.js`(재작성) | 레이캐스트 고스트+사거리 링(ghost 그룹) |
| `fx/particles.js` | fx-dev | `fx/particles.js`(재작성) | 3D 파티클 풀 |
| `fx/tween.js` | fx-dev | `fx/tween.js`(재작성) | 절차 트윈 파사드(Object3D 트랜스폼) |
| `fx/floaters.js` | fx-dev | `fx/floaters.js`(재작성) | 빌보드 플로팅 텍스트 |
| — (원본 `fx/flashes.js`·`fx/glint.js`) | fx-dev | 흡수 | 피격 플래시·슬로우 틴트·카메라 흔들림·물 글린트는 particles/tween에 통합 재량 |
| — (원본 `data/*`는 위 이식) | — | — | — |

**요약:** 그대로 16 / 로직 이식 13 / 3D 신규 13. (원본 `core/renderer.js`·`map/tilemap.js`·`fx/flashes.js`·`fx/glint.js`는 3D 표현 재작성으로 흡수 — 별도 파일 유지 안 함.)

---

## 8. 애니메이션·클립 규약 (view 상태머신)

> **뷰 읽기 패턴 (v1.1 명문화 — entity-dev 제기):** entityview는 **생애주기 이벤트만 구독**(`enemy:spawned`·`enemy:killed`·`enemy:escaped`·`tower:placed`·`tower:upgraded`·`tower:sold`·`zone:created`·`zone:expired`·`game:started`)해 메쉬를 스폰/제거한다. **매 프레임 상태(pos·dir·anim·walkScale·slowed·alive)는 로직 개체를 sync()에서 폴링**해 트랜스폼·믹서에 반영한다 — 이벤트 구독 아님(누락 무관·자동 추종으로 강건). 따라서 `enemy:slowed` 같은 상태 이벤트의 구독자에 view는 없다(슬로우의 뷰 표현 = walk `timeScale`=walkScale 폴링; 청색/서리 오버레이는 fx가 `enemy:slowed` 구독으로 담당).

- GLB 클립 이름은 매니페스트 `clips[]`에 키별 명시 — 뷰는 probe하지 않는다. 타워 `idle`(루프)·`attack`(one-shot), 적 `walk`(루프)·(선택)`death`, 장식 `idle`(선택).
- **뷰 상태머신(entityview):** 로직 `entity.anim.name` 변화 감지 → 클립 전환. one-shot(`attack`)은 `LoopOnce` + 종료 시 `idle` 복귀. `anim.seq` 증가 시 처음부터 재시작(연사 — AC-35). 적 `walk`은 `mixer.timeScale = entity.walkScale`(슬로우 비례 — AC-36).
- 개체별 위상 랜덤 오프셋(`mixer.setTime(rand)`) — 같은 타워 다수 동기 맥동 방지.
- **클립 부재 폴백:** 뷰가 절차 트윈(fx/tween 파사드)으로 idle 미세 바운스/회전, attack 반동. 정적이어도 게임 성립(AC-34·41).
- **포탑 조준:** 발사 시 뷰가 타워 메쉬(또는 포탑 파츠)를 `entity.dir`로 회전(attack 클립과 독립 — AC-35).
- **진화 연출(tower:upgraded):** entityview가 구/신 레벨 메쉬 크로스페이드 + 스케일 펀치, fx가 광기둥. 연출 중에도 전투는 즉시 신규 수치(로직은 upgrade 즉시 반영 — AC-38). 셰이크 없음.

### 절차 트윈 파사드 규약 (`fx/tween.js`)
- 트윈 대상은 **시각 상태만**(뷰 Object3D의 scale/rotation/position 오프셋, 머티리얼 opacity/emissive). 게임플레이 상태를 트윈으로 움직이면 결정성 붕괴 — 로직의 유일 시계는 update(dt).
- **anime.js 직접 import 허용 = `fx/tween.js`·`ui/*`뿐.** 프리셋: `popIn(obj)`·`deathOut(obj,onDone)`·`punch(obj,s)`·`recoil(obj,dir)`·`pauseAll/resumeAll/killTweens`. main 일시정지에 pauseAll/resumeAll 연동.

---

## 9. DOM ID 계약 (⑧) — playtester/qa 셀렉터. ID·data 속성 고정, 내부는 ui-dev

| 셀렉터 | 역할 |
|---|---|
| `#app` | 전체 래퍼(세로 스택) |
| `#hud` | 상단 바. 내부: `#hud-gold`·`#hud-lives`·`#hud-wave`·`#hud-score`·`#hud-countdown`·`#btn-wave-start`·`#btn-speed`·`#btn-mute`·`#btn-rotate-left`·`#btn-rotate-right`·`#btn-to-stages`(선택) |
| `#stage` | 3D 캔버스 + 오버레이 relative 컨테이너 |
| `#game-canvas` | three WebGLRenderer 타깃(반응형, 고정 크기 없음) |
| `#shop` | 하단 상점. `.shop-item[data-tower="arrow\|cannon\|frost\|arcane"]`, 비활성 `disabled` |
| `#tower-panel` | 타워 패널(floating). 내부 `#btn-upgrade`·`#btn-sell` |
| `#screen-title`/`#screen-stage-select`/`#screen-victory`/`#screen-defeat` | 오버레이 화면 |
| 버튼 | `#btn-start`·`#btn-restart-victory`·`#btn-restart-defeat`·`#btn-next-victory`(선택)·`#btn-stages-victory`·`#btn-stages-defeat`·`#btn-to-title`(선택) |
| `#screen-stage-select` | `.stage-card[data-stage="0..4"]`, 잠금 `disabled`/`.locked`, 클리어 `.cleared`, 최고점 `.stage-best` |
| `#btn-cancel-placement` | 배치 모드 중에만 노출(모바일 취소 §모바일) |
| 공통 | 숨김 `.hidden` 토글 |

- 원본 index.html DOM ID 계승 + 3D 차분: `#game-canvas`는 고정 width/height 제거(three가 반응형 설정). `#hud-score`·`#screen-stage-select`·`#btn-next-victory`·`#btn-stages-*` 계승.
- **v1.2 신설:** `#btn-rotate-left`·`#btn-rotate-right`(#hud 내부). **DOM 요소는 architect가 index.html에 배치**(빈 콘텐츠). **라벨·아이콘·스타일·클릭 핸들러(`ui:camera-rotate` 발행)는 ui-dev 소유**(§9 관례 — ID 고정·내부 ui-dev). 핸들러 규약: 좌 → `emit('ui:camera-rotate',{dir:-1})`, 우 → `{dir:1}`.

---

## 10. 저장·디버그·완료 게이트

### 10.1 localStorage (원본 계승, `core/storage.js`)
- 키 `crystal_guard.v1`(origin 공유 충돌 방지). `SaveState = {version:1, unlockedCount:1~5, bestScores:[5]}`. 부재·손상·버전 불일치 → 초기값 폴백 + 정규화(클램프/패딩) — 크래시 금지(AC-27). progress가 `score:finalized` 후 변경 시 1회 저장.

### 10.2 디버그 훅 (`main.js`, 제거 금지)
`window.GAME = { state, gold, lives, wave, speed, stageIndex, score, progress, towers, enemies, projectiles, zones, emit, renderInfo, data }`.
- **3D 추가:** `renderInfo` = `renderer.info.render`(drawCalls·triangles — AC-42 계측). `data`에 `TOWERS·ENEMIES·WAVES·BALANCE·LEVELS·STAGE_WAVES·STAGE_BALANCE·SCORING·MODELS`.
- playtester/qa의 유일한 내부 상태 접근 통로.

### 10.3 게임 규칙 확정 (원본 계승, 불변)
- 타겟팅 First = 사거리 내 `progress` 최대. 사거리 판정 = 중심 거리 ≤ range + enemy.radius(unit).
- 물리 피해 `max(1, damage-armor)`, 마법 피해 armor 무시. 슬로우 비중첩(지속 갱신, 강한 factor 유지), 유효 factor = `factor + (1-factor)*slowResist`.
- 판매 환불 `floor(invested * sellRatio)`. 승리 = 활성 웨이브 total(데이터, 항상 10) 클리어. 패배 = lives ≤ 0.

### 10.4 완료 게이트 (전 모듈 공통 — code-standards)
1. `node --check <파일>`(ES 모듈 오탐 시 `node -e "import('./src/파일.js')"`) 통과.
2. 본 문서의 이벤트·시그니처·필드명과 문자 단위 일치.
3. fx/audio/ui/view는 자기 모듈 없이도 게임이 크래시하지 않음.
4. **로직·뷰 분리 게이트:** `grep -rl "from 'three'\|from \"three\"" src/entities src/systems src/map src/data` 빈 출력(AC-44).
5. **밸런스 회귀 게이트:** entities/systems/map/data 변경 시 `node scripts/sim.mjs` exit 0(원본 밸런스 무변이).
6. **배포 게이트:** 상대 경로만(선행 `/` 0건), 루트 `.nojekyll`(AC-45).
7. 완료 통지 = 최종 저장 직후 게이트 재실행 결과 인용.

---

## 11. 계약 변경 이력

| 버전 | 일자 | 변경 | 영향 에이전트 |
|---|---|---|---|
| v1.0 | 2026-07-19 | 3D 리뉴얼 최초 계약. 원본 v4(5스테이지·점수·Lv3 메커니즘) 계승. **단위 환산 1/64 확정**(team-lead "1/48" 착오 정정 — 원본 64px). 좌표 `{x,z}` XZ 평면. 이벤트 43종 계승(신규 0·좌표 변경 7). GLB 36키·필수 클립 29. 로직·뷰 분리 제1 불변식. 이식 지도(그대로 16·로직 13·신규 13). scene/view 계층 신설, tilemap→mapview·entities draw→entityview. | 전원 |
| v1.1 (판정 D2) | 2026-07-19 | **바닥 타일 프루닝** — qa-engineer 제기(map #3 검증: mapview buildFloor가 프로시저럴 InstancedMesh 전용, tile_* 9키 소비자 0). 판정: 프로시저럴 바닥 정식 승인, tile_* 9키 제거(GLB 36→27), core/assets tile_* 폴백 분기 제거, asset-modeler 타일 스코프 제외. 근거: 드로우콜 예산·건설 가부 가독성·AC 무강제·flat-shaded census(§4.4). GLB=실루엣 개별 오브젝트 원칙 확립. 필수 클립 29 불변. | **asset-modeler**(타일 스코프 제외 — GLB 27키만), **engine-dev**(core/assets tile_* 폴백 제거), **map-designer**(mapview 바닥 flat-shaded·팔레트 락 확인 — AC-32), **qa-engineer**(census 기준 27키) |
| v1.2 | 2026-07-20 | **맵 좌우 회전 버튼** — team-lead 제기(사용자 기능 요청). AC-28 "고정·회전 없음"→**방위각 90° 스냅 회전 좌/우**(연출 트윈 ~0.3s) 개정. 앙각·거리·줌 불변, 자유 궤도·팬 금지, 조명·그림자 월드 고정. 이벤트 신규 1종 `ui:camera-rotate {dir:-1\|1}`(hud 발행→main→camera.rotate) — 43→**44종**. DOM `#btn-rotate-left`·`#btn-rotate-right`(architect가 index.html 배치). 카메라 **단일 기록자 원칙** 신불변식 + 셰이크 가산 델타 합성 규약(§5.2.b). 영향 분석(§5.2.c): 픽킹·HP바 빌보드·placement 고스트·디버그 투영 훅은 **라이브 카메라 폴링/월드 앵커라 자동 정합(무변)**, DOM 패널 투영만 스테일→`repositionPanel()` 매 프레임 개정. 파괴 시나리오 6종 정의. **로직·sim·밸런스·데이터 무영향**(순수 뷰 제어 — sim 게이트 재실행 불요). | **engine-dev**(scene/camera: `rotate(dir)`·`update(dt)` 신설, `zoom` applyPose 제거→update 일원화, 델타 합성 / main: `ui:camera-rotate`→rotate 배선, frameRender 최선두 `camera.update(realDt)`, `repositionPanel` 매 프레임 호출), **ui-dev**(hud: 두 버튼 라벨·스타일·`ui:camera-rotate` 발행 / panel: `repositionPanel()` export), **qa-engineer·playtester**(§5.2.c 파괴 시나리오 6종 + 4방위 프레이밍/그림자 검증), **fx-dev**(무변 — applyShake 유지. 회전+셰이크 동시 합성만 검증 참여) |

**미해결/후속 확인 사항 (game-director·team-lead 회신 요망):**
- **단위 환산 1/64 확정** — team-lead 지시는 "1/48"이었으나 원본이 64px/타일이고 "1타일=1unit"이 확정이라 1/64가 유일 정합. wave-balancer는 1/64로 진행하되, sim exit 0(밸런스 불변)이 최종 검증. 이의 있으면 회신 전까지 data 환산만 보류 가능.
