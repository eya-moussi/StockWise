import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from evaluation import average_precision, classification_metrics, per_category_metrics, predict_at_threshold
from features import add_movement_context_features, causal_entity_features


BASE_DIR = Path(__file__).resolve().parent
MODEL_FILE = BASE_DIR / "models" / "isolation_forest_v3.joblib"
CONFIG_FILE = BASE_DIR / "models" / "inference_config_v3.json"
DATA_FILE = BASE_DIR / "data" / "ifc_synthetic_dataset_v3.csv"

METRIC_KEYS = [
    "TP",
    "FP",
    "FN",
    "TN",
    "precision",
    "recall",
    "F1",
    "FPR",
    "alert_count",
    "alert_rate",
    "AP",
]


def load_artifacts():
    config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    model = joblib.load(MODEL_FILE)
    return model, config


def load_scored_dataset():
    data = pd.read_csv(DATA_FILE)
    data["timestamp"] = pd.to_datetime(data["timestamp"], errors="coerce")
    data = data.sort_values("timestamp", kind="mergesort").reset_index(drop=True)

    context = causal_entity_features(data, count_windows=(60,))
    data["entity_count_1h"] = context["entity_count_1h"].to_numpy()
    data["entity_hour_tail_score"] = context["entity_hour_tail_score"].to_numpy()

    return add_movement_context_features(data)


def evaluate_saved_model(model, config, data):
    features = list(config["numeric_features"])
    scores = -np.asarray(model.decision_function(data[features]), dtype=float)
    threshold = float(config["threshold"])
    y_true = data["is_anomaly"].to_numpy(dtype=int)
    y_pred = predict_at_threshold(scores, threshold)

    metrics = classification_metrics(y_true, y_pred)
    metrics["AP"] = average_precision(y_true, scores)
    categories = per_category_metrics(data, y_true, y_pred)

    return scores, metrics, categories


def comparison_table(metrics, expected):
    return pd.DataFrame([
        {
            "metric": key,
            "saved": expected[key],
            "recomputed": metrics[key],
            "delta": float(metrics[key]) - float(expected[key]),
        }
        for key in METRIC_KEYS
    ])


def main():
    parser = argparse.ArgumentParser(
        description="Recompute the v3 test metrics from the saved model, without training or writing."
    )
    parser.parse_args()

    model, config = load_artifacts()
    data = load_scored_dataset()
    split_rows = config["split_rows"]
    expected_rows = sum(split_rows.values())
    if len(data) != expected_rows:
        raise ValueError(
            f"Dataset has {len(data)} rows but config expects {expected_rows}."
        )

    test = data.iloc[-int(split_rows["test"]):].reset_index(drop=True)
    scores, metrics, categories = evaluate_saved_model(model, config, test)

    print("Dataset:", DATA_FILE.relative_to(BASE_DIR))
    print("Rows:", len(data), "Test rows:", len(test))
    print("Threshold:", config["threshold"])
    print("\nSaved vs recomputed test metrics")
    print(comparison_table(metrics, config["test_metrics"]).round(6).to_string(index=False))
    print("\nPer-category recall")
    print(categories.round(4).to_string(index=False))
    print("\nScore distribution")
    print(pd.Series(scores).describe().round(6).to_string())


if __name__ == "__main__":
    main()
