import viewerLevel from "../data/viewer-level.json";
import { ALERT_TIME, ATTACK_TIME, CHASE_SPEED, CONFUSED_TIME, PATROL_SPEED } from "./rules/monster";
import { parseLevel, type Level } from "./rules/level";
import { lengthOf, roundsOf, travels, type Move, type Who } from "./render/clips";
import { createGame, type GameState, type Input, type MonsterState, type Player } from "./rules/state";
import { step, TICK } from "./rules/step";

// Every movement that the character viewer can show. A movement is a list of game states, one
// for each tick, so it can be played, stopped and searched like a film. The real game rules
// make them wherever they can, so you see what happens in the game.

export interface Recording {
  /** Played very quickly and unseen, to bring the character into its first pose. */
  warmUp: GameState[];
  states: GameState[];
}

export interface Movement {
  name: string;
  about: string;
  record(): Recording;
}

export interface Character {
  name: string;
  /** Whom the camera follows. */
  follow: Who;
  /** Whose ready-made movements can be tried out and chosen. */
  who?: Who;
  movements: Movement[];
}

let level: Level | null = null;

/** Always the same object, because the 3D view recognizes the keys by it. */
export function readViewerLevel(): Level {
  if (level) return level;
  const result = parseLevel(viewerLevel);
  if (!result.ok) throw new Error(`data/viewer-level.json has problems:\n- ${result.errors.join("\n- ")}`);
  level = result.level;
  return level;
}

const EAST = Math.PI / 2; // towards +x, along the hall
const CORNER: Partial<MonsterState> = { x: 28, z: 7, facing: Math.PI, patrol: [[28, 7]] }; // out of the way
const STILL: Input = { moveX: 0, moveZ: 0, run: false, sneak: false, use: false, leap: false };
const WALK: Input = { ...STILL, moveX: 1 };

/** The hall at the beginning, with both characters wherever a movement needs them. */
function setUp(player: Partial<Player>, monster: Partial<MonsterState>): GameState {
  const state = createGame(readViewerLevel());
  return {
    ...state,
    player: { ...state.player, ...player },
    monsters: [{ ...state.monsters[0], ...monster }],
  };
}

/** Plays the real game. `steer` decides what the explorer does at each moment. */
function play(start: GameState, seconds: number, steer: (time: number, state: GameState) => Input): Recording {
  const states = [start];
  for (let i = 1; i <= Math.round(seconds / TICK); i++) {
    const state = states[i - 1];
    states.push(step(state, steer(i * TICK, state), TICK));
  }
  return { warmUp: Array<GameState>(10).fill(start), states };
}

/** The explorer alone. The monster waits in a corner, too far away to notice anything. */
function explorer(name: string, about: string, seconds: number, steer: (time: number) => Input, x = 6): Movement {
  return { name, about, record: () => play(setUp({ x, z: 2, facing: EAST }, CORNER), seconds, steer) };
}

/**
 * The explorer alone, when something happens to it after half a second. `before` and `after`
 * change the state by hand, so no monster or walk is needed.
 */
function event(name: string, about: string, before: Change, steer: (time: number) => Input, after?: Change, seconds = 2.2): Movement {
  return {
    name,
    about,
    record() {
      const { warmUp, states } = play(before(setUp({ x: 4, facing: 0 }, CORNER)), seconds, steer);
      if (!after) return { warmUp, states };
      return { warmUp, states: states.map((state, i) => (i * TICK < EVENT ? state : after(state))) };
    },
  };
}
type Change = (state: GameState) => GameState;
const EVENT = 0.5; // seconds
const at = (z: number): Change => (state) => ({ ...state, player: { ...state.player, z } });
const useAfter = (seconds: number) => (time: number): Input => ({ ...STILL, use: time > EVENT && time < EVENT + seconds });

/** What a monster does for some time: its mode, the seconds and its speed. */
type Part = [mode: MonsterState["mode"], seconds: number, speed: number];

/** The monster alone. Here we choose its modes ourselves, to see exactly one movement. */
function monster(name: string, about: string, before: Part[], parts: Part[]): Movement {
  return {
    name,
    about,
    record() {
      const start = setUp({ x: 2, z: 7 }, { x: 12, z: 5, facing: EAST });
      // Every warm-up begins on patrol, so the sword is in its sheath and the swings start again.
      const warmUp = act(start, [["patrol", 1.5, 0], ...before], 0.1);
      return { warmUp, states: act(start, parts, TICK) };
    },
  };
}

function act(start: GameState, parts: Part[], tick: number): GameState[] {
  const states: GameState[] = [];
  let { x } = start.monsters[0];
  for (const [mode, seconds, speed] of parts) {
    const ticks = Math.max(1, Math.round(seconds / tick));
    for (let i = 0; i < ticks; i++) {
      x += speed * tick;
      states.push({ ...start, monsters: [{ ...start.monsters[0], x, mode, timer: i * tick }] });
    }
  }
  return states;
}

const READY: Part[] = [["alert", 1.5, 0], ["chase", 1, 0]]; // the sword is drawn
const ONE_SWING: Part[] = [["attack", 0, 0], ["chase", 0, 0]]; // only a moment, to get to the next swing
const ATTACK: Part[] = [["attack", ATTACK_TIME, 0], ["chase", 0.6, 0]];

