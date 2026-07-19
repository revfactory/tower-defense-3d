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
