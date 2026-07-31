---
name: td3d-playtest-qa
description: "3D 타워 디펜스 게임의 품질 검증 방법론 — 경계면 교차 검증(이벤트 발행↔구독, 데이터 스키마↔소비자, GLB 키↔매니페스트, 로직·뷰 분리 게이트), 문법·sim 게이트, Chrome 브라우저 실플레이 테스트 절차. QA, 검증, 통합 확인, 플레이테스트, 버그 재현, '게임 되는지 확인' 요청 시 반드시 사용."
---

# TD3D Playtest & QA — 검증 방법론

QA의 핵심은 "파일이 존재하는가"가 아니라 **경계면 양쪽을 동시에 열어 비교하는 것**이다. 모듈 단위 완벽함은 조립 결함을 보장하지 않는다.

## Part A. 경계면 교차 검증 (qa-engineer)

### A-1. 상시 게이트 (모듈 완료 보고마다)

```bash
cd /Users/robin/Downloads/tower-defense-3d
# 문법
for f in $(find src -name "*.js"); do node --check "$f" 2>&1 | grep -v "^$"; done
# 로직·뷰 분리 (빈 출력이어야 통과)
grep -rln "from 'three'\|from \"three\"\|vendor/anime" src/entities src/systems src/map src/data 2>/dev/null
# 헤드리스 밸런스 (entities/systems/map/data 변경 시 필수)
node scripts/sim.mjs; echo "sim exit: $?"
```

### A-2. 경계면 체크리스트

각 항목은 **양쪽 파일을 모두 열어** 문자 단위로 대조한다. 한쪽만 읽고 통과 처리 금지.

| # | 경계면 | 생산 측 | 소비 측 | 검증 방법 |
|---|---|---|---|---|
| 1 | 이벤트 이름 | `emit('...')` 전체 grep | `on('...')` 전체 grep | 양쪽 집합 diff — 짝 없는 이벤트 목록화 |
| 2 | 이벤트 페이로드 | emit의 객체 리터럴 필드 | 핸들러 접근 필드 | 구독이 읽는 필드가 발행에 전부 있는가 (3D: 좌표는 `{x,z}` 규약) |
| 3 | 데이터 스키마 | `src/data/*.js` 필드명 | entities/systems/ui/view 접근 코드 | 이름·단위 불일치 (px 잔재 — 사거리·속도가 1/64 환산됐는가) |
| 4 | GLB 에셋 키 | `assets/manifest.js` 키·경로·클립 목록 | view의 `getModel('key')`·클립 재생명 | 키 존재 + `ls`로 실파일 + 클립명은 A-3으로 실검증 |
| 5 | 공개 API | `map/grid.js`·`map/path.js` export | entities/view/ui 호출부 | 인자 순서·단위(거리 vs 진행률) 일치 |
| 6 | 로직↔뷰 | entities의 `pos/dir/anim` 필드 | view의 sync 코드 | 뷰가 읽는 로직 필드가 실재하는가, 뷰→로직 역방향 쓰기가 없는가 |
| 7 | 상태 머신 | `main.js` 상태 전이 | ui 화면 전환 조건 | 도달 불가/탈출 불가 상태 |

grep 예시:

```bash
grep -rn "emit(" src --include="*.js" | grep -o "emit('[^']*'" | sort -u
grep -rn "\.on(" src --include="*.js" | grep -o "on('[^']*'" | sort -u
grep -rn "getModel('" src --include="*.js" | grep -o "getModel('[^']*'" | sort -u
```

### A-3. GLB 클립 실검증

매니페스트의 클립 목록은 선언일 뿐이다 — 실제 GLB 안에 그 이름의 클립이 있는지 Node로 확인한다:

```bash
node -e "
const fs=require('fs');
for (const f of process.argv.slice(1)) {
  const b=fs.readFileSync(f); const len=b.readUInt32LE(12);
  const json=JSON.parse(b.slice(20,20+len).toString());
  console.log(f, '| clips:', (json.animations||[]).map(a=>a.name).join(',')||'(none)', '| meshes:', (json.meshes||[]).length);
}" assets/models/**/*.glb
```

출력을 매니페스트 선언과 diff한다. 클립 누락은 P2(절차 트윈 강등으로 동작은 함), 메쉬 0개·파싱 실패는 P1.

### A-5. 스킨 적용 GLB 게이트 (텍스처 패스 이후에만)

스킨(`td3d-texture-skin`) 적용본은 **원본과 대조**해서 검증한다. 좋아 보이는지가 아니라 **잃은 것이 없는지**를 본다 — 스킨 패스의 실패 모드는 "안 예쁨"이 아니라 "클립·노드 이름 유실"이다.

```bash
# 원본(백업)과 스킨본을 같은 스크립트로 파싱해 diff
node -e "
const fs=require('fs');
for (const f of process.argv.slice(1)) {
  const b=fs.readFileSync(f); const len=b.readUInt32LE(12);
  const j=JSON.parse(b.slice(20,20+len).toString());
  console.log(f, '| clips:', (j.animations||[]).map(a=>a.name).sort().join(',')||'(none)',
    '| nodes:', (j.nodes||[]).map(n=>n.name).sort().join(','),
    '| images:', (j.images||[]).length, '| mats:', (j.materials||[]).length);
}" assets/models_pre_skin/towers/tower_arrow_lv1.glb assets/models/towers/tower_arrow_lv1.glb
```