/** A ready-made movement at its own speed. `scale` is how many tiles one unit of its file is. */
export function recordTrial(who: Who, move: Move, scale: number): Recording {
  const { start: first, main, end } = move;
  const speed = travels(main) ? (main.distance * scale) / main.seconds : 0;
  const mainAt = first?.seconds ?? 0;
  const mainLasts = main.seconds * roundsOf(move);
  // The last pose stays for a moment, unless a loop simply begins again.
  const seconds = lengthOf(move, roundsOf(move)) + (main.isLoop && !end ? 0 : 0.6);
  const start = who === "explorer" ? setUp({ x: 4, z: 3, facing: EAST }, CORNER) : setUp({ x: 2, z: 7 }, { x: 4, z: 5, facing: EAST });
  const states = Array.from({ length: Math.round(seconds / TICK) }, (_, i): GameState => {
    const x = 4 + speed * Math.min(mainLasts, Math.max(0, i * TICK - mainAt));
    if (who === "explorer") return { ...start, player: { ...start.player, x } };
    return { ...start, monsters: [{ ...start.monsters[0], x }] };
  });
  return { warmUp: Array<GameState>(5).fill(start), states };
}

export const CHARACTERS: Character[] = [
  {
    name: "Explorer",
    follow: "explorer",
    who: "explorer",
    movements: [
      explorer("Stand", "Waiting.", 2, () => STILL),
      explorer("Walk", "Normal speed.", 4, () => WALK),
      explorer("Sneak", "Slow, but silent.", 4, () => ({ ...WALK, sneak: true })),
      explorer("Run", "Fast, until the stamina is empty. Then it walks.", 4, () => ({ ...WALK, run: true }), 3),
      explorer("Leap", "Runs, leaps and runs on.", 2.2, (time) => ({ ...WALK, run: true, leap: time > 0.8 && time < 0.9 })),
      explorer("Walk through water", "Slower than on the floor.", 4.5, () => WALK, 17),
      event("Pick up a key", "Bends down and takes it.", at(4.35), useAfter(0.1)),
      event(
        "Unlock a door",
        "Holds the key in the lock until the door opens.",
        (state) => at(7.1)({ ...state, keys: [], held: ["gold"] }),
        useAfter(1),
      ),
      event("Get hurt", "Flinches when it is hit.", at(3), () => STILL, (state) => ({
        ...state,
        player: { ...state.player, health: 2 },
      })),
      event("Lose", "Falls down when all health is gone.", at(3), () => STILL, (state) => ({
        ...state,
        status: "lost",
        player: { ...state.player, health: 0 },
      }), 3.6),
    ],
  },
  {
    name: "Monster",
    follow: "monster",
    who: "monster",
    movements: [
      monster("Patrol", "Walks with the sword in its sheath.", [], [["patrol", 5, PATROL_SPEED]]),
      monster("Notice and draw the sword", "It has noticed you and draws its sword.", [], [["patrol", 0.5, 0], ["alert", ALERT_TIME, 0], ["chase", 0.5, 0]]),
      monster("Chase", "Runs after you with the sword ready.", READY, [["chase", 4, CHASE_SPEED]]),
      monster("Swing 1: down across", "The first attack.", READY, ATTACK),
      monster("Swing 2: back up", "The second attack.", [...READY, ...ONE_SWING], ATTACK),
      monster("Swing 3: from above", "The third attack.", [...READY, ...ONE_SWING, ...ONE_SWING], ATTACK),
      monster("All three swings", "As in a long fight.", READY, [
        ...[1, 2, 3].flatMap((): Part[] => [["attack", ATTACK_TIME, 0], ["chase", 0, 0]]),
        ["chase", 0.8, 0],
      ]),
      monster("Confused", "You leapt over it.", READY, [["confused", CONFUSED_TIME, 0], ["chase", 0.5, 0]]),
      monster("Give up", "Puts the sword back and walks on.", READY, [["chase", 0.5, 0], ["patrol", 3, PATROL_SPEED]]),
    ],
  },
  {
    name: "Together",
    follow: "explorer",
    movements: [
      {
        name: "The monster attacks",
        about: "It sees the explorer, chases and hits three times.",
        record: () =>
          play(setUp({ x: 15, z: 5, facing: -EAST }, { x: 12, z: 5, facing: EAST, patrol: [[12, 5]] }), 7, () => STILL),
      },
      {
        name: "Leap over the monster",
        about: "The explorer leaps over it, and it is confused for a second.",
        record: () =>
          play(
            setUp({ x: 9, z: 5, facing: EAST }, { x: 13, z: 5, facing: -EAST, patrol: [[13, 5]] }),
            5,
            (_, { player, monsters }) => ({ ...WALK, run: true, leap: Math.abs(monsters[0].x - player.x) < 1.1 }),
          ),
      },
      {
        name: "Pick up a key and open a door",
        about: "Takes the gold key, unlocks the gold door and walks through.",
        record: () =>
          play(
            setUp({ x: 4, z: 3, facing: 0 }, { x: 28, z: 7, facing: Math.PI, patrol: [[28, 7]] }),
            5.5,
            (_, { player, held, doors }) => {
              if (held.length === 0 && !doors[0].open) return { ...STILL, moveZ: 1, use: player.z > 4.6 };
              if (player.z < 7.1 || doors[0].open) return { ...STILL, moveZ: player.z < 9.5 ? 1 : 0 };
              return { ...STILL, use: true };
            },
          ),
      },
    ],
  },
];
