---
name: td3d-orchestrator
description: "3D 타워 디펜스 제작 에이전트 팀(12명)을 조율하는 오케스트레이터. '3D 게임 만들어/리뉴얼해/빌드해', '타워 디펜스 3D 전환' 같은 초기 제작 요청은 물론, 후속 작업 — 게임 수정, 버그 수정, 밸런스/난이도 조정, 3D 모델/에셋 재생성·추가·퀄리티 향상, 스킨/텍스처/재질 개선('밋밋해', '디테일 추가', '한 키만 먼저 적용해보고 전체 적용'), 블렌더 모델링, 애니메이션(클립/모션/변신 연출) 추가·개선, 카메라/조명/그림자 조정, 지형·맵 고도화, 이펙트/사운드 보완, UI 개선, 성능 최적화, 모바일 대응, GitHub Pages 배포, 웨이브/맵/스테이지 추가, 점수 시스템, 다시 실행, 재실행, 업데이트, 보완, 이전 결과 개선, 플레이테스트만 다시, QA만 다시 — 요청 시에도 반드시 이 스킬을 사용할 것. 단순 코드 질문은 직접 응답 가능."
---

# TD3D Orchestrator — 3D 타워 디펜스 제작 총괄

12개 전문 에이전트를 조율해 원본 2D 게임(`../tower-defense`)을 Three.js + Blender MCP 기반 3D 게임으로 리뉴얼·개선하는 통합 워크플로우.

## 실행 모드: 하이브리드

| Phase | 모드 | 이유 |
|---|---|---|
| 1 설계 | 서브 (생성-검증 순차) | GDD→아키텍처는 강한 순차 의존, 팀 오버헤드 불필요 |
| 2 병렬 제작 | 팀 (팬아웃 + 점진 QA) | 개발자 간 인터페이스 질의·완료 통지·결함 리포트가 실시간 필요 |
| 3 통합 검증 | 팀 유지 (소수) | 통합자↔QA↔담당자 피드백 루프 |
| 4 플레이테스트 | 서브 (독립 검증) | 선입견 없는 단독 플레이가 목적 |
| 5 승인·보고 | 서브 | 디렉터 단독 판정 |

**공통 규칙: 모든 Agent 호출에 `model: "opus"`를 명시한다** (원본 하네스에서 fable Agent 호출 API 400으로 확립된 정책 — CLAUDE.md 모델 정책 참조).

**Blender 선결 조건:** Phase 2 투입 전 오케스트레이터가 `mcp__blender__get_scene_info`로 연결을 확인한다. 실패 시 `td3d-blender-pipeline` §0 기동 절차를 직접 수행하고, 그래도 실패면 asset-modeler만 보류하고 나머지를 진행한다 (GLB 폴백 프리미티브로 게임은 완성된다).

## 에이전트 구성

| 에이전트 | 역할 | 사용 스킬 | 주 산출물 |
|---|---|---|---|
| game-director | 기획·승인 | — | `_workspace/01_director_gdd.md` |
| system-architect | 계약·뼈대·이식 지도 | td3d-code-standards | `_workspace/02_architect_architecture.md`, `assets/manifest.js`, `index.html`, 뼈대 |
| asset-modeler | 3D 모델·스킨 (Blender MCP) | td3d-blender-pipeline(형태) / td3d-texture-skin(표면) | `assets/models/**`, `assets/icons/**`, `_workspace/03_modeler_asset-report.md` |
| engine-dev | 코어·씬·통합 | td3d-code-standards | `src/core/*`, `src/scene/*`, `src/main.js`, `vendor/*` |
| map-designer | 맵 로직·지형 뷰 | td3d-code-standards | `src/map/*`, `src/view/mapview.js`, `src/data/levels.js` |
| entity-dev | 전투 로직·엔티티 뷰 | td3d-code-standards | `src/entities/*`, `src/systems/*`, `src/view/entityview.js` |
| ui-dev | HUD·픽킹 UI | td3d-code-standards | `src/ui/*`, `css/*` |
| fx-dev | 이펙트·트윈 파사드 | td3d-code-standards | `src/fx/*` |
| audio-dev | 사운드 합성 (이식) | td3d-code-standards | `src/audio/*` |
| wave-balancer | 밸런스 (이식+보정) | td3d-balance-design | `src/data/*`, `scripts/sim.mjs`, `_workspace/04_balancer_report.md` |
| qa-engineer | 경계면 QA | td3d-playtest-qa | `_workspace/05_qa_report.md` |
| playtester | 실플레이 | td3d-playtest-qa | `_workspace/06_playtest_report.md` |

