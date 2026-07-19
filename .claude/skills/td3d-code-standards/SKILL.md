---
name: td3d-code-standards
description: "3D 타워 디펜스 게임의 공통 코드 규약 — Three.js 벤더링/import map, 로직·뷰 분리(헤드리스 안전), 고정 타임스텝 루프, 씬 그래프 소유권, 이벤트 버스 계약, GLB 로더 폴백, 카메라/좌표계, 애니메이션 클립 규약, 절차적 트윈. 이 프로젝트의 src/ 아래 JS 코드를 작성·수정하는 모든 작업 전에 반드시 읽을 것. 게임 코드 구현, 모듈 추가, 리팩토링, 버그 수정 요청 시 사용."
---

# TD3D Code Standards — Three.js 게임 코드 규약

이 프로젝트의 모든 게임 코드가 따르는 규약. 여러 에이전트가 병렬로 구현해도 조립되도록 경계 규칙을 통일한다. 원본 2D 게임(`../tower-defense`)의 규약을 3D로 일반화한 것이다.

## 기술 스택 원칙

- **바닐라 JS + ES 모듈 + 벤더링한 Three.js만 사용한다.** 빌드 도구(webpack/vite)·프레임워크 금지. 이유: 산출물이 `index.html` 하나로 실행되어야 하고, 여러 에이전트가 빌드 설정 충돌 없이 병렬 작업할 수 있어야 한다.
- **Three.js 벤더링:** `vendor/three.module.min.js`(코어) + `vendor/three/addons/`(GLTFLoader 등 필요한 것만 복사). `index.html`의 **import map**으로 연결한다:
  ```html
  <script type="importmap">
  { "imports": { "three": "./vendor/three.module.min.js",
                 "three/addons/": "./vendor/three/addons/" } }
  </script>
  ```
  addons는 내부에서 `from 'three'`를 import하므로 import map 없이는 동작하지 않는다. CDN import 금지(오프라인·Pages 안정성), npm 빌드 금지. 벤더 파일 첫 줄에 버전 주석을 남긴다.
- **anime.js 트윈 엔진:** 원본과 동일하게 `vendor/anime.esm.min.js` 단일 파일 벤더링(v4 named export — `import { animate } from ...`). 원본 리포지토리에서 복사한다.
- ES 모듈은 `file://`에서 CORS로 차단된다. 실행은 반드시 로컬 서버로: `python3 -m http.server 8000`

## 배포 호환 (GitHub Pages)

- **모든 리소스 경로는 상대 경로만.** 선행 `/` 금지. fetch/GLB 로드 경로도 상대 경로.
- 리포지토리 루트에 `.nojekyll` 필수. Pages는 대소문자를 구분한다 — 파일명은 전부 소문자 스네이크로 통일.
- 문법 검증: 각 파일 작성 후 `node --check <파일>`, ES 모듈 오탐 시 `node -e "import('./src/파일.js')"`.

## 디렉토리 구조 · 소유권

```
tower-defense-3d/
├── index.html            # 단일 진입점 + import map (architect 소유)
├── css/style.css         # (ui-dev)
├── vendor/               # three.module.min.js, three/addons/, anime.esm.min.js (engine-dev)
├── assets/
│   ├── manifest.js       # 에셋 키→GLB 경로·클립 목록 단일 출처 (architect 소유)
│   ├── models/{towers,enemies,projectiles,map,deco}/*.glb   # (asset-modeler)
│   └── icons/*.png       # 상점 아이콘 렌더 (asset-modeler)
├── src/
│   ├── main.js           # 부트스트랩 + 상태 머신 (engine-dev)
│   ├── core/             # loop, events, assets(GLB 로더), input(픽킹) (engine-dev)
│   ├── scene/            # renderer, camera, lights (engine-dev)
│   ├── map/              # grid, path — 순수 로직 (map-designer)
│   ├── entities/         # tower, enemy, projectile — 순수 로직 (entity-dev)
│   ├── systems/          # combat, waves, economy, progress, score — 순수 로직 (entity-dev)
│   ├── view/             # 로직→씬 동기화: entityview(entity-dev), mapview(map-designer)
│   ├── ui/               # hud, shop, placement, panels, screens — DOM 오버레이 (ui-dev)
│   ├── fx/               # particles, tween 파사드, floaters (fx-dev)
│   ├── audio/            # synth, sound (audio-dev)
│   └── data/             # towers, enemies, waves, balance, levels, scoring (wave-balancer / map-designer)
└── scripts/sim.mjs       # 헤드리스 밸런스 시뮬 (wave-balancer)
```

