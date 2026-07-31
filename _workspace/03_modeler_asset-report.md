# 에셋 리포트 — 크리스탈 가드 3D (asset-modeler)

- 작성: asset-modeler / 2026-07-19
- 파이프라인: `td3d-blender-pipeline` (Blender 5.2 LTS, MCP 포트 9876) — 리셋→모델링→검수→export→기록 사이클, 직렬 제작
- 입력: `assets/manifest.js`(v1.1), `_workspace/02_architect_architecture.md`(§4 GLB 키·클립 표), `_workspace/01_director_gdd.md`(§5~7 시각 컨셉)
- 산출: `assets/models/{towers,enemies,projectiles,deco}/*.glb` (27키), `assets/icons/*.png` (12)

## 요약

| 카테고리 | 키 수 | 클립 | 상태 |
|---|---|---|---|
| 타워 | 12 | idle+attack (24) | ✅ 전량 완료 + 아이콘 12 |
| 적 | 5 | walk (5) | ✅ 전량 완료 |
| 투사체 | 4 | — | ✅ 전량 완료 |
| 장식 | 6 | idle 3 (bush/crystal_shard/goal_crystal) | ✅ 전량 완료 |
| **합계** | **27 GLB** | **필수 29 + 선택 3** | **매니페스트 v1.1과 1:1 일치** |

- **바닥 타일 9키: 미제작** — 매니페스트 v1.1 D2 판정으로 프루닝됨(바닥은 mapview 프로시저럴 InstancedMesh). 타일 GLB는 계약상 산출물이 아니다.
- 필수 클립 29종(타워 idle/attack 24 + 적 walk 5) 전량 내장 확인 — export 시 GLB JSON을 직접 파싱해 `animations[].name`을 검증(매니페스트 `clips[]`와 문자 단위 일치).
- 전 에셋 단색 flat-shaded, `PALETTE` 락 준수, Metallic 0, 발광부만 Emission. 텍스처 0건.

## 규격 준수

| 항목 | 규격 | 실측 결과 |
|---|---|---|
| 단위 | 1 타일 = 1 Blender unit | 준수 |
| 피벗 | 타워·적·장식 = 바닥 중심(접지 Z=0), 투사체 = 지오메트리 중심 | 준수 |
| 정면 | Blender -Y → glTF/three **-Z** (실측 확인, 아래 §정면 규약) | 준수 |
| 높이 | 타워 1.2~2.2u(레벨↑), 적 0.5~1.6u | 준수 (아래 표) |
| 폴리 예산 | 타워 ≤3000 / 적 ≤1500 / 투사체 ≤300 / 장식 ≤500 | **전 키 예산 내** (최대 타워 516, 적 704) |
| 풋프린트 | base 접지면 ≤0.8u(하드) / 상부·회전 오버행 swept ≤1.2u(소프트) — architect 명확화 | **전 키 준수**. base(접지) 전량 ≤0.8u. 상부 오버행: cannon Lv3 포신 1.16u·Lv2 1.03u, wasp 몸통 1.08u, 보스 팔span 0.85u = 전부 ≤1.2u 소프트 내 (아래 비고) |

## 타워 (12) — `assets/models/towers/`

| 키 | 높이 | tris | 클립 | 시각 | 상태 |
|---|---|---|---|---|---|
| tower_arrow_lv1 | 1.2u | 244 | idle,attack | 목재 망루 + 석궁, arrow 청색 포인트 | ✅ |
| tower_arrow_lv2 | 1.6u | 332 | idle,attack | 2단 망루 + 깃발(idle 펄럭) + 큰 석궁 | ✅ |
| tower_arrow_lv3 | 2.0u | 468 | idle,attack | 이중 석궁 + 측면 화살통 다발(속사 암시) | ✅ |
| tower_cannon_lv1 | 1.3u | 312 | idle,attack | 돌 포탑 + 청동 단포신 | ✅ |
| tower_cannon_lv2 | 1.7u | 348 | idle,attack | 증축 포탑 + 굵은 포신 + 넓은 포구 | ✅ |
| tower_cannon_lv3 | 2.0u | 516 | idle,attack | 이중 포신 + 포구 잔불 발광(emissive) | ✅ |
| tower_frost_lv1 | 1.3u | 152 | idle,attack | 얼음 결정 첨탑 + 냉기 코어 | ✅ |
| tower_frost_lv2 | 1.7u | 208 | idle,attack | 높은 첨탑 + 결정 다발 + 내부 발광 강화 | ✅ |
| tower_frost_lv3 | 2.1u | 352 | idle,attack | 정상 파동 링(torus) + 강한 냉기 발광 | ✅ |
| tower_arcane_lv1 | 1.4u | 140 | idle,attack | 어두운 첨탑 + 부유 자주 수정 + 룬 | ✅ |
| tower_arcane_lv2 | 1.9u | 284 | idle,attack | 2단 첨탑 + 룬 각인 3면 + 커진 수정 | ✅ |
| tower_arcane_lv3 | 2.2u | 472 | idle,attack | 응축 에너지 코어 + 오버로드 글로우 링 | ✅ |

