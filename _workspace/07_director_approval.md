# 최종 승인 판정 — 크리스탈 가드 3D (Crystal Guard 3D)

- 판정: game-director (Phase 5 최종 승인 인스턴스) / 2026-07-19
- 기준 문서: `_workspace/01_director_gdd.md` §11 승인 기준 AC-01~46
- 판정 입력: `05_qa_report.md`(회차 0~15, P0/P1/P2 누적 0) · `06_playtest_report.md`(파괴 시나리오 전 PASS, P3 2건) · `03_modeler_asset-report.md`(GLB 27키, 클립 diff 0) · `04_balancer_report.md`(원본 등가 기계 증명) · `_workspace/shots/`(육안 캡처 20+) · 엔진 코드 직접 조회(그림자 셋업)
- **최종 판정: ✅ 승인 (APPROVED)**

---

## 0. 판정 요약

| 구분 | 수 | 비고 |
|---|---|---|
| **충족** | **45** | AC-01~41, AC-43~45 (계승 27 + 리뉴얼 12 + 기술 6) |
| **조건부 수용** | **1** | AC-46 (실기기 터치 미검증 — 코드·에뮬 PASS, 실기기 확인은 사용자 조치) |
| **미달** | **0** | — |

**미달 항목 없음. 조건부 수용 1건은 team-lead 사전 승인 범위(실기기 터치 미검증) 내.** 알려진 P3 2건은 결과 화면 표면의 표시(cosmetic) 결함으로 어떤 AC도 파손하지 않으며, 배포 차단 사유가 아니다(§3). 최종 승인한다.

계승(AC-01~27)은 QA 기계 대조 + 밸런서 원본 등가 증명 + 실플레이 캡처로 삼중 확인됐고, 리뉴얼(AC-28~39)은 육안 캡처로 3D 표현이 실제로 살아있음을 확인했다. "이미 재미있는 게임을 3D에서 더 재미있게"라는 리뉴얼 임무의 검증 기준을 충족한다.

---

## 1. AC-01~46 항목별 판정표

### A. 게임 흐름 (계승) — AC-01~05

| AC | 판정 | 근거 |
|---|---|---|
| AC-01 | 충족 | 타이틀(01_title "크리스탈 가드 / CRYSTAL GUARD" + 게임 시작 버튼) → 스테이지 선택(02_stage_select). QA회차1 screen-title/stage-select DOM 계약 PASS |
| AC-02 | 충족 | 웨이브 시작→입구 스폰→경로 이동→도착점. QA회차4 waves emit started/spawned, 14_combat 고블린 행렬이 흙길 위 이동. 27_zone 와스프 경로 이동 |
| AC-03 | 충족 | 승리 화면 실캡처(35_end_victory "승리! 수정을 지켜냈습니다", 처치 140마리·남은 라이프 1 — 생존=승리). QA main wave:cleared idx≥total→game:won |
| AC-04 | 충족 | 패배 화면 + 도달 웨이브 표시(35_end_defeat "패배", 도달 웨이브 4/10 · 처치 11마리; 16_defeat). QA lives≤0→game:over |
| AC-05 | 충족 | 재도전으로 초기 상태 복귀(17_restarted, 골드 재초기화). Playtester §1 재도전 2회 확인. QA screens restart-* 발행 |

### B. 타워 (계승) — AC-06~12

