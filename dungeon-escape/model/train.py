"""Trains models that predict how often the average bot wins a level.

Run from the dungeon-escape folder:
    model/.venv/Scripts/python model/train.py

It compares three models, tests the best one on levels it has never seen, and saves:
    model/difficulty.json   the trained XGBoost model
    model/details.json      feature names, prediction ranges and all scores
"""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.dummy import DummyRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import KFold, cross_val_predict, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

HERE = Path(__file__).parent
DATA = HERE.parent / "data" / "levels-100-games.csv"
GAMES_PER_LEVEL = 100
TEST_LEVELS = 1000
SEED = 42  # makes every run give the same result

# Lower edges of the difficulty bands, from the project brief.
BAND_EDGES = [0.195, 0.495, 0.795, 0.955]
BAND_NAMES = ["too hard", "hard", "medium", "easy", "too easy"]

RANGE_GROUPS = 8
RANGE_SHARE = 0.8  # 80% of the real win rates should fall inside the predicted range


def make_xgboost(depth: int, rate: float) -> XGBRegressor:
    """Many small decision trees, where each new tree corrects the errors so far."""
    return XGBRegressor(
        n_estimators=round(24 / rate),  # slower learning needs more trees
        max_depth=depth,
        learning_rate=rate,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=5,
        random_state=SEED,
        n_jobs=4,
    )


def score(real: np.ndarray, predicted: np.ndarray) -> dict[str, float]:
    return {
        "mean_error": mean_absolute_error(real, predicted) * 100,
        "rmse": root_mean_squared_error(real, predicted) * 100,
        "r2": r2_score(real, predicted),
        "right_band": float(np.mean(np.digitize(real, BAND_EDGES) == np.digitize(predicted, BAND_EDGES))) * 100,
    }


def best_possible_error(real: np.ndarray) -> float:
    """The error a perfect model would still show, because 100 games give a rough win rate."""
    random = np.random.default_rng(SEED)
    replayed = random.binomial(GAMES_PER_LEVEL, real, size=(200, len(real))) / GAMES_PER_LEVEL
    return float(np.mean(np.abs(replayed - real))) * 100


def find_ranges(real: np.ndarray, predicted: np.ndarray) -> list[dict[str, float]]:
    """Groups levels with similar predictions and measures how far off the model was there."""
    edges = np.quantile(predicted, np.linspace(0, 1, RANGE_GROUPS + 1))
    groups = np.clip(np.digitize(predicted, edges[1:-1]), 0, RANGE_GROUPS - 1)
    tail = (1 - RANGE_SHARE) / 2
    ranges = []
    for group in range(RANGE_GROUPS):
        errors = (real - predicted)[groups == group]
        low, high = np.quantile(errors, [tail, 1 - tail])
        ranges.append({"from": float(edges[group]), "below": float(low), "above": float(high)})
    return ranges


def add_range(predicted: np.ndarray, ranges: list[dict[str, float]]) -> tuple[np.ndarray, np.ndarray]:
    starts = [group["from"] for group in ranges[1:]]
    groups = np.digitize(predicted, starts)
    low = predicted + np.array([ranges[group]["below"] for group in groups])
    high = predicted + np.array([ranges[group]["above"] for group in groups])
    return np.clip(low, 0, 1), np.clip(high, 0, 1)


def show(name: str, scores: dict[str, float]) -> None:
    print(
        f"  {name:<28}{scores['mean_error']:>6.1f}{scores['rmse']:>8.1f}"
        f"{scores['r2']:>8.2f}{scores['right_band']:>11.0f}%"
    )


def main() -> None:
    table = pd.read_csv(DATA)
    features = table.drop(columns=["seed", "winRate"])
    win_rate = table["winRate"]

    # The test levels are the final exam: nothing below may look at them until the end.
    train_x, test_x, train_y, test_y = train_test_split(
        features, win_rate, test_size=TEST_LEVELS, random_state=SEED
    )
    print(f"{len(train_x)} levels for training, {len(test_x)} set aside for the final test\n")

    models = {
        "always the average": DummyRegressor(),
        "linear regression": make_pipeline(StandardScaler(), LinearRegression()),
    }
    for depth in (3, 5, 7):
        for rate in (0.03, 0.1):
            models[f"XGBoost depth {depth} rate {rate}"] = make_xgboost(depth, rate)

    # Cross-validation: every training level is predicted by a model that didn't train on it.
    folds = KFold(n_splits=5, shuffle=True, random_state=SEED)
    header = f"  {'model':<28}{'error':>6}{'rmse':>8}{'r2':>8}{'right band':>12}"
    print("Cross-validation on the training levels (error and rmse in points)")
    print(header)
    guesses = {}
    cv_scores = {}
    for name, model in models.items():
        guesses[name] = np.clip(cross_val_predict(model, train_x, train_y, cv=folds), 0, 1)
        cv_scores[name] = score(train_y.to_numpy(), guesses[name])
        show(name, cv_scores[name])

    xgboost_names = [name for name in models if name.startswith("XGBoost")]
    best = min(xgboost_names, key=lambda name: cv_scores[name]["mean_error"])
    print(f"\nBest XGBoost settings: {best}\n")

    print("Final test on levels no model has seen")
    print(header)
    test_scores = {}
    for name in ("always the average", "linear regression", best):
        models[name].fit(train_x, train_y)
        test_scores[name] = score(test_y.to_numpy(), np.clip(models[name].predict(test_x), 0, 1))
        show(name, test_scores[name])
    floor = best_possible_error(test_y.to_numpy())
    print(f"  A perfect model would still be wrong by about {floor:.1f} points.\n")

    # Ranges come from the cross-validation errors, then get checked on the test levels.
    ranges = find_ranges(train_y.to_numpy(), guesses[best])
    predicted = np.clip(models[best].predict(test_x), 0, 1)
    low, high = add_range(predicted, ranges)
    inside = float(np.mean((test_y >= low - 1e-6) & (test_y <= high + 1e-6))) * 100
    print(f"Predicted ranges: {inside:.0f}% of the real win rates were inside (goal: {RANGE_SHARE:.0%})")
    print(f"  average width: {np.mean(high - low) * 100:.0f} points\n")

    # Shuffle one feature at a time: the more the error grows, the more the model needed it.
    result = permutation_importance(
        models[best], test_x, test_y, scoring="neg_mean_absolute_error", n_repeats=10, random_state=SEED
    )
    importance = pd.Series(result.importances_mean * 100, index=features.columns).sort_values(ascending=False)
    print("What the model relies on (extra error in points without this feature)")
    for name, value in importance.head(8).items():
        print(f"  {name:<20}{value:>5.1f}")

    models[best].save_model(HERE / "difficulty.json")
    details = {
        "features": list(features.columns),
        "ranges": ranges,
        "settings": best,
        "cross_validation": cv_scores,
        "test": test_scores,
        "best_possible_error": floor,
        "range_coverage": inside,
        "importance": importance.to_dict(),
    }
    (HERE / "details.json").write_text(json.dumps(details, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
