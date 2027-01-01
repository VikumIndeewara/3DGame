import * as THREE from "three";
import { CLAW_WINDUP } from "../rules/monster";

// How the Imp swings its sword. It has three swings and uses them in turn: down across its body,
// back up to the other side, and down from above. All of them hit at the same moment, because
// the rules decide when that is. Only the looks are different.

/** One moment of a swing. The places are in the Imp's own units: it is 1.68 tall, looks along z, and its right is -x. */
export interface SwingPose {
  hand: THREE.Vector3;
  /** Where the blade points. */
  blade: THREE.Vector3;
  /** Turns the upper body, in radians. Positive is to its left. */
  twist: number;
  lean: number;
  /** 1 is a wide step with one foot in front. */
  lunge: number;
  /** How far the other arm is stretched out, from 0 to 1. */
  balance: number;
}

type Three = [number, number, number];

const pose = (hand: Three, blade: Three, twist: number, lean: number, lunge: number, balance: number): SwingPose => ({
  hand: new THREE.Vector3(...hand),
  blade: new THREE.Vector3(...blade).normalize(),
  twist,
  lean,
  lunge,
  balance,
});

/** The key moments of one swing. In between, the pose is mixed from the two beside it. */
interface Swing {
  ready: SwingPose;
  hit: SwingPose;
  end: SwingPose;
  rest: SwingPose;
}

const SWINGS: Swing[] = [
  {
    // From high on the right, down to the left.
    ready: pose([-0.5, 1.7, 0.1], [-0.35, 0.85, -0.4], -0.55, -0.05, 0.2, 0.6),
    hit: pose([-0.08, 1.2, 0.6], [-0.1, 0.05, 1], 0.1, 0.3, 0.7, 0.5),
    end: pose([0.3, 0.85, 0.42], [0.85, -0.3, 0.4], 0.65, 0.5, 1, 0.2),
    rest: pose([0.22, 0.82, 0.42], [0.55, -0.15, 0.6], 0.6, 0.5, 1, 0.1),
  },
  {
    // Back again: from low on the left, up to the right.
    ready: pose([0.3, 0.88, 0.34], [0.8, -0.1, -0.35], 0.8, 0.5, 0.6, 0),
    hit: pose([-0.05, 1.15, 0.6], [0.1, 0.05, 1], 0.1, 0.25, 0.7, 0.5),
    end: pose([-0.58, 1.45, 0.3], [-0.85, 0.4, 0.3], -0.55, 0.05, 0.8, 0.9),
    rest: pose([-0.5, 1.05, 0.3], [-0.45, -0.25, 0.8], -0.35, 0.25, 0.8, 0.6),
  },
  {
    // The heavy one: from behind the head, straight down.
    ready: pose([-0.25, 1.8, 0], [0.05, 0.7, -0.7], -0.35, -0.2, 0.1, 0.7),
    hit: pose([-0.1, 1.3, 0.6], [0, 0.15, 1], 0.1, 0.35, 0.8, 0.5),
    end: pose([0.02, 0.85, 0.52], [0.1, -0.5, 0.85], 0.35, 0.65, 1, 0.5),
    rest: pose([0, 0.88, 0.48], [0.1, -0.4, 0.9], 0.3, 0.55, 1, 0.4),
  },
];

const READY_AT = CLAW_WINDUP - 0.1; // seconds after the attack begins
const END_AT = CLAW_WINDUP + 0.1;
const REST_AT = CLAW_WINDUP + 0.35;

export const createSwingPose = (): SwingPose => pose([0, 1, 0], [0, 1, 0], 0, 0, 0, 0);

/** Puts the pose at this moment of an attack into `result`. `start` is the pose when the attack began. */
export function swingAt(attack: number, timer: number, start: SwingPose, result: SwingPose): void {
  const { ready, hit, end, rest } = SWINGS[attack % SWINGS.length];
  // Slow at the top, so you can see it coming. Through the hit it doesn't slow down.
  if (timer < READY_AT) mix(start, ready, THREE.MathUtils.smoothstep(timer, 0, READY_AT), result);
  else if (timer < CLAW_WINDUP) mix(ready, hit, ((timer - READY_AT) / (CLAW_WINDUP - READY_AT)) ** 1.5, result);
  else if (timer < END_AT) mix(hit, end, (timer - CLAW_WINDUP) / (END_AT - CLAW_WINDUP), result);
  else mix(end, rest, THREE.MathUtils.smoothstep(timer, END_AT, REST_AT), result);
}

function mix(from: SwingPose, to: SwingPose, part: number, result: SwingPose): void {
  result.hand.lerpVectors(from.hand, to.hand, part);
  result.blade.lerpVectors(from.blade, to.blade, part).normalize();
  for (const name of ["twist", "lean", "lunge", "balance"] as const) {
    result[name] = THREE.MathUtils.lerp(from[name], to[name], part);
  }
}
