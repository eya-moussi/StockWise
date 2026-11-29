import hashlib
import importlib.util
import json
import math
import sys
import warnings
from datetime import datetime
from pathlib import Path

import joblib
from sklearn.preprocessing import OneHotEncoder


AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
TRAIN_IFC_PATH = AI_SERVICE_DIR / "train_ifc.py"
MODEL_FILE = AI_SERVICE_DIR / "models" / "isolation_forest.joblib"
EXPECTED_MODEL_SHA256 = (
    "890d1182ec16a8b90d6265e37ff5b66dab419869e21007f52750437ea416c760"
)
V3_MODEL_FILE = AI_SERVICE_DIR / "models" / "isolation_forest_v3.joblib"
V3_CONFIG_FILE = AI_SERVICE_DIR / "models" / "inference_config_v3.json"
EXPECTED_V3_MODEL_SHA256 = (
    "2cb094de9c6956459cf771d74c5b5b9cd5e6ecd70f7973c4de2677f789041dc1"
)
EXPECTED_V3_THRESHOLD = 0.01873892275837057


def _load_module(module_name):
    if str(AI_SERVICE_DIR) not in sys.path:
        sys.path.insert(0, str(AI_SERVICE_DIR))
    spec = importlib.util.spec_from_file_location(module_name, TRAIN_IFC_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _load_v3_artifacts():
    config = json.loads(V3_CONFIG_FILE.read_text(encoding="utf-8"))
    model = joblib.load(V3_MODEL_FILE)
    return model, config


def _load_main_module():
    if str(AI_SERVICE_DIR) not in sys.path:
        sys.path.insert(0, str(AI_SERVICE_DIR))
    import main

    return main


def test_saved_model_loads_with_expected_pipeline_structure():
    module = _load_module("train_ifc_model_probe")

    assert hashlib.sha256(MODEL_FILE.read_bytes()).hexdigest() == EXPECTED_MODEL_SHA256

    with warnings.catch_warnings(record=True) as caught_warnings:
        warnings.simplefilter("always")
        model = joblib.load(MODEL_FILE)

    assert model.__class__.__name__ == "Pipeline"
    assert list(model.named_steps) == ["preprocessing", "isolation_forest"]

    preprocessor = model.named_steps["preprocessing"]
    assert preprocessor.transformers[0][2] == module.NUMERIC_FEATURES
    assert preprocessor.transformers[1][2] == module.CATEGORICAL_FEATURES
    assert isinstance(preprocessor.transformers[1][1], OneHotEncoder)
    assert preprocessor.transformers[1][1].handle_unknown == "ignore"

    isolation_forest = model.named_steps["isolation_forest"]
    assert isolation_forest.n_estimators == 150
    assert isolation_forest.contamination == 0.05
    assert isolation_forest.random_state == 42

    # Version warnings are captured and printed, not suppressed or ignored.
    seen_messages = set()
    for warning in caught_warnings:
        message = str(warning.message)
        if message not in seen_messages:
            seen_messages.add(message)
            print(f"Documented model-load warning: {message}")


def test_saved_v3_model_hash_remains_unchanged():
    assert (
        hashlib.sha256(V3_MODEL_FILE.read_bytes()).hexdigest()
        == EXPECTED_V3_MODEL_SHA256
    )


def test_v3_model_and_config_share_the_same_feature_contract():
    model, config = _load_v3_artifacts()
    features = list(config["numeric_features"])

    assert features == [
        "entity_movement_quantity_ratio_log",
        "entity_count_1h",
        "entity_hour_tail_score",
    ]
    assert config["categorical_features"] == []
    assert list(model.feature_names_in_) == features
    assert model.n_features_in_ == len(features)
    assert list(model.named_steps) == ["preprocessing", "isolation_forest"]


def test_v3_saved_model_keeps_training_parameters():
    model, config = _load_v3_artifacts()
    forest = model.named_steps["isolation_forest"]

    assert forest.n_estimators == config["n_estimators"]
    assert forest.random_state == config["random_state"]
    assert float(config["contamination"]) == float(forest.contamination)


def test_v3_threshold_matches_saved_configuration():
    _, config = _load_v3_artifacts()
    threshold = float(config["threshold"])

    assert math.isfinite(threshold)
    assert threshold > 0
    assert math.isclose(threshold, EXPECTED_V3_THRESHOLD)


def test_v3_prediction_score_uses_negated_decision_function():
    main = _load_main_module()
    model, config = main._load_artifacts()
    history = [
        main.MovementRecord(
            id=index,
            type="IN",
            quantity=30,
            product_id="P1",
            warehouse_id="W1",
            timestamp=datetime(2026, 11, 1, 10 - index, 0, 0),
        )
        for index in range(10)
    ]
    request = main.PredictRequest(
        movement=main.MovementRecord(
            id=100,
            type="IN",
            quantity=300,
            product_id="P1",
            warehouse_id="W1",
            timestamp=datetime(2026, 11, 1, 12, 0, 0),
        ),
        history=history,
    )
    X = main._build_feature_row(request, list(config["numeric_features"]))
    expected_score = float(-model.decision_function(X)[0])

    result = main.predict_payload(request)

    assert math.isclose(result.score, expected_score)
    assert result.is_anomaly is (expected_score >= float(config["threshold"]))
    assert result.model_version == "v3"