**소유권 규칙:** 각 디렉토리는 괄호 안 에이전트가 소유한다. 남의 파일 결함은 직접 고치지 말고 담당자에게 리포트한다. 이유: 병렬 작업 중 동일 파일 동시 수정은 서로의 변경을 덮어쓴다.

## 로직·뷰 분리 (이 프로젝트의 제1 불변식)

**`src/map/`, `src/entities/`, `src/systems/`, `src/data/`는 three.js를 import하지 않는다.** 순수 JS 로직만 담는다 — 위치는 `{x, z}`(월드 평면 좌표)와 스칼라로 표현한다.

- **뷰 계층(`src/view/`)**이 로직 상태를 three.js 씬에 동기화한다: 로직 엔티티 생성/사망 이벤트 구독 → 메쉬 스폰/제거, 매 render마다 로직 위치·회전을 Object3D transform으로 복사, AnimationMixer 재생 관리.
- 이유: ① 원본 게임의 전투·웨이브·경제 로직과 `scripts/sim.mjs` 밸런스 게이트를 **그대로 이식·재사용**할 수 있다(sim은 Node 헤드리스에서 entities/systems를 직접 실행한다). ② 원본 v4에서 update 경로에 렌더 의존이 스며들어 헤드리스 sim이 크래시한 사고(D35-1)의 구조적 재발 방지.
- 게이트: `grep -rl "from 'three'\|from \"three\"" src/entities src/systems src/map src/data` 가 빈 출력이어야 한다. entities/systems 변경 시 `node scripts/sim.mjs` exit 0도 완료 게이트에 포함한다 — 담당 모듈이 아니어도.

## 좌표계·그리드 규격 (기본값)

- **1 그리드 타일 = 1 world unit.** 그리드 15열×10행(원본 계승), 맵 원점은 그리드 (0,0) 타일의 **중심이 아닌 좌상단 모서리** 기준으로 architect가 계약 문서에서 확정한다.
- 바닥은 XZ 평면, **Y가 위**(three.js 표준). 로직 좌표 `{x, z}` ↔ 그리드 `{col, row}` 변환 함수는 `src/map/grid.js`가 단일 소유: `gridToWorld({col,row})` → `{x,z}` (타일 중심), `worldToGrid({x,z})`.
- 엔티티의 로직 위치는 바닥 기준(y=0). 높이 오프셋(투사체 발사 높이 등)은 뷰/데이터 상수.

## 카메라·렌더러 (기본값 — architect가 계약 문서에서 확정)

- **고정 쿼터뷰 PerspectiveCamera**: fov 40~50, 맵 중심을 바라보며 앙각 약 50~60°. 회전 없음, 휠/핀치 줌만 소폭 허용(맵 전체가 항상 보이는 범위). 자유 궤도 카메라 금지 — 타워 디펜스는 전장 파악이 조작보다 우선한다.
- `WebGLRenderer({ antialias: true })`, `setPixelRatio(min(devicePixelRatio, 2))`, 리사이즈 대응. 그림자는 DirectionalLight 1개만 캐스트(PCFSoftShadowMap, 맵 전체를 덮는 shadow camera) — 광원 수와 그림자 해상도가 성능 예산의 대부분이다.
- 조명 기본: hemisphere(하늘/바닥 앰비언트) + directional(태양, 그림자) 2개로 시작. 추가 광원은 성능 계측 후에만.
- 톤: `renderer.outputColorSpace = SRGBColorSpace`. 배경은 씬 배경색+안개(Fog)로 깊이감.

## 게임 루프 (고정 타임스텝 — 원본 계승)

```js
const STEP = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  acc += Math.min((now - last) / 1000, 0.25) * speedMultiplier;
  last = now;
  while (acc >= STEP) { update(STEP); acc -= STEP; }
  view.sync(); renderer.render(scene, camera);   // 뷰 동기화는 render 단계 소속
  requestAnimationFrame(frame);
}
```

- `update(dt)`의 dt는 항상 STEP. 배속(1x/2x)은 누적량에 곱한다 — 물리가 프레임레이트·배속과 무관하게 결정적이어야 sim과 실플레이가 일치한다.
- `view.sync()`와 render에서 게임 상태를 변경하지 않는다 (2D의 "draw는 상태 변경 금지" 그대로).

## 씬 그래프 소유권