## 워크플로우

### Phase 0: 컨텍스트 확인 (후속 작업 지원)

1. `_workspace/` 존재 여부 확인:
   - **미존재** → 초기 실행. Phase 1로
   - **존재 + 부분 수정 요청** → **부분 재실행**: 아래 라우팅 표로 해당 에이전트만 재호출. 프롬프트에 관련 이전 산출물 경로와 사용자 피드백 포함
   - **존재 + 전면 새 게임 요청** → 기존 `_workspace/`를 `_workspace_{YYYYMMDD_HHMMSS}/`로 이동 후 Phase 1로
2. **부분 재실행 라우팅:**

| 요청 유형 | 재호출 (model: "opus") | 후속 검증 |
|---|---|---|
| 밸런스/난이도 | wave-balancer | playtester 재테스트 |
| 3D 모델 재생성/추가 (형태) | asset-modeler (키 변경 시 system-architect 먼저) | qa GLB 키·클립 검증 + playtester 육안 |
| **스킨/텍스처/재질 퀄리티** (밋밋함, 디테일 부족) | asset-modeler — `td3d-texture-skin` **파일럿 게이트 필수** (아래 §스킨 롤아웃) | qa A-5(스킨 게이트) + playtester 게임거리 육안 |
| 버그 수정 | qa-engineer로 원인 경계면 진단 → 담당 개발자 | playtester 해당 시나리오 재현 |
| 애니메이션(클립·모션) | asset-modeler(GLB 클립) ‖ entity-dev(anim 상태) ‖ fx-dev(트윈 연출) — 계약 변경 시 architect 먼저 | qa A-3 클립 실검증 + playtester |
| 카메라/조명/그림자 | engine-dev | playtester (가독성 체감) |
| 지형/맵 고도화 | map-designer (+asset-modeler 타일·장식 GLB) | qa 키 정합 + playtester (건설 판정 명확성) |
| UI/UX 개선 | ui-dev | playtester |
| 이펙트/사운드 | fx-dev / audio-dev | playtester |
| 성능 최적화 | engine-dev(계측·렌더) + fx-dev(파티클 상한) + asset-modeler(폴리 감축) | playtester 성능 체크(B-2-8) |
| 웨이브/스테이지 추가 | system-architect(계약) → map-designer ‖ wave-balancer → ui-dev | qa + playtester |
| 모바일 대응 | engine-dev(입력·DPR) + ui-dev(터치 UX) | playtester (모바일 뷰포트) |
| GitHub Pages 배포 | qa-engineer(상대 경로·대소문자·import map 감사) → 오케스트레이터(.nojekyll, gh로 활성화, 사용자 승인 후) | 배포 URL 로드 확인 |
| 기획 변경 | game-director → 영향 에이전트 연쇄 | 전체 Phase 3~5 |

**스킨 롤아웃 (텍스처 퀄리티 요청 전용 절차):** 에셋 27키에 스킨을 바로 굽지 않는다. 룩 결정은 취향 판정이 섞여 있어, 전량 적용 후 방향이 틀리면 전량 재작업이다.

1. **G1 파일럿** — asset-modeler 단독 호출. 대표 키 1개 × 시안 3종(A 베이크 디테일 / B 핸드페인티드 / C 머티리얼 강화) 제작, 근접 렌더 + **게임거리 렌더**를 `_workspace/shots/`에 남긴다
2. **G2 선택** — 오케스트레이터가 렌더 이미지를 직접 열어 확인하고 **사용자에게 비교 제시 → 채택 시안·강도 결정**. 결정은 `td3d-texture-skin` §9 채택 기록에 반영 (다음 세션 재현성)
3. **G3 시리즈** — 채택 시안으로 같은 카테고리 전체 배치 적용 → 일관성 비교 렌더 → qa A-5 게이트
4. **G4 롤아웃** — 나머지 카테고리 + 아이콘 재렌더 → playtester 게임 내 육안 검증

원본 GLB는 G2 승인 전까지 덮어쓰지 않는다(`_workspace/skin_pilot/`에 파일럿 산출). 승인 후 최초 1회 `assets/models_pre_skin/` 백업.

**복합 업그레이드 (3개 유형 이상 동시):** 라우팅 나열이 아니라 미니 설계를 거친다 — game-director GDD 개정 → system-architect 계약 개정 → 영향 에이전트만 Wave 병렬 투입 → Phase 3~5 정상 수행. 계약을 먼저 고치지 않고 병렬 투입하면 경계면이 어긋난다.

