import * as THREE from "three";
import { CLAW_WINDUP } from "../rules/monster";
import type { GameState, MonsterState, Player } from "../rules/state";
import { LEAP_TIME } from "../rules/step";
import type { MoveControl } from "./clips";
import { glowing } from "./effects";
import { createImp, type Imp } from "./imp";
import { createRanger, type Ranger } from "./ranger";

const CALM_EYES = glowing("#ffe08a", 1.6);
const ANGRY_EYES = glowing("#ff6a1a", 3);
const LANTERN_HEIGHT = 0.11; // tiles
const LANTERN_BELOW_HAND = 0.1; // tiles
const LEAP_HEIGHT = 1; // enough to clear the monster's horns

export interface Explorer {
  object: THREE.Group;
  /** Resolves when the 3D model is there, or can't be loaded. */
  ready: Promise<void>;
  /** Draws the player between two ticks. `blend` goes from 0 (previous) to 1 (current). */
  update(before: GameState, now: GameState, blend: number, dt: number): void;
  /** Null until the 3D model is there. */
  moves(): MoveControl | null;
}

/** A small hooded explorer carrying a lantern. The model faces +z. */
export function createExplorer(): Explorer {
  const cloak = new THREE.MeshStandardMaterial({ color: "#3f8f5f", roughness: 0.9, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: "#3a2a20", roughness: 1 });
  const skin = new THREE.MeshStandardMaterial({ color: "#e0b08a", roughness: 0.8 });

  const object = new THREE.Group();
  const upper = new THREE.Group(); // everything except the legs, so sneaking can lower it
  object.add(upper);

  const body = part(new THREE.CylinderGeometry(0.11, 0.2, 0.36, 7), cloak, 0, 0.32, 0);
  const head = part(new THREE.SphereGeometry(0.1, 8, 6), skin, 0, 0.56, 0.03);
  const hood = part(new THREE.ConeGeometry(0.15, 0.28, 7), cloak, 0, 0.64, -0.03);
  hood.rotation.x = -0.25;
  const arm = part(new THREE.BoxGeometry(0.06, 0.06, 0.2), cloak, -0.17, 0.38, 0.12);
  upper.add(body, head, hood, arm);

  const lantern = new THREE.Group();
  const handle = part(new THREE.TorusGeometry(0.03, 0.007, 6, 12), dark, 0, 0.07, 0);
  handle.rotation.y = Math.PI / 2; // the fingers close around it from the side
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, LANTERN_HEIGHT, 0.08),
    new THREE.MeshBasicMaterial({ color: glowing("#ffc870", 3) }),
  );
  lantern.add(handle, glass);
  lantern.position.set(-0.17, 0.29, 0.22);
  const light = new THREE.PointLight("#ffb860", 5, 6);
  light.position.set(-0.17, 0.55, 0.3);
  // Walls and monsters throw moving shadows. Things closer than this don't, or the explorer's
  // own cloak would darken half the picture.
  light.castShadow = true;
  light.shadow.camera.near = 0.75;
  light.shadow.mapSize.set(512, 512);
  light.shadow.normalBias = 0.03;
  upper.add(lantern, light);

  const leftLeg = createLeg(dark, 0.07);
  const rightLeg = createLeg(dark, -0.07);
  object.add(leftLeg, rightLeg);

  // The block explorer stays until the model is loaded, or if its files are missing.
  let ranger: Ranger | null = null;
  const ready = createRanger().then((loaded) => {
    if (!loaded) return;
    ranger = loaded;
    object.add(ranger.object);
    for (const block of [body, head, hood, arm, leftLeg, rightLeg]) block.visible = false;
  });

  let stride = 0;

  return {
    object,
    ready,
    moves: () => ranger?.moves ?? null,
    update(before, now, blend, dt) {
      const { player: previous } = before;
      const { player: current } = now;
      const distance = moveModel(object, previous, current, blend, dt);
      const ease = 1 - Math.exp(-15 * dt);

      // Legs swing with the distance covered, so they match every speed.
      object.position.y = THREE.MathUtils.lerp(leapHeight(previous), leapHeight(current), blend);
      stride += distance * 9;
      const swing = current.mode === "idle" ? 0 : Math.sin(stride) * 0.6;
      leftLeg.rotation.x += (swing - leftLeg.rotation.x) * ease;
      rightLeg.rotation.x = -leftLeg.rotation.x;

      if (ranger) {
        // The lantern hangs from the hand, but always upright.
        ranger.update(now, distance, dt);
        ranger.findLantern(lantern.position);
        object.worldToLocal(lantern.position);
        const floor = LANTERN_HEIGHT / 2 - object.position.y;
        lantern.position.y = Math.max(floor, lantern.position.y - LANTERN_BELOW_HAND);
        return;
      }

      const sneaking = current.mode === "sneak";
      upper.position.y += ((sneaking ? -0.08 : 0) - upper.position.y) * ease;
      upper.rotation.x += ((sneaking ? 0.25 : 0) - upper.rotation.x) * ease;
    },
  };
}

