import { stepItems } from "./items";
import { landsHit, stepMonster } from "./monster";
import type { GameState, Input, MoveMode, Player } from "./state";
import { isSolid, tileAt } from "./tiles";

/** The length of one game tick, in seconds. */
export const TICK = 1 / 60;

/** Speeds in tiles per second. */
export const SPEED: Record<MoveMode, number> = { idle: 0, sneak: 1.15, walk: 1.75, run: 3.4, leap: 3.5 };
export const WATER_SPEED = 0.72;

const STAMINA_DRAIN = 1 / 3; // per second while running, so a full bar lasts 3 seconds
const STAMINA_REFILL = 0.15; // per second otherwise
const STAMINA_TO_RUN_AGAIN = 0.25; // needed after running out completely

/** Seconds in the air. At leap speed this covers 1.75 tiles. */
export const LEAP_TIME = 0.5;
export const LEAP_COST = 0.4; // stamina

/** After a hit, the player can't be hurt again for this many seconds. */
const SAFE_TIME = 1;

/** Half the width of the player's square body, in tiles. */
const PLAYER_SIZE = 0.25;

/** Moves the game forward by one tick. Returns a new state; the old one is not changed. */
export function step(state: GameState, input: Input, dt: number): GameState {
  if (state.status !== "playing") return state; // the game is over

  const moved: GameState = {
    ...state,
    time: state.time + dt,
    player: stepPlayer(state, input, dt),
  };
  const used = stepItems(moved, input, dt);
  const monsters = used.monsters.map((monster) => stepMonster(used, monster, dt));
  const isHit = used.monsters.some((before, i) => landsHit(used, before, monsters[i]));
  const player = isHit && used.player.safeTime === 0 ? hurt(used.player) : used.player;
  return { ...used, monsters, player, status: findStatus(state, player) };
}

function findStatus(state: GameState, player: Player): GameState["status"] {
  if (player.health <= 0) return "lost";
  const [column, row] = state.level.exit;
  return Math.round(player.x) === column && Math.round(player.z) === row ? "won" : "playing";
}

function hurt(player: Player): Player {
  return { ...player, health: player.health - 1, safeTime: SAFE_TIME };
}

function stepPlayer(state: GameState, input: Input, dt: number): Player {
  // The button must be released before the next leap.
  const player: Player = {
    ...state.player,
    leapReady: !input.leap,
    splash: false,
    safeTime: Math.max(0, state.player.safeTime - dt),
  };

  if (player.leap) return continueLeap(state, player, player.leap, dt);
  if (input.leap && state.player.leapReady && player.stamina >= LEAP_COST) {
    return startLeap(state, player, input, dt);
  }
  return walk(state, player, input, dt);
}

function walk(state: GameState, player: Player, input: Input, dt: number): Player {
  const length = Math.hypot(input.moveX, input.moveZ);
  const mode = chooseMode(player, input, length > 0);

  const change = mode === "run" ? -STAMINA_DRAIN : STAMINA_REFILL;
  const stamina = Math.min(1, Math.max(0, player.stamina + change * dt));
  const exhausted = stamina === 0 || (player.exhausted && stamina < STAMINA_TO_RUN_AGAIN);

  if (length === 0) return { ...player, mode, stamina, exhausted };

  // Dividing by the length makes diagonal movement as fast as straight movement.
  const directionX = input.moveX / length;
  const directionZ = input.moveZ / length;
  const inWater = tileAt(state.level, player.x, player.z) === "~";
  const distance = SPEED[mode] * (inWater ? WATER_SPEED : 1) * dt;

  return {
    ...player,
    ...slide(state, player, directionX * distance, directionZ * distance),
    facing: Math.atan2(directionX, directionZ),
    mode,
    stamina,
    exhausted,
  };
}

/** Leaps where the player is moving or, when standing still, where they look. */
function startLeap(state: GameState, player: Player, input: Input, dt: number): Player {
  const moving = Math.hypot(input.moveX, input.moveZ) > 0;
  const facing = moving ? Math.atan2(input.moveX, input.moveZ) : player.facing;
  const stamina = Math.max(0, player.stamina - LEAP_COST);
  return continueLeap(
    state,
    { ...player, facing, mode: "leap", stamina, exhausted: stamina === 0 },
    { time: 0 },
    dt,
  );
}

/** One tick in the air. The direction can't change, and water doesn't slow it down. */
function continueLeap(state: GameState, player: Player, leap: { time: number }, dt: number): Player {
  const time = leap.time + dt;
  const landed = time >= LEAP_TIME - dt / 2; // half a tick of room for rounding errors
  const distance = SPEED.leap * dt;
  const position = slide(state, player, Math.sin(player.facing) * distance, Math.cos(player.facing) * distance);
  return {
    ...player,
    ...position,
    leap: landed ? null : { time },
    splash: landed && tileAt(state.level, position.x, position.z) === "~",
  };
}

function chooseMode(player: Player, input: Input, moving: boolean): MoveMode {
  if (!moving) return "idle";
  if (input.sneak) return "sneak";
  if (input.run && !player.exhausted) return "run";
  return "walk";
}

/** Tries each direction on its own, so the player slides along walls. */
function slide(state: GameState, from: Player, moveX: number, moveZ: number): { x: number; z: number } {
  let { x, z } = from;
  if (!isBlocked(state, x + moveX, z)) x += moveX;
  if (!isBlocked(state, x, z + moveZ)) z += moveZ;
  return { x, z };
}

/** True if any corner of the player's body would be inside something solid. */
function isBlocked(state: GameState, x: number, z: number): boolean {
  return [-PLAYER_SIZE, PLAYER_SIZE].some((dx) =>
    [-PLAYER_SIZE, PLAYER_SIZE].some((dz) => isSolid(state, x + dx, z + dz)),
  );
}
