import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { CLAW_WINDUP } from "../rules/monster";
import type { MonsterState } from "../rules/state";
import { createSwingPose, swingAt } from "./swing";
import { giveSword } from "./sword";

// The 3D model of the monster: the Imp by Quaternius. Its license allows using it in a game,
// but not sharing the file, so the file isn't in Git. Without it, the block monster stays.

const FILE = "/models/imp.glb";
const HEIGHT = 0.95; // in tiles, a little lower than the walls
const ARMS_DOWN = 1.15; // in the file, the arms point sideways; this turns them down (radians)

// How far the arms swing forwards in each mood, in radians. 0 hangs down.
const ARMS = { patrol: -0.15, alert: -0.5, chase: -1.2, attack: -1.2, confused: 0.1 };
const ARMS_RAISED = -2.7;
const ARMS_SLASHED = -0.5;
const SLASH_TIME = 0.1; // seconds

/** How a sword arm is bent, in radians. Negative turns forwards and up. */
interface SwordPose {
  shoulder: number;
  elbow: number;
  wrist: number;
  /** Turns the hand sideways, to keep the blade out of the walls beside it. */
  tilt: number;
}
const SWORD: Record<MonsterState["mode"], SwordPose> = {
  patrol: { shoulder: 0.1, elbow: -0.4, wrist: 0.7, tilt: 0 },
  alert: { shoulder: -0.3, elbow: -1, wrist: 1, tilt: -0.9 },
  chase: { shoulder: -0.7, elbow: -1.3, wrist: 1.1, tilt: -1 },
  attack: { shoulder: -0.7, elbow: -1.3, wrist: 1.1, tilt: -1 }, // the swings are in swing.ts
  confused: { shoulder: 0.1, elbow: -0.1, wrist: 0.9, tilt: 0 },
};
const EMPTY_HAND: SwordPose = { shoulder: -0.1, elbow: -0.3, wrist: 0, tilt: 0 };

// Seconds for drawing the sword and putting it back. The Imp stands still for 1.5 seconds after
// it notices you, so the sword is ready before the chase begins.
const DRAW_TIME = { calm: 1, hurry: 0.35, back: 1.3 };
const BOW = 0.3; // how far it bends while it reaches for the sword

const LUNGE = 0.6; // how far the legs spread in an attack, in radians
const FREE_ARM = 0.35; // the other arm only helps to keep the balance

// How far the upper body leans forwards.
const LEAN = { patrol: 0.05, alert: -0.1, chase: 0.35, attack: 0.25, confused: 0.1 };

export interface Imp {
  object: THREE.Object3D;
  /** The colour of the eyes. Change it to change the mood. */
  eyes: THREE.Color;
  /** Moves arms, legs and back. `distance` is how far it has walked since the last picture, in tiles. */
  update(monster: MonsterState, distance: number, dt: number): void;
}

let model: Promise<THREE.Object3D | null> | null = null; // loaded once, for all monsters and levels

