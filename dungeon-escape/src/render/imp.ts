import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { CLAW_WINDUP } from "../rules/monster";
import type { MonsterState } from "../rules/state";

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
  const legs = [createLeg(object, "l"), createLeg(object, "r")];
  const back = createJoint(object, "spine_01");
  const head = createJoint(object, "Head");
  const scale = object.scale.y;

  let walked = 0; // in whole double steps
  let speed = 0; // tiles per second, smoothed
  let reach = ARMS.patrol;
  let lean = LEAN.patrol;
  return {
    object,
    eyes,
    update(monster, distance, dt) {
      const ease = 1 - Math.exp(-12 * dt);
      if (dt > 0) speed += (Math.min(distance / dt, 4) - speed) * ease;

      // Faster means longer steps. The legs follow the distance, so the feet don't slide.
      const stride = Math.min(0.7, 0.2 + 0.2 * speed) * Math.min(1, speed / 0.4);
      const doubleStep = 4 * legs[0].length * scale * Math.sin(stride);
      walked = (walked + distance / Math.max(doubleStep, 0.2)) % 1;
      const drops = legs.map((leg, i) => leg.step((walked + i / 2) % 1, stride));
      object.position.y = Math.max(...drops) * scale; // the lower foot stands on the floor

      // Arms swing against the legs while it walks. An attack follows the clock exactly, so
      // what you see is when it hits.
      reach = monster.mode === "attack" ? clawReach(monster.timer) : reach + (ARMS[monster.mode] - reach) * ease;
      const swing = monster.mode === "attack" ? 0 : Math.sin(walked * Math.PI * 2) * stride * 0.7;
      arms[0](reach + swing);
      arms[1](reach - swing);

      lean += (LEAN[monster.mode] - lean) * ease;
      const sway = monster.mode === "confused" ? Math.sin(monster.timer * 9) * 0.2 : 0;
      back.turn(lean, sway);
      head.turn(-lean * 0.8, sway); // keeps looking at you
    },
  };
}

/** Lifts the arms until the claws hit, and then strikes down. */
function clawReach(timer: number): number {
  if (timer < CLAW_WINDUP) return THREE.MathUtils.lerp(ARMS.attack, ARMS_RAISED, timer / CLAW_WINDUP);
  return THREE.MathUtils.lerp(ARMS_RAISED, ARMS_SLASHED, Math.min(1, (timer - CLAW_WINDUP) / SLASH_TIME));
}

function createArm(object: THREE.Object3D, side: "l" | "r", down: number): (angle: number) => void {
  const shoulder = createJoint(object, `upperarm_${side}`);
  const elbow = createJoint(object, `lowerarm_${side}`);
  return (angle) => {
    shoulder.turn(angle, down);
    elbow.turn(-0.3, 0);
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
  return {
    /** Where the joint is in the model, before anything moves. */
    place: bone.getWorldPosition(new THREE.Vector3()).divideScalar(object.scale.y),
    /** `forwards` turns like a nod, `sideways` like tilting the head. In radians. */
    turn(forwards: number, sideways: number): void {
      rotation.setFromAxisAngle(SIDEWAYS, forwards).multiply(tilt.setFromAxisAngle(FORWARDS, sideways));
      bone.quaternion.copy(undo).multiply(rotation).multiply(parent).multiply(start);
    },
  };
}
