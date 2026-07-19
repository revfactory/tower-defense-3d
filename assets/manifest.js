/**
 * @module assets/manifest (system-architect 소유 — 키·클립·경로 추가/변경은 승인 필수)
 * 3D 에셋 키 → GLB 경로·클립 목록·아이콘 경로 **단일 출처**.
 * 계약: _workspace/02_architect_architecture.md §GLB 키·클립 표.
 * asset-modeler(제작)와 뷰 개발자(entityview/mapview)가 **같은 키**를 쓰는 유일한 근거.
 *
 * 총 27 GLB 키 (v1.1 — 타일 9키 프루닝, §계약 변경 이력 D2 판정):
 *   타워 12 (tower_{arrow,cannon,frost,arcane}_lv{1,2,3}) — clips: ['idle','attack']
 *   적    5 (enemy_{goblin,orc,steel_brute,wasp_runner,stone_golem}) — clips: ['walk'] (+선택 'death')
 *   투사체 4 (proj_{arrow,cannonball,frost_orb,arcane_bolt}) — clips: []
 *   장식/오브젝트 6 (deco_rock·deco_bush·deco_flowers·deco_crystal_shard·goal_crystal·cave_entrance)
 *     — 선택 ambient 'idle' 클립: goal_crystal(광채 맥동), deco_bush(흔들림), deco_crystal_shard(글린트)
 * 아이콘 12: 타워 12키 각각의 3/4 뷰 렌더(256px, 투명 PNG) → assets/icons/{key}.png
 *
 * ★ 바닥 타일은 GLB가 아니다 (판정 D2, 2026-07-19 — qa-engineer 제기).
 *   바닥은 view/mapview.js가 표면 종류별 InstancedMesh(프로시저럴 BoxGeometry)로 구성한다:
 *   건설 셀=거터(0.94, 그리드 가독) / 솔리드 지형(water/cliff/lava)=풀 박스(1.0, 높이·발광으로 건설 불가 시각).
 *   근거: ① 드로우콜 예산(AC-42) — 150타일을 표면당 InstancedMesh 1개(~7 드로우콜) / ② 건설 가부 가독성
 *   (AC-08) 코드 제어 높이가 병렬 제작 GLB보다 신뢰도 높음 / ③ flat-shaded 박스가 AC-32 census 충족 /
 *   ④ 어떤 AC도 타일 GLB 로드를 강제 안 함(AC-41 프리미티브 허용). GLB = 실루엣 있는 개별 오브젝트만.
 *   향후 GDD §12 '스테이지별 테마 타일셋'(후순위) 착수 시 §변경 절차로 타일 키 재도입 가능.
 *
 * 필수 애니 클립 총 29 = 타워 idle/attack 24 + 적 walk 5.
 *   (선택: 적 death 5, ambient idle 3 — 부재 시 뷰가 절차 트윈으로 강등, 게임 진행 무관.)
 *
 * 값 형식 (§GLB 키·클립 표):
 *   MODELS[key] = { url: '상대경로.glb', clips: ['clip', ...] }
 *     - clips = 이 GLB가 **반드시** 내장해야 하는 클립 이름 목록(뷰는 probe하지 않는다 — 매니페스트가 유일 근거).
 *     - 클립이 비면 뷰는 절차 트윈(idle 미세 바운스 등)으로 강등(§로더 폴백·클립 강등 계약).
 *   ICONS[key] = '상대경로.png'
 *
 * 경로 규칙 (§배포 계약): 전부 상대 경로(선행 / 금지), 소문자 snake_case — Pages 대소문자 구분.
 *
 * 프리미티브 폴백 (키 접두사 기준, src/core/assets.js §로더 폴백):
 *   tower_*        = 파란 박스 스택(레벨↑ 높이↑)
 *   enemy_*        = 빨간 캡슐(size 힌트 스케일)
 *   proj_*         = 노란 구
 *   deco_*·goal_*·cave_* = 회색 박스
 *   GLB 로드 실패·파일 부재 시 위 폴백 + 콘솔 경고 1회. 게임은 에셋 없이도 실행(AC-41).
 *   (tile_* 폴백 없음 — 바닥은 mapview 프로시저럴 전용, getModel 미경유. core/assets에서 tile_* 분기 제거.)
 */

/** 카테고리별 GLB 하위 경로. asset-modeler 산출 위치와 1:1. */
// towers/, enemies/, projectiles/, map/, deco/  (assets/models/ 하위)

/**
 * @typedef {Object} ModelEntry
 * @property {string} url       GLB 상대 경로
 * @property {string[]} clips   내장 필수 클립 이름 목록 (없으면 [] — 정적 또는 절차 트윈 강등)
 */

