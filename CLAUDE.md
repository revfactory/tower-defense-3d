# Tower Defense 3D 프로젝트

## 하네스: Three.js + Blender MCP 3D 타워 디펜스 리뉴얼

**목표:** 12개 전문 에이전트 팀으로 원본 2D 게임(`../tower-defense`, 읽기 전용)을 Three.js 기반 3D 게임으로 리뉴얼·개선한다. 3D 에셋(GLB)은 Blender MCP로 제작한다.

**트리거:** 게임 제작·리뉴얼·수정·버그 수정·밸런스 조정·3D 모델/에셋 생성·애니메이션·카메라/조명·플레이테스트 등 이 게임 관련 작업 요청 시 `td3d-orchestrator` 스킬을 사용하라. 단순 질문은 직접 응답 가능.

**모델 정책:** 모든 Agent 호출은 `model: "opus"`를 명시한다 (원본 하네스에서 fable Agent 호출 API 400으로 확립된 정책 계승).

**변경 이력:**
| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-07-19 | 초기 구성 (에이전트 12 + 스킬 5) — 원본 tower-defense 하네스를 3D로 재설계 | 전체 | 3D 리뉴얼 프로젝트 착수 |
| 2026-07-19 | 파이프라인 실검증 반영: 헬퍼 프리앰블 매 호출 필수(네임스페이스 비지속), BSDF 타입 조회(한국어 로케일), EEVEE enum 폴백(5.x) | skills/td3d-blender-pipeline | Blender 5.2 실환경 스모크 테스트 3건 실측 |
| 2026-07-19 | 단위 환산 계수 1/48→1/64 정정 | agents/{entity-dev,wave-balancer,map-designer}, skills/{td3d-balance-design,td3d-playtest-qa} | system-architect 원본 실측: 원본은 1타일=64px (code-standards 기본 48px를 오버라이드) |
| 2026-07-19 | 경로 API 표기 getPositionAt(distance)→positionAt(progress) 정정 | agents/{entity-dev,map-designer} | 원본·계약·실코드 전부 positionAt(progress) — qa 회차 검증에서 문서 드리프트 적발 |
| 2026-07-31 | 스킨 패스 신설 (스킬 6번째 `td3d-texture-skin` + 헬퍼) — 형태(blender-pipeline)와 표면(texture-skin) 분리, 파일럿→롤아웃 G1~G4 게이트, qa A-5 스킨 게이트 | skills/{td3d-texture-skin(신규),td3d-blender-pipeline,td3d-orchestrator,td3d-playtest-qa}, agents/asset-modeler | "텍스처 금지" 규격이 퀄리티 상한이 됨 — 사용자 스킨 요청. 룩 결정은 취향 판정이라 1키 파일럿 승인 후 확장 |
| 2026-07-31 | 파일럿 실측 반영: 커브처(에지)·대면적 그라디언트 항 추가, 아틀라스 256px 기본, metallic 상한 0.25(환경맵 부재), 스킨본 재스킨 방어(백업 자동 우선), 생성 텍스처 시안 E(`codex-image` 연계) | skills/td3d-texture-skin(+scripts/bpy_skin.py) | arrow lv1 파일럿 A~E 실제 제작·게임 검증 — 잔디테일은 게임 거리(55~90px)에서 소멸, 대면적 명암과 생성 텍스처 color 모드만 체감됨 |
| 2026-07-31 | 전량 롤아웃(23키) + `detail` 모드·재질 매핑표·`skin_asset` 러너 신설, **발광 보존 규칙**(glow 분류는 스킨·병합 제외) 및 qa A-5 3b 신설 | skills/{td3d-texture-skin,td3d-playtest-qa} | 아틀라스 병합이 emissiveFactor를 삼켜 Lv3 광채·수정·눈빛이 소실된 P1을 롤아웃 첫 배치에서 적발. 45종 머티리얼이 제각각이라 color 모드는 전량 적용 불가 → 무늬만 쓰는 detail 모드 채택 |
