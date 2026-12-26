/** Returns a number from 0 up to (not including) 1, like Math.random(). */
export type Random = () => number;

/**
 * A random generator that starts from a seed. The same seed always gives the same
 * numbers, so a game can be repeated exactly. (This is the well-known "mulberry32".)
 */
export function createRandom(seed: number): Random {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
