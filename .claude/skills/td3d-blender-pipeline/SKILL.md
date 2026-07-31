---
name: td3d-blender-pipeline
description: "Blender MCP로 3D 게임 에셋(GLB)을 제작하는 파이프라인 — 씬 리셋, 로우폴리 모델링 규격(단위/피벗/폴리 예산/팔레트), 애니메이션 클립 제작, GLB export, 뷰포트 스크린샷 검수, 상점 아이콘 렌더. 3D 모델/에셋 생성·재생성·추가·수정·퀄리티 향상, 타워/적/투사체/타일 모델링, 블렌더 작업 요청 시 반드시 이 스킬을 사용할 것."
---

# TD3D Blender Pipeline — 3D 에셋 제작 파이프라인

Blender MCP(`mcp__blender__*`)로 게임에 바로 넣을 GLB를 만든다. 원칙: **한 에셋 = 리셋된 씬 → 모델링 → 검수 → export → 기록**의 완결 단위. 검수 없이 다음 에셋으로 넘어가지 않는다.

## 0. 연결 확인·기동

작업 시작 전 `mcp__blender__get_scene_info`로 연결을 확인한다. "Could not connect" 에러면 Blender가 꺼진 것이다 — 다음으로 기동한다 (애드온: `~/Downloads/blender-mcp-addon.py`, 포트 9876):

```bash
nohup /opt/homebrew/bin/blender --python <(cat <<'EOF'
import bpy, importlib.util
spec = importlib.util.spec_from_file_location("blender_mcp_addon", "/Users/robin/Downloads/blender-mcp-addon.py")
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
mod.register()
bpy.app.timers.register(lambda: (bpy.ops.blendermcp.start_server(), None)[1], first_interval=1.0)
EOF
) > /tmp/blender_mcp.log 2>&1 &
# 이후 nc -z localhost 9876 으로 포트 오픈 대기 (최대 30초)
```

**Blender 인스턴스는 하나뿐이다 — 에셋 제작은 직렬로만 진행한다.** 병렬 배치 금지. 한 에이전트만 Blender를 만진다 (asset-modeler 전유).

## 1. 에셋 규격 (전 에셋 공통)

| 항목 | 규격 | 이유 |
|---|---|---|
| 단위 | **1 그리드 타일 = 1 Blender unit(m)** | 게임 world unit과 1:1 — 코드 측 스케일 보정 불필요 |
| 풋프린트 | 타워·적은 바닥에서 지름 ≤ 0.8u (타일 안에 여백) | 인접 타일과 시각 겹침 방지 |
| 높이 | 타워 1.2~2.2u (레벨↑=높이↑), 적 0.5~1.0u, 보스 ≤ 1.6u | 쿼터뷰에서 실루엣 구분 |
| 피벗(origin) | **바닥 중심** (X=Y=0에 발, Z=0이 접지면) | 코드가 `position.set(x, 0, z)`만 하면 접지 |
| 방향 | 정면 = **-Y** (Blender) → glTF Y-up 변환 후 -Z 정면 = three.js 기본 | 뷰의 `rotation.y = dir` 계산 일치 |
| 폴리 예산 | 타워 ≤ 3,000 tris, 적 ≤ 1,500, 투사체 ≤ 300, 타일·장식 ≤ 500 | 드로우 예산(총 30만 tris) 역산 |
| 머티리얼 | 제작 시점엔 Principled BSDF **단색**, Metallic 0, Roughness 0.6~0.9. 발광부만 Emission | 형태 제작 단계에서 텍스처를 섞으면 실루엣 판정이 흐려진다. 스킨은 형태 확정 후 **별도 패스**로 얹는다 (아래 참조) |
| 스타일 | 로우폴리 스타일라이즈드: 큰 실루엣 우선, 베벨 약간, 디테일은 색 분리로 | 쿼터뷰 원거리에서 읽히는 형태가 전부다 |

**팔레트 락:** 게임 전체 색은 `scripts/bpy_helpers.py`의 `PALETTE` 상수(수정 골짜기 테마 앵커 hex)에서만 고른다. 임의 색 즉흥 선택 금지 — 에셋마다 색이 튀면 게임 전체가 싸구려로 보인다. 팔레트 확장은 GDD 시각 컨셉 근거로 리포트에 기록 후에만.

**스킨(텍스처) 패스는 이 스킬이 아니다.** "밋밋하다 / 퀄리티를 올려달라 / 텍스처를 입혀달라"는 요청은 형태 재제작이 아니라 표면 작업이다 — `td3d-texture-skin` 스킬로 간다. 그 스킬은 여기서 export한 GLB를 다시 열어 **형태·클립·노드 이름을 보존한 채** 스킨만 얹는다. 형태 자체가 문제일 때만(실루엣이 안 읽힘, 파츠 부족) 이 스킬로 재제작한다. 둘을 섞으면 무엇이 개선을 만들었는지 판정할 수 없다.

## 2. 제작 사이클 (에셋 1개 단위)

모든 Blender 조작은 `mcp__blender__execute_blender_code`로 한다. **실행 네임스페이스는 호출 간 유지되지 않는다(실측)** — 따라서 모든 execute_blender_code 호출의 첫 줄은 번들 헬퍼 프리앰블이어야 한다:

```python
exec(open("/Users/robin/Downloads/tower-defense-3d/.claude/skills/td3d-blender-pipeline/scripts/bpy_helpers.py").read())
```

이 한 줄로 `reset_scene / apply_mat / set_origin_bottom / tri_count / export_glb / frame_view / render_icon` 함수와 `PALETTE`가 준비된다. 프리앰블 없이 헬퍼를 호출하면 NameError가 난다.

