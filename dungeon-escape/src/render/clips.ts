import * as THREE from "three";

// Plays ready-made movements on a model. They come from the Universal Animation Library by
// Quaternius (CC0); scripts/take-movements.ts fits them to our characters, and in the character
// viewer you choose which ones the game uses.

export type Who = "explorer" | "monster";

/** What a ready-made movement can be used for. All others are made in code. */
export const SLOTS: Record<Who, Record<string, string>> = {
  explorer: {
    stand: "Stand",
    walk: "Walk",
    sneak: "Sneak",
    run: "Run",
    leap: "Leap",
    pick: "Pick up a key",
    unlock: "Unlock a door",
    hurt: "Get hurt",
    lose: "Lose",
  },
  monster: {
    patrol: "Patrol",
    alert: "Notice",
    chase: "Chase",
    swing1: "Swing 1",
    swing2: "Swing 2",
    swing3: "Swing 3",
    confused: "Confused",
  },
};

/** Up to three movements that belong together, such as taking off, flying and landing. */
export interface Parts<T> {
  start?: T;
  main: T;
  end?: T;
}

/** The names of the chosen movements for each slot. A missing slot is made in code. */
export type Choice = Parts<string>;
export type Choices = Record<string, Choice | undefined>;

/** One movement: the same number of pictures for every bone, evenly spread over the time. */
export interface Clip {
  seconds: number;
  isLoop: boolean;
  /** How far the model gets in one double step, in the units of its file. */
  distance: number;
  /** From 0 to 1: when the right hand is fastest. A sword hits at this moment. */
  hit: number;
  /** True if it draws a sword. It begins with the right hand at the handle. */
  draws?: boolean;
  /** Where the hips are: x, y and z for each picture. */
  pelvis: number[];
  /** How each bone is turned: four numbers for each picture. */
  bones: Record<string, number[]>;
}

export type Move = Parts<Clip>;

/** The parts of the body can follow a movement more or less: 0 is not at all, 1 is completely. */
export interface Share {
  legs: number;
  back: number;
  left: number;
  right: number;
}
export const all = (share: number): Share => ({ legs: share, back: share, left: share, right: share });
const times = (share: Share, by: number): Share => ({
  legs: share.legs * by,
  back: share.back * by,
  left: share.left * by,
  right: share.right * by,
});

export interface Trial {
  move: Move;
  /** Only for the monster: is the sword in its hand? */
  isArmed: boolean;
}

/** How the character viewer tries out movements on a model. */
export interface MoveControl {
  /** Uses this movement in a slot, or the one made in code. */
  use(slot: string, move: Move | null): void;
  /** Shows only this movement at this moment, whatever the game says. Null ends that. */
  show(trial: Trial | null, seconds: number): void;
  /** How many tiles one unit of the model's file is. */
  scale: number;
}

/** In the character viewer, loops are shown for about four seconds, and others once. */
export const roundsOf = ({ main }: Move): number => (main.isLoop ? Math.ceil(4 / main.seconds) : 1);

/** A walk needs a real step length. Without one, the movement follows the clock. */
export const travels = (clip: Clip): boolean => clip.isLoop && clip.distance > 0.3;

/**
 * How far the character gets in one double step, in tiles. The steps of the pack are short for the
 * speed of our game. Without a limit, the legs would race; with it, the feet slide a little.
 */
export function stepLength(clip: Clip, scale: number, speed: number): number {
  return Math.max(clip.distance * scale, (speed * clip.seconds) / FASTEST);
}
const FASTEST = 2; // times its own speed

/** Which part of a movement belongs to this time: loops start again, others stop at the end. */
export function partAt({ seconds, isLoop }: Clip, time: number): number {
  return isLoop ? (time / seconds) % 1 : Math.min(1, time / seconds);
}

const BLEND = 0.1; // seconds from one part of a movement to the next
const LONGEST_PART = 0.5; // seconds; a longer start or end is played faster

/** How long all parts take together. A loop in the middle is played `rounds` times. */
export function lengthOf({ start, main, end }: Move, rounds = 1): number {
  return (start?.seconds ?? 0) + main.seconds * rounds + (end?.seconds ?? 0);
}

/** One picture of a movement. Several of them, one after the other, make a soft change. */
interface Picture {
  clip: Clip;
  part: number;
  share: number;
}

/** What to show at this time, if the parts are played one after another. */
export function findPictures({ start, main, end }: Move, time: number, rounds = 1): Picture[] {
  const mainAt = start?.seconds ?? 0;
  const endAt = mainAt + main.seconds * rounds;
  if (start && time < mainAt) return [{ clip: start, part: time / mainAt, share: 1 }];
  const soft = (since: number): number => THREE.MathUtils.smoothstep(since, 0, BLEND);
  if (end && time >= endAt) {
    return [
      { clip: main, part: 1, share: 1 },
      { clip: end, part: Math.min(1, (time - endAt) / end.seconds), share: soft(time - endAt) },
    ];
  }
  const now = { clip: main, part: partAt(main, time - mainAt), share: start ? soft(time - mainAt) : 1 };
  return start ? [{ clip: start, part: 1, share: 1 }, now] : [now];
}

export async function loadClips(path: string): Promise<Record<string, Move>> {
  const answer = await fetch(path).catch(() => null);
  return answer?.ok ? await answer.json() : {};
}

function partOf(bone: string): keyof Share {
  if (/^(pelvis|thigh|calf|foot|ball)/.test(bone)) return "legs";
  if (bone.endsWith("_l")) return "left";
  return bone.endsWith("_r") ? "right" : "back";
}

export type ClipPlayer = ReturnType<typeof createClipPlayer>;