- **레벨 성장감**(D6·AC-30): 4계열 모두 Lv1<Lv2<Lv3 높이 단조 증가 + 구조 증축(아이콘 3연 나열로 검수). 계열 내 색계·실루엣 일관(오인 방지).
- **리깅(조준 독립 구조)**: 루트 empty `{key}` → [ `{key}_base`(정적 메쉬), `{key}_turret`(**비애니 조준 피벗 empty**) → `{key}_anim`(클립 메쉬) ]. idle/attack 클립은 `{key}_anim`에만 실림. idle=포탑 고유 모션(석궁 스윙 / 포신 피치 / 결정 회전(LINEAR) / 수정 부유·회전), attack=리코일·차징 펀치.
  - **AC-35 조준 규약**: entityview는 `{key}_turret`(조준 피벗)을 dir로 회전 — 이 노드는 애니 채널 0이라 AnimationMixer(`_anim` 구동)와 완전 독립(§8 "attack 클립과 독립"). 12키 GLB 노드 파싱으로 `aim_animated=False` 전수 확인. entityview의 'turret' 서브노드 탐색 휴리스틱과 이름 일치(클립 노드 `_anim`은 turret/head/top/barrel 미포함이라 오매칭 없음). arrow_lv2 깃발은 별도 `flag` 노드(idle, 루트 직속).
- **아이콘**: 12키 각각 `render_icon` → 256px 투명 3/4뷰 PNG. `assets/icons/`.

## 적 (5) — `assets/models/enemies/`

| 키 | 높이 | 풋프린트 | tris | 클립 | 시각 | 상태 |
|---|---|---|---|---|---|---|
| enemy_goblin | 0.5u | ~0.4 | 496 | walk | 작은 녹색 고블린 + 귀 + 단검 | ✅ |
| enemy_wasp_runner | 0.6u | ~0.5 | 602 | walk | 낮은 곤충형 사족 + 노랑검정 줄무늬 | ✅ |
| enemy_orc | 0.8u | ~0.5 | 560 | walk | 근육질 오크 + 회색 어깨 갑주 + 도끼 | ✅ |
| enemy_steel_brute | 1.0u | ~0.6 | 616 | walk | 강철 판금 거구 + 투구 붉은 눈(emissive) | ✅ |
| enemy_stone_golem(보스) | 1.6u | **0.85** | 704 | walk | 바위 골렘 + 용암 균열·눈(emissive) | ✅ |

- **크기 위계**(AC-31): 5종 나란히 배치 검수 — goblin<wasp<orc<steel<golem 단조 증가, 보스가 명확히 최대. 팔레트 종별 구분(녹/황/회록/강철/자주).
- **리깅**: body(바운스) + legL + legR(hip 상단 피벗 스윙) → 동일 `walk` NLA 트랙명으로 glTF 병합. 보속별 리듬 차등(고블린 종종·오크 성큼·스틸 둔중·와스프 질주·골렘 진각). 뷰가 `walkScale`로 timeScale 조절(AC-36) 전제로 루프 첫=끝 일치.
- **풋프린트 규격(architect 명확화, §4.1)**: base 접지면 ≤0.8u(하드, 그리드 정합·이웃 base 충돌 방지) + 상부/회전 파츠 수평 swept ≤1.2u(소프트, 중심 반경 ≤0.6u). GDD D6 실루엣 성장·Lv3 대형 포신을 위해 상부 오버행은 위반이 아님.
  - 보스 stone_golem: 접지면(다리) ~0.49u로 하드 한도 내, 팔span 0.85u는 상부 오버행이라 소프트 한도(1.2u) 내 — **완전 준수**(QA O4·team-lead 예외 판정도 종결). cannon Lv2/Lv3 포신(1.03/1.16u)·wasp 몸통(1.08u)도 상부/엎드린 몸통 오버행으로 소프트 한도 내. base 접지면은 전 키 ≤0.8u.