/** Returns null if the model can't be loaded. */
export async function createImp(): Promise<Imp | null> {
  model ??= new GLTFLoader().loadAsync(FILE).then(
    ({ scene }) => scene,
    () => null,
  );
  const original = await model;
  if (!original) return null;

  const object = clone(original); // a normal copy would share its bones with the others
  const size = new THREE.Box3().setFromObject(original);
  object.scale.setScalar(HEIGHT / (size.max.y - size.min.y));

  const eyes = new THREE.Color();
  let material: THREE.MeshStandardMaterial | null = null;
  object.traverse((child) => {
    if (!(child instanceof THREE.SkinnedMesh)) return;
    // One material for the whole monster, but not shared, so every monster has its own eyes.
    material ??= child.material.clone() as THREE.MeshStandardMaterial;
    child.material = material;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false; // Three.js doesn't notice when raised arms reach into the picture
  });
  if (material) {
    (material as THREE.MeshStandardMaterial).emissive = eyes;
    (material as THREE.MeshStandardMaterial).emissiveIntensity = 1;
  }

  const arms = [createArm(object, "l", -ARMS_DOWN), createArm(object, "r", ARMS_DOWN)];
  const wrist = createJoint(object, "hand_r");
  const sword = { ...SWORD.patrol };
  const legs = [createLeg(object, "l"), createLeg(object, "r")];
  const back = createJoint(object, "spine_01");
  const head = createJoint(object, "Head");
  const scale = object.scale.y;

  const hipSword = await giveSword(object);

  let walked = 0; // in whole double steps
  let speed = 0; // tiles per second, smoothed
  let reach = ARMS.patrol;
  let lean = LEAN.patrol;
  let drawn = 0; // 0: the sword is in its sheath, 1: ready to fight

  // The sword swings. After an attack, the last pose fades away.
  let attacks = 0; // since it noticed the player
  let attackTimer: number | null = null; // null when it isn't attacking
  let swinging = 0; // from 0 to 1
  let twist = 0;
  const begin = createSwingPose();
  const swing = createSwingPose();
  return {
    object,
    eyes,
    update(monster, distance, dt) {
      const ease = 1 - Math.exp(-12 * dt);

      if (hipSword && monster.mode === "attack") {
        if (attackTimer === null || monster.timer < attackTimer) {
          // A new attack begins where the sword is now.
          hipSword.read(begin.hand, begin.blade);
          Object.assign(begin, { twist, lean, lunge: swing.lunge * swinging, balance: swing.balance * swinging });
          attacks++;
        }
        attackTimer = monster.timer;
        swinging = 1;
        swingAt(attacks - 1, monster.timer, begin, swing);
      } else {
        attackTimer = null;
        swinging *= 1 - ease;
        if (monster.mode === "patrol") attacks = 0;
      }
      if (dt > 0) speed += (Math.min(distance / dt, 4) - speed) * ease;

      // Faster means longer steps. The legs follow the distance, so the feet don't slide.
      const stride = Math.min(0.7, 0.2 + 0.2 * speed) * Math.min(1, speed / 0.4);
      const doubleStep = 4 * legs[0].length * scale * Math.sin(stride);
      walked = (walked + distance / Math.max(doubleStep, 0.2)) % 1;
      // In a lunge, one foot stands in front and the other one behind.
      const lunge = swing.lunge * swinging;
      const phase = THREE.MathUtils.lerp(walked, Math.round(walked * 2) / 2, lunge);
      const spread = THREE.MathUtils.lerp(stride, LUNGE, lunge);
      const drops = legs.map((leg, i) => leg.step((phase + i / 2) % 1, spread));
      object.position.y = Math.max(...drops) * scale; // the lower foot stands on the floor

      // Arms swing against the legs while it walks. An attack follows the clock exactly, so
      // what you see is when it hits.
      reach = monster.mode === "attack" ? clawReach(monster.timer) : reach + (ARMS[monster.mode] - reach) * ease;
      const armSwing = monster.mode === "attack" ? 0 : Math.sin(walked * Math.PI * 2) * stride * 0.7;
      if (hipSword) {
        drawn = moveSword(drawn, monster.mode, dt);
        const goal = hipSword.isDrawn(drawn) ? SWORD[monster.mode] : EMPTY_HAND;
        for (const joint of ["shoulder", "elbow", "wrist", "tilt"] as const) sword[joint] += (goal[joint] - sword[joint]) * ease;
        arms[0](reach * FREE_ARM * (1 - swinging) + armSwing, -0.3, swing.balance * swinging);
        arms[1](sword.shoulder - armSwing * (hipSword.isDrawn(drawn) ? 0.4 : 1), sword.elbow);
        wrist.turn(sword.wrist, sword.tilt);
      } else {
        arms[0](reach + armSwing, -0.3);
        arms[1](reach - armSwing, -0.3);
      }

      if (attackTimer === null) {
        lean += (LEAN[monster.mode] - lean) * ease;
        twist -= twist * ease;
      } else ({ lean, twist } = swing);
      const sway = monster.mode === "confused" ? Math.sin(monster.timer * 9) * 0.2 : 0;
      const bow = Math.sin(Math.min(1, drawn / 0.7) * Math.PI) * BOW;
      back.turn(lean + bow, sway, twist);
      head.turn(-(lean + bow) * 0.8, sway, -twist * 0.8); // keeps looking at you
      hipSword?.draw(drawn);
      if (swinging > 0.01) hipSword?.hold(swing.hand, swing.blade, swinging);
    },
  };
}