```
scene
├── (lights, camera rig)     — engine-dev
├── Group "terrain"          — mapview (타일·장식·경로 표시)
├── Group "entities"         — entityview (타워·적·투사체 메쉬)
├── Group "fx"               — fx-dev (파티클·이펙트 오브젝트)
└── Group "ghost"            — ui-dev (배치 프리뷰 고스트·사거리 링)
```

자기 그룹 밖의 오브젝트를 추가/제거/변형하지 않는다. 그룹 참조는 engine-dev가 부트스트랩에서 만들어 각 모듈 init에 주입한다.

## 이벤트 버스 계약

`src/core/events.js`: `on/off/emit`. 모듈 간 결합은 **이벤트로만** — fx/audio/ui/view를 통째로 빼도 로직이 돌아가는 구조가 병렬 개발과 부분 재실행, 헤드리스 sim을 가능하게 한다.

**표준 이벤트는 원본 계약을 계승한다** (`game:started/over/won`, `wave:started/cleared`, `enemy:spawned/killed/escaped`, `projectile:hit`, `tower:placed/upgraded/sold`, `gold:changed`, `lives:changed`, `ui:build-requested`, `ui:speed-changed` — 페이로드 포함). 3D 확장: 위치를 담는 페이로드는 `{x, z}` 월드 좌표로 통일(`x, y` 픽셀 아님). 이벤트 추가·페이로드 변경은 system-architect 승인 후 계약 문서에 먼저 반영한다.

## 로직 엔티티 인터페이스

```js
class Entity {
  alive = true;
  pos = { x: 0, z: 0 };  // 월드 평면 좌표
  dir = 0;               // 진행 방향 라디안 (뷰가 회전에 사용)
  update(dt) {}          // 고정 스텝 로직 — three/DOM/에셋 접근 금지
}
```

- 수치(HP·데미지·비용)는 생성자에서 `src/data/*` 정의를 받아 초기화. 매직 넘버 금지 — wave-balancer가 데이터만으로 튜닝한다.
- 제거는 `alive = false` 표시 후 컬렉션 일괄 필터링 (순회 중 splice 금지).
- **애니메이션 의도 상태**: 엔티티는 `anim = { name: 'idle', oneShot: false, seq: 0 }`처럼 "지금 무슨 동작인가"만 문자열로 소유한다(update에서만 변경, seq는 one-shot 재시작 카운터). 클립 재생·믹서는 전적으로 뷰 소유 — 로직은 클립의 존재조차 모른다.

## GLB 에셋 로더 폴백 계약

`src/core/assets.js`의 `getModel(key)`는 **항상 씬에 넣을 수 있는 것**을 반환한다:

1. GLB 로드 성공 → `{ scene(복제용 템플릿), clips }`
2. 로드 실패/파일 없음 → 카테고리별 프리미티브 폴백(타워=파란 박스 스택, 적=빨간 캡슐, 투사체=노란 구, 타일=회색 평면) + 콘솔 경고 1회
3. 요청한 애니메이션 클립이 없으면 → 클립 없음으로 반환. 뷰는 클립 부재 시 절차 트윈(idle 바운스 등)으로 강등 — 스폰 실패 금지

이유: 에셋 제작(asset-modeler)과 코드 구현이 병렬이므로 코드가 에셋 도착을 기다리면 안 된다. 인스턴스는 `SkeletonUtils.clone()`(three/addons)으로 복제한다 — 스키닝 메쉬는 `scene.clone()`으로 깨진다.

## 애니메이션 클립 규약

- GLB 내장 클립 이름: 타워 `idle`(루프)·`attack`(one-shot), 적 `walk`(루프)·(선택)`death`. 이름은 매니페스트에 키별로 명시 — 뷰는 probe하지 않는다.
- 뷰의 상태 머신: 로직의 `anim.name` 변화를 감지해 클립 전환. one-shot(`attack`)은 `LoopOnce` + 종료 시 `idle` 복귀, `seq` 증가 시 처음부터 재시작. 적 `walk`은 이동 속도 배율(슬로우)에 `timeScale` 비례 — 발이 미끄러지지 않는다.
- 개체별 위상 랜덤 오프셋(`mixer.setTime(rand)`) — 같은 타워 여러 개의 동기 맥동 방지.
- 클립 없는 모델의 폴백: 뷰가 절차 트윈으로 idle 미세 바운스/회전을 넣는다. 정적이어도 게임은 성립한다.