## 투사체 (4) — `assets/models/projectiles/`

| 키 | tris | 시각 | 상태 |
|---|---|---|---|
| proj_arrow | 54 | 샤프트 + 삼각 팁 + 청색 깃(정면 -Y) | ✅ |
| proj_cannonball | 168 | 어두운 철구체 | ✅ |
| proj_frost_orb | 40 | 냉기 구슬 + 내부 코어(약발광) | ✅ |
| proj_arcane_bolt | 12 | 자주 다이아몬드 마탄(emissive) | ✅ |

## 장식·오브젝트 (6) — `assets/models/deco/`

| 키 | tris | 클립 | 시각 | 상태 |
|---|---|---|---|---|
| deco_rock | 60 | — | 회색 각진 바위 | ✅ |
| deco_bush | 80 | idle | 초록 덤불(흔들림) | ✅ |
| deco_flowers | 116 | — | 들꽃 무리(금/적/청 꽃머리) | ✅ |
| deco_crystal_shard | 80 | idle | 하늘색 파편 수정(글린트=느린 회전) | ✅ |
| goal_crystal | 136 | idle | 대형 발광 수정 클러스터(광채 맥동), 전 5맵 도착점 | ✅ |
| cave_entrance | 216 | — | 암석 아치 + 어두운 동굴 입구(스폰) | ✅ |

## 정면 규약 (entity-dev 통합용 — 공유 완료)

- 전 에셋 **Blender 정면 -Y**로 저작. export한 GLB를 직접 파싱해 실측: cannon 포신(정면부)이 glTF 로컬 **-Z**에 위치 → **모델 로컬 정면 = three.js -Z**(three 기본 전방과 일치, 별도 180° 뒤집기 불필요).
- 계약 §4.1 "정면 -Z, dir=0=+X, rotation.y=-dir"에서, 모델 -Z를 +X로 정렬하려면 **yaw 오프셋 ≈ -π/2** 필요 예상(`mesh.rotation.y = -dir - Math.PI/2`). 부호는 dir 정의에 따라 entityview에서 arrow 타워·goblin으로 실측 검증 요망. → entity-dev에 SendMessage 발신 완료.

## 팔레트 준수 (AC-32)

- 전 에셋 `scripts/bpy_helpers.py` `PALETTE` 상수에서만 채색. 임의색 없음.
- **팔레트 외 사용 2건(발광·기능색, 근거 기록)**: ① Lv3 emissive 강조색(포구 잔불 0xFF6A1E, 아케인 코어 0xC77BFF, 골렘 용암 0xFF6A1E) — GDD §5 "Lv3 emissive 암시" 근거. ② cave_entrance 동공 0x191921(암흑 공동) — 동굴 입구 기능색. 모두 flat-shaded·저채도로 스타일 통일 유지.
- 대표 씬(타워4+적5+마커·장식) 통합 검수: 단일 로우폴리 flat-shaded 스타일, 스타일 혼재 없음(AC-32 census 충족).

## 비고·핸드오프

- **파이프라인 이슈 해결**: Blender 5.2 슬롯 액션 시스템에서 `action.fcurves` 폐지 → `layers/strips/channelbags` 경유로 fcurve 접근하도록 툴킷 대응. 클립은 파츠별 액션→NLA 트랙(클립명) push down 후 `export_animation_mode='NLA_TRACKS'`로 병합 export.
- **강등 0건**: 클립 제작 실패로 정적 강등된 에셋 없음. 전 필수 클립 정상 내장.
- **재호출 시**: 특정 키/불량 판정 키만 재제작. 툴킷은 `scratchpad/td_kit.py`(assembler: finish_tower/finish_enemy/anim_rel 등). 스타일 전면 교체·팔레트 개정 시에만 전량 재제작.

