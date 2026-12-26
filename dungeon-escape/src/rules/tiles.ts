import type { Level } from "./level";
import type { GameState } from "./state";

/** The tile under a point. Everything outside the map counts as wall. */
export function tileAt(level: Level, x: number, z: number): string {
  return level.grid[Math.round(z)]?.[Math.round(x)] ?? "#";
}

/** True if a point is inside a wall or a closed door. */
export function isSolid(state: GameState, x: number, z: number): boolean {
  if (tileAt(state.level, x, z) === "#") return true;
  const column = Math.round(x);
  const row = Math.round(z);
  return state.doors.some((door) => !door.open && door.at[0] === column && door.at[1] === row);
}

/** True if a straight line between two points passes no wall or closed door. */
export function hasClearLine(state: GameState, x1: number, z1: number, x2: number, z2: number): boolean {
  const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.05);
  for (let i = 1; i < steps; i++) {
    const part = i / steps;
    if (isSolid(state, x1 + (x2 - x1) * part, z1 + (z2 - z1) * part)) return false;
  }
  return true;
}
