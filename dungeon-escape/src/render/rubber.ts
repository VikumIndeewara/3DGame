// Something on the screen that can be pulled like rubber: it follows the mouse less and less,
// and swings back to its place when it is let go. All distances are in pixels.

const LONGEST_PULL = 20; // it never moves further than this
const STRENGTH = 300; // how hard it pulls back
const FRICTION = 50; // how soon the swinging stops
const STEP = 1 / 240; // seconds; small steps keep the swinging calm on slow computers

export interface Pull {
  x: number;
  y: number;
}

export interface Rubber {
  grab(x: number, y: number): void;
  drag(x: number, y: number): void;
  release(): void;
  /** Lets time pass. Returns how far it is from its place. */
  update(seconds: number): Pull;
}

export function createRubber(): Rubber {
  let grabbedAt: Pull | null = null;
  let pull: Pull = { x: 0, y: 0 };
  let speed: Pull = { x: 0, y: 0 };

  return {
    grab(x, y) {
      // If it is still swinging, take it from where it is now.
      const back = unresist(pull);
      grabbedAt = { x: x - back.x, y: y - back.y };
    },
    drag(x, y) {
      if (grabbedAt) pull = resist({ x: x - grabbedAt.x, y: y - grabbedAt.y });
    },
    release() {
      grabbedAt = null;
      speed = { x: 0, y: 0 };
    },
    update(seconds) {
      if (grabbedAt) return pull;
      for (let left = seconds; left > 0; left -= STEP) {
        const time = Math.min(left, STEP);
        speed.x += (-STRENGTH * pull.x - FRICTION * speed.x) * time;
        speed.y += (-STRENGTH * pull.y - FRICTION * speed.y) * time;
        pull = { x: pull.x + speed.x * time, y: pull.y + speed.y * time };
      }
      return pull;
    },
  };
}

/** The further the mouse goes, the less the rubber follows. */
function resist({ x, y }: Pull): Pull {
  const length = Math.hypot(x, y);
  if (length === 0) return { x: 0, y: 0 };
  const part = (LONGEST_PULL * (1 - Math.exp(-length / LONGEST_PULL))) / length;
  return { x: x * part, y: y * part };
}

/** The opposite of resist(): how far the mouse must have gone for this pull. */
function unresist({ x, y }: Pull): Pull {
  const length = Math.min(Math.hypot(x, y), LONGEST_PULL * 0.99);
  if (length === 0) return { x: 0, y: 0 };
  const part = (-LONGEST_PULL * Math.log(1 - length / LONGEST_PULL)) / Math.hypot(x, y);
  return { x: x * part, y: y * part };
}
