# QA 리포트 — 크리스탈 가드 3D

- 담당: qa-engineer
- 방식: incremental QA (모듈 완료 보고마다 A-1 게이트 + A-2 경계면 + A-3 GLB 클립 실검증)
- 기준 문서: `_workspace/02_architect_architecture.md`(계약), `_workspace/01_director_gdd.md`(AC-01~46)
- 심각도: **P0** 실행불가 / **P1** 핵심루프 파손 / **P2** 기능결함 / **P3** 사소
- 통과 항목은 확인 방법(파일:줄, 명령) 병기. 미검증은 사유와 함께 "미검증" 표기.

### Wave A 검증 진행 현황
| 태스크 | 모듈 | 상태 | 결과 요약 |
|---|---|---|---|
| #3 | map (grid/path/levels/mapview) | ✅ 검증완료 | PASS + D1(P2)→architect 판정: **타일 프루닝 결정**(태스크#13 완료) |
| #4 | entity (entities/combat/waves/entityview) | ✅ 검증완료 | PASS + R1(정면축 문서불일치 → architect), P3 관찰 2 |
| #5 | balance (towers/enemies/sim) | ✅ 검증완료 | PASS. **sim 실검증 — 회차0 스텁 경고 해소** |
| #2 | engine (core/scene/main) | ✅ 검증완료 | PASS. getModel shape·events·window.GAME·오케스트레이션 순서·카메라 AC-28·벤더·import 해소 전부 정합 |
| #1 | assets (GLB **27** + 아이콘 12) | ✅ 검증완료 | **A-3 27/27 PASS**(클립 diff 0·부재 0·파싱실패 0). 선택 idle 3종(bush/shard/goal) 전부 내장(강등 불요). 3점 지오 게이트 17유닛+6장식 PASS. 아이콘 12 OK |

### Wave B 검증 진행 현황
| 태스크 | 모듈 | 상태 | 결과 요약 |
|---|---|---|---|
| #9 | audio (synth/sound) | ✅ 검증완료 | PASS. 구독 23종 §6 정합, 신규 2종(record-updated/unlocked) progress 발행측 실재, 구독전용·좌표 미참조 |
| #7 | ui (hud/shop/panel/placement/screens/stageselect) | ✅ 검증완료 | PASS. 발행 13종 §6 페이로드 정합, 픽킹 AC-46, DOM §9, 읽기API 정당, score:finalized↔screens 정합 |
| #8 | fx (particles/tween/floaters) | ✅ 검증완료 | PASS. 구독전용(read-API 0·emit 0), anime 격리(tween.js만), §8 프리셋 시그니처, 시그니처 이펙트 AC-39 |

