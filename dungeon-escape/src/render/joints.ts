import * as THREE from "three";

// Moves the bones of a character: arms, legs and hands. The Imp and the explorer come from the
// same maker and their bones have the same names, so both use this.

const ACROSS_HAND = new THREE.Vector3(0, 0, 1); // seen from the hand, towards the index finger
const FINGERS = ["index", "middle", "ring", "pinky"]; // the Imp has no pinky
const FIST = [1.3, 1.5, 0.9]; // how far each finger joint closes, in radians

export function createArm(object: THREE.Object3D, side: "l" | "r", down: number) {
  const shoulder = createJoint(object, `upperarm_${side}`);
  const elbow = createJoint(object, `lowerarm_${side}`);
  /** `out` stretches the arm out to the side: 0 is down, 1 is level. */
  return (angle: number, bend: number, out = 0): void => {
    shoulder.turn(angle, down * (1 - out));
    elbow.turn(bend, 0);
  };
}

export function createLeg(object: THREE.Object3D, side: "l" | "r") {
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
     * `crouch` bends both knees, in radians, for sneaking.
     * Returns how much lower the body must be for this foot to touch the floor.
     */
    step(part: number, stride: number, crouch = 0): number {
      const lifted = part < 0.5 ? 0 : part * 2 - 1;
      const forwards = part < 0.5 ? 1 - part * 4 : -Math.cos(lifted * Math.PI);
      const thigh = -stride * forwards - crouch;
      const bend = Math.sin(lifted * Math.PI) * stride * 1.8 + crouch * 2;
      hip.turn(thigh, 0);
      knee.turn(bend, 0);
      foot.turn(-(thigh + bend), 0); // stays level
      return depth(upper, thigh) + depth(lower, thigh + bend) - length;
    },
  };
}

/* The directions of the whole character. */
const SIDEWAYS = new THREE.Vector3(1, 0, 0);
const FORWARDS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A bone that can be turned as seen from the whole character. Bones have their own directions,
 * and "turn around x" would mean something else for each of them.
 */
export function createJoint(object: THREE.Object3D, name: string) {
  const bone = object.getObjectByName(name);
  if (!bone?.parent) throw new Error(`The model has no bone called "${name}".`);
  const start = bone.quaternion.clone();
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()); // the character itself isn't turned yet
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

/** Returns a function that closes the hand: 0 is open, 1 is a fist. */
export function createFist(hand: THREE.Object3D): (amount: number) => void {
  const joints = FINGERS.flatMap((finger) => {
    // All joints of a finger bend around the same line, seen from the hand.
    const line = ACROSS_HAND.clone();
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
