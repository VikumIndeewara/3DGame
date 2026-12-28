import type { AskLlm } from "../maker/make";
import { PLAN_SCHEMA } from "../maker/prompt";

// Asks a language model at Groq. This is the only file that reads the secret key. Like all of
// src/server/, it runs on the server only: never import it from code that runs in the browser.

const ADDRESS = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "openai/gpt-oss-120b";
const EFFORT = "low"; // how long the model thinks before it answers
const MOST_REQUESTS = 10; // for one level, including the ones Groq turns away
const LONGEST_PAUSE = 65; // seconds; the free limit per minute is over by then
const TOKENS_NEEDED = 4000; // about what one request uses

/** Which LLM we use, for the report about a level. Visitors see this, so no secrets here. */
export const LLM = { service: "Groq", model: MODEL, effort: EFFORT };

// The limit per minute counts for all levels together, so they share this time.
let readyAt = 0; // when the next request may be sent, in milliseconds

/**
 * Creates the function that makeLevel() needs. Create a new one for every level. Calls
 * `onRequest` after each request, with how many Groq still allows today if it says so.
 */
export function createGroq(onRequest?: (requestsLeft: number | null) => void): AskLlm {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing. Add it to the .env file.");
  let requests = 0;

  return async (instructions, message) => {
    while (requests < MOST_REQUESTS) {
      const pause = readyAt - Date.now();
      if (pause > 0) await new Promise((done) => setTimeout(done, pause));
      requests++;
      const started = Date.now();
      const response = await fetch(ADDRESS, {
        method: "POST",
        signal: AbortSignal.timeout(60_000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: message },
          ],
          reasoning_effort: EFFORT,
          max_completion_tokens: 4000,
          response_format: { type: "json_schema", json_schema: { name: "plan", strict: true, schema: PLAN_SCHEMA } },
        }),
      });

      const left = response.headers.get("x-ratelimit-remaining-requests");
      onRequest?.(left === null ? null : Number(left));

      if (response.ok) {
        readyAt = Date.now() + pauseForTokens(response) * 1000;
        const data = await response.json();
        return {
          text: data.choices[0].message.content ?? "",
          seconds: (Date.now() - started) / 1000,
          tokensIn: data.usage.prompt_tokens,
          tokensOut: data.usage.completion_tokens,
        };
      }

      const problem = await response.text();
      // The answer didn't fit the schema. That is a failed try, not a broken service.
      if (problem.includes("json_validate_failed")) {
        return { text: "", seconds: (Date.now() - started) / 1000, tokensIn: 0, tokensOut: 0 };
      }
      const seconds = pauseAfterError(response);
      if (seconds === null) throw new Error(`Groq answered with error ${response.status}: ${problem.slice(0, 300)}`);
      console.log(`  (Groq is busy or the limit per minute is reached, waiting ${seconds} s)`);
      readyAt = Date.now() + seconds * 1000;
    }
    throw new Error("Groq turned away too many requests. Try again later.");
  };
}

/** Groq gives back tokens all the time. Waits until there are enough for one more request. */
function pauseForTokens({ headers }: Response): number {
  const left = Number(headers.get("x-ratelimit-remaining-tokens") ?? TOKENS_NEEDED);
  const perSecond = Number(headers.get("x-ratelimit-limit-tokens") ?? 8000) / 60;
  return Math.max(0, Math.ceil((TOKENS_NEEDED - left) / perSecond));
}

/** Seconds to wait before asking again, or null if waiting won't help. */
function pauseAfterError(response: Response): number | null {
  if (response.status >= 500) return 5;
  if (response.status !== 429) return null;
  const seconds = Math.ceil(Number(response.headers.get("retry-after") ?? Infinity)) + 1;
  return seconds <= LONGEST_PAUSE ? seconds : null; // longer means the daily limit is used up
}
