import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { ATTACK_TIME, CLAW_WINDUP } from "../rules/monster";
import type { MonsterState } from "../rules/state";
import { all, createClipPlayer, findPictures, lengthOf, loadClips, partAt, stepLength, travels, type Move, type MoveControl } from "./clips";
import { createArm, createJoint, createLeg } from "./joints";
import { createSwingPose, swingAt } from "./swing";
import { giveSword, GRABBED } from "./sword";

// The 3D model of the monster: the Imp by Quaternius. Its license allows using it in a game,
// but not sharing the file, so the file isn't in Git. Without it, the block monster stays.
// Its movements are made here, except the ready-made ones that you choose in the character viewer.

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
// A ready-made movement may draw the sword too. It begins at the handle, so the hand goes there first.
const TO_HANDLE = 0.35; // seconds
const BOW = 0.3; // how far it bends while it reaches for the sword

const LUNGE = 0.6; // how far the legs spread in an attack, in radians
const FREE_ARM = 0.35; // the other arm only helps to keep the balance

// How far the upper body leans forwards.
const LEAN = { patrol: 0.05, alert: -0.1, chase: 0.35, attack: 0.25, confused: 0.1 };

export interface Imp {
  object: THREE.Object3D;
  moves: MoveControl;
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
  const clipPlayer = createClipPlayer(object, await loadClips("/models/monster-moves.json"));
  const { clips } = clipPlayer;
  const shares = { patrol: 0, alert: 0, chase: 0, confused: 0 }; // how much each one is going on
  let clipSwing: Move | undefined; // the ready-made attack, if there is one
  let clipSwinging = 0; // from 0 to 1
  let clipTime = 0; // seconds
  let lastSwing: { move: Move; time: number } | null = null; // the attack before, to begin softly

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
  /** Moves the body like the ready-made movements, wherever there are some. */
  function playClips(monster: MonsterState, dt: number, ease: number): void {
    const isArmed = hipSword?.isDrawn(drawn) ?? false;
    for (const mode of ["patrol", "alert", "chase", "confused"] as const) {
      shares[mode] += (Number(monster.mode === mode) - shares[mode]) * ease;
      clipPlayer.track(mode, monster.mode === mode, dt);
      const clip = clips[mode]?.main;
      if (mode === "alert" && drawTime !== null) {
        // The legs of this movement stand still, so they stay as they are.
        clipPlayer.followAll(findPictures(clips.alert!, drawTime), { ...all(shares.alert), legs: isStill(clips.alert!) ? 0 : shares.alert });
        continue;
      }
      if (!clip || shares[mode] < 0.001) continue;
      const isWalk = travels(clip);
      const share = shares[mode] * (isWalk ? Math.min(1, speed / 0.4) : 1);
      const clock = mode === "alert" ? partAt(clip, monster.timer) : (time / clip.seconds) % 1;
      // While walking, a drawn sword stays where it doesn't go into the walls.
      clipPlayer.followStage(mode, isWalk ? walked : clock, { ...all(share), right: isWalk && isArmed ? share * 0.25 : share });
    }

    if (monster.mode !== "attack") {
      const still = 1 - Math.min(1, speed); // while it moves, the legs must go on walking
      for (const mode of ["patrol", "alert", "chase", "confused"] as const) clipPlayer.followEnd(mode, still);
    }

    if (monster.mode === "attack" && clipSwing) {
      // The fastest moment of the swing is exactly when the rules say that it hits.
      const { start, main } = clipSwing;
      const hit = (start?.seconds ?? 0) + main.hit * main.seconds;
      const after = (monster.timer - CLAW_WINDUP) / (ATTACK_TIME - CLAW_WINDUP);
      clipTime = after < 0 ? hit * (monster.timer / CLAW_WINDUP) : hit + (lengthOf(clipSwing) - hit) * Math.min(1, after);
      clipSwinging = Math.max(clipSwinging, THREE.MathUtils.smoothstep(monster.timer, 0, 0.15));
    } else clipSwinging *= 1 - ease;
    if (clipSwinging < 0.001) return;
    const begun = lastSwing && monster.mode === "attack" ? THREE.MathUtils.smoothstep(monster.timer, 0, 0.2) : 1;
    if (lastSwing && begun < 1) clipPlayer.followAll(findPictures(lastSwing.move, lastSwing.time), all(clipSwinging));
    if (clipSwing) clipPlayer.followAll(findPictures(clipSwing, clipTime), all(clipSwinging * begun));
  }

  // Where the sword was when a ready-made movement took it out of its sheath.
  const grabbed = { hand: new THREE.Vector3(), blade: new THREE.Vector3(), since: Infinity };
  let drawTime: number | null = null; // where that movement is, in seconds

