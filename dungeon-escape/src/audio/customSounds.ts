/**
 * Loads the files in public/sounds. A file's name without its ending says which sound
 * it replaces, so step.mp3 replaces "step". Returns the names that have a file. Later it
 * calls `onLoaded` for each file that is ready to play, or `onFailed` if it is broken.
 */
export async function loadCustomSounds(
  audio: AudioContext,
  knownNames: string[],
  onLoaded: (name: string, sound: AudioBuffer) => void,
  onFailed: (name: string) => void,
): Promise<string[]> {
  let files: string[];
  try {
    files = await (await fetch("/sounds/index.json")).json();
  } catch {
    return []; // no list, so only built-in sounds
  }

  const names: string[] = [];
  for (const file of files) {
    const name = file.replace(/\.[^.]+$/, "").toLowerCase();
    if (!knownNames.includes(name)) {
      console.warn(`public/sounds/${file} is not used. Known names: ${knownNames.join(", ")}.`);
      continue;
    }
    names.push(name);
    fetch(`/sounds/${encodeURIComponent(file)}`)
      .then((response) => response.arrayBuffer())
      .then((data) => audio.decodeAudioData(data))
      .then((sound) => onLoaded(name, sound))
      .catch(() => {
        if (audio.state === "closed") return; // the game was stopped, so nothing is wrong
        console.error(`Could not play public/sounds/${file}. Using the built-in sound instead.`);
        onFailed(name);
      });
  }
  return names;
}
