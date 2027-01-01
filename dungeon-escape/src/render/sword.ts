import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// The Imp's sword: in a sheath on its left hip, or in its right hand. The sword's file isn't in
// Git, because its license isn't checked yet. Without it, the Imp fights with its claws.

const FILE = "/models/sword.glb";
const LENGTH = 0.55; // in tiles

// The hand bone points along the fingers (y), and z goes across the palm to the index finger.
const PALM = new THREE.Vector3(0.035, 0.115, 0);
const ACROSS = new THREE.Vector3(0, 0, 1);
const FINGERS = ["index", "middle", "ring"];
const FIST = [1.3, 1.5, 0.9]; // how far each finger joint closes, in radians

// Where the sheathed sword sits, in the Imp's own units (it is 1.68 tall and looks along z).
const HIP = new THREE.Vector3(0.1, 0.93, 0.17);
const INTO_SHEATH = new THREE.Vector3(0.5, -0.35, -0.8).normalize();
const EDGE = new THREE.Vector3(0.3, -0.85, 0.4);

// Drawing the sword goes from 0 (in the sheath) to 1 (ready to fight). It reaches these moments:
const REACHED = 0.3; // the hand is at the handle
const GRABBED = 0.35;
const PULLED = 0.58; // the blade is out
const SWUNG = 0.76; // the arm is stretched out to the side
const PULL = 0.42; // how far the hand pulls along the sheath
const SIDE = new THREE.Vector3(-0.62, 1.15, 0.3); // where the hand is then, and where the blade points
const SIDE_BLADE = new THREE.Vector3(0.75, 0, 0.65).normalize();
const ELBOW = new THREE.Vector3(-0.8, -0.5, -0.3); // the elbow points this way

export interface Sword {
  /** Is it in the hand, after `draw(part)`? */
  isDrawn(part: number): boolean;
  /** Shows one moment of drawing the sword, from 0 to 1. Call it after moving the body. */
  draw(part: number): void;
  /** Reads where the hand is and where the blade points, in the Imp's own units. */
  read(hand: THREE.Vector3, blade: THREE.Vector3): void;
  /** Brings the hand there. `amount` mixes it with the pose that the arm already has. */
  hold(hand: THREE.Vector3, blade: THREE.Vector3, amount: number): void;
}

let model: Promise<THREE.Object3D | null> | null = null; // loaded once, for all monsters and levels

/** Gives the Imp its sword and sheath. Returns null if the sword can't be loaded. */
export async function giveSword(imp: THREE.Object3D): Promise<Sword | null> {
  model ??= new GLTFLoader().loadAsync(FILE).then(
    ({ scene }) => scene,
    () => null,
  );
  const original = await model;
  const hand = imp.getObjectByName("hand_r");
  const hips = imp.getObjectByName("pelvis");
  if (!original || !hand || !hips) return null;
  const size = LENGTH / imp.scale.y; // the Imp's own size makes it smaller again

  // Whatever is attached to a bone follows it. So there are two swords: one on the hips and one
  // in the hand, and only one of them is visible.
  const inHand = copySword(original, size);
  inHand.quaternion.copy(pointBlade(ACROSS, new THREE.Vector3(0, 1, 0)));
  inHand.position.copy(PALM);
  hand.add(inHand);

  const onHip = new THREE.Group();
  const sheathed = copySword(original, size);
  onHip.add(sheathed, createSheath(size));
  onHip.quaternion.copy(pointBlade(INTO_SHEATH, EDGE));
  onHip.position.copy(HIP);
  imp.add(onHip);
  imp.updateMatrixWorld(true);
  hips.attach(onHip); // now it follows the hips, but stays where it is

  const closeFist = createFist(hand);
  const arm = createReach(imp, hand);
  const isDrawn = (part: number): boolean => part >= GRABBED;
  const place = new THREE.Vector3();
  const blade = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const goalMatrix = new THREE.Matrix4();

  return {
    isDrawn,
    draw(part) {
      inHand.visible = isDrawn(part);
      sheathed.visible = !inHand.visible;
      closeFist(THREE.MathUtils.smoothstep(part, REACHED - 0.1, GRABBED));
      if (part <= 0 || part >= 1) return;

      // Start at the handle on the hip, pull along the sheath, then swing out to the side.
      onHip.updateWorldMatrix(true, false);
      onHip.getWorldPosition(place);
      blade.set(0, 1, 0).transformDirection(onHip.matrixWorld);
      const pulled = THREE.MathUtils.smoothstep(part, GRABBED, PULLED);
      place.addScaledVector(blade, -PULL * imp.scale.y * pulled);
      const swung = THREE.MathUtils.smoothstep(part, PULLED, SWUNG);
      place.lerp(imp.localToWorld(goal.copy(SIDE)), swung);
      blade.lerp(goal.copy(SIDE_BLADE).transformDirection(imp.matrixWorld), swung).normalize();

      const arriving = THREE.MathUtils.smoothstep(part, 0, REACHED);
      const leaving = THREE.MathUtils.smoothstep(part, SWUNG, 1);
      arm(place, blade, arriving * (1 - leaving));
    },
    read(handPlace, bladeWay) {
      inHand.updateWorldMatrix(true, false);
      imp.worldToLocal(inHand.getWorldPosition(handPlace));
      bladeWay.set(0, 1, 0).transformDirection(inHand.matrixWorld);
      bladeWay.transformDirection(goalMatrix.copy(imp.matrixWorld).invert());
    },
    hold(handPlace, bladeWay, amount) {
      imp.updateWorldMatrix(true, false);
      imp.localToWorld(place.copy(handPlace));
      arm(place, blade.copy(bladeWay).transformDirection(imp.matrixWorld), amount);
    },
  };
}