/** Height above the floor: a smooth arc from take-off to landing. */
function leapHeight(player: Player): number {
  return player.leap ? Math.sin((player.leap.time / LEAP_TIME) * Math.PI) * LEAP_HEIGHT : 0;
}

export interface MonsterModel {
  object: THREE.Group;
  /** Resolves when the 3D model is there, or can't be loaded. */
  ready: Promise<void>;
  update(previous: MonsterState, current: MonsterState, blend: number, dt: number): void;
  /** Null until the 3D model is there. */
  moves(): MoveControl | null;
}

/** A red block monster with horns, until the Imp has been loaded. The model faces +z. */
export function createMonsterModel(): MonsterModel {
  const red = new THREE.MeshStandardMaterial({ color: "#c23a34", roughness: 0.85, flatShading: true });
  const bone = new THREE.MeshStandardMaterial({ color: "#eadfc4", roughness: 0.7, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: "#3a1214", roughness: 1 });
  const eyes = new THREE.MeshBasicMaterial({ color: CALM_EYES });
  const yellow = new THREE.MeshBasicMaterial({ color: "#ffd23d" });

  const object = new THREE.Group();
  const upper = new THREE.Group();
  object.add(upper);
  upper.add(
    part(new THREE.BoxGeometry(0.5, 0.5, 0.42), red, 0, 0.42, 0),
    part(new THREE.BoxGeometry(0.3, 0.06, 0.02), dark, 0, 0.3, 0.22), // mouth
    part(new THREE.BoxGeometry(0.09, 0.09, 0.02), eyes, -0.12, 0.5, 0.22),
    part(new THREE.BoxGeometry(0.09, 0.09, 0.02), eyes, 0.12, 0.5, 0.22),
  );
  for (const side of [-1, 1]) {
    const horn = part(new THREE.ConeGeometry(0.07, 0.24, 6), bone, side * 0.2, 0.76, 0);
    horn.rotation.z = side * -0.35;
    upper.add(horn);
  }
  const arms = [-1, 1].map((side) => createClawArm(red, bone, side * 0.31));
  upper.add(...arms);
  const leftLeg = createLeg(dark, 0.13);
  const rightLeg = createLeg(dark, -0.13);
  object.add(leftLeg, rightLeg);

  const blocks = [...upper.children, leftLeg, rightLeg];
  let imp: Imp | null = null;
  const ready = createImp().then((loaded) => {
    if (!loaded) return;
    imp = loaded;
    upper.add(imp.object);
    for (const block of blocks) block.visible = false;
  });

  // The "!" that shows when the monster has noticed the player.
  const mark = new THREE.Group();
  mark.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.08), yellow),
    part(new THREE.BoxGeometry(0.08, 0.08, 0.08), yellow, 0, -0.2, 0),
  );
  mark.position.y = 1.25;
  object.add(mark);

  // Stars that circle its head while it is confused.
  const stars = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    stars.add(part(new THREE.OctahedronGeometry(0.06), yellow, Math.sin(angle) * 0.35, 0, Math.cos(angle) * 0.35));
  }
  stars.position.y = 1.05;
  object.add(stars);

  let stride = 0;

  return {
    object,
    ready,
    moves: () => imp?.moves ?? null,
    update(previous, current, blend, dt) {
      const distance = moveModel(object, previous, current, blend, dt);
      stride += distance * 7;
      leftLeg.rotation.x = Math.sin(stride) * 0.6;
      rightLeg.rotation.x = -leftLeg.rotation.x;
      upper.position.y = Math.abs(Math.sin(stride)) * 0.05;
      upper.rotation.x = current.mode === "chase" ? 0.15 : 0; // lean into the chase
      const armAngle = clawAngle(current);
      for (const arm of arms) arm.rotation.x = armAngle;
      eyes.color.copy(current.mode === "patrol" ? CALM_EYES : ANGRY_EYES);
      mark.visible = current.mode === "alert";
      stars.visible = current.mode === "confused";
      stars.rotation.y += 5 * dt;
      if (imp) {
        imp.eyes.copy(eyes.color);
        imp.update(current, distance, dt);
        upper.position.y = upper.rotation.x = 0; // the Imp moves its own back and legs
      }
      upper.rotation.y = stars.visible ? Math.sin(current.timer * 18) * 0.25 : 0; // shakes its head
    },
  };
}