  /** Lets a ready-made movement draw the sword. Returns false if the chosen one doesn't do that. */
  function drawWithClip({ mode, timer }: MonsterState): boolean {
    drawTime = null;
    const move = clips.alert;
    if (!hipSword || mode !== "alert" || !move || !(move.start?.draws || move.main.draws)) return false;
    const from = move.start && !move.start.draws ? move.start.seconds : 0; // it begins to draw here
    drawTime = timer < from ? timer : Math.max(from, timer - TO_HANDLE);
    if (hipSword.isDrawn(drawn)) drawn = 1;
    else drawn = Math.max(drawn, GRABBED * THREE.MathUtils.clamp((timer - from) / TO_HANDLE, 0, 1));
    return true;
  }

  let time = 0;
  return {
    object,
    eyes,
    moves: clipPlayer.control,
    update(monster, distance, dt) {
      const ease = 1 - Math.exp(-12 * dt);

      time += dt;

      if (monster.mode === "attack") {
        if (attackTimer === null || monster.timer < attackTimer) {
          // A new attack begins where the sword is now.
          hipSword?.read(begin.hand, begin.blade);
          Object.assign(begin, { twist, lean, lunge: swing.lunge * swinging, balance: swing.balance * swinging });
          attacks++;
          lastSwing = clipSwing && clipSwinging > 0.01 ? { move: clipSwing, time: clipTime } : null;
          clipSwing = clips[`swing${((attacks - 1) % 3) + 1}`];
        }
        attackTimer = monster.timer;
      } else {
        attackTimer = null;
        if (monster.mode === "patrol") attacks = 0;
      }
      const isSwingInCode = attackTimer !== null && hipSword !== null && !clipSwing;
      if (isSwingInCode) {
        swinging = 1;
        swingAt(attacks - 1, monster.timer, begin, swing);
      } else swinging *= 1 - ease;
      clipPlayer.reset();
      if (dt > 0) speed += (Math.min(distance / dt, 4) - speed) * ease;

      // Faster means longer steps. The legs follow the distance, so the feet don't slide.
      const stride = Math.min(0.7, 0.2 + 0.2 * speed) * Math.min(1, speed / 0.4);
      const steps = clips[monster.mode]?.main;
      const doubleStep = steps && travels(steps) ? stepLength(steps, scale, speed) : 4 * legs[0].length * scale * Math.sin(stride);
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
        const wasDrawn = hipSword.isDrawn(drawn);
        if (!drawWithClip(monster)) drawn = moveSword(drawn, monster.mode, dt);
        grabbed.since = drawTime !== null && !wasDrawn && hipSword.isDrawn(drawn) ? 0 : grabbed.since + dt;
        const goal = hipSword.isDrawn(drawn) ? SWORD[monster.mode] : EMPTY_HAND;
        for (const joint of ["shoulder", "elbow", "wrist", "tilt"] as const) sword[joint] += (goal[joint] - sword[joint]) * ease;
        arms[0](reach * FREE_ARM * (1 - swinging) + armSwing, -0.3, swing.balance * swinging);
        arms[1](sword.shoulder - armSwing * (hipSword.isDrawn(drawn) ? 0.4 : 1), sword.elbow);
        wrist.turn(sword.wrist, sword.tilt);
      } else {
        arms[0](reach + armSwing, -0.3);
        arms[1](reach - armSwing, -0.3);
      }

      if (!isSwingInCode) {
        lean += (LEAN[monster.mode] - lean) * ease;
        twist -= twist * ease;
      } else ({ lean, twist } = swing);
      const sway = monster.mode === "confused" ? Math.sin(monster.timer * 9) * 0.2 : 0;
      const bow = drawTime !== null ? 0 : Math.sin(Math.min(1, drawn / 0.7) * Math.PI) * BOW;
      back.turn(lean + bow, sway, twist);
      head.turn(-(lean + bow) * 0.8, sway, -twist * 0.8); // keeps looking at you

      playClips(monster, dt, ease);
      const trial = clipPlayer.playShown();
      if (trial) return hipSword?.draw(Number(trial.isArmed));
      hipSword?.draw(drawn);
      if (grabbed.since === 0) hipSword?.read(grabbed.hand, grabbed.blade);
      // From the sheath softly into the ready-made movement.
      const held = 1 - THREE.MathUtils.smoothstep(grabbed.since, 0, 0.2);
      if (held > 0.01 && drawTime !== null) hipSword?.hold(grabbed.hand, grabbed.blade, held);
      if (swinging > 0.01) hipSword?.hold(swing.hand, swing.blade, swinging);
    },
  };
}

/** Does nothing but draw the sword, with legs that stand still? */
const isStill = ({ start, main }: Move): boolean => Boolean(main.draws || (start?.draws && !main.isLoop));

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
