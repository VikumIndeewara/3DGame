import type { Color, ColoredItem, Level, Position } from "./level";

// Everything the game remembers between ticks. Plain data only.

export type MoveMode = "idle" | "sneak" | "walk" | "run" | "leap";

/** The player loses when this many claw hits have landed. */
export const MAX_HEALTH = 3;

export interface Player {
  /** Position in tiles. Tile [column, row] has its centre at x = column, z = row. */
  x: number;
  z: number;
  /** Direction the player looks, in radians. 0 looks towards +z (the next row). */
  facing: number;
  mode: MoveMode;
  /** From 0 (empty) to 1 (full). */
  stamina: number;
  /** True after stamina runs out, until it has partly refilled. */
  exhausted: boolean;
  health: number;
  /** Seconds left in which nothing can hurt the player, after a hit. */
  safeTime: number;
  /** Set while in the air: seconds since the leap began. */
  leap: { time: number } | null;
  /** False while the leap button is still held from before. */
  leapReady: boolean;
  /** True only in the tick when the player lands in water. */
  splash: boolean;
}

export interface Door extends ColoredItem {
  open: boolean;
}

export interface MonsterState {
  x: number;
  z: number;
  facing: number;
  mode: "patrol" | "alert" | "chase" | "attack" | "confused";
  /** Chase: seconds without a sign of the player. Other modes: seconds in this mode. */
  timer: number;
  patrol: Position[];
  /** Index in `patrol` of the point it is walking to. */
  nextPoint: number;
  /** Where the player was last seen or heard. */
  lastSeen: Position;
}

export interface GameState {
  status: "playing" | "won" | "lost";
  level: Level;
  /** Seconds played. */
  time: number;
  player: Player;
  monsters: MonsterState[];
  /** Keys still lying on the ground. */
  keys: ColoredItem[];
  /** Colours of the keys the player carries. */
  held: Color[];
  doors: Door[];
  /** The door being unlocked (its index in `doors`) and for how long. */
  unlocking: { door: number; seconds: number } | null;
}

/** What the player (or later the bot) wants to do during one tick. */
export interface Input {
  /** Direction to move: x is right on the map, z is down. (0, 0) means stand still. */
  moveX: number;
  moveZ: number;
  run: boolean;
  sneak: boolean;
  /** True while the use button is held: picks up keys and unlocks doors. */
  use: boolean;
  leap: boolean;
}

export function createGame(level: Level): GameState {
  const [x, z] = level.start;
  return {
    status: "playing",
    level,
    time: 0,
    player: {
      x,
      z,
      facing: 0,
      mode: "idle",
      stamina: 1,
      exhausted: false,
      health: MAX_HEALTH,
      safeTime: 0,
      leap: null,
      leapReady: true,
      splash: false,
    },
    monsters: level.monsters.map(({ patrol }) => createMonster(patrol)),
    keys: level.keys,
    held: [],
    doors: level.doors.map((door) => ({ ...door, open: false })),
    unlocking: null,
  };
}

/** Starts at the first patrol point, looking towards the second. */
function createMonster(patrol: Position[]): MonsterState {
  const [x, z] = patrol[0];
  const next = patrol[1] ?? patrol[0];
  return {
    x,
    z,
    facing: Math.atan2(next[0] - x, next[1] - z),
    mode: "patrol",
    timer: 0,
    patrol,
    nextPoint: 0,
    lastSeen: [x, z],
  };
}