/** `clips` holds the chosen movement of each slot. */
export function createClipPlayer(object: THREE.Object3D, clips: Record<string, Move | undefined>) {
  const bones = new Map<string, { bone: THREE.Object3D; part: keyof Share; start: THREE.Quaternion }>();
  object.traverse((bone) => {
    if (bone instanceof THREE.Bone) bones.set(bone.name, { bone, part: partOf(bone.name), start: bone.quaternion.clone() });
  });
  const pelvis = object.getObjectByName("pelvis")!;
  const pelvisStart = pelvis.position.clone();
  const turn = new THREE.Quaternion();
  const end = new THREE.Quaternion();
  const mixed = new THREE.Quaternion();
  const place = new THREE.Vector3();
  const nextPlace = new THREE.Vector3();
  let shown: { trial: Trial; pictures: Picture[] } | null = null;
  const stages = new Map<string, { isOn: boolean; since: number; over: number }>();

  /** The two pictures around this moment, and how far it is between them. `part` is from 0 to 1. */
  function find(clip: Clip, part: number): [number, number, number] {
    const last = clip.pelvis.length / 3 - 1;
    const moment = THREE.MathUtils.clamp(part, 0, 1) * last;
    const i = Math.min(Math.floor(moment), last - 1);
    return [i, i + 1, moment - i];
  }
  function read(values: number[], [i, next, between]: [number, number, number]): THREE.Quaternion {
    return turn.fromArray(values, i * 4).slerp(end.fromArray(values, next * 4), between);
  }

  /** Puts all bones back. */
  function reset(): void {
    for (const { bone, start } of bones.values()) bone.quaternion.copy(start);
    pelvis.position.copy(pelvisStart);
  }

  /** Moves the body from how it is now towards this movement. */
  function follow(clip: Clip, part: number, share: Share): void {
    const pictures = find(clip, part);
    for (const [name, values] of Object.entries(clip.bones)) {
      const found = bones.get(name);
      if (found && share[found.part] > 0) found.bone.quaternion.slerp(read(values, pictures), share[found.part]);
    }
    const [i, next, between] = pictures;
    place.fromArray(clip.pelvis, i * 3).lerp(nextPlace.fromArray(clip.pelvis, next * 3), between);
    pelvis.position.lerp(place, share.legs);
    object.position.y *= 1 - share.legs; // the movement knows how high the hips are
  }

  function followAll(pictures: Picture[], share: Share): void {
    for (const { clip, part, share: own } of pictures) follow(clip, part, times(share, own));
  }

  const control: MoveControl = {
    use(slot, move) {
      clips[slot] = move ?? undefined;
    },
    show(trial, seconds) {
      shown = trial && { trial, pictures: findPictures(trial.move, seconds, roundsOf(trial.move)) };
    },
    scale: object.scale.y,
  };

  return {
    clips,
    control,
    /** Call this first, because the other functions start from there. */
    reset,
    followAll,
    /**
     * For movements that go on until the game ends them, such as walking. Tell it in every picture
     * whether the movement is going on, and it knows when to show the start and the end.
     */
    track(slot: string, isOn: boolean, dt: number): void {
      const stage = stages.get(slot) ?? { isOn: false, since: Infinity, over: Infinity };
      if (isOn && !stage.isOn) stage.since = stages.has(slot) ? 0 : Infinity; // no start at the very beginning
      else stage.since += dt;
      if (!isOn && stage.isOn) stage.over = 0;
      else stage.over = isOn ? Infinity : stage.over + dt;
      stage.isOn = isOn;
      stages.set(slot, stage);
    },
    /** The start, and then the main movement at this part of it. */
    followStage(slot: string, part: number, share: Share, longest = LONGEST_PART): void {
      const move = clips[slot];
      if (!move) return;
      const since = stages.get(slot)?.since ?? Infinity;
      const length = move.start ? Math.min(move.start.seconds, longest) : 0;
      if (move.start && since < length + BLEND) follow(move.start, Math.min(1, since / length), share);
      if (since < length) return;
      follow(move.main, part, times(share, move.start ? THREE.MathUtils.smoothstep(since - length, 0, BLEND) : 1));
    },
    /** The end, on top of whatever comes next. `legs` is how much the legs take part. Returns its share. */
    followEnd(slot: string, legs: number): number {
      const end = clips[slot]?.end;
      const over = stages.get(slot)?.over ?? Infinity;
      if (!end) return 0;
      const length = Math.min(end.seconds, LONGEST_PART);
      if (over >= length) return 0;
      const share = THREE.MathUtils.smoothstep(over, 0, 0.06) * (1 - THREE.MathUtils.smoothstep(over, length * 0.6, length));
      follow(end, over / length, { ...all(share), legs: share * legs });
      return share;
    },
    /** Adds a short movement on top of what the body does, such as a flinch while running. */
    add(move: Move, time: number, share: Share): void {
      const { clip, part } = findPictures(move, time).at(-1)!;
      const pictures = find(clip, part);
      const rest = move.end ?? move.main; // the change is measured from its last picture
      const last = rest.pelvis.length / 3 - 1;
      for (const [name, values] of Object.entries(clip.bones)) {
        const found = bones.get(name);
        if (!found || share[found.part] === 0) continue;
        const now = read(values, pictures);
        const change = end.fromArray(rest.bones[name], last * 4).invert().multiply(now);
        found.bone.quaternion.multiply(mixed.identity().slerp(change, share[found.part]));
      }
    },
    /** For the character viewer. Returns null if the game decides how the model moves. */
    playShown(): Trial | null {
      if (!shown) return null;
      reset();
      object.position.y = 0;
      object.rotation.y = 0;
      followAll(shown.pictures, all(1));
      return shown.trial;
    },
  };
}
