import { checkLevel } from "../rules/checker";
import { parseLevel, type Level } from "../rules/level";

// Puts a whole level into a web address, so sharing needs no database. The level comes after
// the #, a part of the address that browsers never send to a server.

const START = "#dungeon=";
const LONGEST_CODE = 8_000; // characters; our levels need less than 1,000
const LONGEST_LEVEL = 20_000; // characters after unpacking

export async function makeShareLink(level: Level): Promise<string> {
  const packed = await convert(new TextEncoder().encode(JSON.stringify(level)), new CompressionStream("deflate-raw"));
  // Base64 writes any data as letters and digits. "+", "/" and "=" can break in an address.
  const code = btoa(String.fromCharCode(...packed)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return `${window.location.origin}${window.location.pathname}${START}${code}`;
}

export function hasSharedLevel(hash: string): boolean {
  return hash.startsWith(START);
}

/**
 * Reads the level from the part of an address after the #. Anyone can write such a link, so
 * the level is checked like any other. Returns null if it is broken or can't be won.
 */
export async function readSharedLevel(hash: string): Promise<Level | null> {
  const code = hash.slice(START.length);
  if (!hasSharedLevel(hash) || code.length > LONGEST_CODE) return null;
  try {
    const packed = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
    const text = new TextDecoder().decode(await convert(packed, new DecompressionStream("deflate-raw")));
    if (text.length > LONGEST_LEVEL) return null;
    const result = parseLevel(JSON.parse(text));
    return result.ok && checkLevel(result.level).length === 0 ? result.level : null;
  } catch {
    return null; // cut off or changed on the way
  }
}

/** Sends data through a browser tool that packs or unpacks it. */
async function convert(data: Uint8Array<ArrayBuffer>, tool: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(tool)).arrayBuffer());
}
