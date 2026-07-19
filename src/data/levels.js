/**
 * @module data/levels (map-designer) ── 로직 이식 (../tower-defense/src/data/levels.js)
 *   adapted: tileSize 64→1, animDecos 폐지. 좌표(tiles/waypoints/entrance/goal/decoTiles) 문자 단위 불변(AC-21).
 * 스테이지 맵 데이터 5개. 스키마 계약 §3.6. **순수 데이터 — three import 금지.**
 *
 * @typedef {{col:number, row:number}} Cell
 * @typedef {Object} LevelDef
 * @property {string} id        'crystal_valley'|'bramble_fork'|'twin_snake'|'narrow_gate'|'last_ridge' (순서=stageIndex 0~4)
 * @property {string} name @property {string} nameKo
 * @property {number} cols(15) @property {number} rows(10)
 * @property {number} tileSize  **1** (1타일=1unit — 원본 64에서 변경). grid.TILE_SIZE와 일치.
 * @property {number[][]} tiles number[10][15] 행 우선. 값 grid.TILE(0=GRASS,1=PATH,2=DECO). 좌표 무단위 — 불변.
 * @property {Cell[]} waypoints 경로 타일 중심 순서. [0]=입구(col 0), [끝]=도착(col 14). 좌표 불변.
 * @property {Cell} entrance    = waypoints[0] (cave_entrance 배치)
 * @property {Cell} goal        = waypoints[끝] (goal_crystal 배치)
 * @property {{col:number,row:number,key:string}[]} decoTiles  DECO 셀 렌더 키(deco_* — §4.5). 미목록 DECO는 deco_rock 폴백.
 * @property {{color:string, alpha:number}|null} [tint]  (선택) 전역 색조 → scene/lights.applyTint(순수 시각).
 * @property {{col:number,row:number,family:'water'|'dirt'|'cliff'|'lava'}[]} [terrain] (선택) 지형 스킨 → mapview 타일 시각. 건설 판정 무영향.
 *   ── animDecos 필드는 3D에서 폐지: idle 클립 있는 GLB(deco_bush·deco_crystal_shard·goal_crystal)는 mapview가 자동 재생.
 *
 * 정합성 구속(path.validateLevel): tiles의 PATH 집합 == waypoints 통과 타일 집합.
 * LEVELS[0] 불변 게이트(AC-21): crystal_valley의 tiles·waypoints·decoTiles를 원본에서 좌표 복사(수정 금지).
 *
 * 경로 총 길이(세그먼트 = 정수 타일 수, world unit = 원본 px ÷ 64):
 *   crystal_valley 27u(1728px) < bramble_fork 40u(2560) < twin_snake 43u(2752) < narrow_gate 56u(3584) < last_ridge 70u(4480).
 *   난이도는 경로 기하로 점진 상승. GRASS 건설 셀: 113 > 102 > 100 > 89 > 79 (건설 압박 점진 상승).
 */