| AC | 판정 | 근거 |
|---|---|---|
| AC-06 | 충족 | 4종 구매·배치·골드 차감(04~07 arrow/frost 건설, 28_valid_build). QA ui:build-requested + combat placed |
| AC-07 | 충족 | 골드 부족 시 버튼 비활성 + 에러음(03_stage1_board 골드120<140 아케인 비활성). Playtester §2 #4 골드소진 연타 시 음수/NaN 없음. QA ui:error{reason:gold}+audio |
| AC-08 | 충족 | 불가 타일 배치 차단 + 가부색 + 사거리 링(Playtester §2 #2 PATH 건설차단·빨간고스트·ui:error; 25_invalid_build; 19_up 사거리 링). PASS(AC-08) |
| AC-09 | 충족 | 캐논 복수 피해(37_zone +8/+8 동시), 프로스트 슬로우(walkScale AC-36), 아케인 방어무시(밸런서 magic·원본등가), 애로우 최고공속(밸런서 speed 최대). QA §10.3 게임규칙 |
| AC-10 | 충족 | Lv1→2→3 업그레이드 + Lv3 비활성 + 패널 메커니즘 텍스트(19_up_before "다음 레벨: 피…" / 19_up_after "Lv3 해금 — 공속 증가"). QA ui panel |
| AC-11 | 충족 | 판매 70% 환불(QA §10.3 floor(invested×0.7)) + 재건설 가능. combat sold 이벤트·패널 판매 버튼 검증 |
| AC-12 | 충족 | Lv3 메커니즘 4종 동작 — QA §3.1 rapid_volley/overcharge/burning_ground/frost_nova entity 검증. 37_zone 화염 지대 육안. 밸런서 mechanism 필드 원본동일 |

### C. 전투·경제 (계승) — AC-13~17

| AC | 판정 | 근거 |
|---|---|---|
| AC-13 | 충족 | 처치 골드↑·웨이브 클리어 보너스(QA combat enemy:killed{reward}·waves cleared). HUD 골드 증가 캡처 연속 |
| AC-14 | 충족 | 일반 -1·보스 -5·제거(밸런서 livesCost 원본동일, QA combat escaped). HUD 라이프 감소(36_boss 라이프6 → 35_end_defeat 라이프0) |
| AC-15 | 충족 | 웨이브 구성 순서 원본 그대로(밸런서 STAGE_WAVES 무단위 복사). 14_combat 고블린(초반)·37_zone 와스프(W5) 캡처 |
| AC-16 | 충족 | 보스 슬로우 저항(밸런서 slowResist 원본동일, QA §10.3 slow min factor, entity frost_nova boss 규칙) |
| AC-17 | 충족 | 배속 1x/2x 정상 판정(27_speed2x, 36_boss 배속2x). Playtester §2 #7 2x 90초 정상. QA 고정타임스텝 dtScaled |

### D. 스테이지·점수 (계승) — AC-18~27

| AC | 판정 | 근거 |
|---|---|---|
| AC-18 | 충족 | 5스테이지 이름·잠금·최고점수 나열(02_stage_select 5카드 + 미기록 표기) |
| AC-19 | 충족 | 초기 스테이지1만 선택, 2~5 잠김+해금조건(02_stage_select "스테이지 N 클리어 시 해금") |
| AC-20 | 충족 | N클리어→N+1 해금·localStorage 영속(35_end_victory 다음 스테이지 버튼, QA progress unlocked+storage, engine CDP 해금 기록) |
| AC-21 | 충족 | 각 스테이지 경로 상이 + 스테이지1=원본 crystal_valley byte 동일(QA회차2 문자 대조 PASS, 02_stage_select 미니맵 상이) |
| AC-22 | 충족 | 스테이지 진입 초기화·이월 없음(QA main enterStage 초기화, 밸런서 STAGE_BALANCE). 독립 한 판 |
| AC-23 | 충족 | 게임 중/결과에서 스테이지 선택 복귀(HUD·결과화면 "스테이지 선택" 버튼 전 캡처) |
| AC-24 | 충족 | HUD 누적 점수 실시간(점수 0→405→1,560→1,723 캡처 증가). 즉시 증가 |
| AC-25 | 충족 | 결과 화면 점수 분해 + 최고기록(35_end_victory 처치1111/웨이브612/라이프30/골드57 = 1810 + 최고기록). GDD "3요소" 대비 4요소(골드 포함) — 원본 이식(D8) 충실, 기준 초과 충족 |
| AC-26 | 충족 | 신기록 표시 + localStorage 저장(35_end_victory·35_end_defeat "🏆 신기록!"). QA record-updated{isNewBest} |
| AC-27 | 충족 | localStorage 없음/손상 시 초기값 크래시 없이(QA회차5 storage.js 폴백 검증, 30/31 fresh 미기록 초기 상태) |

### E. 3D 시각·카메라 (리뉴얼) — AC-28~33

| AC | 판정 | 근거 |
|---|---|---|
| AC-28 | 충족 | 고정 쿼터뷰·회전 없음·소폭 줌(QA회차5 camera.js PerspectiveCamera45·앙각~55°·ZOOM 0.85~1.15·회전/팬 없음). 전 캡처 쿼터뷰, 5스테이지 맵 전체 가시 |
| AC-29 | 충족 | 타워 4종 실루엣 구분(36_boss/14_combat: 애로우 목재 망루+석궁 / 캐논 어두운 포탑+포신 / 프로스트 청색 얼음결정 / 아케인 부유 수정). Playtester §5 아이콘 없이 구분 |
| AC-30 | 충족 | Lv1<2<3 높이·구조 증가(19_up_before/after 육안, QA회차8 census arrow1.2<1.6<2.0 등 4계열 단조). tower_*_lv1~3 12키 GLB 로드 |
| AC-31 | 충족 | 적 5종 구분·보스 최대(QA census goblin0.48<wasp0.66<orc0.76<brute0.99<golem1.55). 36_boss 보스 어두운 대형 실루엣이 주변 고블린 대비 명확히 큼 |
| AC-32 | 충족 | 로우폴리 단색 flat-shaded·팔레트 락(QA회차8 census PASS·flatShading:true, asset-report 팔레트 준수). 전 캡처 스타일 통일 |
| AC-33 | 충족 | 그림자 셋업 코드 확정(renderer.shadowMap.enabled=true·PCFSoftShadowMap, DirectionalLight.castShadow=true 2048맵·맵전체 shadow camera, GLB/폴백 castShadow=true, 바닥 receiveShadow=true, 융기 절벽만 캐스트). 접지(공중부양 없음) 전 캡처 육안 확인 |

### F. 3D 애니메이션·연출 (리뉴얼) — AC-34~39

| AC | 판정 | 근거 |
|---|---|---|
| AC-34 | 충족 | 타워 idle 루프(20a/20b_idle, QA entityview AnimationMixer idle, asset 12키 idle 클립 내장) |
| AC-35 | 충족 | attack one-shot→idle 복귀 + 포탑 타겟 회전(QA회차13 _turret 조준 리그·entityview faceHorizontal, 14_combat 포탑 지향). Playtester AC-35 육안 PASS. 연사 굼뜸 없음 |
| AC-36 | 충족 | 적 walk 루프 + 슬로우 timeScale 발 미끄러짐 없음(QA entityview walkScale, asset walk 첫=끝 일치). 14_combat/37_zone 보행 |
| AC-37 | 충족 | 투사체 4종 3D 발사높이 궤적(14_combat 화살 비행, 36_boss 투사체). QA proj 3D, asset proj 4키 |
| AC-38 | 충족 | 레벨업 진화 연출(19_up_after 노란 광기둥/광환 + 타워 높이 변화). QA fx spawnPillar 셰이크 없음·entityview 크로스페이드. 연출 중 즉시 신규 수치 |
| AC-39 | 충족 | 시그니처 이펙트 구별(37_zone 캐논 지면 반구 충격파 육안, QA fx dome/ring/column/pillar 분리). 4종 이펙트만으로 식별 |

### G. 기술 품질 — AC-40~46

| AC | 판정 | 근거 |
|---|---|---|
| AC-40 | 충족 | 콘솔 에러 0(Playtester §3 에러0·예외0·경고0 세션 전체 + 파괴 시나리오, engine-dev CDP 404 0) |
| AC-41 | 충족 | GLB/클립 폴백 크래시 없이(QA회차5 buildFallback·요청클립만 추출·부재 조용히 생략, 회차9 전 클립 내장으로 강등 불요) |
| AC-42 | 충족 | renderInfo 예산 충족(Playtester 드로우콜 피크200≤300, QA 타이틀36/전투70). 실프레임 fps는 헤드리스 미계측이나 AC 명시 판정 수단(renderInfo drawcall/tri)은 충족 — 실기기 60fps 육안은 사용자 확인 권고(§4) |
| AC-43 | 충족 | 비정상 입력 크래시/소프트락 없음(Playtester §2 파괴 시나리오 7종 전 PASS — 골드소진 연타·웨이브 10연타·일시정지 8연타·레이캐스트 미스) |
| AC-44 | 충족 | 로직·뷰 분리 three 0건 + sim exit 0(QA회차14 grep 빈출력·sim 48항목, 밸런서 원본 등가 기계 증명) |
| AC-45 | 충족 | 상대 경로 선행 / 0건 + .nojekyll 존재(QA회차1/14 배포 게이트 PASS) |
| AC-46 | **조건부 수용** | 코드·에뮬 PASS(QA ui placement 1탭 프리뷰→2탭 확정 :280-288, Playtester 픽킹 5/5, 취소 수단·반응형 캔버스·데스크톱 마우스 UX 무회귀). **실기기 터치는 미검증** — team-lead 사전 승인 범위. 사용자 실기기 확인 권고 |

---

## 2. 계승/리뉴얼 검증 종합

- **계승(AC-01~27):** 밸런서가 원본 `src/data/*` + `sim.mjs`를 ÷64 단위 환산만으로 이식, 실패 웨이브·골드 수지·킬존 밴드·점수 배점 전부 원본과 기계 일치(04_balancer_report §2 — total 2713 동일, 스테이지 1 경로 1728px=27unit 등가). D8("밸런스 재발명 금지·sim 회귀 게이트") 관철. AC-21 crystal_valley byte 동결까지 확인 — "3D 전환이 검증된 밸런스를 깨지 않았음"이 기계적으로 증명됨.
- **리뉴얼(AC-28~39):** GDD의 8대 결정(D2 진짜 3D 지오·D3 고정 쿼터뷰·D4 로우폴리 단색·D6 레벨=높이·D7 GLB 트랜스폼 클립)이 캡처로 실현 확인. 특히 D6("레벨업=실루엣이 실제로 높아짐")이 19_up 전후로, D3(고정 쿼터뷰·자유 궤도 금지)가 camera.js 파라미터로, 입체 이펙트(§3.3)가 37_zone 캐논 반구로 확인됨.
- **기술(AC-40~46):** 로직·뷰 분리(AC-44) 무결로 헤드리스 sim 회귀 게이트가 살아있고, GLB/클립 폴백(AC-41)으로 에셋 없이도 게임이 돈다는 강건성 계약 준수.

---

## 3. 알려진 이슈 (조건부 수용 — 배포 비차단)

| # | 심각도 | 증상 | 영향 AC | 처리 |
|---|---|---|---|---|
| P3-1 | P3 | 결과 화면에 "스테이지 선택" 버튼 2개 노출(버튼 행 + 하단 중복) — 승리·패배 화면 공통(35_end_victory/35_end_defeat 확인) | AC-04/05/25 표시 표면(기능 무손상 — 재도전·다음 스테이지·복귀 전부 동작) | 승인 후 정리 권고. 담당 ui-dev |
| P3-2 | P3 | 타워 선택 상태로 패배 도달 시 타워 정보 패널 잔상(오버레이 뒤로 미닫힘, 35_end_defeat 배경) | AC-04 표시 표면(패배 판정·점수 정상) | 승인 후 정리 권고. 담당 ui-dev |
| 미검증 | — | 실기기 터치 2탭 확정 흐름(AC-46) — 코드·DevTools 에뮬 PASS, 실기기 미확인 | AC-46 | 조건부 수용. 사용자 실기기 확인 |

이 3건은 어떤 AC의 통과 판정도 뒤집지 않는다(P3-1/2는 결과 화면의 중복 버튼·잔상으로 게임 기능·판정·점수는 정상, 실기기 터치는 코드 경로 검증 완료). GDD §11 "최종 승인은 전 항목 통과가 조건" 대비 전 46항목이 충족(45) 또는 조건부 수용(1)이며 미달 0이므로 승인 조건을 만족한다.

---

## 4. 승인 후 권고 (비차단 — 폴리시)

1. **P3-1 결과 화면 중복 버튼 제거** — ui-dev, 승리·패배 화면 공통. 사용자 체감 즉시 개선되는 저비용 수정.
2. **P3-2 패배 도달 시 타워 패널 강제 닫기** — ui-dev, game:over 수신 시 패널 close 배선.
3. **실기기 터치 1회 확인** — 실제 모바일/태블릿에서 상점 탭→1탭 프리뷰→2탭 확정→취소 흐름(AC-46).
4. **실브라우저 60fps 육안 확인** — 후반 웨이브 다수 유닛 + 배속 2x에서 프레임 체감(AC-42의 실프레임 측면). 드로우콜 예산 33% 여유로 위험 낮음.

이상은 배포를 막지 않는 폴리시 항목이다. GDD §11 승인 기준을 충족했으므로 현 산출물을 승인하고, 위 4건은 후속 개선으로 처리한다.

---

## 5. 최종 판정

**✅ 승인 (APPROVED)**

- 충족 45 / 조건부 수용 1(AC-46) / 미달 0
- 미달 항목 없음. P0/P1/P2 누적 0(QA 회차 0~15), 파괴 시나리오 전 PASS(Playtest §2).
- 조건부 수용 1건(AC-46 실기기 터치) 및 알려진 P3 2건은 team-lead 사전 승인 범위 내 배포 비차단 이슈.
- 리뉴얼 임무 판정: 계승은 원본 밸런스 무손실 이식으로, 리뉴얼은 살아있는 3D 입체 전장으로 달성. "이미 재미있는 게임을 3D에서 더 재미있게"의 검증 기준을 충족한다.

---

## 개정 이력

- v1.0 (2026-07-19): Phase 5 최종 승인 판정. AC-01~46 전수 판정(충족 45·조건부 수용 1·미달 0). QA 회차 0~15(P0/P1/P2 누적 0)·Playtest 파괴 시나리오 전 PASS·모델러 27키 클립 diff 0·밸런서 원본 등가 기계 증명 + 캡처 20+ 육안 + 엔진 그림자 코드 직접 조회를 근거로 **승인**. 조건부 수용: AC-46(실기기 터치 미검증). 알려진 P3 2건(결과 화면 중복 버튼·패널 잔상) 및 4대 후속 권고 명시.
