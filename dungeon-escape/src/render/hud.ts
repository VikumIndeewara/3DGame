import "./hud.css";
import { findTarget, UNLOCK_TIME } from "../rules/items";
import { MAX_HEALTH, type GameState } from "../rules/state";
import { LEAP_COST } from "../rules/step";
import { COLOR_HEX } from "./items";
import { createMinimap } from "./minimap";

/** Everything shown on top of the game: bars, keys, timer, minimap, hints and the end screen. */
export interface Hud {
  /** `nextText` is the text of the button for the next level, or null if there is none. */
  setLevel(title: string, nextText: string | null): void;
  setSound(isOn: boolean): void;
  update(state: GameState): void;
  /** Takes everything off the screen again. */
  remove(): void;
}

export function createHud(actions: { onRestart: () => void; onNext: () => void; onLeave: () => void }): Hud {
  const root = addDiv(document.body, "hud");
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
  const soundLabel = addDiv(root, "hud-sound");
  soundLabel.textContent = "M: sound on";
  const minimap = createMinimap(root);

  const end = addDiv(root, "hud-end");
  const endTitle = addDiv(end, "hud-end-title");
  const endText = addDiv(end, "hud-end-text");
  const next = addButton(end, "", actions.onNext);
  addButton(end, "Play again (R)", actions.onRestart);
  addButton(end, "New dungeon (B)", actions.onLeave);

  let shownKeys: GameState["held"] = [];
  let hasNext = false;

  return {
    setLevel(title, nextText) {
      levelTitle.textContent = title;
      next.textContent = nextText;
      hasNext = nextText !== null;
    },
    setSound(isOn) {
      soundLabel.textContent = isOn ? "M: sound on" : "M: sound off";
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
      minimap.update(state);

      const won = state.status === "won";
      end.hidden = state.status === "playing";
      end.classList.toggle("is-won", won);
      next.hidden = !won || !hasNext;
      endTitle.textContent = won ? "Escaped!" : "You lost!";
      endText.textContent = won
        ? `Your time: ${formatTime(state.time)}`
        : `The monster got you after ${formatTime(state.time)}`;

      const text = describeTarget(state);
      prompt.hidden = text === "";
      if (promptText.textContent !== text) promptText.textContent = text;
      progress.style.transform = `scaleX(${(state.unlocking?.seconds ?? 0) / UNLOCK_TIME})`;
    },
    remove: () => root.remove(),
  };
}

function describeTarget(state: GameState): string {
  if (state.status !== "playing") return "";

  const target = findTarget(state);
  if (!target) return "";
  if (target.kind === "key") return `Press E to pick up the ${target.color} key`;
  if (target.hasKey) return `Hold E to unlock the ${target.color} door`;
  return `You need a ${target.color} key`;
}

/** Turns seconds into minutes and seconds, such as 1:05. */
function formatTime(time: number): string {
  const seconds = Math.floor(time % 60);
  return `${Math.floor(time / 60)}:${String(seconds).padStart(2, "0")}`;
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
