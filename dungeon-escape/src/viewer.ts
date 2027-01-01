import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { readViewerLevel, type Character, type Movement, type Recording } from "./movements";
import { createEffects } from "./render/effects";
import { createRenderer, removeRenderer } from "./render/renderer";
import { createView, type View } from "./render/view";
import type { GameState } from "./rules/state";
import { TICK } from "./rules/step";

// The character viewer of developer mode: shows one movement again and again, while you look at
// it from all sides.

const MAX_FRAME = 0.1;
const WARM_UP_TICK = 0.1; // seconds; the unseen part doesn't have to be exact
const LOOK = { yaw: 0, pitch: 0 }; // the viewer has its own camera
const FIRST_PLACE = new THREE.Vector3(1.2, 1.1, 2.2); // of the camera, seen from the character
const CHEST = 0.5; // the camera looks here, in tiles above the floor
const LOWEST = 0.15; // the camera stays above the floor

export interface Moment {
  /** Which tick is shown, and how many there are. */
  tick: number;
  ticks: number;
  state: GameState;
}

export interface Viewer {
  show(character: Character, movement: Movement): void;
  /** 1 is normal speed, 0 is paused. */
  setSpeed(speed: number): void;
  goTo(tick: number): void;
  setBright(isBright: boolean): void;
  stop(): void;
}

/** Shows the viewer inside `parent`. Returns null if the browser can't show 3D graphics. */
export function startViewer(parent: HTMLElement, onMoment: (moment: Moment) => void): Viewer | null {
  const renderer = createRenderer();
  if (!renderer) return null;
  parent.append(renderer.domElement);
  const effects = createEffects(renderer);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
  const view = createView(readViewerLevel(), { camera, update() {} });
  const lamp = new THREE.HemisphereLight("#ffffff", "#8a8a9a", 1.5);
  view.scene.add(lamp);
  const film = createFilm(view);

  // Drag to turn around the character, use the wheel to come closer.
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.minDistance = 0.6;
  orbit.maxDistance = 12;

  let follow: Character["follow"] = "explorer";
  let speed = 1;
  let unplayed = 0;
  let lastTime = performance.now() / 1000;
  let isFirst = true;
  const middle = new THREE.Vector3();
  const moved = new THREE.Vector3();

  const fit = (): void => {
    effects.setSize(parent.clientWidth, parent.clientHeight);
    camera.aspect = parent.clientWidth / parent.clientHeight;
    camera.updateProjectionMatrix();
  };
  fit();
  window.addEventListener("resize", fit);

  /** The camera moves exactly as far as the character, so it stays where you put it. */
  function followCharacter(): void {
    const { player, monsters } = film.state();
    const { x, z } = follow === "explorer" ? player : monsters[0];
    moved.set(x, CHEST, z).sub(middle);
    middle.add(moved);
    orbit.target.add(moved);
    camera.position.add(moved);
    if (isFirst) camera.position.copy(middle).add(FIRST_PLACE);
    isFirst = false;
    orbit.update();
    camera.position.y = Math.max(LOWEST, camera.position.y);
  }

  renderer.setAnimationLoop((milliseconds) => {
    const time = milliseconds / 1000;
    unplayed += Math.min(Math.max(time - lastTime, 0), MAX_FRAME) * speed;
    lastTime = time;
    if (!film.isLoaded()) return;
    for (; unplayed >= TICK; unplayed -= TICK) film.next();
    followCharacter();
    onMoment({ tick: film.tick(), ticks: film.ticks(), state: film.state() });
    effects.render(view.scene, camera);
  });

  return {
    show(character, movement) {
      follow = character.follow;
      film.load(movement.record());
      unplayed = 0;
    },
    setSpeed(next) {
      speed = next;
      unplayed = 0;
    },
    goTo: film.goTo,
    setBright(isBright) {
      lamp.visible = isBright;
    },
    stop() {
      window.removeEventListener("resize", fit);
      orbit.dispose();
      view.dispose();
      effects.dispose();
      removeRenderer(renderer);
    },
  };
}

/** Plays a recording over and over. Exported for tests. */
export function createFilm(view: Pick<View, "update">) {
  let recording: Recording | null = null;
  let now = 0;

  const draw = (before: GameState, state: GameState, dt: number): void => {
    view.update(before, state, 1, LOOK, now * TICK, dt);
  };

  /** The models remember their last pose, so the beginning needs the warm-up. */
  function rewind({ warmUp, states }: Recording): void {
    now = 0;
    let before = warmUp[0];
    for (const state of warmUp) {
      draw(before, state, WARM_UP_TICK);
      before = state;
    }
    draw(states[0], states[0], TICK);
  }

  function next(): void {
    if (!recording) return;
    const { states } = recording;
    if (now + 1 >= states.length) return rewind(recording);
    now++;
    draw(states[now - 1], states[now], TICK);
  }

  return {
    isLoaded: () => recording !== null,
    tick: () => now,
    ticks: () => recording?.states.length ?? 0,
    state: (): GameState => recording!.states[now],
    load(loaded: Recording): void {
      recording = loaded;
      rewind(loaded);
    },
    next,
    /** Going back means playing it again from the beginning up to there. */
    goTo(tick: number): void {
      if (!recording) return;
      const goal = Math.min(Math.max(0, Math.round(tick)), recording.states.length - 1);
      if (goal < now) rewind(recording);
      while (now < goal) next();
    },
  };
}