/** @type {Record<string, ModelEntry>} */
export const MODELS = {
  // ── 타워 (12) — clips: idle(루프)·attack(one-shot). 레벨↑=높이↑ (§GDD D6) ──
  tower_arrow_lv1:  { url: 'assets/models/towers/tower_arrow_lv1.glb',  clips: ['idle', 'attack'] },
  tower_arrow_lv2:  { url: 'assets/models/towers/tower_arrow_lv2.glb',  clips: ['idle', 'attack'] },
  tower_arrow_lv3:  { url: 'assets/models/towers/tower_arrow_lv3.glb',  clips: ['idle', 'attack'] },
  tower_cannon_lv1: { url: 'assets/models/towers/tower_cannon_lv1.glb', clips: ['idle', 'attack'] },
  tower_cannon_lv2: { url: 'assets/models/towers/tower_cannon_lv2.glb', clips: ['idle', 'attack'] },
  tower_cannon_lv3: { url: 'assets/models/towers/tower_cannon_lv3.glb', clips: ['idle', 'attack'] },
  tower_frost_lv1:  { url: 'assets/models/towers/tower_frost_lv1.glb',  clips: ['idle', 'attack'] },
  tower_frost_lv2:  { url: 'assets/models/towers/tower_frost_lv2.glb',  clips: ['idle', 'attack'] },
  tower_frost_lv3:  { url: 'assets/models/towers/tower_frost_lv3.glb',  clips: ['idle', 'attack'] },
  tower_arcane_lv1: { url: 'assets/models/towers/tower_arcane_lv1.glb', clips: ['idle', 'attack'] },
  tower_arcane_lv2: { url: 'assets/models/towers/tower_arcane_lv2.glb', clips: ['idle', 'attack'] },
  tower_arcane_lv3: { url: 'assets/models/towers/tower_arcane_lv3.glb', clips: ['idle', 'attack'] },

  // ── 적 (5) — clips: walk(루프). 선택 death. 크기 위계: goblin 0.5u ↔ boss 1.6u (§GDD §6) ──
  enemy_goblin:      { url: 'assets/models/enemies/enemy_goblin.glb',      clips: ['walk'] },
  enemy_orc:         { url: 'assets/models/enemies/enemy_orc.glb',         clips: ['walk'] },
  enemy_steel_brute: { url: 'assets/models/enemies/enemy_steel_brute.glb', clips: ['walk'] },
  enemy_wasp_runner: { url: 'assets/models/enemies/enemy_wasp_runner.glb', clips: ['walk'] },
  enemy_stone_golem: { url: 'assets/models/enemies/enemy_stone_golem.glb', clips: ['walk'] }, // 보스

  // ── 투사체 (4) — 정적 메쉬. 궤적·트레일은 뷰/fx가 절차 처리 ──
  proj_arrow:      { url: 'assets/models/projectiles/proj_arrow.glb',      clips: [] },
  proj_cannonball: { url: 'assets/models/projectiles/proj_cannonball.glb', clips: [] },
  proj_frost_orb:  { url: 'assets/models/projectiles/proj_frost_orb.glb',  clips: [] },
  proj_arcane_bolt:{ url: 'assets/models/projectiles/proj_arcane_bolt.glb',clips: [] },

  // ── 바닥 타일 = GLB 아님 (판정 D2, qa-engineer 제기). view/mapview.js가 표면 종류별 InstancedMesh(프로시저럴)로 구성. ──
  //    잔디/길/물/절벽/용암/흙 표면은 색·높이·emissive 머티리얼로 표현(flat-shaded, 팔레트 락 — AC-32).
  //    건설 셀=거터(0.94, 그리드 가독) / 솔리드 지형=풀 박스(1.0). 향후 GDD §12 테마 타일셋 착수 시에만 §변경 절차로 재도입.

  // ── 장식·오브젝트 (6) — 일부 ambient idle 클립(부재 시 절차 트윈 강등). 실루엣 있는 개별 오브젝트라 GLB 유지 ──
  deco_rock:          { url: 'assets/models/deco/deco_rock.glb',          clips: [] },
  deco_bush:          { url: 'assets/models/deco/deco_bush.glb',          clips: ['idle'] }, // 선택: 흔들림
  deco_flowers:       { url: 'assets/models/deco/deco_flowers.glb',       clips: [] },
  deco_crystal_shard: { url: 'assets/models/deco/deco_crystal_shard.glb', clips: ['idle'] }, // 선택: 글린트
  goal_crystal:       { url: 'assets/models/deco/goal_crystal.glb',       clips: ['idle'] }, // 도착점: 광채 맥동(전 5맵)
  cave_entrance:      { url: 'assets/models/deco/cave_entrance.glb',      clips: [] },        // 스폰 지점
};

/**
 * 상점·정보 패널 아이콘 (타워 12키 3/4 뷰 렌더 — GDD §5). shop은 lv1 4종, panel은 현재 레벨 키 사용.
 * 부재 시 ui가 텍스트/색 뱃지로 강등(§DOM/UI 계약) — 아이콘 없이도 상점 동작.
 * @type {Record<string, string>}
 */
export const ICONS = {
  tower_arrow_lv1:  'assets/icons/tower_arrow_lv1.png',
  tower_arrow_lv2:  'assets/icons/tower_arrow_lv2.png',
  tower_arrow_lv3:  'assets/icons/tower_arrow_lv3.png',
  tower_cannon_lv1: 'assets/icons/tower_cannon_lv1.png',
  tower_cannon_lv2: 'assets/icons/tower_cannon_lv2.png',
  tower_cannon_lv3: 'assets/icons/tower_cannon_lv3.png',
  tower_frost_lv1:  'assets/icons/tower_frost_lv1.png',
  tower_frost_lv2:  'assets/icons/tower_frost_lv2.png',
  tower_frost_lv3:  'assets/icons/tower_frost_lv3.png',
  tower_arcane_lv1: 'assets/icons/tower_arcane_lv1.png',
  tower_arcane_lv2: 'assets/icons/tower_arcane_lv2.png',
  tower_arcane_lv3: 'assets/icons/tower_arcane_lv3.png',
};

/**
 * 하위 호환/편의 별칭. MANIFEST = MODELS (기존 명명 습관 흡수). 신규 코드는 MODELS/ICONS 사용.
 * @deprecated MODELS를 직접 쓸 것.
 */
export const MANIFEST = MODELS;
