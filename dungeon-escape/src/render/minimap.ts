import type { Position } from "../rules/level";
import type { GameState } from "../rules/state";
import { COLOR_HEX } from "./items";

const LONGEST_SIDE = 176; // pixels on the screen

export const TILE_COLORS: Record<string, string> = { "#": "#4a5c94", "~": "#1c6f9c", ".": "#3a2d28" };

/** A small flat map. Monsters are left out on purpose, so the player must watch for them. */
export function createMinimap(parent: HTMLElement): { update(state: GameState): void } {
  const canvas = document.createElement("canvas");
  canvas.className = "hud-minimap";
  parent.append(canvas);
  const context = canvas.getContext("2d");

  return {
    update(state) {
      if (!context) return;
      const { grid, exit } = state.level;
      const columns = grid[0].length;
      const rows = grid.length;
      const tile = Math.floor(LONGEST_SIDE / Math.max(columns, rows));

      // Draw with extra pixels on sharp screens. Setting the size also clears the canvas.
      const sharpness = window.devicePixelRatio;
      canvas.width = columns * tile * sharpness;
      canvas.height = rows * tile * sharpness;
      canvas.style.width = `${columns * tile}px`;
      canvas.style.height = `${rows * tile}px`;
      // From here on, one unit is one tile and [column, row] is the middle of a tile.
      context.scale(tile * sharpness, tile * sharpness);
      context.translate(0.5, 0.5);

      const fillTile = ([column, row]: Position, color: string): void => {
        context.fillStyle = color;
        context.fillRect(column - 0.5, row - 0.5, 1, 1);
      };

      grid.forEach((line, row) => {
        [...line].forEach((type, column) => {
          fillTile([column, row], TILE_COLORS[type]);
        });
      });
      fillTile(exit, "#5dffa0");
      for (const door of state.doors) if (!door.open) fillTile(door.at, COLOR_HEX[door.color]);

      for (const key of state.keys) {
        context.fillStyle = COLOR_HEX[key.color];
        context.beginPath();
        context.arc(key.at[0], key.at[1], 0.35, 0, Math.PI * 2);
        context.fill();
      }

      // The player is an arrow pointing where they look.
      const { x, z, facing } = state.player;
      context.translate(x, z);
      context.rotate(-facing);
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.moveTo(0, 0.75);
      context.lineTo(0.5, -0.5);
      context.lineTo(-0.5, -0.5);
      context.fill();
    },
  };
}
