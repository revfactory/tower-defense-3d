/**
 * @module map/grid (map-designer) ── 로직 이식 (../tower-defense/src/map/grid.js, adapted: TILE_SIZE 64→1, px→world {x,z})
 * 좌표 변환·타일 조회·점유 원장의 단일 소유자. 계약 §5.1. **순수 로직 — three import 금지.**
 * 그리드 15열×10행, 1타일 = 1 world unit. 원점 = (0,0) 타일 좌상단 = world (0,0). 필드 x∈[0,15], z∈[0,10].
 * 다른 모듈은 자체 변환식을 만들지 말고 반드시 gridToWorld/worldToGrid를 사용한다.
 *
 * 이식 지침: 원본 로직 유지. gridToPx→gridToWorld({x,z}=col+0.5,row+0.5), pxToGrid→worldToGrid(floor).
 *   TILE_SIZE 64→1. tileAt/inBounds/isBuildable/occupy/release/initGrid는 그리드 좌표 무단위 — 원본 동일.
 */

/** 타일 한 변 = 1 world unit. */
export const TILE_SIZE = 1;
/** 그리드 열 수. */
export const COLS = 15;
/** 그리드 행 수. */
export const ROWS = 10;

/** 타일 종류. LEVEL.tiles의 값 도메인. GRASS만 건설 가능. */
export const TILE = { GRASS: 0, PATH: 1, DECO: 2 };

/** @type {number[][] | null} initGrid로 주입되는 LEVEL.tiles */
let tiles = null;
/** 점유 원장 — 'col,row' 키 집합. grid가 단일 소유. */
const occupied = new Set();

/** @param {{col:number, row:number}} cell */
const cellKey = (cell) => cell.col + ',' + cell.row;

/**
 * 레벨 데이터로 초기화(타일 조회·점유 원장 준비). 규격 불일치는 조용히 넘기지 않고 콘솔 에러.
 * @param {import('../data/levels.js').LevelDef} level
 */
export function initGrid(level) {
  tiles = level.tiles;
  occupied.clear();
  if (level.cols !== COLS || level.rows !== ROWS || level.tileSize !== TILE_SIZE) {
    console.error(
      `[map/grid] LEVEL 규격 불일치: (${level.cols}×${level.rows}, tileSize ${level.tileSize}) — ` +
      `계약 §5.1 확정값은 (${COLS}×${ROWS}, ${TILE_SIZE})`
    );
  }
  if (!Array.isArray(tiles) || tiles.length !== ROWS || tiles.some((r) => !Array.isArray(r) || r.length !== COLS)) {
    console.error(`[map/grid] LEVEL.tiles 차원 오류: number[${ROWS}][${COLS}](행 우선)이어야 함`);
  }
}

/**
 * 그리드 → 월드 평면 좌표(타일 중심).
 * @param {{col:number, row:number}} cell
 * @returns {{x:number, z:number}} x = col+0.5, z = row+0.5 (y=0 암묵)
 */
export function gridToWorld(cell) {
  return { x: cell.col + 0.5, z: cell.row + 0.5 };
}

/**
 * 월드 평면 좌표 → 그리드.
 * @param {{x:number, z:number}} pt
 * @returns {{col:number, row:number}} col = floor(x), row = floor(z)
 */
export function worldToGrid(pt) {
  return { col: Math.floor(pt.x), row: Math.floor(pt.z) };
}

/**
 * @param {{col:number, row:number}} cell
 * @returns {boolean} 0<=col<15 && 0<=row<10
 */
export function inBounds(cell) {
  return cell.col >= 0 && cell.col < COLS && cell.row >= 0 && cell.row < ROWS;
}

/**
 * @param {{col:number, row:number}} cell
 * @returns {number} TILE enum 값. 범위 밖은 TILE.DECO 취급(건설 불가)
 */
export function tileAt(cell) {
  if (!tiles || !inBounds(cell)) return TILE.DECO;
  return tiles[cell.row][cell.col];
}

/**
 * 건설 가능 여부: inBounds && GRASS && 미점유.
 * @param {{col:number, row:number}} cell
 * @returns {boolean}
 */
export function isBuildable(cell) {
  return inBounds(cell) && tileAt(cell) === TILE.GRASS && !occupied.has(cellKey(cell));
}

/** 타워 배치 시 점유 표시. systems/combat만 호출. @param {{col:number, row:number}} cell */
export function occupy(cell) {
  occupied.add(cellKey(cell));
}

/** 타워 판매 시 점유 해제. systems/combat만 호출. @param {{col:number, row:number}} cell */
export function release(cell) {
  occupied.delete(cellKey(cell));
}
