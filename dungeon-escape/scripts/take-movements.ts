import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { travels, type Clip, type Who } from "../src/render/clips";
import { buildMoves, MOVES_FOLDER, type MoveInfo } from "../src/server/moveFiles";

// Fits every movement of the Universal Animation Library 1 and 2 by Quaternius (CC0) to the
// explorer and the monster, whose bodies are a little different. So does it with "Animation Sword
// Draw" by neutralize (CC BY 4.0, so the author must be named; see the README). The results are
// only for the character viewer, where you choose the ones that the game uses.
//
//   npm run movements

const LIBRARIES = ["", " 2"].map((number) => {
  const name = `Universal Animation Library${number}[Standard]`;
  return `../Resoucess/${name}/${name}/Unreal-Godot/UAL${number.trim() || 1}_Standard_RM.glb`;
});
const SWORD_DRAW = { folder: "../Resoucess/animation_sword_draw", name: "Sword_Draw", seconds: 0.9 }; // then it only stands still
const MODELS: Record<Who, string> = { explorer: "public/models/ranger.glb", monster: "public/models/imp.glb" };
const LUNGE = 0.3; // in the units of the library; hips that get further away than this stay in place too
const FRAMES_PER_SECOND = 30;

const FALLS = /Death|Knockback/; // these really move the body away; the others stay in place

// The loader is made for browsers. Node.js doesn't have these, and pictures aren't needed here.
Object.assign(globalThis, {
  self: globalThis,
  ProgressEvent: Event,
  createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
});

async function load(path: string) {
  const file = readFileSync(path);
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer;
  return new GLTFLoader().parseAsync(bytes, "");
}

type Library = Awaited<ReturnType<typeof load>>;

/** Reads only the bones and the movement of the sword draw, and gives the bones our names. */
async function loadSwordDraw(): Promise<Pick<Library, "scene" | "animations">> {
  const file = JSON.parse(readFileSync(`${SWORD_DRAW.folder}/scene.gltf`, "utf8"));
  const bytes = readFileSync(`${SWORD_DRAW.folder}/scene.bin`).toString("base64");
  file.buffers[0].uri = `data:application/octet-stream;base64,${bytes}`;
  for (const node of file.nodes) {
    delete node.mesh;
    delete node.skin;
  }
  for (const part of ["meshes", "skins", "materials", "textures", "images"]) delete file[part];
  const { scene, animations } = await new GLTFLoader().parseAsync(JSON.stringify(file), "");

  const newNames = new Map<string, string>();
  scene.traverse((bone) => {
    newNames.set(bone.name, renameBone(bone.name));
    bone.name = renameBone(bone.name);
  });
  const root = new THREE.Object3D(); // the other libraries have one, which moves the whole body
  root.name = "root";
  scene.add(root);
  const [animation] = animations;
  for (const track of animation.tracks) {
    const [name, property] = track.name.split(".");
    track.name = `${newNames.get(name) ?? name}.${property}`;
  }
  const short = THREE.AnimationUtils.subclip(animation, SWORD_DRAW.name, 0, SWORD_DRAW.seconds * FRAMES_PER_SECOND, FRAMES_PER_SECOND);
  return { scene, animations: [short] };
}

/** "mixamorigLeftForeArm_010" becomes "lowerarm_l". */
function renameBone(name: string): string {
  const [, side, part] = /^mixamorig(Left|Right)?(.+?)_\d+$/.exec(name) ?? [];
  if (!part) return name;
  const finger = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(part);
  const ours = finger ? `${finger[1].toLowerCase()}_0${finger[2]}` : BONES[part];
  return ours ? ours + (side ? `_${side[0].toLowerCase()}` : "") : name;
}
const BONES: Record<string, string | undefined> = {
  Hips: "pelvis",
  Spine: "spine_01",
  Spine1: "spine_02",
  Spine2: "spine_03",
  Neck: "neck_01",
  Head: "Head",
  Shoulder: "clavicle",
  Arm: "upperarm",
  ForeArm: "lowerarm",
  Hand: "hand",
  UpLeg: "thigh",
  Leg: "calf",
  Foot: "foot",
  ToeBase: "ball",
};

/** The place and direction of every bone in the whole model, by name. */
type Bones = Map<string, { place: THREE.Vector3; turn: THREE.Quaternion }>;
function look(model: THREE.Object3D): Bones {
  model.updateMatrixWorld(true);
  const bones: Bones = new Map();
  model.traverse((bone) => {
    bones.set(bone.name, {
      place: bone.getWorldPosition(new THREE.Vector3()),
      turn: bone.getWorldQuaternion(new THREE.Quaternion()),
    });
  });
  return bones;
}