| # | 항목 | 합격 기준 | 심각도 |
|---|---|---|---|
| 1 | 클립 이름 집합 | 원본과 **완전 동일** (매니페스트 clips[]와도 일치) | P1 — 애니메이션 사망 |
| 2 | 노드 이름 집합 | 원본과 동일. `*_turret`·`*_base`·`*_anim` 보존, `.001` 접미사 오염 없음 | P1 — 조준 노드 탐색 실패 |
| 3 | 텍스처 임베드 | `images ≥ 1`, GLB 외부 파일 참조 0 (시안 C는 images 0이 정상) | P1 — 로드 시 텍스처 누락 |
| 3b | **발광 보존** | `emissiveFactor`가 0이 아닌 머티리얼 수가 원본 이상 | P1 — 아틀라스 병합이 발광을 삼킨다. Lv3 광채·수정·적 눈빛이 죽는데 스크린샷 한 장으로는 잘 안 보여 놓치기 쉽다 |
| 4 | 용량 | 키당 증가분 ≤ 200KB, `assets/models/` 총합 ≤ 6MB (`du -sh`) | P2 — 로딩 지연 |
| 5 | 콘솔 | 브라우저 로드 시 텍스처/GLB 경고 0건 | P2 |

시안 C(머티리얼 강화)는 텍스처가 없으므로 3번을 "images 0 + mats 유지"로 판정한다.

### A-4. 리포트 형식

`_workspace/05_qa_report.md`에 증분 추가:

```
## [검증 회차 N] 대상: {모듈} ({날짜})
| # | 심각도 | 경계면 | 증상 | 재현/확인 방법 | 담당 |
P0 실행불가 / P1 핵심루프 파손 / P2 기능결함 / P3 사소
통과 항목도 "확인 방법(파일:줄, 명령)"과 함께 기록. 미검증 항목은 사유와 함께 "미검증" 표기.
```

같은 경계면 결함 2회 재발 → system-architect에게 계약 문서 모호성 보고 (개별 수정보다 계약 수정이 먼저다).

## Part B. 브라우저 플레이테스트 (playtester)

### B-1. 준비

1. 서버 확인: `curl -s -o /dev/null -w "%{http_code}" http://localhost:8000` → 200이 아니면 오케스트레이터에 보고 (직접 서버를 띄우지 않는다)
2. 브라우저 도구 일괄 로드 (ToolSearch 1회):
   `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__read_console_messages,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__gif_creator`
3. `tabs_context_mcp` 호출 후 **반드시 새 탭 생성** → `http://localhost:8000` 이동
4. 3D 로드 확인: 하얀/검은 화면이면 `read_console_messages`(pattern: "WebGL|three|GLB|error")로 원인 수집 — WebGL 미지원·GLB 404·import map 오류가 3대 원인. 하얀 화면도 결과다 (P0로 리포트).

### B-2. 정상 플레이 시나리오

1. 타이틀 화면 스크린샷 → 게임 시작
2. 타워 4종을 각각 1기 이상 건설 (상점 클릭 → 타일 클릭 — 3D 픽킹 정확성 주시: 클릭한 타일과 프리뷰 타일이 일치하는가)
3. 웨이브 시작 → 첫 킬 확인 (골드 증가, 이펙트, 애니메이션 — 적이 걷는가, 타워가 발사 모션을 하는가)
4. 타워 1기 업그레이드(변신 연출·외형 변화 확인), 타워 1기 판매 (골드 정산)
5. 최소 5웨이브 진행 — HUD 수치와 `window.GAME` 상태 대조:
   `javascript_tool: console.log(JSON.stringify({g:GAME.gold,l:GAME.lives,w:GAME.wave,e:GAME.enemies.length,draw:GAME.renderInfo&&GAME.renderInfo.calls}))` → read_console_messages로 수집 (alert 금지)
6. 배속 2x 전환 후 1웨이브 진행 (애니메이션·투사체가 배속을 따라오는가)
7. 가능하면 승리/패배 화면 도달 → 스크린샷
8. **성능 체크**: 최다 적 웨이브에서 `GAME.renderInfo` 드로우콜(≤300)·체감 프레임 저하를 기록

### B-3. 파괴적 플레이 시나리오

- 길/장식 타일에 건설 시도 → 거부 피드백이 보이는가 (3D에서 불가 타일 구분이 명확한가)
- 골드 부족 구매·업그레이드 연타 → 음수 골드/NaN
- 웨이브 중 "다음 웨이브" 연타 → 중복 스폰
- 일시정지 중 건설/판매, 일시정지↔재개 연타 (트윈·믹서가 정지/재개되는가)
- 카메라 줌 한계까지 조작 후 픽킹 정확성 재확인
- 게임 오버 직전(라이프 1) → 패배 처리 정확성

### B-4. 수집·리포트

- 콘솔: `read_console_messages`(pattern: "error|Error|NaN|undefined|WebGL") 세션 전체 수집
- 주요 구간(첫 전투, 보스 웨이브, 레벨업 변신)은 gif_creator 기록 — 액션 전후 여유 프레임 포함
- `_workspace/06_playtest_report.md`: ①버그 표(재현 절차·기대·실제·캡처·심각도) ②체감 서술(난이도 곡선, 3D 가독성 — 유닛이 지형에 묻히지 않는가, 카메라 각도 불편, 연출 과부족 — 플레이어 언어로) ③콘솔 요약 ④성능 계측
- 이전 리포트가 있으면 기존 버그의 해결/미해결 재확인부터 수행한다

### B-5. 중단 규칙

같은 조작 2~3회 실패, 페이지 무응답, 도구 에러 반복 시 — 재시도를 멈추고 실패 상태를 캡처해 보고한다.