**계약이 배정한 담당은 빠짐없이 태스크로 등록한다.** 계약(개정) 문서의 "영향 에이전트" 표와 활성 태스크 목록을 대조해 배정∖태스크 차집합이 0인지 Wave 투입 전 확인한다 (원본 v3.1 D30-1 재발 방지).

3. 부분 재실행 완료 후에도 Phase 5의 보고는 수행한다.

### Phase 1: 설계 (생성-검증)

**실행 모드:** 서브 에이전트 순차

1. `_workspace/` 생성, 사용자 요구를 `_workspace/00_input.md`에 저장 (원본 경로 `../tower-defense`와 "원본 게임 규칙·밸런스 계승 + 3D 리뉴얼" 전제 명기)
2. `Agent(subagent_type: "game-director", model: "opus")` — 원본 GDD(`../tower-defense/_workspace/01_director_gdd.md`)와 README를 입력으로 3D 리뉴얼 GDD 작성 (계승할 것 / 3D로 달라질 것 / 승인 기준)
3. `Agent(subagent_type: "system-architect", model: "opus")` — GDD + 원본 코드베이스 분석으로 계약 문서 + `index.html`(import map) + `src/` 뼈대 + `assets/manifest.js`(GLB 키·클립 목록) + **이식 지도**(원본 파일별 그대로/적응/재작성 분류) 생성
4. game-director에게 SendMessage로 아키텍처가 GDD 의도를 훼손하지 않는지 확인 (반려 시 3번 재실행 — 최대 2회)

### Phase 2: 병렬 제작

**실행 모드:** 에이전트 팀 (named agents + SendMessage + TaskCreate)

1. TaskCreate로 작업 등록 (의존성 명시). 계약 문서의 담당 배정과 1:1 대조.
2. **Wave A (코어·에셋·데이터)** — 한 메시지 동시 스폰, 전원 `run_in_background: true`, `model: "opus"`, `name`은 에이전트명과 동일:
   - asset-modeler(Blender 직렬 배치 — 유일한 Blender 사용자), engine-dev(벤더링+코어 최우선), map-designer, entity-dev(이식), wave-balancer(이식 등가성 검증까지)
   - qa-engineer도 함께 스폰 — 완료 보고마다 해당 모듈 경계면 즉시 검증 (incremental QA)
3. **Wave B (피처)** — engine-dev의 "코어 사용 가능"(events/loop/assets/scene) 통지 후 스폰: ui-dev, fx-dev, audio-dev
4. **팀 통신 규칙:**
   - 인터페이스 질의·변경은 system-architect에게 (SendMessage로 기존 컨텍스트 이어감)
   - 완료 보고는 오케스트레이터와 qa-engineer에게 (완료 통지 = 게이트 재실행 결과 인용 — td3d-code-standards 완료 기준 5)
   - qa 결함 리포트는 담당자 직접 발신, P0/P1은 오케스트레이터 동시 보고
   - 소유권 규칙 준수 — 남의 파일 직접 수정 금지. **Blender는 asset-modeler 전유**
5. 오케스트레이터는 TaskList로 모니터링, 막힌 에이전트에 SendMessage 개입

> 동시 활성 에이전트는 Wave당 5~6명 유지. 12명 전원 동시 스폰 금지 — 조율 오버헤드가 품질을 깎는다.

**재실행(후속 라운드) 시 에이전트 재사용 원칙:** 같은 세션 2회차부터는 신규 스폰보다 **기존 에이전트의 SendMessage 재개를 우선**한다. 같은 name 재스폰은 -N 접미사 인스턴스 공존 → 태스크 중복 실행·메시지 오라우팅을 만든다 (원본 v2 실증). 부득이 재스폰하면 라우팅 표 공지 + 태스크 owner 일치 + 중복 인스턴스는 감사자 역할 전환.

### Phase 3: 통합 검증

**실행 모드:** 팀 유지 (engine-dev + qa-engineer)

1. engine-dev(SendMessage 재개)가 `src/main.js`에 전 모듈 연결, 상태 머신 완성
2. 로컬 서버 기동: `python3 -m http.server 8000` (Bash `run_in_background: true`, 프로젝트 루트)
3. qa-engineer 최종 게이트: 문법 전수 + 로직·뷰 분리 grep + sim exit 0 + 경계면 전 항목 + GLB 클립 실검증(A-3) + 브라우저 로드 콘솔 에러 0건
4. P0/P1 잔존 시 담당자 수정 → 해당 경계면 재검증 루프 (최대 3회)

