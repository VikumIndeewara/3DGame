"use client";

import { useEffect, useRef, useState } from "react";
import {
  ACTIONS, canUseKey, changeKey, DEFAULT_SETTINGS, keyOf, loadSettings, nameKey, saveSettings, type Action, type Settings,
} from "../settings";

/** Keys and sound. Every change is saved right away. */
export function SettingsWindow({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState(loadSettings);
  const [waitingFor, setWaitingFor] = useState<Action | null>(null); // the action that gets a new key
  const [hint, setHint] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  // showModal keeps the keyboard inside the window and lets Esc close it.
  useEffect(() => dialog.current?.showModal(), []);

  function change(next: Settings): void {
    setSettings(next);
    saveSettings(next);
  }

  // While an action waits for a key, the next key press belongs to it.
  useEffect(() => {
    if (!waitingFor) return;
    const stop = new AbortController();
    const listen = { signal: stop.signal, capture: true }; // capture: before anything else gets the key
    window.addEventListener(
      "keydown",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        const code = keyOf(event);
        if (code !== "Escape" && !canUseKey(code)) {
          setHint(`The browser needs ${nameKey(code)} itself. Press another key, or Esc to keep the old one.`);
          return;
        }
        if (code !== "Escape") change(changeKey(settings, waitingFor, code));
        setHint("");
        setWaitingFor(null);
        // Letting go of Space or Enter would press the button again.
        window.addEventListener("keyup", (up) => up.preventDefault(), { capture: true, once: true });
      },
      listen,
    );
    window.addEventListener("pointerdown", () => setWaitingFor(null), listen);
    return () => stop.abort();
  }, [waitingFor, settings]);

  return (
    <dialog className="settings" ref={dialog} onClose={onClose} aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>

      <h3>Keys</h3>
      <ul>
        {(Object.keys(ACTIONS) as Action[]).map((action) => (
          <li key={action}>
            <span id={`key-${action}`}>{ACTIONS[action]}</span>
            <button
              className={action === waitingFor ? "is-waiting" : ""}
              aria-describedby={`key-${action}`}
              onClick={() => {
                setHint("");
                setWaitingFor(action);
              }}
            >
              {action === waitingFor ? "Press a key" : nameKey(settings.keys[action])}
            </button>
          </li>
        ))}
      </ul>
      <p aria-live="polite">{hint || "Click a key to change it. If it is already used, the two keys swap."}</p>

      <h3>Sound</h3>
      <Volume label="Music" value={settings.music} onChange={(music) => change({ ...settings, music })} />
      <Volume label="Effects" value={settings.effects} onChange={(effects) => change({ ...settings, effects })} />
      <label>
        <input
          type="checkbox"
          checked={settings.isMuted}
          onChange={(event) => change({ ...settings, isMuted: event.target.checked })}
        />
        Mute all sound
      </label>

      <footer>
        <button className="settings-done" onClick={() => dialog.current?.close()}>Done</button>
        <button onClick={() => change(DEFAULT_SETTINGS)}>Reset everything</button>
      </footer>
    </dialog>
  );
}

function Volume({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const percent = Math.round(value * 100);
  return (
    <label>
      {label}
      <input type="range" min={0} max={100} step={5} value={percent} onChange={(event) => onChange(Number(event.target.value) / 100)} />
      <output>{percent}%</output>
    </label>
  );
}