/** Draws the sword when the monster notices you, and puts it back when it has given up. */
function moveSword(drawn: number, mode: MonsterState["mode"], dt: number): number {
  if (mode === "attack") return 1; // you must always see what hits you
  if (mode === "confused") return drawn;
  if (mode === "patrol") return Math.max(0, drawn - dt / DRAW_TIME.back);
  return Math.min(1, drawn + dt / (mode === "alert" ? DRAW_TIME.calm : DRAW_TIME.hurry));
}

/** Lifts the arms until the claws hit, and then strikes down. */
function clawReach(timer: number): number {
  if (timer < CLAW_WINDUP) return THREE.MathUtils.lerp(ARMS.attack, ARMS_RAISED, timer / CLAW_WINDUP);
  return THREE.MathUtils.lerp(ARMS_RAISED, ARMS_SLASHED, Math.min(1, (timer - CLAW_WINDUP) / SLASH_TIME));
}

function createArm(object: THREE.Object3D, side: "l" | "r", down: number) {
  const shoulder = createJoint(object, `upperarm_${side}`);
  const elbow = createJoint(object, `lowerarm_${side}`);
  /** `out` stretches the arm out to the side: 0 is down, 1 is level. */
  return (angle: number, bend: number, out = 0): void => {
    shoulder.turn(angle, down * (1 - out));
    elbow.turn(bend, 0);
  };
}

function createLeg(object: THREE.Object3D, side: "l" | "r") {
  const hip = createJoint(object, `thigh_${side}`);
  const knee = createJoint(object, `calf_${side}`);
  const foot = createJoint(object, `foot_${side}`);
  const upper = knee.place.clone().sub(hip.place);
  const lower = foot.place.clone().sub(knee.place);
  /** How far below the hip a point is after turning it forwards or backwards. */
  const depth = ({ y, z }: THREE.Vector3, angle: number): number => z * Math.sin(angle) - y * Math.cos(angle);
  const length = -(upper.y + lower.y);

  return {
    length,
    /**
     * `part` goes from 0 to 1 during a double step. In the first half the foot stands on the
     * floor and moves back evenly; in the second half it swings forwards with a bent knee.
     * Returns how much lower the body must be for this foot to touch the floor.
     */
    step(part: number, stride: number): number {
      const lifted = part < 0.5 ? 0 : part * 2 - 1;
      const forwards = part < 0.5 ? 1 - part * 4 : -Math.cos(lifted * Math.PI);
      const thigh = -stride * forwards;
      const bend = Math.sin(lifted * Math.PI) * stride * 1.8;
      hip.turn(thigh, 0);
      knee.turn(bend, 0);
      foot.turn(-(thigh + bend), 0); // stays level
      return depth(upper, thigh) + depth(lower, thigh + bend) - length;
    },
  };
}

const SIDEWAYS = new THREE.Vector3(1, 0, 0);
const FORWARDS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A bone that can be turned as seen from the whole monster. Bones have their own directions,
 * and "turn around x" would mean something else for each of them.
 */
function createJoint(object: THREE.Object3D, name: string) {
  const bone = object.getObjectByName(name);
  if (!bone?.parent) throw new Error(`The Imp has no bone called "${name}".`);
  const start = bone.quaternion.clone();
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()); // the monster itself isn't turned yet
  const undo = parent.clone().invert();
  const rotation = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const spin = new THREE.Quaternion();
  return {
    /** Where the joint is in the model, before anything moves. */
    place: bone.getWorldPosition(new THREE.Vector3()).divideScalar(object.scale.y),
    /** `forwards` turns like a nod, `sideways` like tilting the head, and `around` like looking left. In radians. */
    turn(forwards: number, sideways: number, around = 0): void {
      rotation.setFromAxisAngle(SIDEWAYS, forwards).multiply(tilt.setFromAxisAngle(FORWARDS, sideways));
      rotation.premultiply(spin.setFromAxisAngle(UP, around));
      bone.quaternion.copy(undo).multiply(rotation).multiply(parent).multiply(start);
    },
  };
}
