import * as THREE from "three";
import { createBot, SKILLS } from "./bot/bot";
import { createEffects } from "./render/effects";
import { createRenderer, removeRenderer } from "./render/renderer";
import { createRubber, type Pull, type Rubber } from "./render/rubber";
import { createView } from "./render/view";
import type { Level } from "./rules/level";
import { createRandom } from "./rules/random";
import { createGame } from "./rules/state";
import { step, TICK } from "./rules/step";

// The picture behind the main menu: the whole level from above, while the bot plays it with
// the real game rules. The map can be pulled with the mouse, but it always springs back.

const MAX_FRAME = 0.1; // seconds to catch up after a pause
const PAUSE = 2.5; // seconds between two games
const LONGEST_GAME = 180; // seconds before the bot starts again

// The camera, measured for a level 20 tiles wide and a picture of 1280 x 720. Everything is
// counted from the middle of the map.
const PICTURE = { width: 1280, height: 720 };
const FIELD_OF_VIEW = 35.45;
const CAMERA_PLACE = new THREE.Vector3(-5.3, 16.6, 21);
const LOOK_AT = new THREE.Vector3(-0.4, 0, 3.5);
const LEVEL_WIDTH = 20;
const ZOOM = 0.90; // small enough to fit between the buttons and the right side
const SHIFT = { right: 150, down: 102 }; // puts the map in the middle, a little below the title
const BELOW_MIDDLE = 70; // where the middle of the map then is
const STRETCH = 700; // pixels of pulling that would make the map twice as long

/**
 * Shows the map inside `parent`. Returns a function that removes it again, or null if the
 * browser can't show 3D graphics.
 */
export function showLivingMap(parent: HTMLElement, level: Level): (() => void) | null {
  const renderer = createRenderer();
  if (!renderer) return null;
  parent.append(renderer.domElement);
  const effects = createEffects(renderer);

  const camera = createMapCamera(level);
  const view = createView(level, { camera, update() {} }); // the camera stands still
  const look = { yaw: 0, pitch: 0 };

  let game = 0;
  let bot = createBot(SKILLS.average, createRandom(1));
  let current = createGame(level);
  let previous = current;
  let ended = 0; // seconds since the game ended
  let lastTime = performance.now() / 1000;
  let unplayed = 0;

  function playNextGame(): void {
    game++;
    bot = createBot(SKILLS.average, createRandom(game));
    current = createGame(level);
    previous = current;
    ended = 0;
  }
  playNextGame();

  const fit = (): void => {
    effects.setSize(parent.clientWidth, parent.clientHeight);
    fitPicture(camera, parent.clientWidth, parent.clientHeight);
  };
  fit();
  window.addEventListener("resize", fit);

  const rubber = createRubber();
  const stopGrabbing = makeGrabbable(parent, camera, level, rubber);

  renderer.setAnimationLoop((milliseconds) => {
    const time = milliseconds / 1000;
    const frame = Math.min(Math.max(time - lastTime, 0), MAX_FRAME);
    lastTime = time;

    if (current.status !== "playing" || current.time > LONGEST_GAME) ended += frame;
    if (ended > PAUSE) playNextGame();
    for (unplayed += frame; unplayed >= TICK; unplayed -= TICK) {
      previous = current;
      if (current.status === "playing") current = step(current, bot(current), TICK);
    }

    view.update(previous, current, unplayed / TICK, look, time, frame);
    stretchPicture(camera, rubber.update(frame), parent.clientWidth, parent.clientHeight);
    effects.render(view.scene, camera);
  });

  return () => {
    window.removeEventListener("resize", fit);
    stopGrabbing();
    view.dispose();
    effects.dispose();
    removeRenderer(renderer);
  };
}

