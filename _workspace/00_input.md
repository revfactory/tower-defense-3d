# 사용자 요구 (2026-07-19)

**요청:** Blender MCP를 이용해 원본 2D 게임 `../tower-defense`(크리스탈 가드)를 3D 게임으로 리뉴얼한다.

## 전제

- **원본 게임 규칙·밸런스 계승 + 3D 리뉴얼**이 기본 방향이다. 원본은 읽기 전용 참조 소스 (`/Users/robin/Downloads/tower-defense/`).
- 원본: HTML Canvas 2D, 바닐라 JS ES 모듈, 노빌드. 맵 15×10 "수정 골짜기", S자 경로, 타워 4종(애로우/캐논/프로스트/아케인, 각 3레벨), 적 4종+보스(고블린/오크/스틸 브루트/와스프 러너/스톤 골렘), 10웨이브, 5단계 스테이지, 점수 시스템, Web Audio 합성 사운드, anime.js 트윈.
- 리뉴얼: Three.js(벤더링+import map) + Blender MCP 제작 GLB 에셋(클립 포함). 로직·뷰 분리로 원본 로직·데이터·sim.mjs 이식.
- 산출 위치: `/Users/robin/Downloads/tower-defense-3d/` (이 프로젝트 루트).
- 실행: `python3 -m http.server 8000` → `http://localhost:8000`.

## 환경 확인 (오케스트레이터 사전 점검)

- Blender 5.2 실행 중, MCP 포트 9876 연결 확인됨 (2026-07-19 17:41). GLB export·아이콘 렌더 사이클 실검증 완료.
- 파이프라인 함정 3건(네임스페이스 비지속·한국어 로케일·EEVEE enum)은 td3d-blender-pipeline에 반영됨.
