import json
from pathlib import Path

import numpy as np
import joblib
import pytest

import train_ifc_v3 as training


AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
V3_MODEL_FILE = AI_SERVICE_DIR / "models" / "isolation_forest_v3.joblib"
V3_CONFIG_FILE = AI_SERVICE_DIR / "models" / "inference_config_v3.json"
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


def test_v3_training_uses_v3_artifacts():
    assert training.MODEL_FILE == V3_MODEL_FILE
    assert training.CONFIG_FILE == V3_CONFIG_FILE


def test_v3_training_split_matches_config():
    config = json.loads(V3_CONFIG_FILE.read_text(encoding="utf-8"))
    data = training.load_scored_dataset()

    train, validation, test = training.split_dataset(data, config)

    assert len(train) == config["split_rows"]["train"]
    assert len(validation) == config["split_rows"]["validation"]
    assert len(test) == config["split_rows"]["test"]


def test_v3_training_reproduces_saved_model():
    config = training.load_config()
    data = training.load_scored_dataset()
    train, validation, test = training.split_dataset(data, config)
    features = list(config["numeric_features"])

    model = training.train_model(train, features, config)
    threshold = training.select_validation_threshold(model, validation, features)
    metrics, _ = training.evaluate_model(model, test, features, threshold)

    assert threshold == pytest.approx(config["threshold"])
    for key in METRIC_KEYS:
        assert metrics[key] == pytest.approx(config["test_metrics"][key])

    saved_model = joblib.load(V3_MODEL_FILE)
    trained_scores = training.anomaly_scores(model, test[features])
    saved_scores = training.anomaly_scores(saved_model, test[features])
    assert np.allclose(trained_scores, saved_scores, rtol=1e-7, atol=1e-9)
