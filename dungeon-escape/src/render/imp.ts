import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

// The 3D model of the monster: the Imp by Quaternius. Its license allows using it in a game,
// but not sharing the file, so the file isn't in Git. Without it, the block monster stays.

const FILE = "/models/imp.glb";
const HEIGHT = 0.95; // in tiles, a little lower than the walls
const ARMS_DOWN = 1.15; // in the file, the arms point sideways; this turns them down (radians)

export interface Imp {
  object: THREE.Object3D;
  /** The colour of the eyes. Change it to change the mood. */
  eyes: THREE.Color;
  /** Swings both arms: 0 hangs down, a quarter turn (negative) points forwards. */
  swingArms(angle: number): void;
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

  const left = createJoint(object, "upperarm_l");
  const right = createJoint(object, "upperarm_r");
  const swing = new THREE.Quaternion();
  const down = new THREE.Quaternion();
  return {
    object,
    eyes,
    swingArms(angle) {
      swing.setFromAxisAngle(SIDEWAYS, angle);
      left?.turn(down.setFromAxisAngle(FORWARDS, -ARMS_DOWN).premultiply(swing));
      right?.turn(down.setFromAxisAngle(FORWARDS, ARMS_DOWN).premultiply(swing));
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
  if (!bone?.parent) return null;
  const start = bone.quaternion.clone();
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()); // the monster itself isn't turned yet
  const back = parent.clone().invert();
  return {
    turn(rotation: THREE.Quaternion): void {
      bone.quaternion.copy(back).multiply(rotation).multiply(parent).multiply(start);
    },
  };
}