function createMapCamera({ grid }: Level): THREE.PerspectiveCamera {
  const middle = new THREE.Vector3((grid[0].length - 1) / 2, 0, (grid.length - 1) / 2);
  const size = grid[0].length / LEVEL_WIDTH; // a larger map needs a camera further away
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 200);
  camera.position.copy(CAMERA_PLACE).multiplyScalar(size).add(middle);
  camera.lookAt(LOOK_AT.clone().multiplyScalar(size).add(middle));
  return camera;
}

/** Fits the whole picture into the window, in the middle, whatever shape the window has. */
export function fitPicture(camera: THREE.PerspectiveCamera, width: number, height: number): void {
  const scale = Math.min(width / PICTURE.width, height / PICTURE.height);
  const fullWidth = PICTURE.width * scale * ZOOM;
  const fullHeight = PICTURE.height * scale * ZOOM;
  // A view offset shows a different part of the picture, which moves the map on the screen.
  const left = (fullWidth - width) / 2 - SHIFT.right * scale;
  const top = (fullHeight - height) / 2 - SHIFT.down * scale;
  camera.setViewOffset(fullWidth, fullHeight, left, top, width, height);
}

/**
 * Moves the picture by `pull` pixels and makes it longer in that direction and thinner across,
 * like rubber. The level itself doesn't change, only how the camera shows it.
 */
export function stretchPicture(camera: THREE.PerspectiveCamera, pull: Pull, width: number, height: number): void {
  camera.updateProjectionMatrix(); // back to the picture without any pull
  const length = Math.hypot(pull.x, pull.y);
  if (length < 0.05) return;

  const [dx, dy] = [pull.x / length, -pull.y / length]; // in 3D graphics, y goes up
  const long = 1 + length / STRETCH;
  const thin = 1 / Math.sqrt(long);
  // Stretching by "long" along (dx, dy) and by "thin" across it.
  const xx = thin + (long - thin) * dx * dx;
  const yy = thin + (long - thin) * dy * dy;
  const xy = (long - thin) * dx * dy;
  // The middle of the map must only move, not stretch away. The screen goes from -1 to 1.
  const middle = (-2 * BELOW_MIDDLE * Math.min(width / PICTURE.width, height / PICTURE.height)) / height;
  const ratio = height / width;
  camera.projectionMatrix.premultiply(
    new THREE.Matrix4().set(
      xx, xy * ratio, 0, (2 * pull.x) / width - xy * ratio * middle,
      xy / ratio, yy, 0, (-2 * pull.y) / height + (1 - yy) * middle,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ),
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/** Lets the mouse or a finger pull the map. Returns a function that stops listening. */
function makeGrabbable(area: HTMLElement, camera: THREE.PerspectiveCamera, level: Level, rubber: Rubber): () => void {
  const stop = new AbortController();
  const listen = { signal: stop.signal };
  let isHeld = false;

  area.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !isOnMap(event, area, camera, level)) return;
    isHeld = true;
    area.setPointerCapture(event.pointerId); // keep following, also outside the window
    area.style.cursor = "grabbing";
    rubber.grab(event.clientX, event.clientY);
  }, listen);
  area.addEventListener("pointermove", (event) => {
    if (isHeld) rubber.drag(event.clientX, event.clientY);
    else area.style.cursor = isOnMap(event, area, camera, level) ? "grab" : "";
  }, listen);
  // This comes after letting go, and also if the browser takes the mouse away.
  area.addEventListener("lostpointercapture", () => {
    isHeld = false;
    area.style.cursor = "";
    rubber.release();
  }, listen);
  return () => stop.abort();
}

/** Follows the line from the camera through the mouse to the ground. */
function isOnMap(event: PointerEvent, area: HTMLElement, camera: THREE.Camera, { grid }: Level): boolean {
  const { left, top, width, height } = area.getBoundingClientRect();
  const mouse = new THREE.Vector2(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
  const line = new THREE.Raycaster();
  line.setFromCamera(mouse, camera);
  const point = line.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  return point !== null && point.x > -1 && point.x < grid[0].length && point.z > -1 && point.z < grid.length;
}
