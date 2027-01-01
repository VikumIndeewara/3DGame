import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { MoveMode, Player } from "../rules/state";
import { LEAP_TIME } from "../rules/step";
import { createArm, createFist, createJoint, createLeg } from "./joints";

// The 3D model of the explorer: the Ranger outfit with a human head, both by Quaternius (CC0).
// The files have no movements, so they are made here. Without the files, the block explorer stays.

const HEIGHT = 0.85; // in tiles, a little smaller than the Imp
const ARMS_DOWN = 1.15; // in the file, the arms point sideways; this turns them down (radians)
const NECK = 1.5; // in the file, everything above this height is neck or head
const HANDS = 0.76; // in the file, the arms point sideways, and everything further out is hands
const NEAREST = "decayExponent ), 0.01 )"; // a piece of the light code of Three.js

/** How the body is held, in radians. Negative arm angles point forwards and up. */
interface Pose {
  lean: number;
  /** How far the knees are bent. */
  crouch: number;
  /** The arm with the lantern. */
  lantern: number;
  elbows: number;
  /** How far the free arm swings with each step. */
  swing: number;
}
const POSES: Record<MoveMode, Pose> = {
  idle: { lean: 0, crouch: 0.04, lantern: -0.35, elbows: -0.5, swing: 0 },
  walk: { lean: 0.06, crouch: 0.06, lantern: -0.4, elbows: -0.5, swing: 0.8 },
  sneak: { lean: 0.4, crouch: 0.6, lantern: -0.5, elbows: -0.9, swing: 0.4 },
  run: { lean: 0.28, crouch: 0.12, lantern: -0.5, elbows: -1.1, swing: 1.1 },
  leap: { lean: 0.3, crouch: 0.35, lantern: -1, elbows: -0.6, swing: 0 },
};
const LEAP_SPREAD = 0.75; // how far the legs are apart in the middle of a leap

export interface Ranger {
  object: THREE.Object3D;
  /** Moves arms, legs and back. `distance` is how far it has walked since the last picture, in tiles. */
  update(player: Player, distance: number, dt: number): void;
  /** Writes down where the lantern hangs, in the world. */
  findLantern(place: THREE.Vector3): void;
}

/** Returns null if the files can't be loaded. */
export async function createRanger(): Promise<Ranger | null> {
  const object = await loadRanger();
  if (!object) return null;

  const hand = object.getObjectByName("hand_r")!;
  const freeArm = createArm(object, "l", -ARMS_DOWN);
  const lanternArm = createArm(object, "r", ARMS_DOWN);
  const legs = [createLeg(object, "l"), createLeg(object, "r")];
  const back = createJoint(object, "spine_01");
  const head = createJoint(object, "Head");
  createFist(hand)(0.9);
  const finger = object.getObjectByName("middle_02_r")!; // the handle of the lantern lies in it
  const scale = object.scale.y;

  const pose = { ...POSES.idle };
  let walked = 0; // in whole double steps
  let speed = 0; // tiles per second, smoothed
  let leaping = 0; // from 0 to 1
  let time = 0;

  return {
    object,
    update(player, distance, dt) {
      const ease = 1 - Math.exp(-12 * dt);
      time += dt;
      const goal = POSES[player.mode];
      for (const name of ["lean", "crouch", "lantern", "elbows", "swing"] as const) {
        pose[name] += (goal[name] - pose[name]) * ease;
      }
      const inAir = player.leap ? Math.sin((player.leap.time / LEAP_TIME) * Math.PI) : 0;
      leaping += (inAir - leaping) * (1 - Math.exp(-25 * dt));
      if (dt > 0) speed += (Math.min(distance / dt, 4) - speed) * ease;

      // Faster means longer steps. The legs follow the distance, so the feet don't slide.
      const stride = Math.min(0.75, 0.2 + 0.17 * speed) * Math.min(1, speed / 0.4);
      const doubleStep = 4 * legs[0].length * scale * Math.sin(stride);
      if (!player.leap) walked = (walked + distance / Math.max(doubleStep, 0.2)) % 1;

      // In the air, one leg points forwards and the other one back.
      const phase = THREE.MathUtils.lerp(walked, Math.round(walked * 2) / 2, leaping);
      const spread = THREE.MathUtils.lerp(stride, LEAP_SPREAD, leaping);
      const drops = legs.map((leg, i) => leg.step((phase + i / 2) % 1, spread, pose.crouch));
      object.position.y = Math.max(...drops) * scale; // the lower foot stands on the floor

      const swing = Math.sin(walked * Math.PI * 2) * stride * pose.swing * (1 - leaping);
      freeArm(swing, pose.elbows, leaping * 0.7); // in a leap, it keeps the balance
      lanternArm(pose.lantern - swing * 0.15, pose.elbows);

      const breath = Math.sin(time * 2) * 0.015;
      back.turn(pose.lean + breath, 0);
      head.turn(-pose.lean * 0.8, 0); // keeps looking ahead
    },
    findLantern(place) {
      finger.updateWorldMatrix(true, false);
      finger.getWorldPosition(place);
    },
  };
}