function copySword(original: THREE.Object3D, size: number): THREE.Object3D {
  const sword = original.clone();
  sword.traverse((child) => {
    child.castShadow = true;
  });
  sword.scale.setScalar(size);
  return sword;
}

/** Turns something so that its blade (y) points one way and its edge (x) roughly another. */
function pointBlade(direction: THREE.Vector3, edge: THREE.Vector3): THREE.Quaternion {
  const x = edge.clone().addScaledVector(direction, -edge.dot(direction)).normalize();
  const z = x.clone().cross(direction);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, direction, z));
}

/** A flat leather sheath with a metal tip. The sword's blade is between 0.07 and 0.8 long. */
function createSheath(size: number): THREE.Group {
  const leather = new THREE.MeshStandardMaterial({ color: "#3b2a1e", roughness: 0.85 });
  const metal = new THREE.MeshStandardMaterial({ color: "#8a7a55", metalness: 0.3, roughness: 0.5 });
  const sheath = new THREE.Group();
  const add = (top: number, bottom: number, from: number, to: number, material: THREE.Material): void => {
    const part = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, to - from, 10), material);
    part.position.y = (from + to) / 2;
    part.scale.z = 0.4; // flat
    part.castShadow = true;
    sheath.add(part);
  };
  add(0.06, 0.056, 0.1, 0.7, leather);
  add(0.064, 0.064, 0.1, 0.15, metal);
  add(0.02, 0.062, 0.7, 0.84, metal);
  sheath.scale.setScalar(size);
  return sheath;
}

/** Returns a function that closes the hand: 0 is open, 1 is a fist. */
function createFist(hand: THREE.Object3D): (amount: number) => void {
  const joints = FINGERS.flatMap((finger) => {
    // All joints of a finger bend around the same line, seen from the hand.
    const line = ACROSS.clone();
    return FIST.flatMap((angle, i) => {
      const bone = hand.getObjectByName(`${finger}_0${i + 1}_r`);
      if (!bone) return [];
      const open = bone.quaternion.clone();
      const closed = new THREE.Quaternion().setFromAxisAngle(line, angle).multiply(open);
      line.applyQuaternion(open.clone().invert());
      return [{ bone, open, closed }];
    });
  });
  return (amount) => {
    for (const { bone, open, closed } of joints) bone.quaternion.slerpQuaternions(open, closed, amount);
  };
}

/**
 * Returns a function that brings the hand to a place. It works backwards: the hand must be
 * there, so how do elbow and shoulder have to bend? This is called inverse kinematics.
 * `amount` mixes the result with the pose that the arm already has.
 */
function createReach(imp: THREE.Object3D, hand: THREE.Object3D) {
  const lower = hand.parent!;
  const upper = lower.parent!;
  const upperLength = lower.position.length() * imp.scale.y;
  const lowerLength = hand.position.length() * imp.scale.y;
  const shoulder = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const along = new THREE.Vector3();
  const aside = new THREE.Vector3();
  const turned = new THREE.Quaternion();

  return (place: THREE.Vector3, blade: THREE.Vector3, amount: number): void => {
    upper.updateWorldMatrix(true, true);
    upper.getWorldPosition(shoulder);

    wrist.copy(place);
    for (let i = 0; i < 4; i++) {
      // Where the wrist goes depends on how the hand is turned, and that on the forearm. A few
      // rounds are enough to settle it.
      along.subVectors(wrist, shoulder);
      const distance = Math.min(along.length(), (upperLength + lowerLength) * 0.999);
      along.normalize();
      // Two sides and the distance make a triangle. Its corner is the elbow.
      const before = (distance ** 2 + upperLength ** 2 - lowerLength ** 2) / (2 * distance);
      const out = Math.sqrt(Math.max(0, upperLength ** 2 - before ** 2));
      aside.copy(ELBOW).transformDirection(imp.matrixWorld);
      aside.addScaledVector(along, -aside.dot(along)).normalize();
      elbow.copy(shoulder).addScaledVector(along, before).addScaledVector(aside, out);
      wrist.copy(shoulder).addScaledVector(along, distance);
      turned.copy(turnHand(blade, aside.subVectors(wrist, elbow)));
      wrist.copy(place).sub(along.copy(PALM).multiplyScalar(imp.scale.y).applyQuaternion(turned));
    }
    const forearm = aside.subVectors(wrist, elbow).normalize().clone();
    aimBone(upper, elbow.sub(shoulder).normalize(), amount);
    aimBone(lower, forearm, amount);
    mixWorldTurn(hand, turned, amount);
  };
}

/** The hand's turn when it holds a blade that points this way: fingers along the forearm. */
function turnHand(blade: THREE.Vector3, forearm: THREE.Vector3): THREE.Quaternion {
  const y = forearm.clone().addScaledVector(blade, -forearm.dot(blade)).normalize();
  const x = y.clone().cross(blade);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, blade));
}

/** Turns a bone, as little as possible, until it points this way. Bones point along their y. */
function aimBone(bone: THREE.Object3D, direction: THREE.Vector3, amount: number): void {
  bone.updateWorldMatrix(true, false);
  const now = bone.getWorldQuaternion(new THREE.Quaternion());
  const points = new THREE.Vector3(0, 1, 0).applyQuaternion(now);
  mixWorldTurn(bone, new THREE.Quaternion().setFromUnitVectors(points, direction).multiply(now), amount);
}

function mixWorldTurn(bone: THREE.Object3D, goal: THREE.Quaternion, amount: number): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.slerp(parent.invert().multiply(goal), amount);
  bone.updateWorldMatrix(false, true);
}