1. **리셋**: `reset_scene()` — 이전 에셋의 오브젝트·머티리얼·액션을 전부 제거. 씬 오염이 export에 섞이는 사고를 막는 필수 단계다.
2. **모델링**: 프리미티브 조합(cube/cylinder/cone/ico_sphere) + 변형(scale/bevel/솔리디파이)으로 조립한다. 긴 코드는 2~3덩어리로 나눠 실행 (한 호출 실패가 전체를 날리지 않게).
3. **정리**: `set_origin_bottom(objs)` → 전체를 하나의 컬렉션/부모로 묶고 이름을 에셋 키와 일치시킨다. 트랜스폼 apply (scale/rotation).
4. **검수**: `mcp__blender__get_viewport_screenshot`으로 확인 — ①실루엣이 카테고리답게 읽히는가 ②규격(크기·접지·정면) 준수 ③팔레트 준수. 불합격이면 수정 후 재검수 (최대 2회, 그래도 실패면 리포트에 기록하고 다음 에셋으로 — 에셋 하나가 파이프라인을 막으면 안 된다).
5. **export**: `export_glb(key, category)` → `assets/models/{category}/{key}.glb`. export 후 파일 존재·크기(>0)를 확인한다.
6. **아이콘** (타워만): `render_icon(key)` → `assets/icons/{key}.png` (256px, 투명 배경, 3/4 뷰) — 상점 카드용.
7. **기록**: 리포트 표에 키·tris 수·클립 목록·상태를 추가.

## 3. 애니메이션 클립

GLB에 클립을 내장한다. 클립 이름 규약: 타워 `idle`·`attack`, 적 `walk`(+선택 `death`). 매니페스트의 클립 목록과 문자 단위로 일치해야 한다.

- **방식**: 본(armature)까지 갈 필요 없다 — 파츠 오브젝트의 트랜스폼 키프레임(포탑 회전·반동, 몸통 바운스, 다리 스윙)으로 충분하다. 각 동작을 **액션**으로 만들고 **NLA 트랙에 push down**하면 glTF exporter가 트랙별 클립으로 내보낸다 (`export_animations=True`).
- 루프 클립(idle/walk)은 첫·끝 키프레임 값을 일치시킨다. 길이: idle 1~2초, walk 0.6~1초, attack 0.3~0.5초.
- 애니메이션 실패가 2회를 넘으면 **정적 모델로 export하고 리포트에 "클립 없음"을 명시**한다 — 뷰가 절차 트윈으로 강등 처리하므로 게임은 성립한다. 정적이라도 좋은 실루엣이 클립보다 우선이다.

## 4. 외부 소스 (선택 — 상태 확인 후에만)

- `get_polyhaven_status` / `get_sketchfab_status` / `get_hyper3d_status`로 활성 여부 확인. 비활성이면 조용히 프로시저럴 모델링으로 진행한다 (사용자에게 활성화를 요구하지 않는다).
- 활성이어도 **캐릭터·타워는 프로시저럴 원칙** — 외부 모델은 스타일 통일이 깨지고 폴리 예산을 초과하기 쉽다. 허용 용도: 장식 소품 참고, HDRI 환경 참고. 도입 시 폴리 예산·팔레트 검수를 동일하게 통과해야 한다.

## 5. 검수 기준 (스크린샷 판정표)

| 판정 | 기준 | 조치 |
|---|---|---|
| 합격 | 실루엣 명확 + 규격·팔레트 준수 | export 진행 |
| 재작업 | 실루엣 모호(뭔지 안 읽힘), 색 튐, 크기 이탈 | 문제 파츠만 수정 (전체 재제작 금지) |
| 강등 | 2회 재작업 실패 | 현재 상태로 export + 리포트 명시 (플레이스홀더보다 낫다) |

같은 카테고리 에셋은 연달아 만들고 스크린샷을 비교한다 — 시리즈 일관성(적 4종의 크기 위계, 타워 3레벨의 성장감)은 낱장 검수로는 안 보인다.

## 6. 트러블슈팅

| 증상 | 대응 |
|---|---|
| "Could not connect to Blender" | §0 기동 절차. 재기동 후에도 실패면 오케스트레이터에 보고 (사용자 개입 필요) |
| execute_blender_code 타임아웃 | 코드를 더 작게 쪼개 재실행. 무거운 모디파이어(subdivision 3+) 금지 |
| export된 GLB에 이전 에셋 혼입 | reset_scene 누락 — 리셋 후 해당 에셋만 재제작 |
| 클립이 GLB에 안 담김 | 액션이 NLA에 push down 됐는지, export_animations=True인지 확인 |
| 스크린샷이 엉뚱한 각도 | 헬퍼 `frame_view()` 실행 후 재캡처, 안 되면 render_icon으로 카메라 렌더 검수 |

## 7. 산출물·리포트

- 모델: `assets/models/{towers,enemies,projectiles,map,deco}/{key}.glb` — 키는 `assets/manifest.js`와 1:1. 매니페스트에 없는 키를 만들지 않고, 있는 키를 빠짐없이 만든다. 키 추가 필요 시 system-architect에게 요청.
- 아이콘: `assets/icons/{key}.png` (타워 4종 × 레벨 3)
- 리포트: `_workspace/03_modeler_asset-report.md` — 표(키 | 파일 | tris | 클립 | 상태 | 비고) + 전체 스타일 스크린샷 1장(대표 에셋 나열 씬). 재호출 시 증분 갱신.
