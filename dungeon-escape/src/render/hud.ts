import "./hud.css";
import { findTarget, UNLOCK_TIME } from "../rules/items";
import { MAX_HEALTH, type GameState } from "../rules/state";
import { LEAP_COST } from "../rules/step";
import { countStars, drawStars, formatTime, toTenths, type StarTimes } from "../stars";
import { COLOR_HEX } from "./items";
import { createMinimap } from "./minimap";

/** Everything shown on top of the game: bars, keys, timer, minimap, hints and the end screen. */
export interface Hud {
  /** `nextText` is the text of the button for the next level, or null if there is none. */
  setLevel(title: string, nextText: string | null, leaveText: string): void;
  /** Call this before every game. `record` is the best time so far, or null if there is none. */
  setTimes(starTimes: StarTimes, record: number | null): void;
  setSound(isOn: boolean): void;
  update(state: GameState): void;
  /** Takes everything off the screen again. */
  remove(): void;
}

/** `keyNames` are the keys that the player chose, for the hints. */
export function createHud(
  actions: { onRestart: () => void; onNext: () => void; onLeave: () => void; onMenu: () => void },
  keyNames: { use: string; mute: string },
): Hud {
  const root = addDiv(document.body, "hud");
  const menu = addDiv(root, "hud-menu");
  addButton(menu, "Main menu", actions.onMenu);
  addDiv(menu, "hud-menu-hint").textContent = "Esc frees the mouse";
  const keys = addDiv(root, "hud-keys");
  const prompt = addDiv(root, "hud-prompt");
  const promptText = addDiv(prompt, "hud-prompt-text");
  const progress = addDiv(prompt, "hud-progress");
  const hurtFlash = addDiv(root, "hud-hurt");
  const bars = addDiv(root, "hud-bars");
  addDiv(bars, "hud-bar-label").textContent = "Health";
  const healthBar = addDiv(bars, "hud-bar hud-health");
  const healthParts = Array.from({ length: MAX_HEALTH }, () => addDiv(healthBar, "hud-health-part"));
  const stamina = addDiv(bars, "hud-stamina");
  const staminaLabel = addDiv(stamina, "hud-bar-label");
  const staminaBar = addDiv(stamina, "hud-bar");
  const staminaFill = addDiv(staminaBar, "hud-stamina-fill");
  // A line on the bar: with at least this much stamina, the player can leap.
  addDiv(staminaBar, "hud-stamina-mark").style.left = `${LEAP_COST * 100}%`;
  const top = addDiv(root, "hud-top");
  const levelTitle = addDiv(top, "hud-level");
  const timer = addDiv(top, "hud-timer");
  const liveStars = addDiv(top, "hud-stars"); // the stars the player can still get
  const soundLabel = addDiv(root, "hud-sound");
  const minimap = createMinimap(root);

  const end = addDiv(root, "hud-end");
  const endTitle = addDiv(end, "hud-end-title");
  const endStars = addDiv(end, "hud-end-stars");
  const endText = addDiv(end, "hud-end-text");
  const endRecord = addDiv(end, "hud-end-record");
  const next = addButton(end, "", actions.onNext);
  addButton(end, "Play again (R)", actions.onRestart);
  const leave = addButton(end, "", actions.onLeave);
  addButton(end, "Main menu", actions.onMenu);

  let shownKeys: GameState["held"] = [];
  let hasNext = false;
  let starTimes: StarTimes = { three: 0, two: 0 };
  let record: number | null = null;

  return {
    setLevel(title, nextText, leaveText) {
      levelTitle.textContent = title;
      next.textContent = nextText;
      hasNext = nextText !== null;
      leave.textContent = leaveText;
    },
    setTimes(newStarTimes, newRecord) {
      starTimes = newStarTimes;
      record = newRecord;
    },
    setSound(isOn) {
      soundLabel.textContent = `${keyNames.mute}: sound ${isOn ? "on" : "off"}`;
    },
    update(state) {
      // The rules make a new list whenever the keys change, so comparing lists is enough.
      if (state.held !== shownKeys) {
        shownKeys = state.held;
        keys.replaceChildren();
        for (const color of state.held) {
          const label = addDiv(keys, "hud-key");
          label.textContent = `${color} key`;
          label.style.color = COLOR_HEX[color];
        }
      }

      const { player } = state;
      healthParts.forEach((part, i) => part.classList.toggle("is-lost", i >= player.health));
      hurtFlash.style.opacity = String(player.safeTime);
      staminaFill.style.transform = `scaleX(${player.stamina})`;
      stamina.classList.toggle("is-tired", player.exhausted);
      const label = player.exhausted ? "Too tired to sprint" : "Stamina";
      if (staminaLabel.textContent !== label) staminaLabel.textContent = label;

      const clock = formatTime(state.time);
      if (timer.textContent !== clock) timer.textContent = clock;
      const stars = countStars(state.time, starTimes);
      if (liveStars.textContent !== drawStars(stars)) liveStars.textContent = drawStars(stars);
      liveStars.hidden = state.status !== "playing"; // the end screen shows the real result
      minimap.update(state);

      const won = state.status === "won";
      end.hidden = state.status === "playing";
      end.classList.toggle("is-won", won);
      next.hidden = !won || !hasNext;
      endTitle.textContent = won ? "Escaped!" : "You lost!";
      endStars.hidden = !won;
      endStars.textContent = drawStars(stars);
      const time = formatTime(state.time, true);
      endText.textContent = won ? `Your time: ${time}` : `The monster got you after ${time}`;
      endRecord.textContent = won ? describeWin(state.time, stars, starTimes, record) : describeRecord(record);

      const text = describeTarget(state, keyNames.use);
      prompt.hidden = text === "";
      if (promptText.textContent !== text) promptText.textContent = text;
      progress.style.transform = `scaleX(${(state.unlocking?.seconds ?? 0) / UNLOCK_TIME})`;
    },
    remove: () => root.remove(),
  };
}

function describeTarget(state: GameState, useKey: string): string {
  if (state.status !== "playing") return "";

  const target = findTarget(state);
  if (!target) return "";
  if (target.kind === "key") return `Press ${useKey} to pick up the ${target.color} key`;
  if (target.hasKey) return `Hold ${useKey} to unlock the ${target.color} door`;
  return `You need a ${target.color} key`;
}

/** The record, and what is needed for one more star. */
function describeWin(time: number, stars: number, starTimes: StarTimes, record: number | null): string {
  const isRecord = record === null || toTenths(time) < record;
  const first = isRecord ? "New record!" : describeRecord(record);
  if (stars === 3) return first;
  const goal = stars === 2 ? starTimes.three : starTimes.two;
  return `${first} Finish in ${formatTime(goal)} for ${drawStars(stars + 1)}`;
}

function describeRecord(record: number | null): string {
  return record === null ? "" : `Your record: ${formatTime(record, true)}.`;
}

function addButton(parent: HTMLElement, text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = text;
  button.addEventListener("click", onClick);
  parent.append(button);
  return button;
}

function addDiv(parent: HTMLElement, className: string): HTMLDivElement {
  const div = document.createElement("div");
  div.className = className;
  parent.append(div);
  return div;
}
