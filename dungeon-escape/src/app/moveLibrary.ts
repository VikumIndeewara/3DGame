import type { Choice, Choices, Clip, Move, Who } from "../render/clips";
import type { MoveInfo } from "../server/moveFiles";

// Asks our server for the ready-made movements. Only in developer mode.

const ADDRESS = "/api/movements";

export interface Library {
  moves: MoveInfo[];
  choices: Choices;
}

export const fetchLibrary = (who: Who): Promise<Library> => ask(`${ADDRESS}?who=${who}`);

const fetchClip = (who: Who, name: string): Promise<Clip> => ask(`${ADDRESS}?who=${who}&name=${encodeURIComponent(name)}`);

export async function fetchMove(who: Who, { start, main, end }: Choice): Promise<Move> {
  const [first, middle, last] = await Promise.all([start && fetchClip(who, start), fetchClip(who, main), end && fetchClip(who, end)]);
  return { start: first || undefined, main: middle, end: last || undefined };
}

/** Saves the choice for one slot and returns all of them. Null means the movement made in code. */
export const saveChoice = (who: Who, slot: string, choice: Choice | null): Promise<Choices> =>
  ask(ADDRESS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ who, slot, choice }),
  });

/** Movements that the pack made to be played one after another. */
export const COMBINED: Choice[] = [
  { start: "Jump_Start", main: "Jump_Loop", end: "Jump_Land" },
  { start: "NinjaJump_Start", main: "NinjaJump_Idle_Loop", end: "NinjaJump_Land" },
  { start: "Slide_Start", main: "Slide_Loop", end: "Slide_Exit" },
  { start: "Sword_Draw", main: "Sword_Idle" },
  { main: "Sword_Regular_A", end: "Sword_Regular_A_Rec" },
  { main: "Sword_Regular_B", end: "Sword_Regular_B_Rec" },
  { main: "Melee_Hook", end: "Melee_Hook_Rec" },
  { start: "Spell_Simple_Enter", main: "Spell_Simple_Shoot", end: "Spell_Simple_Exit" },
  { start: "Sitting_Enter", main: "Sitting_Idle_Loop", end: "Sitting_Exit" },
];

// The first pattern that fits decides. Everything else goes to "Other".
const SECTIONS: [name: string, pattern: RegExp][] = [
  ["Walk and sneak", /^(Walk|Zombie_Walk|Crouch|Push)/],
  ["Run", /^(Jog|Sprint)/],
  ["Jump, roll and climb", /Jump|^(Roll|Slide|Climb)/],
  ["Fight with sword or shield", /^(Sword|Shield|Idle_Shield)/],
  ["Fight with the hands", /^(Punch|Melee|Zombie_Scratch|OverhandThrow)/],
  ["Magic and pistol", /^(Spell|Pistol)/],
  ["Get hurt and fall", /^(Hit|Death|LayToIdle)/],
  ["Use and pick up things", /^(PickUp|Interact|Chest|Farm|Fixing|Consume|TreeChopping)/],
  ["Swim", /^Swim/],
  ["Sit", /^(Sitting|Driving)/],
  ["Stand", /Idle/],
];

/** Sorts the movements into sections. Empty sections are left out. */
export function sortMoves(moves: MoveInfo[]): { name: string; moves: MoveInfo[] }[] {
  const sectionOf = ({ name }: MoveInfo): string => SECTIONS.find(([, pattern]) => pattern.test(name))?.[0] ?? "Other";
  return [...SECTIONS.map(([name]) => name), "Other"]
    .map((name) => ({ name, moves: moves.filter((move) => sectionOf(move) === name) }))
    .filter((section) => section.moves.length > 0);
}

async function ask<T>(address: string, request?: RequestInit): Promise<T> {
  const answer = await fetch(address, request);
  const body = await answer.json().catch(() => null);
  if (!answer.ok) throw new Error(body?.error ?? "The server doesn't answer. Is npm run dev still running?");
  return body as T;
}
