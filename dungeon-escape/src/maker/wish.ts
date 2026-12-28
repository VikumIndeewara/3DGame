// The rules for a wish. The page and the server both use them, so this file stays small:
// everything it imports is also sent to the browser.

export const LONGEST_WISH = 300; // characters

/** Says what is wrong with a wish, before it costs a request. Returns null if it is fine. */
export function findWishProblem(wish: string): string | null {
  if (wish.trim() === "") return "Describe the dungeon you want.";
  if (wish.length > LONGEST_WISH) return `Use at most ${LONGEST_WISH} characters to describe the dungeon.`;
  return null;
}
