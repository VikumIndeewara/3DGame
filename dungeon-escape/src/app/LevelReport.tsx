import type { Try } from "../maker/make";
import { LevelMap } from "./LevelMap";
import type { NewLevel } from "./requestLevel";

/** Shows how a level was made: every try, its problems, and everything the LLM was told. */
export function LevelReport({ made }: { made: NewLevel }) {
  const { guess, tries, usedTry, llm, winPercent } = made;
  const seconds = tries.reduce((sum, { answer }) => sum + answer.seconds, 0);
  const tokens = tries.reduce((sum, { answer }) => sum + answer.tokensIn + answer.tokensOut, 0);

  return (
    <details className="report">
      <summary>How this level was made</summary>
      <p>
        Model: {llm.model} at {llm.service}, with {llm.effort} reasoning effort. Its answers took {seconds.toFixed(1)} s
        in total and used {tokens.toLocaleString("en")} tokens (pieces of words).
      </p>
      {guess && (
        <p>
          Our own difficulty model only looks at the map. It guessed that the test bot wins {guess.winPercent}% of its
          games, probably between {guess.from}% and {guess.to}%. The bot then really won {winPercent}%.
        </p>
      )}
      <p>On the maps: white dot = start, green square = exit, other dots = keys, other squares = doors, M = monster.</p>
      <ol>
        {tries.map((attempt, i) => (
          <li key={i}>
            <TryReport attempt={attempt} number={i + 1} isUsed={i === usedTry} />
          </li>
        ))}
      </ol>
      <LongText title="The instructions the LLM gets every time" text={llm.instructions} />
    </details>
  );
}

function TryReport({ attempt, number, isUsed }: { attempt: Try; number: number; isUsed: boolean }) {
  const { answer, level, message, problems, waterPercent, winPercent } = attempt;
  return (
    <>
      <h3>
        Try {number}
        {isUsed && " (this is your level)"}
      </h3>
      {level && <LevelMap level={level} />}
      <p>
        {level
          ? `It can be won. The test bot wins ${winPercent}% of its games, and ${waterPercent}% of the level is water.`
          : "It can't be played, because the plan has mistakes."}
      </p>
      {problems.length > 0 ? (
        <>
          <p>Problems found:</p>
          <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
        </>
      ) : (
        <p>No problems found.</p>
      )}
      <p className="report-small">
        {answer.seconds.toFixed(1)} s, {answer.tokensIn.toLocaleString("en")} tokens read,{" "}
        {answer.tokensOut.toLocaleString("en")} tokens written
      </p>
      <LongText title={number === 1 ? "What we asked" : "What we sent back"} text={message} />
      <LongText title="What the LLM answered" text={formatJson(answer.text)} />
    </>
  );
}

function LongText({ title, text }: { title: string; text: string }) {
  return (
    <details>
      <summary>{title}</summary>
      <pre>{text}</pre>
    </details>
  );
}

/** Spreads JSON over several lines. Anything else is shown as it is. */
function formatJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text || "(nothing that we could use)";
  }
}