/** The same movement seen in a mirror. Both hands change, so the other one reaches out. */
function mirror(bones: Bones): Bones {
  const mirrored: Bones = new Map();
  for (const name of bones.keys()) {
    const other = name.replace(/_[lr]$/, (side) => (side === "_l" ? "_r" : "_l"));
    const { place, turn } = bones.get(other) ?? bones.get(name)!;
    mirrored.set(name, {
      place: new THREE.Vector3(-place.x, place.y, place.z),
      turn: new THREE.Quaternion(turn.x, -turn.y, -turn.z, turn.w),
    });
  }
  return mirrored;
}

function setTurn(bone: THREE.Object3D, turn: THREE.Quaternion): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(turn));
  bone.updateMatrixWorld(true);
}

/** Turns a bone until its child is in this direction. */
function point(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3): void {
  const from = bone.getWorldPosition(new THREE.Vector3());
  const old = child.getWorldPosition(new THREE.Vector3()).sub(from).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(old, to.clone().sub(from).normalize());
  setTurn(bone, turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
}

/** Fits movements to one of our models. */
function createFitter(model: THREE.Object3D, keepsRightArm: boolean) {
  const start = look(model);
  const bone = (name: string): THREE.Object3D => model.getObjectByName(name)!;
  // Parents come before their children. The right fingers stay closed around the lantern or sword.
  const names: string[] = [];
  bone("pelvis").traverse((child) => {
    if (child instanceof THREE.Bone && !/leaf/.test(child.name) && !/(index|middle|ring|pinky|thumb).*_r$/.test(child.name)) {
      names.push(child.name);
    }
  });

  /** Bends hip and knee so that the ankle is at this place. The knee stays on its side. */
  function reach(side: string, ankle: THREE.Vector3): void {
    const [thigh, calf, foot] = ["thigh", "calf", "foot"].map((name) => bone(`${name}_${side}`));
    const [hip, knee, end] = [thigh, calf, foot].map((part) => part.getWorldPosition(new THREE.Vector3()));
    const [upper, lower] = [hip.distanceTo(knee), knee.distanceTo(end)];
    const way = ankle.clone().sub(hip);
    const distance = THREE.MathUtils.clamp(way.length(), Math.abs(upper - lower) * 1.01, (upper + lower) * 0.9999);
    way.normalize();
    const along = (distance ** 2 + upper ** 2 - lower ** 2) / (2 * distance);
    const out = knee.clone().sub(hip);
    out.addScaledVector(way, -out.dot(way)).normalize();
    const bent = hip.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
    point(thigh, calf, bent);
    point(calf, foot, ankle);
  }

  /** The height of the lowest point of the whole model. */
  function findLowest(): number {
    let lowest = Infinity;
    const corner = new THREE.Vector3();
    model.updateMatrixWorld(true);
    model.traverse((mesh) => {
      if (!(mesh instanceof THREE.SkinnedMesh)) return;
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i += 7) {
        mesh.applyBoneTransform(i, corner.fromBufferAttribute(position, i));
        lowest = Math.min(lowest, mesh.localToWorld(corner).y);
      }
    });
    return lowest;
  }

  return function fit(source: THREE.Object3D, sourceStart: Bones, animation: THREE.AnimationClip): Clip {
    const isLoop = /_Loop|Sword_Idle/.test(animation.name);
    const mixer = new THREE.AnimationMixer(source);
    mixer.clipAction(animation).setLoop(THREE.LoopOnce, 1).play().clampWhenFinished = true;
    const count = Math.max(2, Math.round(animation.duration * FRAMES_PER_SECOND));
    let frames = Array.from({ length: count + 1 }, (_, i) => {
      mixer.setTime(Math.min((animation.duration * i) / count, animation.duration - 1e-4));
      return look(source);
    });
    mixer.stopAllAction();
    mixer.uncacheRoot(source);

    /** How far a hand gets, seen from the hips. */
    const wayOf = (hand: string): number => {
      const places = frames.map((bones) => bones.get(hand)!.place.clone().sub(bones.get("pelvis")!.place));
      return Math.max(...places.map((place) => place.distanceTo(places[0])));
    };
    if (keepsRightArm && !isLoop && !FALLS.test(animation.name) && wayOf("hand_r") > wayOf("hand_l")) frames = frames.map(mirror);

    const legLength = (bones: Bones): number => bones.get("thigh_l")!.place.y - bones.get("foot_l")!.place.y;
    const size = legLength(start) / legLength(sourceStart);
    const root = (i: number): THREE.Vector3 => frames[i].get("root")!.place;
    const way = root(count).z - root(0).z;

    // Some attacks begin or jump further ahead. In the game, only the rules move a character.
    const offset = (name: string, i: number): THREE.Vector3 => {
      const moved = frames[i].get(name)!.place.clone().sub(sourceStart.get(name)!.place);
      return moved.setY(0);
    };
    const drift = Math.max(...frames.map((_, i) => offset("pelvis", i).distanceTo(offset("root", i))));
    const middle = !isLoop && drift > LUNGE ? "pelvis" : "root";

    /** Where a bone of our model belongs in this picture. */
    function placeOf(name: string, i: number): THREE.Vector3 {
      const moved = frames[i].get(name)!.place.clone().sub(sourceStart.get(name)!.place);
      if (!FALLS.test(animation.name)) moved.sub(offset(middle, i));
      return moved.multiplyScalar(size).add(start.get(name)!.place);
    }

    const pelvis: number[][] = [];
    const turns: number[][][] = [];
    const hips = bone("pelvis");
    const setHips = (place: THREE.Vector3): void => {
      hips.position.copy(hips.parent!.worldToLocal(place));
      hips.updateMatrixWorld(true);
    };
    for (let i = 0; i <= count; i++) {
      for (const name of names) {
        const moved = frames[i].get(name)!.turn.clone().multiply(sourceStart.get(name)!.turn.clone().invert());
        if (name === "pelvis") {
          setHips(placeOf(name, i));
        }
        setTurn(bone(name), moved.multiply(start.get(name)!.turn));
      }
      for (const side of ["l", "r"]) {
        const foot = bone(`foot_${side}`);
        const turn = foot.getWorldQuaternion(new THREE.Quaternion());
        reach(side, placeOf(`foot_${side}`, i));
        setTurn(foot, turn);
      }
      // Our bodies are bigger in some places, so lying or kneeling down, they would be in the floor.
      const place = hips.getWorldPosition(new THREE.Vector3());
      const isLow = place.y < start.get("pelvis")!.place.y * 0.6;
      place.y += Math.max(0, -findLowest() - (isLow ? 0 : 0.03));
      setHips(place);
      pelvis.push(hips.position.toArray());
      turns.push(names.map((name) => bone(name).quaternion.toArray()));
    }

    // A double step begins when the left foot is furthest in front.
    const distance = isLoop ? way * size : 0;
    let first = 0;
    if (distance > 0.3) for (let i = 1; i < count; i++) if (placeOf("foot_l", i).z > placeOf("foot_l", first).z) first = i;
    const order = Array.from({ length: count + 1 }, (_, i) => (isLoop ? (i + first) % count : i));

    const handAt = (i: number): THREE.Vector3 => placeOf("hand_r", i);
    let fastest = 1;
    for (let i = 2; i <= count; i++) {
      if (handAt(i).distanceTo(handAt(i - 1)) > handAt(fastest).distanceTo(handAt(fastest - 1))) fastest = i;
    }

    const round = (values: number[]): number[] => values.map((value) => Number(value.toFixed(4)));
    return {
      seconds: animation.duration,
      isLoop,
      distance,
      hit: fastest / count,
      draws: animation.name === SWORD_DRAW.name || undefined,
      pelvis: order.flatMap((i) => round(pelvis[i])),
      bones: Object.fromEntries(names.map((name, k) => [name, order.flatMap((i) => round(turns[i][k]))])),
    };
  };
}

