/**
 * Geometric patterns behind the account cards. Every tile fills one 60 by 60 square, so neighbours meet edge to edge,
 * and the tiles climb the bottom right corner in steps, which leaves the card's numbers clear.
 */
const shapes = {
  quarter: 'M0 60V0A60 60 0 0 1 60 60Z',
  leaf: 'M0 60A60 60 0 0 1 60 0A60 60 0 0 1 0 60Z',
  flower: 'M30 30A30 30 0 0 1 0 0A30 30 0 0 1 30 30ZM30 30A30 30 0 0 1 60 0A30 30 0 0 1 30 30ZM30 30A30 30 0 0 1 60 60A30 30 0 0 1 30 30ZM30 30A30 30 0 0 1 0 60A30 30 0 0 1 30 30Z',
  ring: 'M30 0A30 30 0 1 1 30 60A30 30 0 1 1 30 0ZM30 15A15 15 0 1 0 30 45A15 15 0 1 0 30 15Z',
  arcs: 'M0 0A60 60 0 0 1 60 60H45A45 45 0 0 0 0 15ZM0 30A30 30 0 0 1 30 60H15A15 15 0 0 0 0 45Z',
  dome: 'M0 60V30A30 30 0 0 1 60 30V60Z',
  star: 'M30 0A30 30 0 0 0 60 30A30 30 0 0 0 30 60A30 30 0 0 0 0 30A30 30 0 0 0 30 0Z',
  slope: 'M0 60L60 0V60Z',
  bars: 'M0 0H60V10H0ZM0 20H60V30H0ZM0 40H60V50H0Z',
  tulip: 'M0 0A30 30 0 0 1 30 30A30 30 0 0 1 60 0V30A30 30 0 0 1 0 30Z',
};
/** A shape, its quarter turns, and whether it is cut into a filled square. */
type Tile = [keyof typeof shapes, turns?: 0 | 1 | 2 | 3, filled?: boolean];
/** Columns from left to right, each from the bottom up: 1, 1, 2, 3 and 4 tiles. */
type Pattern = Tile[][];

const banks: Pattern[] = [
  [[['quarter', 3]], [['leaf']], [['ring', 0, true], ['quarter', 3]], [['tulip'], ['leaf', 0, true], ['arcs', 3]], [['quarter', 1, true], ['flower'], ['dome', 0, true], ['quarter', 3]]],
  [[['arcs', 3]], [['dome', 0, true]], [['flower', 0, true], ['leaf', 1]], [['quarter', 2], ['star', 0, true], ['quarter', 3]], [['bars', 0], ['quarter', 0, true], ['ring'], ['arcs', 3]]],
  [[['slope']], [['star', 0, true]], [['bars', 1], ['slope']], [['quarter', 0, true], ['ring'], ['leaf']], [['tulip', 0, true], ['arcs', 0], ['leaf', 1, true], ['quarter', 3]]],
  [[['dome']], [['quarter', 0, true]], [['arcs', 1], ['dome']], [['flower', 0, true], ['tulip'], ['quarter', 3]], [['leaf', 1], ['ring', 0, true], ['slope', 0], ['dome']]],
];
const cash: Pattern = [[['leaf']], [['tulip', 0, true]], [['leaf', 1], ['leaf']], [['star', 0, true], ['flower'], ['arcs', 3]], [['dome', 0, true], ['leaf', 0, true], ['leaf', 1], ['quarter', 3]]];

/** The app icon's ground, filled from edge to edge. */
const ground: Pattern = [
  [['leaf'], ['leaf', 1, true], ['dome', 1], ['quarter', 3]],
  [['ring', 0, true], ['quarter', 3], ['leaf', 1], ['leaf', 0, true]],
  [['tulip'], ['leaf', 0, true], ['quarter', 2], ['arcs', 1]],
  [['quarter', 1, true], ['flower'], ['dome', 0, true], ['quarter', 3]],
];

function lay(pattern: Pattern, tone: string, deep: string) {
  return pattern.flatMap((column, x) => column.map(([shape, turns = 0, filled], up) => {
    const at = `translate(${x * 60} ${180 - up * 60}) rotate(${turns * 90} 30 30)`;
    return `<g transform="${at}">${filled ? `<path fill="${tone}" d="M0 0H60V60H0Z"/>` : ''}<path fill="${filled ? deep : tone}" fill-rule="evenodd" d="${shapes[shape]}"/></g>`;
  })).join('');
}
const draw = (pattern: Pattern, tone: string, deep: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 240">${lay(pattern, tone, deep)}</svg>`;

/** Tones one and two steps darker than the gunmetal and violet cards. */
const gunmetal = ['#1D2D2C', '#162222'] as const;
export const bankPatterns = banks.map(pattern => draw(pattern, ...gunmetal));
/** 240 by 240, in the same tones as the bank cards. */
export const groundTiles = lay(ground, ...gunmetal);
export const cashPattern = draw(cash, '#352A5E', '#2C234F');