async function loadRanger(): Promise<THREE.Object3D | null> {
  const loader = new GLTFLoader();
  const files = await Promise.all([
    loader.loadAsync("/models/ranger.glb"),
    loader.loadAsync("/models/head.glb"),
  ]).catch(() => null);
  if (!files) return null;
  const [ranger, person] = files.map((file) => file.scene);

  for (const mesh of findMeshes(person)) {
    if (mesh.name === "M_Human_Body") keepSkin(mesh.geometry);
    // Both files have the same bones. Let the head follow the bones of the outfit.
    const bones = mesh.skeleton.bones.map((bone) => ranger.getObjectByName(bone.name) as THREE.Bone);
    mesh.bind(new THREE.Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
    ranger.add(mesh);
  }

  const size = new THREE.Box3().setFromObject(ranger);
  ranger.scale.setScalar(HEIGHT / (size.max.y - size.min.y));
  for (const mesh of findMeshes(ranger)) {
    softenLantern(mesh.material as THREE.MeshStandardMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // Three.js doesn't notice when the arms reach into the picture
  }
  return ranger;
}

/**
 * The lantern is so close to the face that it would be far brighter than white, and everything
 * brighter than white glows. So the explorer gets light as if every lamp were at least 1.7 tiles
 * away. Walls, floor and monsters keep the full light.
 */
function softenLantern(material: THREE.MeshStandardMaterial): void {
  material.roughness = Math.max(material.roughness, 0.6); // the eyes are like mirrors in the file
  material.onBeforeCompile = (shader) => {
    // Light gets weaker with the distance squared. Three.js stops at 0.01, which is 0.1 tiles.
    const lights = THREE.ShaderChunk.lights_pars_begin.replace(NEAREST, "decayExponent ), 3.0 )");
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_pars_begin>", lights);
  };
}

function findMeshes(object: THREE.Object3D): THREE.SkinnedMesh[] {
  const meshes: THREE.SkinnedMesh[] = [];
  object.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) meshes.push(child);
  });
  return meshes;
}

/**
 * Keeps only the head and the hands, because the gloves have no fingertips. The rest of the body
 * is below the clothes and would stick out of them.
 */
function keepSkin(geometry: THREE.BufferGeometry): void {
  const { position } = geometry.attributes;
  const isSkin = (corner: number): boolean =>
    position.getY(corner) > NECK || Math.abs(position.getX(corner)) > HANDS;
  const corners = geometry.index!.array; // three numbers for each triangle
  const kept: number[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const triangle = [corners[i], corners[i + 1], corners[i + 2]];
    if (triangle.every(isSkin)) kept.push(...triangle);
  }
  geometry.setIndex(kept);
}
