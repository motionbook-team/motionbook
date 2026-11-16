"""Train a reviewed XGBoost studio model from YOLO pose JSONL samples.

Each JSONL record:
{"posePath":"D:/.../pose.json","exerciseId":"SQUAT","label":"NORMAL",
 "subjectId":"person-01","cameraView":"SIDE","reviewed":true,
 "sourceKind":"EXPERT"}
Consent-backed user records additionally require "consentRecorded": true.

No model is published without subject-disjoint validation and test.
"""
import argparse
import json
import random
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from server.studio_features import FEATURE_NAMES, FEATURE_SCHEMA, features_from_pose
from server.studio_models import EXERCISES, ROOT


def read_samples(path, exercise, view):
    samples = []
    for line_num, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        if not line.strip():
            continue
        item = json.loads(line)
        if item.get("exerciseId") != exercise or item.get("cameraView") != view:
            continue
        if item.get("reviewed") is not True:
            raise ValueError(f"line {line_num}: only reviewed posture labels may train models")
        if item.get("sourceKind") == "CONSENTED_USER" and item.get("consentRecorded") is not True:
            raise ValueError(f"line {line_num}: user consent is missing")
        if item.get("sourceKind") not in ("EXPERT", "CONSENTED_USER"):
            raise ValueError(f"line {line_num}: sourceKind must be explicit")
        if not isinstance(item.get("label"), str) or not item["label"].strip():
            raise ValueError(f"line {line_num}: missing posture label")
        if not isinstance(item.get("subjectId"), str) or not item["subjectId"].strip():
            raise ValueError(f"line {line_num}: missing subjectId")
        pose_path = Path(item["posePath"])
        if not pose_path.is_absolute():
            pose_path = path.parent / pose_path
        pose = json.loads(pose_path.read_text(encoding="utf-8-sig"))
        sample_fps = float(pose.get("sampleFps", 0))
        if abs(sample_fps - 10.0) > 0.6:
            raise ValueError(f"line {line_num}: re-extract YOLO pose at 10 fps for Studio training")
        features, _quality = features_from_pose(pose)
        samples.append((item["subjectId"], item["label"], features))
    return samples


def group_split(samples, classes):
    subjects = sorted({person for person, _, _ in samples})
    if len(subjects) < 6:
        raise ValueError("At least six different people are required for train/validation/test.")
    for attempt in range(500):
        shuffled = subjects.copy()
        random.Random(2026 + attempt).shuffle(shuffled)
        n_test = max(1, round(len(shuffled) * 0.2))
        n_val = max(1, round(len(shuffled) * 0.2))
        test_people = set(shuffled[:n_test])
        val_people = set(shuffled[n_test:n_test + n_val])
        train_people = set(shuffled[n_test + n_val:])
        parts = [
            [sample for sample in samples if sample[0] in people]
            for people in (train_people, val_people, test_people)
        ]
        if all(set(label for _, label, _ in part) == set(classes) for part in parts):
            return parts
    raise ValueError("No subject-disjoint split covers every posture label. Collect more people/labels.")


def macro_f1(expected, actual, classes):
    per_label = {}
    for i, label in enumerate(classes):
        tp = sum(y == i and pred == i for y, pred in zip(expected, actual))
        fp = sum(y != i and pred == i for y, pred in zip(expected, actual))
        fn = sum(y == i and pred != i for y, pred in zip(expected, actual))
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        per_label[label] = {"precision": round(precision, 4),
                            "recall": round(recall, 4),
                            "f1": round(2 * precision * recall / (precision + recall), 4)
                            if precision + recall else 0.0,
                            "count": expected.count(i)}
    return round(sum(item["f1"] for item in per_label.values()) / len(classes), 4), per_label


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--exercise", required=True, choices=EXERCISES)
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--view", default="SIDE", choices=("SIDE", "FRONT"))
    parser.add_argument("--version", required=True, help="Unique model version, e.g. squat-2026-11-16")
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--min-macro-f1", type=float, default=0.8)
    parser.add_argument("--min-recall", type=float, default=0.75)
    args = parser.parse_args()
    if not args.version.strip() or "/" in args.version or "\\" in args.version:
        raise ValueError("Model version must be a non-empty identifier.")
    samples = read_samples(args.dataset, args.exercise, args.view)
    classes = sorted({label for _, label, _ in samples})
    if len(classes) < 2:
        raise ValueError("At least two reviewed posture categories are required.")
    if len(samples) < 24 or any(count < 5 for count in Counter(label for _, label, _ in samples).values()):
        raise ValueError("At least 24 samples and five examples per posture label are required.")
    train, validation, test = group_split(samples, classes)
    import xgboost as xgb
    import numpy as np
    code = {label: i for i, label in enumerate(classes)}
    def matrix(rows):
        return xgb.DMatrix(
            np.array([feat for _, _, feat in rows], dtype="float32"),
            label=np.array([code[label] for _, label, _ in rows], dtype="int32"),
            feature_names=list(FEATURE_NAMES),
        )
    train_set, valid_set, test_set = map(matrix, (train, validation, test))
    booster = xgb.train(
        {"objective": "multi:softprob", "num_class": len(classes),
         "max_depth": 4, "eta": 0.06, "subsample": 0.9,
         "colsample_bytree": 0.9, "tree_method": "hist",
         "eval_metric": "mlogloss", "seed": 2026, "nthread": 4},
        train_set, num_boost_round=250,
        evals=[(valid_set, "validation")], early_stopping_rounds=25,
        verbose_eval=False,
    )
    probs = booster.predict(test_set, iteration_range=(0, booster.best_iteration + 1))
    predictions = [int(row.argmax()) for row in probs]
    expected = [code[label] for _, label, _ in test]
    score, per_label = macro_f1(expected, predictions, classes)
    if score < args.min_macro_f1 or any(
        value["recall"] < args.min_recall for value in per_label.values()
    ):
        raise ValueError(
            f"Model validation below required thresholds: macroF1={score}, "
            f"recalls={per_label}. No model was published."
        )
    booster = booster[:booster.best_iteration + 1]
    result = {
        "exerciseId": args.exercise,
        "modelFamily": "XGBOOST",
        "modelVersion": args.version,
        "featureSchema": FEATURE_SCHEMA,
        "featureNames": list(FEATURE_NAMES),
        "cameraView": args.view,
        "classes": classes,
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "testMetrics": {
            "macroF1": score,
            "perLabel": per_label,
            "trainSamples": len(train),
            "validationSamples": len(validation),
            "testSamples": len(test),
            "trainSubjects": len({p for p, _, _ in train}),
            "validationSubjects": len({p for p, _, _ in validation}),
            "testSubjects": len({p for p, _, _ in test}),
        },
    }
    print(json.dumps(result["testMetrics"], indent=2, ensure_ascii=False))
    output = args.output or ROOT / args.exercise
    output.mkdir(parents=True, exist_ok=True)
    model = output / "model.json"
    manifest = output / "manifest.json"
    if model.exists() or manifest.exists():
        raise FileExistsError("Existing model detected. Archive it before publishing a new version.")
    booster.save_model(model)
    manifest.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Model published to {output}")


if __name__ == "__main__":
    main()
