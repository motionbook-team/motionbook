"""Build an auditable MotionBook push-up ground-truth package from human v2 exports.

No labels are inferred here. Legacy annotations are retained as reference only.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ERRORS = [
    "shallow_depth", "hip_sag", "head_only", "torso_only", "body_wave",
    "asymmetry", "hip_high", "elbow_flare", "elbow_tucked", "other",
]
ERROR_STATES = {"PRESENT", "ABSENT", "UNASSESSABLE", "NOT_APPLICABLE"}
CANDIDATE_STATES = {"confirmed", "invalid", "uncertain", "unassessable"}
MOTION_TYPES = {"full_rep", "partial_motion", "other_motion"}
JUDGMENTS = {"normal", "error", "unknown"}


def read_json(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_csv(path: Path) -> list[dict[str, str]]:
    if not path.is_file():
        return []
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def key_for(video_id: str, kind: str, index: Any) -> str:
    return f"{video_id}::{kind}::{index}"


def finite_number(value: Any) -> bool:
    try:
        return value is not None and float(value) == float(value)
    except (TypeError, ValueError):
        return False


def audit_repetition_record(record: dict[str, Any], issues: list[dict[str, str]]) -> bool:
    key = str(record.get("key", ""))
    if record.get("reviewed") is not True:
        return False
    state = record.get("candidateStatus")
    if state not in CANDIDATE_STATES:
        issues.append({"key": key, "issue": "invalid_candidate_status"})
        return False
    if state != "confirmed":
        if record.get("judgment", "unknown") != "unknown":
            issues.append({"key": key, "issue": "non_confirmed_candidate_has_posture_judgment"})
        if record.get("errors") or record.get("errorAssessments"):
            issues.append({"key": key, "issue": "non_confirmed_candidate_has_error_labels"})
        if record.get("timeConfirmed") is True:
            issues.append({"key": key, "issue": "non_confirmed_candidate_has_confirmed_times"})
        return False

    motion = record.get("motionType")
    if motion not in MOTION_TYPES:
        issues.append({"key": key, "issue": "invalid_motion_type"})
        return False
    times = [record.get("startSeconds"), record.get("bottomSeconds"), record.get("endSeconds")]
    if not all(finite_number(x) for x in times) or not (float(times[0]) < float(times[1]) < float(times[2])):
        issues.append({"key": key, "issue": "invalid_or_unordered_rep_times"})
        return False
    if record.get("timeConfirmed") is not True:
        issues.append({"key": key, "issue": "rep_times_not_human_confirmed"})
        return False

    judgment = record.get("judgment")
    if judgment not in JUDGMENTS:
        issues.append({"key": key, "issue": "invalid_posture_judgment"})
        return False
    if record.get("confidence") not in {"high", "medium", "low"}:
        issues.append({"key": key, "issue": "missing_review_confidence"})
        return False

    assessments = record.get("errorAssessments")
    if not isinstance(assessments, dict):
        issues.append({"key": key, "issue": "missing_error_assessment_map"})
        return False
    invalid = {k: v for k, v in assessments.items() if k not in ERRORS or v not in ERROR_STATES}
    if invalid:
        issues.append({"key": key, "issue": "invalid_error_assessment_state"})
        return False
    positives = sorted(k for k, v in assessments.items() if v == "PRESENT")
    saved_errors = sorted(record.get("errors") or [])
    if positives != saved_errors:
        issues.append({"key": key, "issue": "positive_error_labels_do_not_match_assessment_map"})
        return False
    if judgment == "error" and not positives:
        issues.append({"key": key, "issue": "error_judgment_without_positive_error"})
        return False
    if judgment != "error" and positives:
        issues.append({"key": key, "issue": "positive_error_with_non_error_judgment"})
        return False
    if "other" in positives and not str(record.get("note") or "").strip():
        issues.append({"key": key, "issue": "other_error_without_explanation"})
        return False
    return True


def audit_video_record(record: dict[str, Any], issues: list[dict[str, str]]) -> bool:
    video_id = str(record.get("videoId", ""))
    status = record.get("reviewStatus")
    judgment = record.get("judgment")
    if status not in {"watched", "unassessable"}:
        issues.append({"key": video_id, "issue": "invalid_whole_video_status"})
        return False
    if judgment not in {"normal", "error", "no_reps", "uncertain", "unassessable"}:
        issues.append({"key": video_id, "issue": "invalid_whole_video_judgment"})
        return False
    assessments = record.get("errorAssessments") or {}
    if not isinstance(assessments, dict) or any(k not in ERRORS or v not in ERROR_STATES for k, v in assessments.items()):
        issues.append({"key": video_id, "issue": "invalid_whole_video_error_assessment"})
        return False
    positives = sorted(k for k, v in assessments.items() if v == "PRESENT")
    if positives != sorted(record.get("errors") or []):
        issues.append({"key": video_id, "issue": "whole_video_positive_labels_mismatch"})
        return False
    if status == "unassessable" and (judgment != "unassessable" or assessments):
        issues.append({"key": video_id, "issue": "unassessable_video_has_posture_labels"})
        return False
    if status == "watched":
        if judgment == "unassessable":
            issues.append({"key": video_id, "issue": "watched_video_marked_unassessable"})
            return False
        if record.get("confidence") not in {"high", "medium", "low"}:
            issues.append({"key": video_id, "issue": "whole_video_confidence_missing"})
            return False
    if judgment == "error" and not positives:
        issues.append({"key": video_id, "issue": "whole_video_error_without_positive"})
        return False
    if judgment != "error" and positives:
        issues.append({"key": video_id, "issue": "whole_video_positive_with_non_error_judgment"})
        return False
    if "other" in positives and not str(record.get("note") or "").strip():
        issues.append({"key": video_id, "issue": "whole_video_other_without_explanation"})
        return False
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--research-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--repetition-review", type=Path, default=None)
    parser.add_argument("--video-review", type=Path, default=None)
    parser.add_argument("--skip-hashes", action="store_true")
    args = parser.parse_args()

    research = args.research_dir
    output = args.output_dir
    output.mkdir(parents=True, exist_ok=True)
    rep_path = args.repetition_review or output / "motionbook-reviewed-repetitions-v2.json"
    video_path = args.video_review or output / "motionbook-reviewed-videos-v2.json"
    legacy_path = research / "human-reviewed-chrome-latest-20261121.json"

    rep_export = read_json(rep_path)
    video_export = read_json(video_path)
    legacy_payload = read_json(legacy_path)
    legacy = rep_export.get("legacyRecords") or legacy_payload.get("records") or []
    if rep_export.get("schemaVersion") == 1:
        legacy = rep_export.get("records") or legacy
        final_records = []
    else:
        final_records = rep_export.get("records") or []
    if not isinstance(legacy, list):
        legacy = []
    if not isinstance(final_records, list):
        final_records = []

    video_legacy = video_export.get("legacyRecords") or []
    if video_export.get("schemaVersion") == 1:
        video_legacy = video_export.get("records") or video_legacy
        video_records = []
    else:
        video_records = video_export.get("records") or []

    video_rows = read_csv(research / "video-motion-triage.csv")
    complete_rows = read_csv(research / "candidate-repetitions.csv")
    partial_rows = read_csv(research / "partial-motion-events.csv")
    priority_rows = read_csv(research / "manual-review-priority.csv")
    known_videos = {r["id"] for r in video_rows}
    priority_videos = {r["video"] for r in priority_rows}

    candidate_keys = set()
    for row in complete_rows:
        candidate_keys.add(key_for(row["id"], "complete", row["repIndex"]))
    for row in partial_rows:
        candidate_keys.add(key_for(row["id"], "partial", row["candidateIndex"]))

    issues: list[dict[str, str]] = []
    by_key: dict[str, dict[str, Any]] = {}
    for record in final_records:
        key = str(record.get("key", ""))
        if key in by_key:
            issues.append({"key": key, "issue": "duplicate_final_record"})
            continue
        if record.get("videoId") not in known_videos:
            issues.append({"key": key, "issue": "unknown_video_id"})
            continue
        expected = key_for(str(record.get("videoId")), str(record.get("type")), record.get("index"))
        if key != expected:
            issues.append({"key": key, "issue": "record_key_mismatch"})
            continue
        by_key[key] = record

    validated: dict[str, bool] = {}
    for key, record in by_key.items():
        validated[key] = audit_repetition_record(record, issues)

    video_by_id: dict[str, dict[str, Any]] = {}
    for record in video_records:
        video_id = str(record.get("videoId", ""))
        if video_id in video_by_id:
            issues.append({"key": video_id, "issue": "duplicate_whole_video_record"})
            continue
        if video_id not in known_videos:
            issues.append({"key": video_id, "issue": "unknown_whole_video_id"})
            continue
        video_by_id[video_id] = record
        audit_video_record(record, issues)

    priority_candidate_keys = {
        key for key in candidate_keys
        if key.split("::", 1)[0] in priority_videos
    }
    legacy_keys = {str(r.get("key")) for r in legacy if r.get("key")}
    legacy_rechecked = sum(1 for key in legacy_keys if by_key.get(key, {}).get("reviewed") is True)
    priority_candidates_rechecked = sum(
        1 for key in priority_candidate_keys if by_key.get(key, {}).get("reviewed") is True
    )
    priority_video_reviews_done = sum(
        1 for video_id in priority_videos
        if video_by_id.get(video_id, {}).get("reviewStatus") in {"watched", "unassessable"}
    )

    trainable = []
    per_error = {name: Counter() for name in ERRORS}
    label_counts = Counter()
    for key, record in by_key.items():
        if record.get("reviewed") is not True:
            continue
        if not validated.get(key):
            continue
        if record.get("candidateStatus") != "confirmed":
            continue
        if record.get("motionType") != "full_rep":
            continue
        if record.get("judgment") not in {"normal", "error"}:
            continue
        if record.get("confidence") not in {"high", "medium"}:
            continue
        label_counts[record["judgment"]] += 1
        trainable.append(record)
        for error in ERRORS:
            state = (record.get("errorAssessments") or {}).get(error)
            if state in ERROR_STATES:
                per_error[error][state] += 1
            else:
                per_error[error]["NOT_REVIEWED"] += 1

    all_legacy_rechecked = bool(legacy_keys) and legacy_rechecked == len(legacy_keys)
    all_priority_candidates_rechecked = bool(priority_candidate_keys) and priority_candidates_rechecked == len(priority_candidate_keys)
    all_priority_videos_reviewed = bool(priority_videos) and priority_video_reviews_done == len(priority_videos)
    ready = all_legacy_rechecked and all_priority_candidates_rechecked and all_priority_videos_reviewed and not issues

    source_root = research.parent
    manifest_videos = []
    for row in video_rows:
        relative = row["id"]
        source = source_root / relative.replace("/", "\\")
        item = {
            "videoId": relative,
            "subject": row.get("subject"),
            "view": row.get("view"),
            "priority": relative in priority_videos,
            "videoDecision": row.get("videoDecision"),
            "sourceExists": source.is_file(),
            "sizeBytes": source.stat().st_size if source.is_file() else None,
            "sha256": sha256_file(source) if source.is_file() and not args.skip_hashes else None,
        }
        manifest_videos.append(item)

    generated_at = datetime.now(timezone.utc).isoformat()
    manifest = {
        "schemaVersion": 1,
        "generatedAt": generated_at,
        "sourceDirectory": str(source_root),
        "videoCount": len(manifest_videos),
        "sha256Calculated": not args.skip_hashes,
        "videos": manifest_videos,
    }
    audit = {
        "schemaVersion": 2,
        "generatedAt": generated_at,
        "legacyRecordCount": len(legacy),
        "legacyRecordsRechecked": legacy_rechecked,
        "legacyRecheckComplete": all_legacy_rechecked,
        "candidateCountAllVideos": len(candidate_keys),
        "priorityVideoCount": len(priority_videos),
        "priorityCandidateCount": len(priority_candidate_keys),
        "priorityCandidatesRechecked": priority_candidates_rechecked,
        "priorityCandidateRecheckComplete": all_priority_candidates_rechecked,
        "priorityVideoReviewsRecorded": priority_video_reviews_done,
        "priorityVideoReviewComplete": all_priority_videos_reviewed,
        "finalReviewedRecordCount": sum(1 for r in by_key.values() if r.get("reviewed") is True),
        "validatedRecordCount": sum(1 for x in validated.values() if x),
        "trainingEligibleFullRepCount": len(trainable),
        "trainingEligibleBinaryLabels": dict(label_counts),
        "perErrorAssessmentCounts": {k: dict(v) for k, v in per_error.items()},
        "issueCount": len(issues),
        "issues": issues,
        "isGroundTruthReady": ready,
        "humanReviewRequired": not ready,
    }
    ground_truth = {
        "schemaVersion": 2,
        "project": "MotionBook",
        "generatedAt": generated_at,
        "source": {
            "legacyRepetitionExport": str(legacy_path),
            "newRepetitionExport": str(rep_path),
            "newWholeVideoExport": str(video_path),
        },
        "legacyRecords": legacy,
        "records": list(by_key.values()),
        "legacyWholeVideoRecords": video_legacy,
        "wholeVideoRecords": list(video_by_id.values()),
        "audit": audit,
    }

    (output / "human-reviewed-ground-truth-v2.json").write_text(
        json.dumps(ground_truth, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (output / "ground-truth-audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (output / "dataset-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    csv_path = output / "human-reviewed-ground-truth-v2.csv"
    fields = ["key", "videoId", "type", "index", "startSeconds", "bottomSeconds",
              "endSeconds", "judgment", "errors", "errorAssessments", "confidence",
              "reviewer", "note", "reviewedAt"]
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for record in trainable:
            row = {k: record.get(k) for k in fields}
            row["errors"] = "|".join(record.get("errors") or [])
            row["errorAssessments"] = json.dumps(record.get("errorAssessments") or {}, ensure_ascii=False)
            writer.writerow(row)

    print(json.dumps({
        "legacyRecords": len(legacy),
        "legacyRechecked": legacy_rechecked,
        "priorityCandidates": len(priority_candidate_keys),
        "priorityCandidatesRechecked": priority_candidates_rechecked,
        "priorityVideos": len(priority_videos),
        "priorityVideoReviews": priority_video_reviews_done,
        "trainingEligibleFullReps": len(trainable),
        "issues": len(issues),
        "isGroundTruthReady": ready,
        "output": str(output),
    }, ensure_ascii=False, indent=2))
    return 0 if ready else 2


if __name__ == "__main__":
    raise SystemExit(main())
