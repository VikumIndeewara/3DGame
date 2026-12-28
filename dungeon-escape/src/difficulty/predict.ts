import type { Level } from "../rules/level";
import { measureLevel } from "./features";

// Uses the model that model/train.py has trained: 800 small decision trees that each add a
// bit to the guess. Training needs Python; making a guess is only following the trees.

/** The parts of model/difficulty.json that we need. XGBoost writes this file. */
export interface ModelFile {
  learner: {
    feature_names: string[];
    learner_model_param: { base_score: string };
    gradient_booster: { model: { trees: Tree[] } };
  };
}

/** Each list has one entry per node of the tree. Node 0 is the top. */
interface Tree {
  /** The next node if the answer is yes or no. -1 means that the tree ends here. */
  left_children: number[];
  right_children: number[];
  /** Which feature the node asks about: "is it smaller than the number below?" */
  split_indices: number[];
  /** That number, or at the end of the tree the bit that it adds to the guess. */
  split_conditions: number[];
}

/** The part of model/details.json that we need: how far off similar guesses were. */
export interface ModelDetails {
  ranges: { from: number; below: number; above: number }[];
}

/** How often the average bot will probably win, in percent. */
export interface Guess {
  winPercent: number;
  /** For about 8 of 10 levels like those the model learned from, the real number is in here. */
  from: number;
  to: number;
}

export function guessWinRate(level: Level, model: ModelFile, { ranges }: ModelDetails): Guess {
  const features: Record<string, number> = measureLevel(level);
  const values = model.learner.feature_names.map((name) => {
    if (features[name] === undefined) throw new Error(`The model needs "${name}", which features.ts doesn't measure. Train it again.`);
    return features[name];
  });

  const winRate = followTrees(values, model);
  const range = ranges.filter(({ from }) => winRate >= from).at(-1) ?? ranges[0];
  return { winPercent: toPercent(winRate), from: toPercent(winRate + range.below), to: toPercent(winRate + range.above) };
}

/** Returns the win rate from 0 to 1. The values must be in the order of `feature_names`. */
export function followTrees(values: number[], { learner }: ModelFile): number {
  const numbers = values.map(Math.fround); // XGBoost compares less precise numbers than JavaScript
  let sum = Number(learner.learner_model_param.base_score.replace(/[[\]]/g, "")); // written as "[0.77]"
  for (const tree of learner.gradient_booster.model.trees) {
    let node = 0;
    while (tree.left_children[node] !== -1) {
      const isSmaller = numbers[tree.split_indices[node]] < Math.fround(tree.split_conditions[node]);
      node = isSmaller ? tree.left_children[node] : tree.right_children[node];
    }
    sum += tree.split_conditions[node];
  }
  return Math.min(1, Math.max(0, sum));
}

function toPercent(share: number): number {
  return Math.round(100 * Math.min(1, Math.max(0, share)));
}