---

## [증분 2026-07-31] 스킨 패스 G1 파일럿 — tower_arrow_lv1

`td3d-texture-skin` 신설 후 첫 파일럿. 형태는 손대지 않고 표면만 얹었다(원본 GLB 재임포트 → UV 아틀라스 → Cycles 베이크 → 텍스처 임베드 재export).

| 시안 | 기법 | GLB | 텍스처 | 머티리얼 | 클립 | 노드명 | 근접 체감 | 게임거리 체감 |
|---|---|---|---|---|---|---|---|---|
| ORIG | 단색 flat | 25KB | 0장 | 5 | attack,idle | 기준 | — | — |
| A | AO+커브처+노이즈 | 194KB | 1장(512) | 1 | 보존 ✔ | 동일 ✔ | 미미 | **거의 없음** |
| B | A+재질 패턴+상단광 | 216KB | 1장(512) | 1 | 보존 ✔ | 동일 ✔ | 뚜렷 | 미미 |
| C | roughness 분리(텍스처 없음) | 25KB | 0장 | 5 | 보존 ✔ | 동일 ✔ | 약함 | 약함 |
| **D** | B+대면적 높이 그라디언트 | 211KB | 1장(512) | 1 | 보존 ✔ | 동일 ✔ | **가장 뚜렷** | 약간 |
| **D256** | D를 256px로 | **88KB** | 1장(256) | 1 | 보존 ✔ | 동일 ✔ | D와 육안 동일 | 약간 |

### 판정 근거 (스크린샷)
- `_workspace/shots/COMPARE_skin_pilot.png` — 근접 4종 + 게임 실화면 크롭(1x/2.5x)
- `_workspace/shots/COMPARE_atlas_res.png` — 512 vs 256 아틀라스
- `_workspace/shots/COMPARE_icon.png` — 상점 아이콘 256px (텍스처 수혜가 가장 큰 구간)

### 실측 결론
1. **디테일이 잘수록 축소에서 먼저 죽는다.** AO·커브처·노이즈는 게임 거리(에셋 세로 55~90px)에서 소멸. 살아남은 유일한 항은 대면적 명암(grad).
2. **스킨의 실질 수혜 구간은 상점 아이콘·근접 연출**이고 플레이 화면 기여는 작다. 플레이 화면 퀄리티는 스킨보다 형태·색 블로킹·카메라가 지배한다.
3. **256px이 규격.** 512 대비 육안 차이 없음, 용량 42%. 27키 전량 적용 추정 총량 ~2.7MB(상한 6MB).
4. metallic은 0.25 이하로 묶는다 — 런타임에 환경맵이 없어 metallic이 높으면 오히려 어두워진다.

### 게이트 (A-5) 결과
전 시안 클립 `attack,idle` 보존, 노드 이름 원본 동일(`_base`/`_anim`/`_turret`), 텍스처 임베드(외부 참조 0), 브라우저 로드 27키 성공·폴백 0·콘솔 에러 0.

### 현재 적용 상태
- `assets/models/towers/tower_arrow_lv1.glb` = **D256 적용본**, 아이콘도 재렌더
- 원본 백업: `assets/models_pre_skin/towers/tower_arrow_lv1.glb`, `assets/icons_pre_skin/tower_arrow_lv1.png`
- 파일럿 산출: `_workspace/skin_pilot/tower_arrow_lv1_{A,B,C,D,D256}.glb`

### [증분 2] 생성 텍스처 시안 E — codex-image 연계

프로시저럴 노드로는 판자 이음매·석재 마모·리벳 같은 손그림 질감을 못 만든다. `codex-image` 스킬로 시임리스 재질 텍스처 3장(1024px: 목재·석재·금속, 팔레트 hex를 프롬프트에 명시)을 생성해 박스 프로젝션으로 얹고 아틀라스에 구웠다.

| 시안 | 모드 | 아틀라스 | GLB | 근접 체감 | 게임거리 체감 |
|---|---|---|---|---|---|
| E | value(명암 변조) | 256 | 84KB | 약함 — 시안 D와 비슷 | 미미 |
| E2 | value 강 | 512 | 225KB | 중간 | 미미 |
| E3 | **color(생성 색 그대로)** | 512 | 289KB | **가장 뚜렷** | 약간 |
| **E3s** | color | 256 | **107KB** | E3와 근접 | 약간 |

