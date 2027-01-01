import { SLOTS, type Choice, type Who } from "../../../render/clips";

// The ready-made movements for the character viewer. It writes files, so it only works on the
// computer of the developer, with `npm run dev`. On the real website, there is nothing here.
//
//   GET  ?who=explorer                  all movements, and the ones that the game uses
//   GET  ?who=explorer&name=Walk_Loop   one movement
//   POST { who, slot, choice }          uses { start?, main, end? } in the game; null means the one made in code

export async function GET(request: Request): Promise<Response> {
  if (process.env.NODE_ENV === "development") {
    const { listMoves, readChoices, readMove } = await import("../../../server/moveFiles");
    const query = new URL(request.url).searchParams;
    const who = query.get("who");
    const name = query.get("name");
    if (!isWho(who)) return fail(400, "Choose the explorer or the monster.");
    if (name === null) return Response.json({ moves: listMoves(who), choices: readChoices()[who] });
    const clip = readMove(who, name);
    return clip ? Response.json(clip) : fail(404, `There is no movement called "${name}".`);
  }
  return fail(404, "This only works in developer mode.");
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV === "development") {
    // Other websites can't send JSON without asking first, so they can't change our files.
    if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
    const { choose, readChoices, readMove } = await import("../../../server/moveFiles");
    const { who, slot, choice } = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    if (!isWho(who)) return fail(400, "Choose the explorer or the monster.");
    if (typeof slot !== "string" || !Object.hasOwn(SLOTS[who], slot)) return fail(400, "The game has no such movement.");
    if (choice === null) choose(who, slot, null);
    else {
      const { start, main, end } = (choice ?? {}) as Record<string, unknown>;
      const exists = (name: unknown): boolean => typeof name === "string" && readMove(who, name) !== null;
      if (!exists(main) || [start, end].some((name) => name !== undefined && !exists(name))) {
        return fail(404, "There is no such ready-made movement.");
      }
      choose(who, slot, { start, main, end } as Choice);
    }
    return Response.json(readChoices()[who]);
  }
  return fail(404, "This only works in developer mode.");
}

const isWho = (who: unknown): who is Who => who === "explorer" || who === "monster";

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}
