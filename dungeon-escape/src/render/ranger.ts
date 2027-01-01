import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Position } from "../rules/level";
import type { GameState, MoveMode } from "../rules/state";
import { UNLOCK_TIME } from "../rules/items";
import { LEAP_TIME } from "../rules/step";
import { isSolid } from "../rules/tiles";
import { all, createClipPlayer, findPictures, lengthOf, loadClips, partAt, stepLength, travels, type MoveControl } from "./clips";
import { createArm, createFist, createJoint, createLeg } from "./joints";

// The 3D model of the explorer: the Ranger outfit with a human head, both by Quaternius (CC0).
// The files have no movements. Some are ready-made: data/movements.json says which ones, and you
// choose them in the character viewer. All others are made here. Without the files of the model,
// the block explorer stays.

const HEIGHT = 0.85; // in tiles, a little smaller than the Imp
const ARMS_DOWN = 1.15; // in the file, the arms point sideways; this turns them down (radians)
const NECK = 1.5; // in the file, everything above this height is neck or head
const HANDS = 0.76; // in the file, the arms point sideways, and everything further out is hands
const NEAREST = "decayExponent ), 0.01 )"; // a piece of the light code of Three.js

// Only for ready-made movements.
const HURT_TIME = 0.5; // seconds
const LONGEST_PICK = 1; // seconds; a longer movement is played faster
const TAKE_OFF = 0.35; // how much of a leap its start may take, from 0 to 1
const MODES = { stand: "idle", walk: "walk", sneak: "sneak", run: "run", leap: "leap" } as const;
const SLOW_SLOTS = ["stand", "walk", "sneak", "run", "leap"] as const; // these go on for a while
const FALL_LENGTH = 1; // tiles of free floor behind it, to lie down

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
  /** From 0 to 1: rolls the feet, turns the chest with the steps and swings the free arm loosely. */
  swagger: number;
}
const POSES: Record<MoveMode, Pose> = {
  idle: { lean: 0, crouch: 0.04, lantern: -0.35, elbows: -0.5, swing: 0, swagger: 0 },
  walk: { lean: 0.02, crouch: 0.05, lantern: -0.4, elbows: -0.5, swing: 0.95, swagger: 1 },
  sneak: { lean: 0.4, crouch: 0.6, lantern: -0.5, elbows: -0.9, swing: 0.4, swagger: 0 },
  run: { lean: 0.28, crouch: 0.12, lantern: -0.5, elbows: -1.1, swing: 1.1, swagger: 0 },
  leap: { lean: 0.3, crouch: 0.35, lantern: -1, elbows: -0.6, swing: 0, swagger: 0 },
};

// Standing still, it takes a hero pose: feet apart, chest out, fists beside the body.
const HERO = { stride: 0.2, apart: 0.16, chest: -0.1, turn: 0.18, look: 0.18, armsOut: 0.14, elbows: -0.3, inwards: 0.35, back: 0.05 };

const PICK_TIME = 0.5; // seconds for bending down to a key and up again
const FLINCH_TIME = 0.45; // seconds after a hit
const FALL_TIME = 0.7; // seconds until it is on its knees
const MOST_TWIST = 0.9; // how far it turns its body to a key or a door
// Walking like a strong, calm fighter: the chest turns against the legs, and the free arm
// swings in front of the body with a bent elbow and back with a straight one.
const SWAGGER = { chest: 0.2, side: 0.04, elbow: 0.38, inwards: 0.4, armOut: 0.08 };
const LEAP_SPREAD = 0.75; // how far the legs are apart in the middle of a leap

export interface Ranger {
  object: THREE.Object3D;
  moves: MoveControl;
  /** Moves arms, legs and back. `distance` is how far it has walked since the last picture, in tiles. */
  update(state: GameState, distance: number, dt: number): void;
  /** Writes down where the lantern hangs, in the world. */
  findLantern(place: THREE.Vector3): void;
}

