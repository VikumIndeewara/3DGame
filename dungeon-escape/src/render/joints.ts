import * as THREE from "three";

// Moves the bones of a character: arms, legs and hands. The Imp and the explorer come from the
// same maker and their bones have the same names, so both use this.

const ACROSS_HAND = new THREE.Vector3(0, 0, 1); // seen from the hand, towards the index finger
const FINGERS = ["index", "middle", "ring", "pinky"]; // the Imp has no pinky
const KNEELING = { thigh: -0.2, knee: 1.75, foot: 2.3 }; // how far these joints are turned
const FIST = [1.3, 1.5, 0.9]; // how far each finger joint closes, in radians

const GIVE_IN = 0.28; // how far the knee bends after landing, in radians
// How far the foot is turned during a double step: [part, radians]. Above 0, the heel is up.
const ROLL = [[0, -0.35], [0.09, 0], [0.28, 0], [0.5, 0.6], [0.58, 0.75], [0.75, 0], [0.92, -0.35], [1, -0.35]];

function rollAt(part: number): number {
  const i = Math.max(1, ROLL.findIndex(([end]) => part <= end));
  const [[from, start], [to, end]] = [ROLL[i - 1], ROLL[i]];
  return THREE.MathUtils.lerp(start, end, THREE.MathUtils.smoothstep(part, from, to));
}

/** The same angle between half a turn to the left and half a turn to the right. */
const turnBack = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createArm(object: THREE.Object3D, side: "l" | "r", down: number) {
  const shoulder = createJoint(object, `upperarm_${side}`);
  const elbow = createJoint(object, `lowerarm_${side}`);
  /**
   * `out` stretches the arm out to the side: 0 is down, 1 is level. `inwards` turns the lower
   * arm back towards the body, in radians.
   */
  return (angle: number, bend: number, out = 0, inwards = 0): void => {
    shoulder.turn(angle, down * (1 - out));
    elbow.turn(bend, Math.sign(down) * inwards);
  };
}

export function createLeg(object: THREE.Object3D, side: "l" | "r") {
  const hip = createJoint(object, `thigh_${side}`);
  const knee = createJoint(object, `calf_${side}`);
  const foot = createJoint(object, `foot_${side}`);
  const ball = createJoint(object, `ball_${side}`); // where the toes begin
  const outside = side === "l" ? 1 : -1;
  const upper = knee.place.clone().sub(hip.place);
  const lower = foot.place.clone().sub(knee.place);
  /** How far below the hip a point is after turning it forwards or backwards. */
  const depth = ({ y, z }: THREE.Vector3, angle: number): number => z * Math.sin(angle) - y * Math.cos(angle);
  /** How far in front of the hip the same point is. */
  const across = ({ y, z }: THREE.Vector3, angle: number): number => z * Math.cos(angle) + y * Math.sin(angle);
  const length = -(upper.y + lower.y);
  const toes = ball.place.clone().sub(foot.place);
  const heel = new THREE.Vector3(0, toes.y, -toes.z * 0.3);

  /** Finds the hip and knee angles that put the ankle at this place, seen from the hip. */
  function reach(y: number, z: number): { thigh: number; bend: number } {
    const [a, b] = [Math.hypot(upper.y, upper.z), Math.hypot(lower.y, lower.z)];
    const distance = Math.min(Math.hypot(y, z), a + b);
    const corner = Math.acos(THREE.MathUtils.clamp((distance ** 2 - a ** 2 - b ** 2) / (2 * a * b), -1, 1));
    const upperAngle = Math.atan2(upper.z, upper.y);
    const thigh = Math.atan2(z, y) - Math.atan2(b * Math.sin(corner), a + b * Math.cos(corner)) - upperAngle;
    const bend = corner + upperAngle - Math.atan2(lower.z, lower.y);
    return { thigh: turnBack(thigh), bend: turnBack(bend) };
  }

  return {
    length,
    /**
     * `part` goes from 0 to 1 during a double step. In the first half the foot stands on the
     * floor and moves back evenly; in the second half it swings forwards with a bent knee.
     * `crouch` bends both knees, in radians, for sneaking.
     * `kneel` goes from 0 to 1, where the character is down on its knees.
     * `apart` moves the leg out to the side and turns the toes out, in radians.
     * `walk` makes the foot roll: it lands on the heel and leaves the floor with the toes. The
     * knee gives in a little after landing. From 0 to 1.
     * Returns how much lower the body must be for this foot or knee to touch the floor.
     */
    step(part: number, stride: number, crouch = 0, kneel = 0, apart = 0, walk = 0): number {
      const lifted = part < 0.5 ? 0 : part * 2 - 1;
      const forwards = part < 0.5 ? 1 - part * 4 : -Math.cos(lifted * Math.PI);
      const bent = crouch + (part < 0.5 ? walk * GIVE_IN * Math.sin(Math.PI * (part * 2) ** 0.7) : 0);
      let thigh = THREE.MathUtils.lerp(-stride * forwards - bent, KNEELING.thigh, kneel);
      const lift = stride * (1.8 - 0.6 * walk); // a rolling foot needs less
      let bend = THREE.MathUtils.lerp(Math.sin(lifted * Math.PI) * lift + bent * 2, KNEELING.knee, kneel);
      const kneeDepth = depth(upper, thigh);
      const ankleDepth = kneeDepth + depth(lower, thigh + bend);

      // The foot turns around its toes or its heel, which stay where they are. So the ankle moves.
      const roll = walk * (1 - kneel) * rollAt(part);
      if (roll !== 0) {
        const { y, z } = roll > 0 ? toes : heel;
        const ankleZ = across(upper, thigh) + across(lower, thigh + bend);
        ({ thigh, bend } = reach(
          -ankleDepth + y - (y * Math.cos(roll) - z * Math.sin(roll)),
          ankleZ + z - (z * Math.cos(roll) + y * Math.sin(roll)),
        ));
      }
      hip.turn(thigh, apart * outside, apart * outside * 1.5);
      knee.turn(bend, 0);
      foot.turn(-(thigh + bend) + roll + kneel * KNEELING.foot, -apart * outside); // stays level, except on its knees
      ball.turn(-Math.max(0, roll), 0); // the toes stay flat on the floor
      return Math.max(kneeDepth, ankleDepth) * Math.cos(apart) - length;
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
  const side = hand.name.slice(-1); // "l" or "r"
  const joints = FINGERS.flatMap((finger) => {
    // All joints of a finger bend around the same line, seen from the hand.
    const line = ACROSS_HAND.clone().multiplyScalar(side === "l" ? -1 : 1); // the left hand is a mirror image
    return FIST.flatMap((angle, i) => {
      const bone = hand.getObjectByName(`${finger}_0${i + 1}_${side}`);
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
