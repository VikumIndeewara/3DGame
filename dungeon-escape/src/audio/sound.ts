import type { GameState } from "../rules/state";
import { slashes } from "../rules/monster";
import { tileAt } from "../rules/tiles";
import type { Settings } from "../settings";
import { loadCustomSounds } from "./customSounds";

// Every sound has a built-in version made in code with the Web Audio API. A file with the
// same name in public/sounds replaces it. For the built-in sounds, two building blocks are enough: tones (notes) and filtered noise (steps, splashes).

const VOLUME = 0.6;
const MUSIC_FILE_VOLUME = 0.35; // for a custom music file
const STEP_LENGTH = 0.6; // tiles between footsteps
const HEARING_RANGE = 9; // monsters further away than this are silent

// The music: one slow bar that repeats. Notes in Hz, one every half second; 0 is a rest.
const BASS = [55, 43.65, 65.41, 49]; // a different bass note for each repeat
const MELODY = [220, 0, 261.63, 329.63, 0, 293.66, 261.63, 0];
const NOTE_LENGTH = 0.5;

export interface Sound {
  /** Compares two ticks and plays a sound for everything that changed. */
  playChanges(previous: GameState, current: GameState): void;
  setMuted(isMuted: boolean): void;
}

/** Plays the sounds and music until the game is stopped. */
export function createSound({ music: musicVolume, effects: effectsVolume, isMuted }: Settings, stopped: AbortSignal): Sound {
  let audio: AudioContext | null = null;
  let master: GainNode | null = null; // turns everything on or off
  let musicOut: GainNode | null = null;
  let effectsOut: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let walked = 0;
  const files = new Map<string, AudioBuffer>(); // custom sounds that are ready
  let music: "waiting" | "built-in" | "file" = "waiting";
  let nextBar = 0;
  let bar = 0;

  // Browsers only allow sound after the player has pressed a key or clicked.
  function start(): void {
    if (audio) return;
    audio = new AudioContext();
    master = createVolume(isMuted ? 0 : VOLUME, audio.destination);
    musicOut = createVolume(musicVolume, master);
    effectsOut = createVolume(effectsVolume, master);

    noiseBuffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    void loadFiles(audio);
  }

  function createVolume(volume: number, output: AudioNode): GainNode {
    const gain = audio!.createGain();
    gain.gain.value = volume;
    gain.connect(output);
    return gain;
  }

  async function loadFiles(context: AudioContext): Promise<void> {
    const names = await loadCustomSounds(
      context,
      [...Object.keys(builtIn), "music"],
      (name, sound) => {
        if (name === "music") loopMusic(sound);
        else files.set(name, sound);
      },
      (name) => {
        if (name === "music") music = "built-in";
      },
    );
    if (!names.includes("music")) music = "built-in";
  }

  function playFile(sound: AudioBuffer, volume: number, output: GainNode, loop: boolean): void {
    const source = audio!.createBufferSource();
    source.buffer = sound;
    source.loop = loop;
    source.connect(createVolume(volume, output));
    source.start();
  }

  function loopMusic(sound: AudioBuffer): void {
    music = "file";
    playFile(sound, MUSIC_FILE_VOLUME, musicOut!, true);
  }
  window.addEventListener("keydown", start, { signal: stopped });
  window.addEventListener("pointerdown", start, { signal: stopped });
  stopped.addEventListener("abort", () => void audio?.close());

  /** A volume curve: quickly up, then fading to silence. Without it, sounds would click. */
  function fade(at: number, attack: number, length: number, volume: number, output: GainNode): GainNode {
    const gain = audio!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(output);
    return gain;
  }

  /** A note that slides from one pitch to another. */
  function tone(
    type: OscillatorType,
    from: number,
    to: number,
    length: number,
    volume: number,
    delay = 0,
    attack = 0.01,
    output = effectsOut,
  ): void {
    if (!audio || volume <= 0) return;
    const at = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
    oscillator.connect(fade(at, attack, length, volume, output!));
    oscillator.start(at);
    oscillator.stop(at + length);
  }

  /** A burst of noise. A low pitch sounds like a thud, a high one like a splash. */
  function noise(type: BiquadFilterType, pitch: number, length: number, volume: number, delay = 0): void {
    if (!audio || volume <= 0) return;
    const at = audio.currentTime + delay;
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = pitch;
    source.connect(filter);
    filter.connect(fade(at, 0.005, length, volume, effectsOut!));
    source.start(at, Math.random() * 0.4);
    source.stop(at + length);
  }

  /** The built-in version of every sound. `v` is the volume, from 0 to 1. */
  const builtIn = {
    step: (v: number) => noise("lowpass", 260, 0.12, 0.6 * v),
    splash: (v: number) => noise("bandpass", 1000, 0.2 + 0.4 * v, 0.7 * v),
    leap: (v: number) => noise("bandpass", 700, 0.3, 0.25 * v),
    land: (v: number) => noise("lowpass", 200, 0.2, 0.8 * v),
    key: (v: number) => {
      tone("triangle", 880, 880, 0.2, 0.25 * v);
      tone("triangle", 1320, 1320, 0.4, 0.25 * v, 0.1);
    },
    unlock: (v: number) => noise("highpass", 2500, 0.06, 0.2 * v),
    door: (v: number) => {
      noise("lowpass", 180, 0.8, v);
      tone("triangle", 90, 45, 0.7, 0.4 * v);
    },
    alert: (v: number) => tone("sawtooth", 130, 190, 0.35, 0.2 * v),
    // Two rough low notes that don't quite match, plus some breath.
    roar: (v: number) => {
      tone("sawtooth", 150, 55, 1, 0.35 * v, 0, 0.1);
      tone("sawtooth", 143, 48, 1, 0.35 * v, 0, 0.1);
      noise("lowpass", 500, 0.9, 0.4 * v);
    },
    // The blade slides out of the sheath, and rings once it is free.
    draw: (v: number) => {
      noise("highpass", 3200, 0.3, 0.25 * v, 0.35);
      tone("triangle", 1500, 2300, 0.45, 0.07 * v, 0.55);
    },
    // A sword: air, and a little ringing metal.
    claw: (v: number) => {
      noise("bandpass", 2600, 0.2, 0.5 * v);
      tone("triangle", 2100, 1500, 0.25, 0.06 * v, 0.03);
    },
    hurt: (v: number) => {
      noise("lowpass", 900, 0.2, 0.7 * v);
      tone("square", 240, 90, 0.25, 0.12 * v);
    },
    confused: (v: number) => tone("sine", 500, 250, 0.5, 0.25 * v),
    win: (v: number) => tune([523, 659, 784, 1047], v),
    lose: (v: number) => tune([330, 294, 247, 165], v),
  };

  function tune(notes: number[], volume: number): void {
    notes.forEach((note, i) => tone("triangle", note, note, 0.5, 0.3 * volume, i * 0.16));
  }

  /** Plays the custom file if there is one, and the built-in sound if not. */
  function play(name: keyof typeof builtIn, volume = 1): void {
    if (volume <= 0) return;
    const file = files.get(name);
    if (file) playFile(file, volume, effectsOut!, false);
    else builtIn[name](volume);
  }

  function playFootsteps({ player: before }: GameState, { level, player }: GameState): void {
    if (player.mode === "leap") return;
    walked += Math.hypot(player.x - before.x, player.z - before.z);
    if (walked < STEP_LENGTH) return;
    walked = 0;
    const loudness = player.mode === "run" ? 1 : player.mode === "walk" ? 0.6 : 0.2;
    if (tileAt(level, player.x, player.z) === "~") play("splash", loudness * 0.5);
    else play("step", loudness);
  }

  function playPlayer({ player: before }: GameState, { player }: GameState): void {
    if (player.leap && !before.leap) play("leap");
    if (player.splash) play("splash");
    else if (before.leap && !player.leap) play("land");
    if (player.health < before.health) play("hurt");
  }

  function playItems(previous: GameState, current: GameState): void {
    if (current.keys.length < previous.keys.length) play("key");
    if (current.unlocking && !previous.unlocking) play("unlock");
    if (current.doors.some((door, i) => door.open && !previous.doors[i].open)) play("door");
  }

  function playMonsters(previous: GameState, current: GameState): void {
    current.monsters.forEach((monster, i) => {
      const before = previous.monsters[i];
      const distance = Math.hypot(monster.x - current.player.x, monster.z - current.player.z);
      const near = Math.max(0, 1 - distance / HEARING_RANGE);
      const changed = monster.mode !== before.mode;

      if (changed && monster.mode === "alert") {
        play("alert", near);
        play("draw", near);
      }
      if (changed && monster.mode === "confused") play("confused", near);
      if (before.mode === "alert" && monster.mode === "chase") play("roar", near);
      if (slashes(before, monster)) play("claw", near);
    });
  }

  function playEnding(previous: GameState, current: GameState): void {
    if (current.status === previous.status || current.status === "playing") return;
    play(current.status === "won" ? "win" : "lose");
  }

  /** Plans the next bar of built-in music shortly before the current one ends. */
  function playMusic(): void {
    if (!audio || music !== "built-in" || audio.currentTime < nextBar - 0.2) return;
    const delay = Math.max(0, nextBar - audio.currentTime);
    const length = MELODY.length * NOTE_LENGTH;
    const bass = BASS[bar % BASS.length];
    tone("triangle", bass, bass, length, 0.16, delay, 0.8, musicOut);
    MELODY.forEach((note, i) => {
      if (note > 0) tone("sine", note, note, 1.2, 0.05, delay + i * NOTE_LENGTH, 0.1, musicOut);
    });
    nextBar = audio.currentTime + delay + length;
    bar++;
  }

  return {
    playChanges(previous, current) {
      if (!audio) return;
      playMusic();
      playFootsteps(previous, current);
      playPlayer(previous, current);
      playItems(previous, current);
      playMonsters(previous, current);
      playEnding(previous, current);
    },
    setMuted(value) {
      isMuted = value;
      if (master) master.gain.value = isMuted ? 0 : VOLUME;
    },
  };
}