/** Returns null if the files can't be loaded. */
export async function createRanger(): Promise<Ranger | null> {
  const loaded = await loadRanger();
  if (!loaded) return null;
  const object = loaded;

  const hand = object.getObjectByName("hand_r")!;
  const freeArm = createArm(object, "l", -ARMS_DOWN);
  const lanternArm = createArm(object, "r", ARMS_DOWN);
  const legs = [createLeg(object, "l"), createLeg(object, "r")];
  const back = createJoint(object, "spine_01");
  const head = createJoint(object, "Head");
  createFist(hand)(0.9);
  const closeFreeHand = createFist(object.getObjectByName("hand_l")!);
  const finger = object.getObjectByName("middle_02_r")!; // the handle of the lantern lies in it
  const scale = object.scale.y;
  const clipPlayer = createClipPlayer(object, await loadClips("/models/explorer-moves.json"));
  const { clips } = clipPlayer;
  const hips = object.getObjectByName("pelvis")!;
  const standing = findHips();

  const pose = { ...POSES.idle };
  let walked = 0.5; // in whole double steps; it begins with the right foot in front
  let speed = 0; // tiles per second, smoothed
  let leaping = 0; // from 0 to 1
  let hero = 1; // from 0 to 1
  let time = 0;

  // What happened is found by comparing with the last picture.
  let { keys, health }: { keys: GameState["keys"]; health: number } = { keys: [], health: 0 };
  let pickTimer = PICK_TIME; // seconds since it took a key
  let flinchTimer = FLINCH_TIME; // seconds since it was hit
  let unlocking = 0; // from 0 to 1
  let fallen = 0; // from 0 to 1
  let twist = 0;
  const shares = { stand: 1, walk: 0, sneak: 0, run: 0, leap: 0 }; // how much each one is going on
  let leapPart = 0; // from 0 to 1
  let unlockPart = 0; // from 0 to 1
  let lostFor = 0; // seconds
  let fallTurn = 0; // how far it turns while it falls, so that it doesn't fall into a wall

  /** How far to turn from looking ahead to looking at this place. */
  function angleTo([x, z]: Position, { player }: GameState): number {
    const angle = Math.atan2(x - player.x, z - player.z) - player.facing;
    return THREE.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -MOST_TWIST, MOST_TWIST);
  }

  /** How high the hips are above the feet of the model, in tiles. */
  function findHips(): number {
    const place = new THREE.Vector3();
    return hips.getWorldPosition(place).y - object.getWorldPosition(place).y;
  }

  function playClips(state: GameState, reaching: number, dt: number): void {
    const { player, unlocking: work } = state;
    const takeOff = Math.min(clips.leap?.start?.seconds ?? 0, LEAP_TIME * TAKE_OFF);
    if (player.leap) leapPart = Math.max(0, (player.leap.time - takeOff) / (LEAP_TIME - takeOff));
    // The game lifts the explorer itself, so a movement must not jump on top of that.
    const stayDown = (): void => {
      object.position.y -= Math.max(0, findHips() - standing);
    };
    for (const slot of SLOW_SLOTS) {
      clipPlayer.track(slot, player.mode === MODES[slot] && state.status !== "lost", dt);
      const clip = clips[slot]?.main;
      const share = shares[slot];
      if (!clip || share < 0.001) continue;
      const isWalk = slot !== "stand" && slot !== "leap" && travels(clip);
      const part = slot === "leap" ? leapPart : isWalk ? walked : (time / clip.seconds) % 1;
      // While running, the right arm holds the lantern still. The left one may be busy with a key.
      const body = share * (1 - reaching);
      const parts = { legs: share, back: body, left: body, right: slot === "run" && isWalk ? body * 0.25 : body };
      clipPlayer.followStage(slot, part, parts, slot === "leap" ? takeOff : undefined);
      if (slot === "leap") stayDown();
    }
    const still = 1 - Math.min(1, speed); // while it moves, the legs must go on walking
    for (const slot of SLOW_SLOTS) if (clipPlayer.followEnd(slot, still) > 0 && slot === "leap") stayDown();

    let turn = 0; // the whole body turns to the key or the door
    if (clips.pick) {
      const length = Math.min(lengthOf(clips.pick), LONGEST_PICK);
      const { smoothstep } = THREE.MathUtils;
      const share = smoothstep(pickTimer, 0, 0.12) * (1 - smoothstep(pickTimer, length - 0.2, length));
      const pictures = findPictures(clips.pick, (pickTimer / length) * lengthOf(clips.pick));
      clipPlayer.followAll(pictures, { ...all(share), legs: share * shares.stand });
      turn = twist * share * shares.stand;
    }
    clipPlayer.track("unlock", work !== null, dt);
    if (clips.unlock) {
      const { main } = clips.unlock;
      if (work) unlockPart = main.isLoop ? partAt(main, work.seconds) : work.seconds / UNLOCK_TIME;
      clipPlayer.followStage("unlock", unlockPart, { ...all(unlocking), legs: unlocking * shares.stand });
      const ending = clipPlayer.followEnd("unlock", shares.stand);
      turn = THREE.MathUtils.lerp(turn, twist, Math.max(unlocking, ending) * shares.stand);
    }

    if (clips.hurt && flinchTimer < HURT_TIME) {
      const share = THREE.MathUtils.smoothstep(flinchTimer, 0, 0.08) * 1.5;
      clipPlayer.add(clips.hurt, (flinchTimer / HURT_TIME) * lengthOf(clips.hurt), { ...all(share), legs: 0 });
    }

    if (state.status !== "lost") lostFor = 0;
    else if (clips.lose) {
      if (lostFor === 0) fallTurn = findRoom(state);
      lostFor += dt;
      clipPlayer.followAll(findPictures(clips.lose, lostFor), all(THREE.MathUtils.smoothstep(lostFor, 0, 0.2)));
    }
    object.rotation.y = turn + fallTurn * THREE.MathUtils.smoothstep(lostFor, 0, 0.8);
  }

  /** It falls on its back. Returns the smallest turn that gives it enough floor. */
  function findRoom(state: GameState): number {
    const { x, z, facing } = state.player;
    const turns = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI];
    const isFree = (turn: number): boolean => {
      for (let way = 0.25; way <= FALL_LENGTH; way += 0.25) {
        if (isSolid(state, x - Math.sin(facing + turn) * way, z - Math.cos(facing + turn) * way)) return false;
      }
      return true;
    };
    return turns.find(isFree) ?? 0;
  }

  return {
    object,
    moves: clipPlayer.control,
    update(state, distance, dt) {
      const { player } = state;
      const ease = 1 - Math.exp(-12 * dt);
      time += dt;
      clipPlayer.reset();

      pickTimer += dt;
      flinchTimer += dt;
      const taken = state.held.length > 0 ? keys.find((key) => !state.keys.includes(key)) : undefined;
      if (taken) {
        pickTimer = 0;
        twist = angleTo(taken.at, state);
      }
      if (player.health < health) flinchTimer = 0;
      ({ keys } = state);
      ({ health } = player);
      if (state.unlocking) twist = angleTo(state.doors[state.unlocking.door].at, state);
      unlocking += (Number(state.unlocking !== null) - unlocking) * ease;
      fallen = state.status === "lost" ? Math.min(1, fallen + dt / FALL_TIME) : 0;

      // Movements that a ready-made one replaces stay 0 here.
      const picking = !clips.pick && pickTimer < PICK_TIME ? Math.sin((pickTimer / PICK_TIME) * Math.PI) : 0;
      // The square root makes it quick at the beginning and slow at the end.
      const flinch = clips.hurt ? 0 : flinchTimer < FLINCH_TIME ? Math.sin(Math.sqrt(flinchTimer / FLINCH_TIME) * Math.PI) : 0;
      const kneel = clips.lose ? 0 : THREE.MathUtils.smoothstep(fallen, 0, 1);
      const turningKey = clips.unlock ? 0 : unlocking;
      const reaching = Math.max(picking, turningKey);

      const goal = POSES[player.mode];
      for (const name of ["lean", "crouch", "lantern", "elbows", "swing", "swagger"] as const) {
        pose[name] += (goal[name] - pose[name]) * ease;
      }
      const inAir = player.leap ? Math.sin((player.leap.time / LEAP_TIME) * Math.PI) : 0;
      leaping += (inAir - leaping) * (1 - Math.exp(-25 * dt));
      if (dt > 0) speed += (Math.min(distance / dt, 4) - speed) * ease;

      // Faster means longer steps. The legs follow the distance, so the feet don't slide.
      const stride = Math.min(0.75, 0.3 + 0.17 * speed) * Math.min(1, speed / 0.4);
      let doubleStep = 4 * legs[0].length * scale * Math.sin(stride);
      for (const slot of SLOW_SLOTS) {
        const isNow = player.mode === MODES[slot];
        shares[slot] += (Number(isNow) - shares[slot]) * (slot === "leap" ? 1 - Math.exp(-25 * dt) : ease);
      }
      for (const slot of ["walk", "sneak", "run"] as const) {
        const clip = clips[slot]?.main;
        if (clip && travels(clip)) doubleStep = THREE.MathUtils.lerp(doubleStep, stepLength(clip, scale, speed), shares[slot]);
      }
      if (!player.leap) walked = (walked + distance / Math.max(doubleStep, 0.2)) % 1;

      const isStanding = player.mode === "idle" && state.status !== "lost";
      hero += (Number(isStanding) - hero) * (1 - Math.exp(-(isStanding ? 7 : 14) * dt));

      // In the air and in the hero pose, one foot is in front and the other one behind.
      const nearest = Math.round(walked * 2) / 2;
      const phase = THREE.MathUtils.lerp(walked, nearest, Math.max(leaping, hero));
      const spread = THREE.MathUtils.lerp(Math.max(stride, HERO.stride * hero), LEAP_SPREAD, leaping);
      const crouch = pose.crouch + picking * 0.35 + flinch * 0.25;
      const swagger = pose.swagger * Math.min(1, speed / 0.4) * (1 - leaping) * (1 - hero);
      const drops = legs.map((leg, i) => leg.step((phase + i / 2) % 1, spread, crouch, kneel, HERO.apart * hero * (1 - kneel), swagger));
      const toes = kneel * 0.03 + kneel * (1 - kneel) * 0.25; // while falling, they would go into the floor
      object.position.y = Math.max(...drops) * scale + toes; // the lowest foot or knee is on the floor

      // 1 when the free arm is furthest back: the left foot, on the same side, is then in front.
      const armBack = Math.cos((walked - 0.03) * Math.PI * 2);
      const swing = armBack * stride * pose.swing * (1 - leaping);
      const proud = hero * (1 - reaching) * (1 - kneel); // the upper body, when the hands have nothing to do
      const front = nearest % 1 === 0.5 ? 1 : -1; // the body turns away from the foot in front
      const breath = Math.sin(time * 2) * 0.015;
      const lean = pose.lean + breath + picking * 0.5 + turningKey * 0.1 - flinch * 0.45 + kneel * 0.45 + proud * HERO.chest;

      // The free arm swings, keeps the balance in the air, or reaches for a key or a lock.
      const turning = Math.sin(time * 14) * 0.06 * turningKey; // turns the key in the lock
      const freeAngle = THREE.MathUtils.lerp(swing + proud * HERO.back, -1.5, reaching) + turning;
      const loose = swagger * (1 - reaching) * (1 - kneel);
      const swingingElbow = pose.elbows + armBack * SWAGGER.elbow * loose;
      const freeElbow = THREE.MathUtils.lerp(THREE.MathUtils.lerp(swingingElbow, HERO.elbows, proud), -0.15, reaching);
      const armOut = Math.max(leaping * 0.7, flinch * 0.5, proud * HERO.armsOut, loose * SWAGGER.armOut);
      const inwards = proud * HERO.inwards + loose * SWAGGER.inwards * (0.5 - armBack / 2);
      freeArm(freeAngle * (1 - kneel) - lean * kneel, freeElbow, armOut, inwards);
      closeFreeHand(Math.max(0.25, proud, loose * 0.9) * (1 - reaching));
      const carrying = THREE.MathUtils.lerp(pose.lantern - swing * 0.15, HERO.back, proud);
      const lanternAngle = THREE.MathUtils.lerp(carrying, -lean, kneel);
      const lanternElbow = THREE.MathUtils.lerp(pose.elbows, HERO.elbows, proud);
      lanternArm(lanternAngle, lanternElbow, Math.max(flinch * 0.3, proud * HERO.armsOut), proud * HERO.inwards);

      const chest = armBack * SWAGGER.chest * loose; // the shoulder goes with the arm
      const side = -Math.sin(walked * Math.PI * 2) * SWAGGER.side * loose; // over the foot on the floor
      back.turn(lean, side, twist * reaching + proud * front * HERO.turn + chest);
      // It keeps looking ahead, but looks down at a key and when it has lost.
      head.turn(-lean * 0.8 + picking * 0.5 + kneel * 0.8, -side, -proud * front * HERO.look - chest);
      playClips(state, reaching, dt);
      clipPlayer.playShown();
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