const only = process.argv[2] as Who | undefined; // both characters, or the one you name
for (const who of ["explorer", "monster"] as const) {
  if (only && only !== who) continue;
  if (!existsSync(MODELS[who])) {
    console.log(`${MODELS[who]} is missing, so the ${who} is left out.`);
    continue;
  }
  const folder = `${MOVES_FOLDER}/${who}`;
  mkdirSync(folder, { recursive: true });
  const fit = createFitter((await load(MODELS[who])).scene, who === "explorer");
  const moves: MoveInfo[] = [];
  const libraries = [...LIBRARIES.map(load), ...(existsSync(SWORD_DRAW.folder) ? [loadSwordDraw()] : [])];
  for (const library of libraries) {
    const { scene, animations } = await library;
    const sourceStart = look(scene);
    for (const animation of animations) {
      const name = animation.name.replace(/_RM$/, "");
      if (name === "A_TPose") continue;
      const clip = fit(scene, sourceStart, animation);
      writeFileSync(`${folder}/${name}.json`, JSON.stringify(clip));
      moves.push({ name, seconds: clip.seconds, isLoop: clip.isLoop, travels: travels(clip) });
    }
  }
  writeFileSync(`${folder}/index.json`, JSON.stringify(moves));
  buildMoves(who);
  console.log(`${who}: ${moves.length} movements are ready for the character viewer.`);
}