/** @type {LevelDef[]} 길이 5 */
export const LEVELS = [
  // ══════════════════════════════════════════════════════════════════════
  // [0] 수정 골짜기 (Crystal Valley) — 27u(1728px), PATH 28
  //   경로: (0,2)→(4,2)→(4,7)→(8,7)→(8,2)→(12,2)→(12,5)→(14,5)
  //   킬존 A:(6,5) 중심 포켓 / B:(10,3) 중심 포켓 / 보너스 (13,4). tint:null(밝은 대낮 원색)
  // ══════════════════════════════════════════════════════════════════════
  {
    id: 'crystal_valley',
    name: 'Crystal Valley',
    nameKo: '수정 골짜기',
    cols: 15,
    rows: 10,
    tileSize: 1,
    // 0=GRASS(건설 가능) 1=PATH 2=DECO(장식, 건설 불가)
    tiles: [
      [0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 2, 2], // row 0
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 1
      [1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0], // row 2  입구→ / col8 상행 / →col12
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], // row 3
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], // row 4
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1], // row 5  col12 하행 → 수정(14,5)
      [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0], // row 6
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0], // row 7  col4 하행 → col8
      [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2], // row 8
      [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0]  // row 9
    ],
    waypoints: [
      { col: 0, row: 2 },   // 입구 (좌측 가장자리)
      { col: 4, row: 2 },
      { col: 4, row: 7 },
      { col: 8, row: 7 },
      { col: 8, row: 2 },
      { col: 12, row: 2 },
      { col: 12, row: 5 },
      { col: 14, row: 5 }   // 도착 수정 (우측 가장자리)
    ],
    entrance: { col: 0, row: 2 },
    goal: { col: 14, row: 5 },
    decoTiles: [
      { col: 2, row: 0, key: 'deco_rock' },
      { col: 13, row: 0, key: 'deco_rock' },
      { col: 1, row: 8, key: 'deco_rock' },
      { col: 10, row: 9, key: 'deco_rock' },
      { col: 6, row: 0, key: 'deco_bush' },
      { col: 14, row: 0, key: 'deco_crystal_shard' },
      { col: 0, row: 6, key: 'deco_flowers' },
      { col: 0, row: 9, key: 'deco_bush' },
      { col: 14, row: 8, key: 'deco_crystal_shard' }
    ],
    tint: null
  },

  // ══════════════════════════════════════════════════════════════════════
  // [1] 덤불 갈림길 (Bramble Fork) — 40u(2560px), PATH 41
  //   경로: (0,1)→(12,1)→(12,4)→(2,4)→(2,7)→(14,7). 3단 지그재그.
  //   킬존 A:(10,3) 3중 커버 / B:(4,5) 3중 커버. tint:오후 누런 톤
  // ══════════════════════════════════════════════════════════════════════
  {
    id: 'bramble_fork',
    name: 'Bramble Fork',
    nameKo: '덤불 갈림길',
    cols: 15,
    rows: 10,
    tileSize: 1,
    tiles: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2], // row 0
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], // row 1  입구→ row1 레일 → col12
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], // row 2  col12 하행
      [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2], // row 3
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], // row 4  col2 ← row4 레일 ← col12
      [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 5  col2 하행
      [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 6
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // row 7  col2 → row7 레일 → 도착(14,7)
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 8
      [0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 2, 0]  // row 9
    ],
    waypoints: [
      { col: 0, row: 1 },
      { col: 12, row: 1 },
      { col: 12, row: 4 },
      { col: 2, row: 4 },
      { col: 2, row: 7 },
      { col: 14, row: 7 }
    ],
    entrance: { col: 0, row: 1 },
    goal: { col: 14, row: 7 },
    decoTiles: [
      { col: 14, row: 0, key: 'deco_bush' },
      { col: 0, row: 3, key: 'deco_flowers' },
      { col: 14, row: 3, key: 'deco_bush' },
      { col: 2, row: 9, key: 'deco_rock' },
      { col: 6, row: 9, key: 'deco_flowers' },
      { col: 10, row: 9, key: 'deco_bush' },
      { col: 13, row: 9, key: 'deco_rock' }
    ],
    tint: { color: '#d9a441', alpha: 0.12 },
    // 흙/모래 전이 — 하단 개방 밴드 2패치(전부 GRASS 셀, 코스메틱·건설 가능 유지). 경로·DECO·킬존 회피.
    terrain: [
      { col: 3, row: 8, family: 'dirt' }, { col: 4, row: 8, family: 'dirt' }, { col: 5, row: 8, family: 'dirt' },
      { col: 3, row: 9, family: 'dirt' }, { col: 4, row: 9, family: 'dirt' }, { col: 5, row: 9, family: 'dirt' },
      { col: 7, row: 8, family: 'dirt' }, { col: 8, row: 8, family: 'dirt' }, { col: 9, row: 8, family: 'dirt' },
      { col: 7, row: 9, family: 'dirt' }, { col: 8, row: 9, family: 'dirt' }, { col: 9, row: 9, family: 'dirt' }
    ]
  },

  // ══════════════════════════════════════════════════════════════════════
  // [2] 뒤엉킨 길 (Twin Snake) — 43u(2752px), PATH 44
  //   경로: (0,3)→(7,3)→(7,1)→(12,1)→(12,6)→(2,6)→(2,8)→(14,8). 이중 굴곡.
  //   킬존 A:(4,7) 3중 커버 / B:(11,7) 커버. tint:청록 흐린 하늘
  // ══════════════════════════════════════════════════════════════════════
  {
    id: 'twin_snake',
    name: 'Twin Snake',
    nameKo: '뒤엉킨 길',
    cols: 15,
    rows: 10,
    tileSize: 1,
    tiles: [
      [0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 0
      [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0], // row 1  col7 상행 → row1 짧은 레일 → col12
      [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0], // row 2
      [1, 1, 1, 1, 1, 1, 1, 1, 0, 2, 0, 0, 1, 0, 0], // row 3  입구→ row3 레일 → col7
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 1, 0, 0], // row 4  col12 하행
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2], // row 5
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], // row 6  col2 ← row6 긴 레일 ← col12
      [2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 7  col2 하행
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // row 8  col2 → row8 레일 → 도착(14,8)
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]  // row 9
    ],
    waypoints: [
      { col: 0, row: 3 },
      { col: 7, row: 3 },
      { col: 7, row: 1 },
      { col: 12, row: 1 },
      { col: 12, row: 6 },
      { col: 2, row: 6 },
      { col: 2, row: 8 },
      { col: 14, row: 8 }
    ],
    entrance: { col: 0, row: 3 },
    goal: { col: 14, row: 8 },
    decoTiles: [
      { col: 9, row: 3, key: 'deco_crystal_shard' },
      { col: 10, row: 4, key: 'deco_crystal_shard' },
      { col: 1, row: 0, key: 'deco_bush' },
      { col: 4, row: 0, key: 'deco_flowers' },
      { col: 0, row: 7, key: 'deco_rock' },
      { col: 14, row: 5, key: 'deco_bush' }
    ],
    tint: { color: '#3a7d8c', alpha: 0.16 },
    // 물 패밀리 — 기존 DECO 셀에만(건설 판정 불변, AC-56). 이 셀들의 정적 deco는 물로 대체(장식 미표시).
    terrain: [
      { col: 9, row: 3, family: 'water' },
      { col: 10, row: 4, family: 'water' },
      { col: 0, row: 7, family: 'water' },
      { col: 14, row: 5, family: 'water' }
    ]
  },

  // ══════════════════════════════════════════════════════════════════════
  // [3] 비좁은 관문 (Narrow Gate) — 56u(3584px), PATH 57
  //   경로: (0,1)→(2,1)↓(2,8)→(4,8)↑(4,1)→… 6개 세로 레일 지그재그 → (14,1). GRASS 89(밀도↓).
  //   킬존 A:(5,3) 두 레일 동시 커버 / B:(9,3). tint:어둑한 회청 저녁
  // ══════════════════════════════════════════════════════════════════════
  {
    id: 'narrow_gate',
    name: 'Narrow Gate',
    nameKo: '비좁은 관문',
    cols: 15,
    rows: 10,
    tileSize: 1,
    tiles: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 0
      [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1], // row 1  상단 연결부
      [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0], // row 2  세로 레일 col2·4·6·8·10·12
      [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0], // row 3
      [2, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 2], // row 4
      [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0], // row 5
      [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0], // row 6
      [2, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 2], // row 7
      [0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0], // row 8  하단 연결부
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]  // row 9
    ],
    waypoints: [
      { col: 0, row: 1 },
      { col: 2, row: 1 },
      { col: 2, row: 8 },
      { col: 4, row: 8 },
      { col: 4, row: 1 },
      { col: 6, row: 1 },
      { col: 6, row: 8 },
      { col: 8, row: 8 },
      { col: 8, row: 1 },
      { col: 10, row: 1 },
      { col: 10, row: 8 },
      { col: 12, row: 8 },
      { col: 12, row: 1 },
      { col: 14, row: 1 }
    ],
    entrance: { col: 0, row: 1 },
    goal: { col: 14, row: 1 },
    decoTiles: [
      { col: 0, row: 4, key: 'deco_rock' },
      { col: 14, row: 4, key: 'deco_crystal_shard' },
      { col: 0, row: 7, key: 'deco_rock' },
      { col: 14, row: 7, key: 'deco_rock' }
    ],
    tint: { color: '#3d4a6b', alpha: 0.24 },
    // 절벽/바위 지대 — 병목의 '벽'을 좌우 가장자리 DECO 셀에 융기 타일로 표현. 정적 deco는 절벽으로 대체.
    terrain: [
      { col: 0, row: 4, family: 'cliff' }, { col: 14, row: 4, family: 'cliff' },
      { col: 0, row: 7, family: 'cliff' }, { col: 14, row: 7, family: 'cliff' }
    ]
  },

  // ══════════════════════════════════════════════════════════════════════
  // [4] 최후의 능선 (Last Ridge) — 70u(4480px), PATH 71 — 최장. 5단 서펜타인.
  //   경로: (0,0)→(13,0)↓(13,2)→(1,2)↓(1,4)→(13,4)↓(13,6)→(1,6)↓(1,8)→(14,8). GRASS 79(최저 밀도).
  //   킬존 A:(3,3) / B:(11,5) 두 레일 커버. tint:어두운 자주+용암 밤(최강 오버레이)
  // ══════════════════════════════════════════════════════════════════════
  {
    id: 'last_ridge',
    name: 'Last Ridge',
    nameKo: '최후의 능선',
    cols: 15,
    rows: 10,
    tileSize: 1,
    tiles: [
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0], // row 0  입구(0,0)→ row0 레일 → col13
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], // row 1  col13 하행
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0], // row 2  col13 ← row2 레일 ← col1
      [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 3  col1 하행
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0], // row 4  col1 → row4 레일 → col13
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], // row 5  col13 하행
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0], // row 6  col13 ← row6 레일 ← col1
      [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // row 7  col1 하행
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], // row 8  col1 → row8 레일 → 도착(14,8)
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]  // row 9
    ],
    waypoints: [
      { col: 0, row: 0 },
      { col: 13, row: 0 },
      { col: 13, row: 2 },
      { col: 1, row: 2 },
      { col: 1, row: 4 },
      { col: 13, row: 4 },
      { col: 13, row: 6 },
      { col: 1, row: 6 },
      { col: 1, row: 8 },
      { col: 14, row: 8 }
    ],
    entrance: { col: 0, row: 0 },
    goal: { col: 14, row: 8 },
    // 서펜타인이 필드를 촘촘히 채워 외곽 GRASS 여백이 없다 — decoTiles 없음(빈 배열).
    decoTiles: [],
    tint: { color: '#5a1d3a', alpha: 0.32 },
    // 화산 능선 — lava(가로 레일 도로) + cliff(세로 연결부) PATH 스킨 + dirt(하단 여백 GRASS 화산재).
    // 전부 순수 시각: waypoints·PATH·GRASS 건설셀 집합 불변(sim 무영향). PATH lava/cliff는 방향 타일 위 accent.
    terrain: [
      { col: 0, row: 0, family: 'lava' }, { col: 1, row: 0, family: 'lava' }, { col: 2, row: 0, family: 'lava' }, { col: 3, row: 0, family: 'lava' }, { col: 4, row: 0, family: 'lava' }, { col: 5, row: 0, family: 'lava' }, { col: 6, row: 0, family: 'lava' }, { col: 7, row: 0, family: 'lava' }, { col: 8, row: 0, family: 'lava' }, { col: 9, row: 0, family: 'lava' }, { col: 10, row: 0, family: 'lava' }, { col: 11, row: 0, family: 'lava' }, { col: 12, row: 0, family: 'lava' }, { col: 13, row: 0, family: 'lava' }, // row0 용융 선반
      { col: 13, row: 1, family: 'cliff' }, // row1 암벽 연결부
      { col: 1, row: 2, family: 'lava' }, { col: 2, row: 2, family: 'lava' }, { col: 3, row: 2, family: 'lava' }, { col: 4, row: 2, family: 'lava' }, { col: 5, row: 2, family: 'lava' }, { col: 6, row: 2, family: 'lava' }, { col: 7, row: 2, family: 'lava' }, { col: 8, row: 2, family: 'lava' }, { col: 9, row: 2, family: 'lava' }, { col: 10, row: 2, family: 'lava' }, { col: 11, row: 2, family: 'lava' }, { col: 12, row: 2, family: 'lava' }, { col: 13, row: 2, family: 'lava' }, // row2 용융 선반
      { col: 1, row: 3, family: 'cliff' }, // row3 암벽 연결부
      { col: 1, row: 4, family: 'lava' }, { col: 2, row: 4, family: 'lava' }, { col: 3, row: 4, family: 'lava' }, { col: 4, row: 4, family: 'lava' }, { col: 5, row: 4, family: 'lava' }, { col: 6, row: 4, family: 'lava' }, { col: 7, row: 4, family: 'lava' }, { col: 8, row: 4, family: 'lava' }, { col: 9, row: 4, family: 'lava' }, { col: 10, row: 4, family: 'lava' }, { col: 11, row: 4, family: 'lava' }, { col: 12, row: 4, family: 'lava' }, { col: 13, row: 4, family: 'lava' }, // row4 용융 선반
      { col: 13, row: 5, family: 'cliff' }, // row5 암벽 연결부
      { col: 1, row: 6, family: 'lava' }, { col: 2, row: 6, family: 'lava' }, { col: 3, row: 6, family: 'lava' }, { col: 4, row: 6, family: 'lava' }, { col: 5, row: 6, family: 'lava' }, { col: 6, row: 6, family: 'lava' }, { col: 7, row: 6, family: 'lava' }, { col: 8, row: 6, family: 'lava' }, { col: 9, row: 6, family: 'lava' }, { col: 10, row: 6, family: 'lava' }, { col: 11, row: 6, family: 'lava' }, { col: 12, row: 6, family: 'lava' }, { col: 13, row: 6, family: 'lava' }, // row6 용융 선반
      { col: 1, row: 7, family: 'cliff' }, // row7 암벽 연결부
      { col: 1, row: 8, family: 'lava' }, { col: 2, row: 8, family: 'lava' }, { col: 3, row: 8, family: 'lava' }, { col: 4, row: 8, family: 'lava' }, { col: 5, row: 8, family: 'lava' }, { col: 6, row: 8, family: 'lava' }, { col: 7, row: 8, family: 'lava' }, { col: 8, row: 8, family: 'lava' }, { col: 9, row: 8, family: 'lava' }, { col: 10, row: 8, family: 'lava' }, { col: 11, row: 8, family: 'lava' }, { col: 12, row: 8, family: 'lava' }, { col: 13, row: 8, family: 'lava' }, { col: 14, row: 8, family: 'lava' }, // row8 용융 선반
      { col: 2, row: 9, family: 'dirt' }, { col: 3, row: 9, family: 'dirt' }, { col: 4, row: 9, family: 'dirt' }, { col: 5, row: 9, family: 'dirt' }, // 좌측 화산재
      { col: 9, row: 9, family: 'dirt' }, { col: 10, row: 9, family: 'dirt' }, { col: 11, row: 9, family: 'dirt' }, { col: 12, row: 9, family: 'dirt' }  // 우측 화산재
    ]
  }
];

/** @deprecated 하위 호환 — LEVELS[0] 별칭. 신규 코드는 LEVELS 사용. */
export const LEVEL = LEVELS[0];