- **소스 텍스처는 GLB에 안 실린다.** 1024 소스를 써도 최종은 구워진 256 아틀라스 1장. 생성 텍스처를 쓰는 근거.
- **아틀라스 해상도가 디테일 상한**: 소스 1024 → 256 아틀라스에서 파츠당 40~60px. 큰 패턴으로 생성해야 살아남는다.
- `mode='value'`는 팔레트를 100% 지키지만 체감이 프로시저럴과 비슷하다. `mode='color'`가 눈에 띄며, 팔레트는 **생성 프롬프트에 hex를 넣어** 소스 단계에서 지켰다.
- 소스 3장은 `_workspace/skin_pilot/tex_{wood,stone,metal}.png`에 보관 — 27키 롤아웃에 그대로 재사용 가능(재생성 불필요).

**현재 적용:** `assets/models/towers/tower_arrow_lv1.glb` = E3s(107KB), 아이콘 재렌더 완료. 게임 로드 27키 성공·폴백 0·콘솔 에러 0.
**비교 시트:** `_workspace/shots/COMPARE_gentex.png`(근접 5종), `COMPARE_final.png`(게임 1x/2.75x + 아이콘)

### [증분 3] 전량 롤아웃 (G3~G4) — 23키

채택 시안: **E `mode='detail'`** — 생성 텍스처의 무늬만 쓰고 색상은 팔레트가 지배(텍스처를 자기 평균색으로 나눠 1 주변으로 재중심화 후 팔레트 색에 곱함). 전 에셋 45종 머티리얼이 청동·수정·초록 등 제각각이라 `mode='color'`는 전량 적용 불가.

| 카테고리 | 키 | 텍스처 배율 | 아이콘 | 결과 |
|---|---|---|---|---|
| 타워 | 12 | scale 1.2 | 12장 재렌더 | 66~104KB/키 |
| 적 | 5 | scale 1.6 | — | 103~122KB/키 |
| 장식 | 6 | scale 2.0 | — | 41~77KB/키 |
| 투사체 | 4 | — | — | **의도적 제외**(화면상 10px 미만) |

재질 매핑은 머티리얼 이름 기반(`guess_pattern`) — wood/stone/metal/foliage/hide/crystal + **glow(제외 분류)**.

**롤아웃 중 적발한 결함 1건 (P1, 수정 완료)**
- 증상: `collapse_to_atlas`가 발광 머티리얼까지 아틀라스로 병합 → `emissiveFactor`·`emissiveStrength`가 통째로 소실. cannon_lv3 `ember`(강도 5)가 첫 배치에서 사라졌다.
- 영향 범위: Lv3 광채(ember/arcglow/arccore/frostcore), goal_crystal 발광, 적 눈빛(eye/redeye), 골렘 lava — 게임의 시그니처 연출 전부.
- 원인: 베이크(DIFFUSE/COLOR)는 발광을 담지 않으므로 아틀라스로 복원되지 않는다.
- 수정: glow 분류 머티리얼은 스킨·병합에서 제외하고 원본 머티리얼을 슬롯에 보존. 슬롯 목록·순서는 유지하고 머티리얼만 교체(폴리곤 material_index 보호). 첫 배치 6키 재작업.
- 재발 방지: QA A-5에 3b(발광 보존) 항목 신설 — 스크린샷 육안으로는 놓치기 쉬워 GLB 파싱으로 검증한다.

**게이트 결과(23키 전수)**: 클립 이름 집합 원본과 동일 ✔ / 노드 이름 동일 ✔ / 텍스처 임베드·외부 참조 0 ✔ / 발광 수 원본 이상 ✔ / 키당 증가분 ≤200KB ✔
**총량**: 0.69MB → **2.01MB** (상한 6MB)
**게임 검증**: 타워 4종 배치 + 웨이브 1 진행, 로드 27키 성공·폴백 0·콘솔 에러 0(favicon 404 제외). `_workspace/shots/rollout_ingame.png`, `COMPARE_rollout.png`
