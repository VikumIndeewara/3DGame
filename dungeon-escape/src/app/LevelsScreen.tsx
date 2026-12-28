import { loadRecord } from "../records";
import type { Level } from "../rules/level";
import type { ReadyMade } from "../server/readyMade";
import { countStars, drawStars, findStarTimes, formatTime } from "../stars";
import { LevelMap } from "./LevelMap";

interface Props {
  levels: ReadyMade[];
  /** Gets the place of the level, counted from 0. */
  onPick: (index: number) => void;
  onBack: () => void;
}

/** A card for every ready-made level. Clicking one starts it. */
export function LevelsScreen({ levels, onPick, onBack }: Props) {
  return (
    <main className="start">
      <button className="start-second" onClick={onBack}>Back</button>
      <h1>Choose a level</h1>
      <div className="picker">
        {levels.map(({ level, difficulty }, i) => (
          <button key={i} onClick={() => onPick(i)}>
            <LevelMap level={level} />
            <span>{i + 1}. {level.name}</span>
            <small className={`is-${difficulty}`}>{difficulty}</small>
            <Record level={level} />
          </button>
        ))}
      </div>
    </main>
  );
}

/** The player's best time and its stars. */
function Record({ level }: { level: Level }) {
  const time = loadRecord(level);
  if (time === null) return <span className="picker-record">Not finished yet</span>;
  const stars = countStars(time, findStarTimes(level));
  return (
    <span className="picker-record">
      <span className="picker-stars" role="img" aria-label={`${stars} of 3 stars`}>{drawStars(stars)}</span> {formatTime(time, true)}
    </span>
  );
}
