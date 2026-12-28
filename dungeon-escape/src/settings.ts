// The player's own settings: keys and sound. They are kept in this browser only.

const STORAGE_NAME = "dungeon-escape-settings";

/** What each key can do, in the order of the settings window. */
export const ACTIONS = {
  forward: "Move forward",
  back: "Move back",
  left: "Move left",
  right: "Move right",
  run: "Run",
  sneak: "Sneak",
  leap: "Leap",
  use: "Pick up keys, unlock doors",
  mute: "Sound on or off",
} as const;
export type Action = keyof typeof ACTIONS;
const ACTION_NAMES = Object.keys(ACTIONS) as Action[];

export interface Settings {
  /** Physical keys, by the name the browser gives them, such as "KeyW". */
  keys: Record<Action, string>;
  /** From 0 (silent) to 1 (full). */
  music: number;
  effects: number;
  isMuted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  keys: {
    forward: "KeyW",
    back: "KeyS",
    left: "KeyA",
    right: "KeyD",
    run: "ShiftLeft",
    sneak: "KeyC",
    leap: "Space",
    use: "KeyE",
    mute: "KeyM",
  },
  music: 1,
  effects: 1,
  isMuted: false,
};

/** Both Shift keys count as the same key. */
export function keyOf(event: KeyboardEvent): string {
  return event.code === "ShiftRight" ? "ShiftLeft" : event.code;
}

/** Keys that the browser needs itself. Ctrl+W, for example, closes the tab. */
export function canUseKey(code: string): boolean {
  return code !== "" && !/^(Escape|Tab|Control|Alt|Meta|F\d|Slash|Quote|ContextMenu)/.test(code);
}

/** Gives an action a new key. If another action has that key, the two swap. */
export function changeKey(settings: Settings, action: Action, code: string): Settings {
  const keys = { ...settings.keys };
  const other = ACTION_NAMES.find((name) => keys[name] === code);
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return { ...settings, keys };
}

/** Turns "KeyW" into "W" and "ArrowUp" into "Arrow up". */
export function nameKey(code: string): string {
  if (code === "ShiftLeft") return "Shift";
  const words = code.replace(/^(Key|Digit)/, "").replace(/(?<=[a-z])(?=[A-Z0-9])/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function loadSettings(): Settings {
  try {
    return readSettings(JSON.parse(window.localStorage.getItem(STORAGE_NAME) ?? "null"));
  } catch {
    return DEFAULT_SETTINGS; // storage is turned off, or somebody changed it by hand
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_NAME, JSON.stringify(settings));
  } catch {
    // Storage is turned off. The settings then can't be kept.
  }
}

/** Uses the default for everything that is missing or wrong. */
export function readSettings(data: unknown): Settings {
  const saved = (data ?? {}) as Partial<Settings>;
  const isVolume = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;
  const codes = ACTION_NAMES.map((name) => saved.keys?.[name]);
  const areKeysFine = codes.every((code) => typeof code === "string" && canUseKey(code)) && new Set(codes).size === codes.length;
  return {
    keys: areKeysFine ? (Object.fromEntries(ACTION_NAMES.map((name, i) => [name, codes[i]])) as Settings["keys"]) : DEFAULT_SETTINGS.keys,
    music: isVolume(saved.music) ? saved.music : DEFAULT_SETTINGS.music,
    effects: isVolume(saved.effects) ? saved.effects : DEFAULT_SETTINGS.effects,
    isMuted: saved.isMuted === true,
  };
}