### Phase 4: 플레이테스트 루프

**실행 모드:** 서브 에이전트

1. `Agent(subagent_type: "playtester", model: "opus")` — URL·GDD 승인 기준 전달
2. 버그는 라우팅 표로 담당자 수정 지시(SendMessage 재개), 난이도 체감은 wave-balancer에게
3. 수정 후 playtester 재호출("수정 확인 재테스트" 모드) — **루프 최대 2회**. 잔존 P2/P3는 알려진 이슈로 기록

### Phase 5: 승인·보고

1. game-director(SendMessage 재개)에게 최종 승인 요청 — GDD 승인 기준 체크리스트 판정
2. 반려 항목은 Phase 0 라우팅으로 1회 수정 후 재판정. 재반려 시 미달 항목 명시하고 사용자 판단으로
3. 사용자 보고: 실행 방법(`python3 -m http.server 8000` → `http://localhost:8000`), 승인 기준 판정, 알려진 이슈, `_workspace/` 산출물 목록
4. `_workspace/` 보존 (감사 추적·부분 재실행 입력)
5. 피드백 기회 제공: "결과나 팀 구성에서 개선할 점이 있나요?" (하네스 진화 — 강요하지 않음)

## 데이터 전달 프로토콜

- **파일 기반 (주)**: 산출물은 표의 경로에. 중간 산출물은 `_workspace/{NN}_{agent}_{artifact}.md`
- **태스크 기반**: Phase 2 작업 등록·의존성·진행 추적 (TaskCreate/TaskList)
- **메시지 기반**: 인터페이스 질의, 완료 통지, 결함 리포트, 기존 에이전트 재개 (SendMessage)
- 소스 코드는 소유권 규칙(td3d-code-standards)에 따라 담당자만 수정. 원본 `../tower-defense`는 전원 읽기 전용

## 에러 핸들링

| 상황 | 전략 |
|---|---|
| 에이전트 1명 실패/무응답 | 1회 재스폰(이전 산출물 경로 전달). 재실패 시 해당 산출물 없이 진행, 보고서에 누락 명시 |
| Blender 연결 불가 | td3d-blender-pipeline §0 기동 시도 → 실패 시 asset-modeler만 보류, 폴백 프리미티브로 완성 후 "Blender 실행 후 '모델 다시 생성해줘'" 안내 |
| Blender 코드 실행 반복 실패 | 해당 에셋 강등(§5), 3연속 실패면 Blender 재기동 1회 |
| 과반 실패 | 사용자에게 상황 보고 후 진행 여부 확인 |
| 인터페이스 분쟁 | system-architect 판정이 최종. 계약 개정 → 영향 에이전트 통지 |
| QA 3회 루프에도 P0 잔존 | 루프 중단, 현 상태·원인 분석과 함께 사용자 보고 |
| 서버 포트 충돌 | 8001로 변경, playtester에게 변경 URL 전달 |
| 상충 산출물 | 삭제하지 않고 출처 병기, 계약 문서 기준 판정 |

## 테스트 시나리오

### 정상 흐름
1. "3D로 리뉴얼해줘" → Phase 0: `_workspace/` 없음 → 초기 실행
2. Phase 1: 3D GDD + 계약 문서(이식 지도 포함) + 뼈대 생성, 디렉터 확인 통과
3. Phase 2: Blender 연결 확인 → Wave A 6명(QA 포함) → 코어 완료 통지 → Wave B 3명, incremental QA 병행
4. Phase 3: 통합 + 문법/분리/sim/경계면/클립/콘솔 게이트 통과
5. Phase 4: playtester 정상+파괴 플레이, P1 수정 → 재테스트 통과
6. Phase 5: 디렉터 승인 → 사용자 보고. 예상 결과: `http://localhost:8000`에서 플레이 가능한 3D 게임
7. 이후 "타워가 밋밋해" → Phase 0 라우팅: asset-modeler → qa 클립 검증 → playtester 육안

### 에러 흐름
1. Phase 2 진입 시 Blender 연결 실패, 기동 절차도 실패 (예: Blender 미설치)
2. 오케스트레이터: asset-modeler 보류, 나머지 Wave A 진행 (프리미티브 폴백 렌더링으로 게임 완성)
3. Phase 5 보고에 "3D 모델 미생성 — Blender 설치·실행 후 '모델 생성해줘'로 재개" 명시
4. 사용자 조치 후 재요청 → Phase 0 라우팅: asset-modeler 단독 → qa GLB 검증 → 완료