## 절차적 트윈 규약 (원본 v5 계승, 3D 적응)

- 트윈 대상은 **시각 상태만**: 뷰 오브젝트의 scale/rotation/position 오프셋, 머티리얼 opacity/emissive. 게임플레이 상태(HP·경로 진행도·쿨다운·골드)를 트윈으로 움직이면 결정성이 깨진다. 게임 로직의 유일한 시계는 update(dt)다.
- **직접 import 허용 범위: `src/fx/tween.js`(파사드)와 `src/ui/`뿐.** 파사드 프리셋: `popIn(obj)`(등장 outBack), `deathOut(obj, onDone)`(소멸 inQuad), `punch(obj, s)`(레벨업 outElastic), `recoil(obj, dir)`(발사 반동), `pauseAll/resumeAll/killTweens`. 이징 톤을 한 파일에서 통일한다. linear 금지에 준함.
- 재사용/제거 시 `killTweens(obj)` 후 transform 리셋 — 유령 트윈 방지. 사망 연출은 로직 사망(alive=false·보상 즉시)과 분리: 시체 페이드는 fx 소유의 별도 시각 개체로.
- main 일시정지에 `pauseAll()/resumeAll()` 연동. 레벨업 변신은 `tower:upgraded` 구독으로 크로스페이드+펀치+광기둥(fx) — 연출 중에도 전투는 즉시 신규 수치로 동작한다.

## 성능 예산

- 드로우콜 300 이하, 총 트라이앵글 30만 이하를 기본 예산으로 한다. `renderer.info.render`를 디버그 훅에 노출해 계측한다.
- 대량 반복 오브젝트는 인스턴싱을 우선 검토: 바닥 타일은 머지드 지오메트리 또는 InstancedMesh(정적이므로 1회 구성), 파티클은 InstancedMesh/Points 풀. 개별 Mesh 남발 금지.
- 파티클·트윈은 풀 기반 + 동시 상한 상수(모듈 상단). 초과 시 오래된 것부터 재활용 — 조용한 강등.
- 머티리얼·지오메트리는 키별 1회 생성 후 공유. per-instance 색 변화는 인스턴스 컬러나 emissive 오버라이드로.

## 원본 이식 규칙

원본 게임 `../tower-defense`는 **읽기 전용 참조 소스**다 (절대 수정 금지). 이식 우선순위:

- **그대로 이식(경로만 조정):** `src/data/*`(밸런스 전 수치), `src/systems/*`(웨이브·경제·전투·점수), `src/audio/*`, `src/core/events.js`, `scripts/sim.mjs`, `src/core/storage.js`
- **로직만 이식, 표현 재작성:** `src/entities/*`(update 로직 유지, draw 제거 → 뷰로), `src/map/{grid,path}.js`(px→world unit 변환만)
- **3D 신규 작성:** `src/scene/*`, `src/view/*`, `src/core/assets.js`(GLB), `src/ui/placement.js`(레이캐스트 픽킹), `src/fx/*`
- 이식한 파일 상단에 `// ported from ../tower-defense/src/... (adapted: ...)` 주석을 남긴다. 검증된 코드의 재발명은 버그의 재발명이다.

## 디버그 훅

`main.js`는 `window.GAME = { state, gold, lives, wave, towers, enemies, speed, renderInfo, ... }`를 노출한다. playtester(javascript_tool)와 qa-engineer의 유일한 내부 상태 접근 통로다. 프로덕션 제거 금지.

## 완료 기준 (모든 모듈 공통)

1. `node --check`(또는 import 검증) 통과
2. 계약 문서의 이벤트/시그니처와 문자 단위로 일치
3. 자기 모듈 없이도 게임이 크래시하지 않음 (fx/audio/ui/view에 해당)
4. 완료 보고에 공개 API·발행/구독 이벤트 목록 포함
5. **완료 통지 = 최종 저장 직후 게이트 재실행 결과.** 마지막 저장 뒤 자기 게이트(`node --check`, `node scripts/sim.mjs`, 헤드리스 스모크)를 다시 돌려 exit 0을 확인하고 출력을 보고에 인용한다. 중간 측정값으로 완료 선언 금지 — 원본 v2 D16-2·v3 D24-1의 재발 방지 규약.
6. `src/entities/`·`src/systems/`·`src/map/` 변경은 로직·뷰 분리 게이트(three import grep)와 `node scripts/sim.mjs` exit 0을 게이트에 포함한다.
