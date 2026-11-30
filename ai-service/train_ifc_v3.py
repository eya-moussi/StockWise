"""Train and evaluate the production v3 Isolation Forest model."""

import argparse
import hashlib
import json
from pathlib import Path

import joblib
import pandas as pd

from evaluate_v3 import load_scored_dataset
from evaluation import (
    anomaly_scores,
    average_precision,
    build_pipeline,
    classification_metrics,
    per_category_metrics,
    predict_at_threshold,
    select_threshold,
    threshold_sweep,
)


BASE_DIR = Path(__file__).resolve().parent
MODEL_FILE = BASE_DIR / "models" / "isolation_forest_v3.joblib"
CONFIG_FILE = BASE_DIR / "models" / "inference_config_v3.json"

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


def load_config() -> dict:
    return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))


def split_dataset(
    data: pd.DataFrame, config: dict
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    rows = config["split_rows"]
    expected_rows = sum(rows.values())
    if len(data) != expected_rows:
        raise ValueError(
            f"Dataset has {len(data)} rows but config expects {expected_rows}."
        )

    train_end = int(rows["train"])
    validation_end = train_end + int(rows["validation"])
    return (
        data.iloc[:train_end].copy(),
        data.iloc[train_end:validation_end].copy(),
        data.iloc[validation_end:].copy(),
    )


def train_model(
    train: pd.DataFrame, features: list[str], config: dict
):
    model = build_pipeline(
        features,
        [],
        contamination=float(config["contamination"]),
        random_state=int(config["random_state"]),
    )
    model.fit(train[features])
    return model


def select_validation_threshold(
    model, validation: pd.DataFrame, features: list[str]
) -> float:
    scores = anomaly_scores(model, validation[features])
    table = threshold_sweep(validation["is_anomaly"], scores)
    return select_threshold(table)


def evaluate_model(
    model,
    test: pd.DataFrame,
    features: list[str],
    threshold: float,
) -> tuple[dict, pd.DataFrame]:
    scores = anomaly_scores(model, test[features])
    y_true = test["is_anomaly"].to_numpy(dtype=int)
    y_pred = predict_at_threshold(scores, threshold)
    metrics = classification_metrics(y_true, y_pred)
    metrics["AP"] = average_precision(y_true, scores)
    categories = per_category_metrics(test, y_true, y_pred)
    return metrics, categories


def file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train and evaluate the v3 Isolation Forest model."
    )
    parser.add_argument(
        "--save-model",
        action="store_true",
        help="Write the trained model to --output.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=MODEL_FILE,
        help=f"Destination model path (default: {MODEL_FILE}).",
    )
    args = parser.parse_args()

    config = load_config()
    features = list(config["numeric_features"])
    data = load_scored_dataset()
    train, validation, test = split_dataset(data, config)

    model = train_model(train, features, config)
    threshold = select_validation_threshold(model, validation, features)
    metrics, categories = evaluate_model(model, test, features, threshold)

    print("Dataset: data/ifc_synthetic_dataset_v3.csv")
    print(
        "Rows (train/validation/test):",
        len(train),
        len(validation),
        len(test),
    )
    print("Selected validation threshold:", repr(threshold))
    print("Configured threshold:", repr(config["threshold"]))
    print("\nTest metrics")
    for key in METRIC_KEYS:
        print(f"{key}: {metrics[key]}")
    print("\nPer-category recall")
    print(categories.round(4).to_string(index=False))

    if args.save_model:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(model, args.output)
        print("\nModel saved:", args.output)
        print("SHA256:", file_sha256(args.output))
    else:
        print("\nModel not saved. Use --save-model to write it.")


if __name__ == "__main__":
    main()
