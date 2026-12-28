import { COLOR_HEX } from "../render/items";
import { TILE_COLORS } from "../render/minimap";
import type { Level, Position } from "../rules/level";

/** A small flat map of a level that hasn't started yet. One unit is one tile. */
export function LevelMap({ level }: { level: Level }) {
  const { grid, start, exit, keys, doors, monsters } = level;
  return (
    <svg className="level-map" viewBox={`0 0 ${grid[0].length} ${grid.length}`} role="img" aria-label={`Map of ${level.name}`}>
      {Object.entries(TILE_COLORS).map(([type, color]) => (
        <path key={type} fill={color} d={drawTiles(grid, type)} shapeRendering="crispEdges" />
      ))}
      <Square at={exit} color="#5dffa0" />
      {doors.map((door) => <Square key={door.color} at={door.at} color={COLOR_HEX[door.color]} />)}
      {keys.map((key) => <Dot key={key.color} at={key.at} color={COLOR_HEX[key.color]} />)}
      {monsters.map(({ patrol }, i) => (
        <text key={i} x={patrol[0][0] + 0.5} y={patrol[0][1] + 0.85} fontSize={1.1} fontWeight={700} textAnchor="middle" fill="#ff8a7a">M</text>
      ))}
      <Dot at={start} color="#ffffff" />
    </svg>
  );
}

/** One path with a square for every tile of this type. */
function drawTiles(grid: string[], type: string): string {
  return grid
    .flatMap((line, row) => [...line].map((tile, column) => (tile === type ? `M${column} ${row}h1v1h-1z` : "")))
    .join("");
}

function Square({ at: [column, row], color }: { at: Position; color: string }) {
  return <rect x={column} y={row} width={1} height={1} fill={color} />;
}

function Dot({ at: [column, row], color }: { at: Position; color: string }) {
  return <circle cx={column + 0.5} cy={row + 0.5} r={0.4} fill={color} />;
}
