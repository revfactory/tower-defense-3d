<h1 align="center">Crystal Guard 3D</h1>

<p align="center">
  네 종류의 타워를 조합해 몰려오는 적으로부터 수정을 지키는<br>
  Three.js 기반 3D 타워 디펜스 게임입니다.
</p>

<p align="center">
  <a href="https://revfactory.github.io/tower-defense-3d/"><strong>🎮 브라우저에서 바로 플레이</strong></a>
</p>

<p align="center">
  <img src="assets/gameplay.gif" alt="Crystal Guard 3D 게임플레이" width="640">
</p>

## 주요 특징

- 서로 다른 경로와 지형을 가진 5개 스테이지
- 역할이 뚜렷한 4종 타워와 각 3단계 업그레이드
- 고블린부터 스톤 골렘 보스까지 5종의 적과 스테이지별 10개 웨이브
- 타워 배치 고스트, 사거리 표시, 투사체, 파티클과 플로팅 데미지
- 실시간 점수, 스테이지 해금, 최고 기록 로컬 저장
- 마우스와 터치 조작을 모두 지원하는 반응형 UI
- CDN이나 빌드 과정 없이 실행되는 순수 ES Modules 구성

## 타워

| 타워 | 역할 | Lv.3 특수 효과 |
| --- | --- | --- |
| 애로우 | 저렴하고 빠른 단일 대상 공격 | 같은 적을 연속 공격하면 공속 증가 |
| 캐논 | 범위 물리 피해 | 착탄 지점에 화염 지대 생성 |
| 프로스트 | 적 이동 속도 감소 | 명중 시 주변 적에게 슬로우 확산 |
| 아케인 | 방어력을 무시하는 장거리 마법 공격 | 대기 시간에 비례해 다음 공격 강화 |

## 조작법

| 입력 | 동작 |
| --- | --- |
| 타워 카드 클릭 | 배치할 타워 선택 |
| 잔디 타일 클릭 | 타워 배치 |
| 설치된 타워 클릭 | 업그레이드·판매 패널 열기 |
| 마우스 휠 | 카메라 확대·축소 |
| 우클릭 또는 `Esc` | 타워 배치 취소 |
| `P` | 일시정지·계속하기 |
| 터치 | 첫 탭으로 위치 미리보기, 같은 칸을 다시 탭해 배치 |

HUD에서 웨이브를 직접 시작하거나 게임 속도를 `1x`/`2x`로 전환하고, 사운드를 켜고 끌 수 있습니다.

## 로컬 실행

별도의 패키지 설치나 빌드는 필요하지 않습니다. ES Modules와 GLB 에셋 로드를 위해 프로젝트 루트에서 정적 HTTP 서버만 실행하세요.

```bash
python3 -m http.server 8000
```

브라우저에서 <http://localhost:8000>을 열면 됩니다.

## 검증

헤드리스 밸런스 시뮬레이터는 타워·적·웨이브 스키마와 5개 스테이지의 난이도 회귀, 점수 배점을 검사합니다.

```bash
node scripts/sim.mjs
```

현재 전체 48개 검증 항목을 통과합니다.

## 기술 구성

- Three.js r160
- Anime.js
- Web Audio API
- JavaScript ES Modules
- Blender 기반 GLB 에셋
- GitHub Pages

## 프로젝트 구조

```text
assets/     아이콘, GLB 모델, 게임플레이 GIF
css/        화면 및 HUD 스타일
scripts/    헤드리스 밸런스 시뮬레이터
src/
  core/     이벤트, 입력, 루프, 저장소, 에셋 로더
  data/     타워, 적, 웨이브, 스테이지, 점수 데이터
  entities/ 전투 엔티티
  scene/    Three.js 렌더러, 카메라, 조명
  systems/  전투, 경제, 웨이브, 진행도, 점수
  ui/       HUD, 상점, 배치, 패널, 화면 전환
  view/     맵과 엔티티의 3D 표현
vendor/     로컬 제공 Three.js·Anime.js 모듈
```

게임은 `main` 브랜치 루트에서 GitHub Pages로 배포됩니다.