**계약 판정 결과:** D1 → **architect가 타일 GLB 9키 프루닝 결정**(manifest 27키 확인, 태스크#13 완료, O3 dead code 제거 확인). R1(정면 축) → asset-modeler가 GLB 실측 정면=-Z 확정 회신(entityview MODEL_FRONT 일치). GDD 문구 정정만 architect 대기.

---

## [회차 0] 베이스라인 — 스켈레톤 상태 (2026-07-19)

착수 직후 현재 뼈대에 A-1 게이트 실행. **전부 "빈 스켈레톤"이라 통과가 vacuous(무의미)하다** — 회귀 탐지용 기준선일 뿐, 실제 통과 아님.

| # | 게이트 | 결과 | 확인 방법 | 주의 |
|---|---|---|---|---|
| 1 | `node --check` 전 src/*.js | PASS(38파일) | `find src -name '*.js'` 전수 node --check, 출력 0 | 스텁이라 자명 통과 |
| 2 | 로직·뷰 분리 grep | PASS(빈 출력) | `grep -rln "from 'three'..." src/entities src/systems src/map src/data` | 아직 import 자체가 없어 자명 통과. 구현 진행 시 재검증 필수 |
| 3 | `node scripts/sim.mjs` | exit 0 **(vacuous)** | 출력 0바이트, exit 0 | ⚠️ **sim.mjs는 16줄 주석 스텁 — 구현 없음.** exit 0은 "빈 모듈 실행 성공"일 뿐 밸런스 검증 아님. wave-balancer 구현 전까지 sim 게이트는 무효 |

**베이스라인 관찰:**
- src 38파일 전부 스텁(8~125줄). map/grid.js(99)·map/path.js(125)가 가장 진전. 대부분 헤더+빈 export.
- **이벤트 버스 배선 전무**: 전 src에서 `emit('...')`·`.on('...')` grep 0건. 이벤트 계약(§6, 43종) 소비/발행 검증은 구현 후 가능.
- `assets/manifest.js`(architect 소유): 완성 상태. 36 GLB 키 + 12 아이콘, §4 계약과 1:1 일치(타워12·적5·투사체4·타일9·장식6). 필수 클립 선언 = 타워 idle/attack 24 + 적 walk 5 = 29. 선택 클립: deco_bush/deco_crystal_shard/goal_crystal idle 3.
- `assets/models/{towers,enemies,projectiles,map,deco}/` 전부 빈 디렉토리 — GLB 0개. asset-modeler(태스크 #1) 진행 중.

**대기 중 경계면(미검증 — 구현 대기):**
- 이벤트 이름·페이로드 짝(§6, 43종) — 발행/구독 배선 후
- 데이터 스키마 ÷64 환산(towers/enemies) — wave-balancer(#5) 후
- GLB 클립명 ↔ 매니페스트 diff(A-3) — asset-modeler(#1) 후
- 로직 필드 ↔ 뷰 sync(§3.7 shape) — entity-dev(#4) 후
- 좌표 {x,z} 규약, px 잔재 — 전 모듈

---

## [회차 1] 대상: index.html DOM ID 계약 + import map (architect 소유, 미보고 — 프리엠티브 검증) (2026-07-19)

index.html은 비스텁(완성 상태)이고 playtester/qa 셀렉터·UI 웨이브의 계약 surface라 선제 검증. **PASS — §9 DOM ID 계약 및 §배포 계약과 문자 단위 정합.**

| # | 심각도 | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|---|
| 1 | — | §9 DOM ID 전수 | PASS | index.html:32~75. #app·#hud(+8자식)·#stage·#game-canvas·#shop(.shop-item×4 data-tower=arrow/cannon/frost/arcane)·#tower-panel(+btn-upgrade/sell)·screen-title/stage-select/victory/defeat·btn-start/restart-victory/restart-defeat/stages-victory/stages-defeat·btn-cancel-placement 전부 존재. 선택 셀렉터 btn-to-stages·btn-next-victory 존재, btn-to-title(선택) 부재 — 계약상 선택이라 무결 |
| 2 | — | import map (§0 실행) | PASS | index.html:16~23. `three`→`./vendor/three.module.min.js`, `three/addons/`→`./vendor/three/addons/` — 상대경로, 선행 / 0건 |
| 3 | — | 배포 게이트(AC-45 부분) | PASS | index.html 전 리소스 참조 상대경로(favicon.ico·css/style.css·./vendor·src/main.js), 선행 / 0건. 루트 `.nojekyll` 존재 확인. (전 src 선행 / 전수 검사는 통합 시 재수행) |

주의: `#screen-stage-select` 빈 div는 정상(stageselect.js가 런타임에 `.stage-card[data-stage]` 주입 — ui-dev 내부 소관). architect의 공식 완료 통지 수신 시 재확인 불필요(surface 안정) — 단 index.html 변경 시 재검증.

## [회차 2] 대상: map 모듈 #3 (grid.js·path.js·levels.js·mapview.js) — map-designer (2026-07-19)

완료 보고 게이트 재실행 인용 있음 → 접수. 자체 재검증 + 경계면 교차 검증 수행. **대부분 PASS, 결함 1건(P2 계약-소비자 갭).**

### 통과 항목 (확인 방법 병기)
| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 4파일 | PASS | grid/path/levels/mapview 전부 출력 0 |
| A1 | 로직·뷰 분리 | PASS | `grep three src/map src/data`=빈출력. mapview(view)는 three import 정당(view 계층) |
| §5.1 | grid 시그니처 | PASS | grid.js:52 gridToWorld→`{x:col+0.5,z:row+0.5}`, :61 worldToGrid→`{col:floor(x),row:floor(z)}`, :12 TILE_SIZE=1/COLS15/ROWS10. **y 잔재 0** |
| §7.2 | path 시그니처 | PASS | path.js:43 positionAt(progress)→`{x,z,done}` (x,y 아님 — enemy 소비 계약 정합), :62 getTotalLength()→number |
| §3.6 | levels 스키마 | PASS | 라이브 실행: 5레벨 전부 tileSize=1, **animDecos 폐지(absent)**, tint/terrain 유지, terrain 카운트 0/12/4/4/79 |
| AC-21 | crystal_valley 동결 | PASS | levels.js:44~78 vs 원본 levels.js:73~107 문자 대조 — tiles 10×15·waypoints 8점(0,2)…(14,5)·decoTiles 9개·entrance(0,2)·goal(14,5) **byte 동일** |
| §1 | 경로 등가 ÷64 | PASS | 라이브 initPath+getTotalLength: 27/40/43/56/70u = 원본 1728/2560/2752/3584/4480px ÷64 **정확 일치**(축정렬 웨이포인트라 정수 타일 합) |
| §3.6 | validateLevel 정합 | PASS | 라이브 5레벨 initPath → console.error **0건**(PATH 집합==waypoint 통과 타일). GRASS 건설셀 113>102>100>89>79(계약 명시치 일치) |
| §4.5 | 장식 GLB 키↔매니페스트 | PASS | mapview instantiateGLB 참조: deco_rock/bush/flowers/crystal_shard/goal_crystal/cave_entrance — 전부 manifest MODELS 존재 |
| §4.7 | getModel 반환 shape | PASS(잠정) | mapview.js:277 `entry.scene`·:289 `entry.clips.idle` = 계약 `{scene, clips:{name:clip}}` 정합. engine-dev core/assets 실구현과 재대조 예정(#2) |
| §5.4 | 자기 그룹 격리 | PASS | 'terrain' 그룹만 조작(initMapView 주입), 미주입 시 buildTerrain 콘솔에러+리턴(크래시 없음, mapview.js:159) |

### 결함
| # | 심각도 | 경계면 | 증상 | 재현/확인 | 담당 |
|---|---|---|---|---|---|
| D1 | **P2** | GLB 키 ↔ 소비자(§4.4·§7.3) | **tile_* 9키 소비자 0건.** mapview buildFloor(:179~233)는 THREE.BoxGeometry 프로시저럴 전용 — getModel/instantiateGLB를 **타일에 한 번도 호출 안 함**. deco/goal/entrance는 GLB-first인데 바닥 타일만 프로시저럴. core/assets.js:136~143이 tile_* 프리미티브 폴백까지 준비했으나 그마저 미소비. asset-modeler(#1)가 제작 중인 9 타일 GLB가 사장(死藏)됨 | `grep -rn "tile_" src --include=*.js`→소비자 0. `grep getModel src/view/mapview.js`→deco/goal/cave만. manifest tile_* 9키(tile_grass/clover/flower·path_straight/corner·water·cliff·lava·dirt) 선언되나 미참조 | architect(계약 판정) + map-designer(구현) |

**D1 성격 규정(중요):** 게임 파손 아님 — 바닥은 정상 렌더, InstancedMesh 방식이 드로우콜(≤300 AC-42)·게임플레이 가독성(길 함몰·건설 거터·절벽 융기 높이차, GDD §7.2)에 오히려 유리. 순수 **계약 vs 구현 불일치 + 크로스에이전트 스코프 낭비**. 판정 필요: (a)mapview가 tile GLB 지오를 추출해 인스턴싱(계약 준수) vs (b)프로시저럴 바닥 정식 승인 + manifest tile_* 9키·asset-modeler 타일 스코프 프루닝. 둘 다 방어 가능 → 계약 소유자(architect) 결정 사안. asset-modeler #1 진행 중이라 조기 판정 요망.

**sim 게이트 주의:** map-designer "sim exit 0" 인용 — 그러나 sim.mjs 여전히 스텁(회차0). 이번 등가성은 sim이 아니라 **라이브 path.js 실측**으로 증명함(위 §1 행). sim 실검증은 wave-balancer #5 구현 후.

## [회차 3] 대상: 밸런스 데이터 #5 (towers.js·enemies.js·sim.mjs) — wave-balancer (2026-07-19)

#5 태스크 completed 확인 → 선제 검증(직접 완료 메시지 전 proactive). **전 항목 PASS. 회차0 sim 스텁 경고 해소.**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check data 5 + sim | PASS | towers/enemies/waves/balance/scoring/sim.mjs 전부 출력 0 |
| A1 | 로직·뷰 분리 | PASS | `grep three src/data`=빈출력 |
| §1 | towers ÷64 환산 | PASS | **기계 대조**(원본÷64): arrow speed 7.5·range 2.5/2.625/2.75 / cannon speed 4.6875·splash 1.125·range 2.03125/2.15625/2.265625·Lv2·3 splash 1.40625/1.625·mech.radius 1.3125 / frost speed 5.625·range 2.34375/2.421875/2.5·nova 1.5 / arcane speed 6.5625·range 3.59375/4.140625/4.6875 — **전부 원본px÷64 정확 일치** |
| §1 | enemies ÷64 환산 | PASS | 기계 대조: goblin 1.40625/0.203125 · orc 1.015625/0.234375 · brute 0.703125/0.265625 · wasp 2.1875/0.203125 · golem 0.5625/0.4375 (speed/radius) — 전부 정확 |
| §1 | 불변 필드(무환산) | PASS | 기계 대조: cost·damage·cooldown·slow{factor,duration}·hp·armor·reward·livesCost·slowResist **전부 원본 동일**. mechanism 시간필드(duration/tickInterval/chargeTime/maxBonus/maxStacks/stackFactor) 원본 동일 |
| §1 | size 폐지 | PASS | towers projectile·enemies에 `size` 필드 부재(기계 확인) |
| §3.1 | GDD 구속 | PASS | frost_nova radius 1.5 ≤ cannon Lv3 splash 1.625 ✓. arrow 최저가50·최고공속 / arcane 최고가140·최장사거리4.6875·magic ✓ |
| §4.1-3 | assetKey↔매니페스트 | PASS | 기계: 전 assetKeys(tower_*_lv*·proj_*·enemy_*) MODELS 존재. 소비측(entityview) 정합은 #4 완료 시 재대조 |
| §10.4 | **밸런스 회귀 게이트(sim)** | **PASS(실검증)** | **sim.mjs 이제 실구현(613줄, 회차0 대비 스텁→완성). exit 0, 6101B 출력, "전 항목 통과(48항목)". Part2/4 실엔진 봇 5스테이지: 무전략 실패 W6·킬존 클리어 잔여 11라·난이도 단조(S1 55%→S2~5 70/60/60/50%). Part3 스키마/GDD 검증 포함** |

**px 잔재 최종 판정:** 없음. (awk 휴리스틱은 cost/damage(무단위 ≥10)·주석 "480px" 텍스트를 오탐 — 무시. 실제 환산값 전부 <10이고 기계 대조로 원본÷64 확정.)

**회차0 경고 해소:** sim 게이트가 스텁 → 실구현으로 전환되어 이제 유효. 밸런스 회귀 무변이가 48항목 기계 증명됨(AC-44 sim exit 0 충족).

## [회차 4] 대상: entity 모듈 #4 (tower·enemy·projectile·zone·combat·waves·entityview) — entity-dev (2026-07-19)

태스크 completed 확인 → 선제 검증. **핵심 경계면 전부 PASS. P0/P1/P2 없음. P3 관찰 2건 + 아키텍트 라우팅 1건.**

### 통과 항목 (확인 방법 병기)
| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 7파일 | PASS | 전부 출력 0 |
| A1 | 로직·뷰 분리 | PASS | `grep three src/entities src/systems`=빈출력. entityview(view)만 three+addons(정당) |
| §3.7 | 엔티티 shape | PASS | Tower(id,type,col,row,pos{x,z},x/z,dir,level,invested,anim{name,oneShot,seq},alive) · Enemy(+hp,maxHp,progress,slowed,walkScale,isBoss) · Projectile(pos{x,z},x/z,dir,target,spec,alive) · Zone(id,kind,pos{x,z},x/z,radius,remaining,alive) — **y 필드 0**(grep 확인, 주석만 {x,y}→{x,z} 언급). anim은 update에서만 변경 |
| §6 | 이벤트 이름 발행 | PASS | combat 12 + waves 5 = 17종 emit, 전부 §6 계약명. §6 발행자 배정 정확(combat: killed/escaped/slowed/fired/hit/rejected/placed/upgraded/sold/zone×2/nova, waves: started/cleared/countdown/boss/spawned) |
| §6 | 이벤트 페이로드 ★x,z | PASS | 문자 대조: tower:fired{towerType,x,z,target}·projectile:hit{target,damage,x,z,splashRadius,towerType}·enemy:killed{enemy,reward,x,z}·zone:created{zone,x,z,radius,duration,kind}·frost:nova{x,z,radius} — 7 좌표변경 이벤트 전부 x,z(y 없음) |
| §6 | 이벤트 구독 | PASS | combat(enemy:spawned·ui:build/upgrade/sell·game:started) waves(ui:wave-start·stage:started·game:started) entityview(placed/upgraded/sold·enemy spawned/killed/escaped·zone created/expired·game:started) — 전부 계약명 |
| §6 | 로직↔뷰 필드 | PASS | entityview 소비: e.walkScale(:331 timeScale AC-36)·e.dir(:337 회전)·e.x/z·e.hp/maxHp(:458 HP바)·tower.anim.seq(:238 attack 트리거)·tower.dir(:263 포탑조준 AC-35). 전부 §3.7 생산 필드 실재 |
| §8 | AnimationMixer 상태머신 | PASS | attack LoopOnce+clampWhenFinished→finished 리스너로 idle 크로스페이드 복귀(:184~192,267~276), anim.seq++→triggerAttack(:238), walk timeScale=walkScale(:331), 위상 랜덤(:489 setTime(phase)), 클립부재 절차폴백(반동:274·바운스:255·사망축소:342) |
| §4.7 | getModel 반환 shape | PASS(잠정) | entityview:472 `{scene,clips}`·:485 clips[name] = mapview와 동일 계약 소비. SkeletonUtils.clone(:28,474) — §4.7 명시. engine-dev core/assets 실구현 재대조 예정(#2) |
| §10.3 | 게임 규칙 | PASS | 타겟팅 first=progress 최대(tower:36), 사거리 중심거리≤range+radius(:186), 물리 max(1,dmg-armor)·magic 무시(enemy:121), 슬로우 비중첩 min factor·max duration(:134), 환불 floor(invested×sellRatio)(:132) |
| §3.1 | Lv3 메커니즘 | PASS | rapid_volley 스택(tower:198~205,notifyHit/Killed) · overcharge idleTime(:206~210) · burning_ground Zone 생성(combat:231) · frost_nova 반경 슬로우 확산+헛방 제외(combat:211~221) |

### 관찰(P3, 비차단) + 라우팅
| # | 심각도 | 항목 | 내용 | 담당 |
|---|---|---|---|---|
| O1 | P3(정보) | enemy:slowed 뷰 미구독 | §6.3 구독자에 "view" 명시하나 entityview는 enemy:slowed 미구독. 단 슬로우 시각화는 walkScale 폴링(walk timeScale)으로 충족(AC-36), 청색 틴트는 fx 소관(§3.7 slowed 필드) → **기능 갭 없음**. 정보용 | entity-dev(인지) |
| O2 | P3(정보) | clone 방식 불일치 | entityview=SkeletonUtils.clone / mapview=scene.clone(true). D7 "본 없음"이라 둘 다 안전. 스키닝 도입 시에만 문제 | 정보용 |
| **R1** | **P3→architect** | **정면 축 GDD↔계약 불일치** | GDD §5/§6 "정면 **-Y**" vs 계약 §4.1/§4.2 "정면 **-Z**, dir=0=+X". entityview는 계약대로 -Z 채택(MODEL_FRONT 상수 :35, 튜닝 1점). **asset-modeler #1이 36모델 저작 중** — 정면 규약 단일화 안 되면 방향 오정렬 위험(단, MODEL_FRONT 1줄+런타임 회전으로 상당 부분 흡수). 문서 단일 출처 확정 요망 | architect(문서) + asset-modeler(인지) |

**통합 의존:** entityview는 `three/addons/utils/SkeletonUtils.js`(import map `three/addons/`) 필요 → engine-dev #2 벤더링에 `vendor/three/addons/utils/SkeletonUtils.js` 존재 확인 예정. view는 combat.projectiles 컬렉션 read(§5.4 명시 허용).

## [회차 5] 대상: engine 모듈 #2 (events·loop·assets·input·storage·scene/*·main) — engine-dev (2026-07-19)

태스크 completed 확인 → 선제 검증. **전 경계면 PASS. P0/P1/P2 없음. P3 관찰 1건. Wave A 코드 검증 완료(#1 GLB 제외).**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 9파일 | PASS | core 5 + scene 3 + main 전부 출력 0 |
| A1 | 분리(events/loop/storage) | PASS | three-free(assets/input은 core 뷰지원층이라 three 정당 — §10.4 대상 아님) |
| **§4.7** | **getModel 반환 shape(P0급 공유 의존)** | **PASS** | assets.js:189/216 `{scene, clips:{name:AnimationClip}}` — mapview(`entry.clips.idle`)·entityview(`clips[name]`) 소비와 **문자 정합**. 3모듈 shape 합치 |
| §4.7 | 폴백·클립 강등 | PASS | 미로드 키 buildFallback(:79, tower/enemy/proj/deco 접두사 폴백), 요청클립만 추출·부재 조용히 생략(:185~188), 로드 실패 흡수+요약 경고 1회(:199) |
| §6 | events on/off/emit | PASS | events.js — 등록순 동기 호출, 구독자 예외 격리(:57), 스냅샷 순회(:54). combat/waves/view/main 사용 시그니처 일치 |
| §10.2 | window.GAME 훅 | PASS | main:236~256 state·gold·lives·wave·speed·stageIndex·score·progress·towers·enemies·projectiles·zones·emit·renderInfo·data 전부. data={TOWERS,ENEMIES,WAVES,BALANCE,LEVELS,STAGE_WAVES,STAGE_BALANCE,SCORING,MODELS} |
| §10.흐름 | 오케스트레이션 순서 | PASS | main.enterStage(:230~231) **stage:started 발행 후 game:started** — 계약 필수 순서. wave:cleared idx≥total→game:won, lives≤0→game:over |
| §5.2 | 카메라 AC-28 | PASS | camera.js PerspectiveCamera(45,·,0.1,100), 타깃(7.5,0,5), 앙각~55°, ZOOM 0.85~1.15(±15%), 회전/팬 없음. getRayFromPointer(픽킹) export |
| §0 | 벤더·import map | PASS | vendor/three.module.min.js(670KB)·addons/loaders/GLTFLoader.js·addons/utils/SkeletonUtils.js 실재. main 전 import(renderer/camera/lights/loop/input/assets) export 해소 확인 |
| — | 로직 그래프 해소 | PASS | Node import 스모크: combat→economy(canAfford)·events·entities·data·map 전 링크 OK(node --check가 못 잡는 잘못된 export명 탐지) |
| AC-44 | 전체 분리+sim 회귀 | PASS | 전 logic dir three 0건, sim exit 0 유지 |

### 관찰(P3)
| # | 심각도 | 항목 | 내용 | 담당 |
|---|---|---|---|---|
| O3 | P3 | 죽은 타일 폴백 코드 | D2 타일 프루닝 후 core/assets.js:136~143 tile_ 폴백 분기가 사장(manifest에 tile_ 키 없음, mapview 프로시저럴). 무해(호출 없음)하나 정리 여지 | engine-dev(선택) |

**Wave A 코드 검증 종료.** #2/#3/#4/#5 전 모듈 PASS. 남은 것은 #1 GLB 실파일 도착 후 A-3 클립 실검증. 
**emit 커버리지:** 전 src에서 30종 emit(Wave A+엔진 systems: economy/score/progress/input 포함). 미발행 13종 = ui 레이어(Wave B #7 진행 중) — 예상된 갭. 43종 완전 emit↔on 매트릭스는 Phase 3 최종 게이트(#11)에서 수행.

## [회차 6] 대상: GLB A-3 클립 실검증 (타워 선행 + 적·투사체) — asset-modeler #1 부분 (2026-07-19)

team-lead 지시로 타워 12키 선행 A-3 검증(적·나머지 제작 전 클립 export 결함 조기 발견). glb_verify.mjs(GLB 바이너리 JSON청크 파싱 → 매니페스트 clips diff).

| 카테고리 | 결과 | 확인 방법 |
|---|---|---|
| 타워 12키 | **PASS** | 12파일 전부 decl[idle,attack]==actual[idle,attack], meshes 2~3, 파싱실패 0. tris 140~516(계약 §4.1 ≤3000 이내) |
| 적 5키(선행 완료분) | PASS | goblin/orc/steel_brute/wasp_runner/stone_golem 전부 decl[walk]==actual[walk], meshes 3 |
| 투사체 4키 | PASS | proj_arrow/cannonball/frost_orb/arcane_bolt 전부 clips[] 정합, meshes 1 |
| 타워 아이콘 12 | PASS | ICONS 12키 전부 파일 존재·비영(statSync>0) |
| 남은 6키 | 대기 | deco_rock/bush/flowers/crystal_shard·goal_crystal·cave_entrance 제작 대기(MISSING 정상) |

**결론: 클립 export 체계 무결(21/27 클립 diff 0).** asset-modeler 잔여 6키(deco) 안심하고 진행 가능 — 재작업 리스크 없음. **정면 축 R1**: asset-modeler가 GLB 실측 정면=로컬 -Z 확정(entityview MODEL_FRONT=(0,0,-1) 일치) — 통합 시 육안 재확인 예약.

## [회차 7] 대상: audio 모듈 #9 (synth·sound) — audio-dev (2026-07-19)

**전 항목 PASS.**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 2파일 | PASS | synth/sound 출력 0 |
| A1 | 로직·뷰 분리 | PASS | `grep three src/audio`=빈출력 |
| §2 | 구독 전용(삭제가능) | PASS | sound.js emit 0건·combat/economy/score 읽기API import 0건. on()만 |
| §6 | 구독 이벤트 23종 | PASS | game:started/won/over·wave:started/cleared·boss:spawned·tower:fired/placed/upgraded/sold/selected·projectile:hit·enemy:killed/escaped·lives:changed·zone:created·frost:nova·build:rejected·ui:error/speed-changed/mute-changed·stage:record-updated/unlocked — 전부 §6 계약명 |
| §6 | 페이로드 필드 읽기 | PASS | p.towerType(§6.4)·p.delta(§6.6)·p.isNewBest(§6.10)·p.muted(§6.7) — 전부 계약 페이로드 실재 필드. 좌표(x/z/y) 참조 0건 → 좌표변경 7종 영향 0 |
| §6.10 | 신규 2종 발행측 대조 | PASS | progress.js:56 emit stage:record-updated{stageIndex,best,**isNewBest**}·:57 stage:unlocked{stageIndex} — audio 소비(p.isNewBest)와 **문자 정합** |
| §6 | 예외 격리 | PASS | sub() try/catch 래핑(:187~191) — 오디오 예외가 이벤트 버스·전투 로직 못 깸 |

**Wave B 대기 표기(결함 아님):** audio가 구독하는 tower:selected·ui:error·ui:speed-changed·ui:mute-changed는 발행측이 ui(#7 진행 중) → 발행 시 자동 연결. build:rejected/stage:* 발행측은 구현 완료.

## [보조검증] positionAt 시그니처 일관성 (team-lead 제기)

하네스 문서 일부 `getPositionAt(distance)` 표기 우려 → **불일치 없음 확인**. path.js:43 `export positionAt(progress)→{x,z,done}`, 소비측 enemy.js:18,61,103 전부 `positionAt` 호출. 전 src에 `getPositionAt` 0건. 생산·소비 계약명 일치 → architect 에스컬레이션 불요.

## [보조검증] O3·AC-32 census (architect D2 후속)

- O3(assets.js tile_ 폴백 dead code): engine-dev 제거 확인 — `grep tile_ src/core/assets.js` 0건. **클로즈.**
- AC-32 census 기준 갱신: **GLB census=27키**(tile_* 0, 부재는 위반 아님). mapview 바닥 머티리얼 flatShading:true(:224) + PAL 팔레트 락 확인 → census 정합.

## [회차 8] GLB 지오메트리 census(3점 게이트) + 팔레트 락 재검증 (2026-07-19)

### GLB 3점 게이트 (architect R1 후속 채택 — glb_bbox.mjs, accessor min/max에 노드 TRS 적용한 월드 bbox)
**전 17모델(타워12+적5) PASS.** ①직립 Y-up ②바닥중심 피벗(minY≈0) ③크기 위계.

| 검증 | 결과 | 근거 |
|---|---|---|
| ② 바닥 피벗 | PASS | 전 모델 minY -0.07~0.00 (≈지면 접촉). 최대 이탈 wasp -0.07(엎드린 자세 특성) |
| ① 직립(MODEL_FRONT 미흡수 유일 실패모드) | PASS | 전 모델 height가 footprint 대비 정상(눕은 모델 0). 타워 전부 H≥foot, 적도 위계 정상 |
| ③ 크기 위계 | PASS | 타워 레벨 성장: arrow 1.2<1.6<2.0 / cannon 1.3<1.7<2.0 / frost 1.3<1.7<2.1 / arcane 1.4<1.9<2.2 (GDD D6 §4.1 일치). 적: goblin 0.48<orc 0.76<brute 0.99<golem 1.55, wasp 0.66 — 보스 최대(AC-31) |

**관찰 O4 → 종결(architect 판정):** cannon_lv2 D=1.03·lv3 D=1.16, wasp D=1.08이 §4.1 전체 bbox 0.8u 초과였으나, architect가 **풋프린트 기준을 이원화**(§4.1 v1.1): **base 접지면 ≤0.8u(하드, 그리드 정합)** + **상부/회전 파츠 swept ≤1.2u(소프트)**. 회전 포신·부유 수정 등 공중 오버행은 위반 아님. 전 모델 swept ≤1.2u(최대 cannon_lv3 1.16) → **census 통과, 조치 불요**. 보스 stone_golem W0.85(base 0.05 초과)는 team-lead **승인 예외**(위압감 크기)로 기록.

### 팔레트 락 재검증 (map-designer D2 후속 — AC-32 census)
**PASS.** mapview.js 비팔레트 hex 리터럴 = 구조 예외 2색만(0x2b2a26 베이스플레이트 격자그림자, 0x0a0a0c 동굴내부). PAL.* 참조 19건 전부 팔레트 앵커, 바닥 머티리얼 flatShading:true. AC-32 census 충족.

### R1 종결 (architect 판정)
GDD "-Y"(Blender 저작 프레임) vs 계약 "-Z"(런타임 three) = **충돌 아님, 프레임 표기 차이.** 계약 정본=런타임 -Z, entityview MODEL_FRONT 정합. GDD 수정 불요. §6.3 enemy:slowed 구독자에서 "view" 제거 확정 → **entityview enemy:slowed 미구독은 정상(위반 아님)**. QA census 정면 기준 = 런타임 -Z + 위 3점 게이트.

## [회차 9] #1 assets 최종 — 전 27키 완료 검증 (2026-07-19)

asset-modeler #1 completed. 전 27키 A-3 + 지오 census 최종.

| 항목 | 결과 | 근거 |
|---|---|---|
| A-3 클립 27/27 | **PASS** | 클립불일치 0·파일부재 0·파싱실패 0. 필수 29클립(타워 idle/attack 24 + 적 walk 5) 전수 내장 |
| 선택 idle 3종 | **PASS(강등 불요)** | deco_bush·deco_crystal_shard·goal_crystal 전부 decl[idle]==actual[idle] — 절차 트윈 강등 불필요(P2 회피) |
| 장식 6키 피벗 | PASS | deco_rock/bush/flowers/crystal_shard·goal_crystal·cave_entrance 전부 minY=0.00(바닥중심). goal_crystal H0.99(전 5맵 도착점 존재감) |
| 아이콘 12 | PASS | 존재·비영 |

**✅ Wave A 전 모듈 최종 검증 완료: #1·#2·#3·#4·#5 전부 PASS. P0/P1 0건.** 미결 계약(D1/R1) 전부 종결. 남은 것은 Wave B(#7 UI·#8 fx)와 Phase 3 통합(#10)·최종 게이트(#11).

## [회차 10] 대상: fx 모듈 #8 (tween·particles·floaters) — fx-dev (2026-07-19)

**전 항목 PASS.**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 3파일 | PASS | tween/particles/floaters 출력 0 |
| §2 | 구독 전용(삭제가능) | PASS | fx가 systems/entities/map/data import 0건(grep). emit 0건. 통째 제거해도 게임 동작 |
| §8.4 | anime 격리 | PASS | vendor/anime import = tween.js만. particles/floaters 0. **로직층(entities/systems/map/core/data) anime 0건** — 헤드리스 sim 안전 |
| §8.4 | tween 프리셋 시그니처 | PASS | popIn(obj)·deathOut(obj,onDone)·punch(obj,s)·recoil(obj,dir)·pauseAll·resumeAll·killTweens 전부 계약 일치 + shake(team-lead 요청)·initTween. 트윈 대상=scale/pos/opacity(시각만, 게임상태 트윈 0) |
| §6 | particles 구독 12종 | PASS | tower:fired·projectile:hit·enemy:killed·enemy:slowed·tower:placed·tower:upgraded·zone:created·zone:expired·frost:nova·boss:spawned·lives:changed·game:started — 전부 계약명. 페이로드 읽기(towerType,x,z,splashRadius,damage,enemy,tower,zone,radius,delta) 전부 §6/§3.7 실재 필드 |
| §6.3 | enemy:slowed 구독 | PASS | fx가 구독(§6.3 개정 후 유일 구독자). enemy.x/pos에서 좌표 취득(§3.7). 청색 틴트는 entityview 소관 — fx는 서리 파티클만(이중 없음) |
| §6.4 | floaters 구독 2종 | PASS | projectile:hit{damage,x,z}(damage≤0 헛방 생략)·enemy:killed{reward,x,z}. 헤드리스/캔버스 부재 시 no-op 강등 |
| AC-39 | 시그니처 이펙트 구별 | PASS | dome(캐논 반구 충격파)·ring(프로스트 냉기 링)·column(아케인 수직 버스트)·pillar(진화 광기둥) 분리 |
| §8 | 진화 셰이크 금지 | PASS | tower:upgraded=spawnPillar+상승 파티클, 셰이크 없음. 셰이크는 boss:spawned 1회만(GDD §8 허용) |
| §6 | 예외 격리 | PASS | 전 핸들러 guard() try/catch — fx 예외가 전투 emit 체인 못 끊음 |

**중복 방지 확인(fx-dev 자체 주장 교차 검증):** 사망=fx 파티클만(메쉬 축소는 entityview) / zone=fx 반구+잉걸(디스크는 entityview zoneGeo) / 슬로우=fx 서리(틴트는 entityview) / 진화=fx 광기둥(크로스페이드는 entityview). 각 경계 코드 확인 — 이중 처리 없음.

**#10 통합 검증 예약(team-lead 지적):** tween.js는 anime=벽시계 구동. **main.setState가 'playing' 이탈 시 tween.pauseAll(), 진입 시 resumeAll() 직접 호출 필요.** 현 main.js setState(:71~73)는 미배선(Wave A 범위) → Phase 3 #10에서 배선 확인. particles.updateParticles(dt)·floaters.updateFloaters(dt)는 main.update(고정스텝) 등록, syncParticles/syncFloaters는 render 등록 필요.

## [회차 11] 대상: ui 모듈 #7 (hud·shop·panel·placement·screens·stageselect·anim) — ui-dev (2026-07-19)

**전 항목 PASS. P0/P1/P2 없음.**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | node --check 7파일 | PASS | ui 6 + anim.js 출력 0 |
| §6 | 발행 13종 페이로드 | PASS | ui:build-requested{towerType,col,row}·upgrade/sell-requested{towerId}·speed-changed{multiplier}·mute-changed{muted}·error{reason:'gold'\|'placement'\|'max-level'}·stage-selected{stageIndex}·start/restart/stage-select-requested{}·wave-start-requested{}·tower:selected{tower}·tower:deselected{} — 전부 §6 문자 정합 |
| §6.8 | 픽킹 AC-46 | PASS | placement input:click/move{x,z,col,row,button,pointerType} 구독. 마우스 1클릭 확정 / 터치·펜 1탭 프리뷰→동일타일 2탭 확정(:280~288). isBuildable만 소비(자체 판정 0) |
| §9 | DOM ID 계약 | PASS | shop #shop·.shop-item[data-tower] / panel #tower-panel·#btn-upgrade·#btn-sell / hud #hud-gold/lives/wave/score/countdown·#btn-wave-start/speed/mute/to-stages / placement #stage·#btn-cancel-placement / screens #screen-title/victory/defeat·btn-start/restart-*/stages-*/next-victory / stageselect .stage-card[data-stage]·.locked·.cleared·.stage-best |
| §2 | 읽기 API 정당 | PASS | ui→economy(getGold/getLives)·combat(towers 컬렉션)·progress(getUnlockedCount/getBestScore/isUnlocked)·camera(getCamera)·grid(isBuildable). 전부 §2 허용 읽기. 뷰→로직 역방향 쓰기 0 |
| §8.4 | anime 격리 | PASS | vendor/anime import = ui/anim.js + fx/tween.js만. anim.js는 ui 밖 소비 0(내부 헬퍼). 로직층 anime 0 |
| §6.10 | 결과 캐스케이드 순서 | PASS | screens가 score:finalized{stageIndex,outcome,kill,wave,life,gold,total}·stage:record-updated 캐시 후 game:won/over에서 렌더(순서 불변식 준수). **score.js:132 발행 필드 = screens 소비 필드 정합**(kill/wave/life/gold/total). AC-25 4요소 분해 |
| §5.4 | ghost 그룹 소유 | PASS | placement가 ghost 그룹만 접근(고스트+사거리 링). 자기 그룹 밖 0 |

**관찰 O5(정보, 비결함):** ui/anim.js는 아키텍처 §2 모듈맵에 미기재된 신규 ui 내부 헬퍼(DOM 트윈 anime 파사드 — shakeX/slideIn/countUp 등). §2 "동일 소유자 디렉토리 내부 호출 허용"·§8.4 "ui/* anime 허용"에 정합 → 계약 위반 아님. ui 밖 소비 0 확인.

**✅ Wave B 전 모듈 검증 완료: #7·#8·#9 전부 PASS.** 전 12 코드 모듈(Wave A 5 + Wave B 3 + 에셋) 검증 종결.

### Phase 3 통합(#10) 검증 예약 체크리스트 (최종 게이트 #11에서 확인)
1. **43종 emit↔on 완전 매트릭스** — 전 발행자·구독자 실재하니 이제 완전 대조 가능(짝 없는 이벤트 0 확인)
2. **main 부트 배선(PHASE3 지점 B)**: initEconomy/Combat/Waves/Score/Progress + initEntityView/MapView/Placement/Hud/Shop/Panel/Screens/StageSelect + initParticles/Floaters/Tween + initSound — safeInit 격리 호출, runtime 게터 등록
3. **tween 벽시계 배선**: main.setState 'playing' 이탈→tween.pauseAll(), 진입→resumeAll() (fx-dev·team-lead 지적 — 현 setState 미배선)
4. **update/sync 등록**: updateParticles/updateFloaters→runtime.updates(고정스텝), syncParticles/syncFloaters/syncEntityView/syncMapView→runtime.syncs(render)
5. **window.GAME 반영**: economy.getGold 등 runtime 등록 후 gold/lives/score 0 아닌 실값
6. **실브라우저 스모크(AC-40)**: 로드→승/패 콘솔 에러 0(경고 제외), drawCalls≤300(AC-42)
7. **소유권 겹침(engine↔entity)**: economy/score/progress 이중 등록·덮어쓰기 0

## [회차 12] 완전 emit↔on 매트릭스 (43종 계약 전수 대조) — #11 게이트 선행 (2026-07-19)

전 12모듈 존재 → 43종 이벤트 발행↔구독 완전 대조 가능(전 src 정규식 스캔, audio sub() 래퍼 포함, events.js 버스 구현 문자열 제외).

**결과: 43종 고유 이벤트 전부 발행+구독 짝맞음. 발행만(구독자 0) 0건, 구독만(발행자 0) 0건.**

- 계약 §6 총 43종과 정확히 일치(신규 0·누락 0).
- 짝 없는 이벤트 0 → 오케스트레이션 배선 무결(발행 후 아무도 안 듣거나, 구독하는데 아무도 안 쏘는 이벤트 없음).
- **주의(방법론):** 초판 스캔은 `on('리터럴')`만 봐서 audio가 `sub()` 래퍼로 구독하는 ui:error·ui:mute-changed를 발행만으로 오탐 → sub() 포함 재스캔으로 해소(audio sound.js:238/252 확인). events.js `console.error` 내 `on('${name}')` 문자열도 구독만 오탐 → 버스 구현 파일 제외로 해소.

**#11 체크리스트 진행:** 1번(43종 매트릭스) ✅ **선행 완료.** 잔여 2~7번은 #10 통합 완료 후 확인(main 배선·tween pauseAll·update/sync 등록·window.GAME 실값·실브라우저 스모크·소유권 겹침).

## [회차 13] 타워 12키 재export 재검증 (조준 피벗 리그 _turret) — asset-modeler + entityview 교차 (2026-07-19)

asset-modeler가 AC-35 조준 대응으로 타워 12키를 _turret 피벗 리그로 재export → 기존 회차6/9 타워 A-3 무효화, 재검증. **전 12키 PASS.**

| # | 경계면 | 결과 | 확인 방법 |
|---|---|---|---|
| A-3 | 클립 잔존 | PASS | 재export 후에도 12키 decl[idle,attack]==actual[idle,attack], meshes 2~3 |
| §6확장 | _turret 노드 존재 | PASS | 12키 전부 `{key}_turret` 노드 보유(GLB nodes 파싱) |
| §6확장 | entityview 조준 정합 | PASS | entityview:37 TURRET_NODE_NAMES=['turret','head','top','barrel'], :503 findTurret가 `.includes('turret')` — `{key}_turret` 소문자 매칭 ✓. 다른 노드(_base/_anim/root) 미매칭이라 유일 매칭 |
| AC-35 | 조준=지오 회전 합성 | PASS | **계층: root > _turret > _anim[MESH 포탑]**. 포탑 메시가 _turret **하위**라 entityview가 _turret 회전 시 포탑이 실제 조준 회전. clip[idle/attack]은 _anim(하위) 애니 → 조준 회전 위에 발사 모션 합성(충돌 없음). _base는 정적 몸통 |

**구조 판정:** 재export는 AC-35 조준 리그를 정확히 구현. _turret(조준 피벗, 메시 없음) 하위에 _anim(포탑 메시+발사 클립) 중첩 → 조준(entityview faceHorizontal)과 발사 모션(GLB 클립)이 계층으로 합성. 전 12키 하위메시 확인. **entity-dev 코드 무변으로 정합**(findTurret가 이미 'turret' 매칭).

## [보조검증] audio reason 분기 추가 (audio-dev 갱신) + ui:stage-selected 이중 발행원

- **audio sound.js reason 분기**: ui:error·build:rejected를 reason별 톤 분기(p.reason 읽기 추가). reason은 계약 실재 필드(§6.7 ui:error{reason:gold/placement/max-level}, §6.5 build:rejected{reason:gold/tile/occupied}). 구독 23종·발행 0 불변, 경계 무변. node --check OK. **audio 페이로드 읽기 목록 갱신: towerType·delta·isNewBest·muted·reason.** #9 PASS 유지.
- **ui:stage-selected 이중 발행원**(team-lead 질의): screens(다음스테이지 버튼)·stageselect(카드 클릭) 둘 다 emit `{stageIndex}`. **중복 처리 아님** — 상호배타 UI 진입점(승리 화면 vs 스테이지 선택 화면), main이 1회 구독→enterStage. 페이로드 양쪽 정합 확인. 결함 아님.

## [회차 14] #11 최종 QA 게이트 — Phase 3 통합 검증 (2026-07-19)

engine-dev #10 통합 완료 → 최종 게이트 수행. main.js 전 모듈 조립 재검증.

| # | #11 체크리스트 | 결과 | 확인 방법 |
|---|---|---|---|
| A1 | 문법 전수(node --check) | PASS | 40+ src 파일 전수 출력 0 |
| A1 | 로직·뷰 분리(AC-44) | PASS | `grep three src/entities,systems,map,data` 빈 출력 |
| A1 | sim 회귀(AC-44) | PASS | node scripts/sim.mjs exit 0(48) |
| A1 | 배포 게이트(AC-45) | PASS | 선행 `/` import 0건, `.nojekyll` 존재 |
| 1 | 43종 emit↔on 매트릭스 | PASS | 회차12 — 43종 전부 짝맞음(발행만 0·구독만 0) |
| 2 | main 부트 배선 | PASS | main.js:141~173 전 모듈 init(renderer/camera/lights/input/asset/mapview/entityview/tween/particles/floaters/economy/score/progress/combat/waves/hud/shop/panel/screens/stageselect/placement/sound). fx/ui/audio는 safe() 격리 |
| 2 | runtime 게터 등록 | PASS | main.js:78~87 towers/enemies/projectiles/zones(combat 라이브배열)·getGold/getLives/getScore/getWave/getProgress 실연결 |
| 3 | **tween 벽시계 배선** | PASS | main.js:97~98 setState가 'playing' 이탈→pauseAll()·진입→resumeAll()(safe 격리). **fx-dev 지적 사항 해결 확인** |
| 4 | update/sync 등록 | PASS | :176 runtime.updates=[updateWaves,updateCombat,updateParticles,updateFloaters](고정스텝 순서) / :177 syncs=[syncEntityView,syncMapView,syncParticles,syncFloaters](render). paused 시 dtScaled=0 |
| 5 | window.GAME 실값 | PASS | :271~294 전 게터 runtime 경유 실값. renderInfo(AC-42)·pause/resume/togglePause·data{9키} |
| 6 | 실브라우저 콘솔 0(AC-40)·drawCalls≤300(AC-42) | **미직접검증(도구)** | QA 브라우저 도구 미연결 확정(`list_connected_browsers`=[], 연결 브라우저 0). 직접 스모크 불가. **engine-dev 헤드리스 CDP 인용**: JS예외 0·콘솔에러 0·404 0, **drawCalls 타이틀 36/전투 70(둘 다 ≤300 → AC-42 충족)**, 전 플로우(title→stage→build→wave→pause⇄play→victory→defeat). **playtester #12가 실브라우저 독립 확인**(부하 시나리오 drawCalls·60fps·플레이 체감) |
| 7 | 소유권 겹침 | PASS | economy/score/progress init 단일 호출(:162), three 0(로직 순수). 이중 등록 0 |
| §6.10 | 진입 순서 | PASS | enterStage(:130~132) stage:started→game:started→setState('playing'). systems init(:162)이 wireOrchestration(:180)보다 먼저 → main 승패 핸들러가 최종 원장값(getLives/getGold) 읽음 |

**#11 판정: 정적·경계면·통합 배선 게이트 전 항목 PASS. P0/P1/P2 0건.** 유일 미직접검증 = 실브라우저 콘솔 스모크(QA 브라우저 도구 미연결) — engine-dev CDP 스모크가 AC-40 충족 근거 제공, playtester #12가 실플레이로 최종 확인. 정적 게이트 통과로 #12 플레이테스트 착수 조건 충족.

### 최종 검증 요약 (회차 0~14)
- **전 13 코드 모듈 + 에셋 27키 + main 통합 검증 완료, 전부 PASS.** P0/P1 0건.
- 계약 결함 6건(D1·R1·O1·O3·O4·§6.3) 전부 architect 판정으로 종결.
- 43종 이벤트 100% 짝맞음, ÷64 환산 정확, AC-21 동결, 로직·뷰 분리 무결, sim 회귀 무변이, GLB 클립·조준 리그 정합.
- 잔여: **AC-40 실브라우저 콘솔·성능(drawCalls≤300 AC-42)·플레이 체감 = playtester #12 실측** (QA 정적 게이트 밖).

## [회차 15] 서버 실검증 (engine-dev 2D-루트 경고 대응) + main 디버그 헬퍼 (2026-07-19)

engine-dev가 ":8000이 2D 원본(../tower-defense) 서빙 중, :8010 사용" 경고 → **관계자 주장을 relay하지 않고 직접 curl 검증.**

**결과: 현재 :8000·:8010 둘 다 올바른 3D 빌드 서빙.** (team-lead 확정: 경고 시점 :8000은 실제 2D 원본 루트 pid 73792였고 team-lead가 종료 후 3D 루트 재기동 — 내 curl 결과와 일치. 현재 :8000=3D 정본, :8010=백업. 혼선 종결.)
- :8000이 3D 전용 리소스를 200으로 서빙: src/main.js·assets/manifest.js·assets/models/towers/tower_arrow_lv1.glb·src/view/entityview.js(전부 2D 원본엔 없는 파일). title "크리스탈 가드 3D" = 로컬 index.html 동일.
- **판정: :8000은 현재 3D 루트.** playtester는 :8000·:8010 어느 쪽이든 올바른 3D 테스트(안전히 :8010 권장). relay 대신 실검증으로 혼선 예방.

**main.js 디버그 헬퍼 가산(engine-dev)**: window.GAME.worldToScreen(x,z)·cellToScreen(col,row) 추가(playtester 픽킹 지원). §10.2 디버그 훅 확장뿐 — 계약 이벤트·공개 API 무변. engine-dev 재게이트(node --check OK) 인용. #11 무영향.