/** An arm with three claws, pointing forwards. The group sits at the shoulder. */
function createClawArm(skin: THREE.Material, claw: THREE.Material, x: number): THREE.Group {
  const shoulder = new THREE.Group();
  shoulder.position.set(x, 0.5, 0.05);
  shoulder.add(part(new THREE.BoxGeometry(0.11, 0.11, 0.3), skin, 0, 0, 0.13));
  for (const offset of [-0.045, 0, 0.045]) {
    const spike = part(new THREE.ConeGeometry(0.024, 0.18, 5), claw, offset, 0, 0.36);
    spike.rotation.x = Math.PI / 2; // cones point up, so tip them forwards
    shoulder.add(spike);
  }
  return shoulder;
}

/** Arm angle in radians: positive hangs down, negative is raised. */
function clawAngle(monster: MonsterState): number {
  const down = 0.8;
  const raised = -1.3;
  if (monster.mode !== "attack") return down;
  if (monster.timer < CLAW_WINDUP) return THREE.MathUtils.lerp(down, raised, monster.timer / CLAW_WINDUP);
  const slash = Math.min(1, (monster.timer - CLAW_WINDUP) / 0.1); // comes down in 0.1 seconds
  return THREE.MathUtils.lerp(raised, down, slash);
}

/** Places a model between two ticks and turns it smoothly. Returns the distance moved. */
function moveModel(
  object: THREE.Object3D,
  previous: { x: number; z: number },
  current: { x: number; z: number; facing: number },
  blend: number,
  dt: number,
): number {
  const { x: oldX, z: oldZ } = object.position;
  object.position.x = THREE.MathUtils.lerp(previous.x, current.x, blend);
  object.position.z = THREE.MathUtils.lerp(previous.z, current.z, blend);

  // Turn the short way round, quickly but smoothly.
  const turn = current.facing - object.rotation.y;
  object.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-15 * dt));
  return Math.hypot(object.position.x - oldX, object.position.z - oldZ);
}

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

/** The group sits at the hip, so rotating it swings the leg like a pendulum. */
function createLeg(material: THREE.Material, x: number): THREE.Group {
  const hip = new THREE.Group();
  hip.position.set(x, 0.2, 0);
  hip.add(part(new THREE.BoxGeometry(0.08, 0.2, 0.1), material, 0, -0.1, 0));
  return hip;
}
