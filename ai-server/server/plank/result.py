"""Build a small service result from the unchanged PLANK research export."""
from collections import Counter, defaultdict
import csv
import hashlib
import json
import math
from pathlib import Path

BASES = ("fixed", "initial", "expert")
DIRECT = "OBSERVED_DEPENDENCIES"
RANGE_LABELS = {"IN_RANGE", "OUT_ABOVE", "OUT_BELOW"}
SUPPORT = {"START_CANDIDATE", "ACTIVE"}
NO_SET = {"NO_PERSON_OBSERVED", "VARIANT_OR_SCOPE_WITHHELD", "NO_CONFIRMED_SUPPORT_CANDIDATE"}
ARTIFACTS = {
    "SETS": ("sets.csv", "text/csv"),
    "REFERENCE_DEFINITIONS": ("references.csv", "text/csv"),
    "EVENT_CANDIDATES": ("events.csv", "text/csv"),
    "SUPPORT_TIMELINE": ("frames.csv", "text/csv"),
    "FEATURE_TIMELINE": ("posture.csv", "text/csv"),
    "ANNOTATED_VIDEO": ("analysis.mp4", "video/mp4"),
    "FEATURE_TIMESERIES": ("features-timeseries.png", "image/png"),
}
REQUIRED_ARTIFACTS = {"SETS", "REFERENCE_DEFINITIONS", "EVENT_CANDIDATES", "SUPPORT_TIMELINE", "FEATURE_TIMELINE"}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def records(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def optional_number(value):
    if value in ("", None):
        return None
    result = float(value)
    if not math.isfinite(result):
        raise ValueError("Nonfinite observation")
    return result


def evidence(key, **selector):
    return {"artifactKey": key, "selector": selector}


def artifact_catalog(folder):
    catalog = {}
    for key, (filename, media_type) in ARTIFACTS.items():
        file = folder / filename
        if file.is_symlink():
            raise ValueError("Unexpected artifact link")
        if file.is_file() and file.stat().st_size > 0:
            catalog[key] = {"key": key, "mediaType": media_type, "sizeBytes": file.stat().st_size, "sha256": sha256(file)}
    if not REQUIRED_ARTIFACTS.issubset(catalog):
        raise ValueError("Incomplete mandatory research exports")
    return catalog


def set_data(folder, set_ids):
    counts = defaultdict(Counter)
    quality = defaultdict(Counter)
    holds = defaultdict(Counter)
    ranges = defaultdict(Counter)
    for row in records(folder / "posture.csv"):
        if not row["set_id"] or row["exercise_state"] not in SUPPORT:
            continue
        set_id = int(row["set_id"])
        if set_id not in set_ids:
            raise ValueError("Posture row refers to an unknown set")
        quality[set_id][row["trust"]] += 1
        if row["trust"] != DIRECT:
            reasons = json.loads(row["hold_reasons"] or "[]")
            holds[set_id].update(set(reasons) or {row["trust"]})
            continue
        if optional_number(row["value"]) is None:
            raise ValueError("Direct observation has no feature value")
        counts[set_id][row["stability"]] += 1
        for basis in BASES:
            if row[basis] in RANGE_LABELS:
                ranges[set_id, row["side"], row["feature"], basis][row[basis]] += 1
    return counts, quality, holds, ranges


def reference_data(folder, ranges, request_status):
    per_set = defaultdict(lambda: {basis: [] for basis in BASES})
    available_keys = set()
    for row in records(folder / "references.csv"):
        set_id, side, feature, base = int(row["set_id"]), row["side"], row["feature"], row["reference"]
        key = (set_id, side, feature, base)
        center, half_width = optional_number(row["center"]), optional_number(row["half_width"])
        observed = ranges[key]
        if base == "expert" and request_status != "PROCESSED":
            reason = "REFERENCE_NOT_REQUESTED" if request_status == "NOT_REQUESTED" else "REFERENCE_UNAVAILABLE"
        elif center is None or half_width is None or half_width <= 0:
            reason = "REFERENCE_RANGE_UNAVAILABLE_OR_DEGENERATE"
        elif not observed:
            reason = "NO_DIRECT_COMPARABLE_SAMPLES"
        else:
            reason = None
            if key in available_keys:
                raise ValueError("Duplicate reference channel")
            available_keys.add(key)
        per_set[set_id][base].append({
            "side": side, "feature": feature, "status": "AVAILABLE" if reason is None else "WITHHELD",
            "reason": reason, "observedCounts": dict(observed) if reason is None else {},
            "evidence": evidence("REFERENCE_DEFINITIONS", set_id=set_id, side=side, feature=feature, reference=base),
        })
    return per_set, available_keys


def recovery_data(folder, available_keys):
    result = defaultdict(Counter)
    first = {}
    for row in records(folder / "events.csv"):
        set_id, side, feature, basis = int(row["set_id"]), row["side"], row["feature"], row["reference"]
        if (set_id, side, feature, basis) not in available_keys:
            continue
        reentry = optional_number(row["reentry_s"])
        confirmed = optional_number(row["confirmed_s"])
        counts = result[set_id, basis]
        counts["candidateEvents"] += 1
        if confirmed is not None:
            counts["confirmedByResearchRule"] += 1
        elif reentry is not None:
            counts["reentryUnconfirmed"] += 1
        else:
            counts["noReentryObserved"] += 1
        censored = row["rightCensored"] == "True" or row["leftCensoredOrUnknown"] == "True"
        if censored:
            counts["boundaryUncertain"] += 1
        first.setdefault((set_id, basis), evidence("EVENT_CANDIDATES", set_id=set_id, side=side, feature=feature,
                                                   reference=basis, startFrame=int(row["startFrame"])))
    return result, first


def make_set(item, quality, stability, reasons, bases, recoveries, source_events):
    set_id = item["set_id"]
    witness = evidence("SETS", set_id=set_id)
    status = item["end_status"]
    set_holds = []
    if status != "RELEASE_CANDIDATE":
        set_holds.append({"axis": "continuity", "reason": status, "evidence": witness})
    if item["possible_same_set_as"] is not None:
        set_holds.append({"axis": "continuity", "reason": "POSSIBLE_SAME_SET", "evidence": witness})
    if item["uncertain_s"] > 0:
        set_holds.append({"axis": "continuity", "reason": "OBSERVATION_UNCERTAIN", "evidence": witness})
    if item["start_status"] in {"LEFT_CENSORED_CLIP", "ONSET_UNCERTAIN"}:
        set_holds.append({"axis": "continuity", "reason": item["start_status"], "evidence": witness})
    if reasons or stability["INSUFFICIENT_WINDOW"]:
        set_holds.append({"axis": "stability", "reason": "FEATURES_PARTLY_WITHHELD",
                          "evidence": evidence("FEATURE_TIMELINE", set_id=set_id)})

    comparison = {}
    recovery = {}
    for base in BASES:
        channels = bases[base]
        supported = sum(ch["status"] == "AVAILABLE" for ch in channels)
        comparison[base] = {
            "status": "AVAILABLE" if supported else "WITHHELD",
            "availableChannelCount": supported, "channels": channels,
        }
        values = recoveries[set_id, base]
        recovery[base] = {
            "status": ("WITHHELD" if not supported else
                       "CANDIDATES" if values["candidateEvents"] else "NO_CANDIDATE_OBSERVED"),
            "counts": {key: values[key] for key in ("candidateEvents", "confirmedByResearchRule",
                                                   "reentryUnconfirmed", "noReentryObserved", "boundaryUncertain")},
            "representativeEvidence": source_events.get((set_id, base)),
        }
        if values["reentryUnconfirmed"] or values["boundaryUncertain"]:
            set_holds.append({"axis": "recovery", "basis": base, "reason": "RECOVERY_OR_BOUNDARY_UNCERTAIN",
                              "evidence": evidence("EVENT_CANDIDATES", set_id=set_id, reference=base)})
    all_reasons = dict(reasons)
    if stability["INSUFFICIENT_WINDOW"]:
        all_reasons["INSUFFICIENT_WINDOW"] = stability["INSUFFICIENT_WINDOW"]
    return {
        "setId": set_id,
        "continuity": {
            "status": "SUPPORT_CANDIDATE", "startStatus": item["start_status"], "endStatus": status,
            "observedStartSeconds": item["start_s"], "confirmedAtSeconds": item["start_confirmation_s"],
            "endCandidateSeconds": item["end_candidate_s"], "possibleSameSetAs": item["possible_same_set_as"],
            "observedSupportSeconds": item["supported_candidate_s"],
            "continuityWithheldSeconds": item["continuity_withheld_s"], "evidence": witness,
        },
        "observation": {"postureCoreObservedSeconds": item["posture_core_observed_s"],
                        "partialOnlySeconds": item["partial_only_s"], "uncertainSeconds": item["uncertain_s"],
                        "featureSampleCounts": dict(quality), "featureHoldReasonSampleCounts": all_reasons},
        "alignment": comparison,
        "stability": {"featureSampleCounts": dict(stability), "evidence": evidence("FEATURE_TIMELINE", set_id=set_id)},
        "recovery": recovery, "holds": set_holds,
    }


def response_base(analysis_id, algorithm_version):
    return {"analysisId": str(analysis_id), "exerciseId": "PLANK", "analysisMode": "PRECISION",
            "resultKind": "OBSERVATION", "resultSchemaVersion": 1, "algorithmVersion": algorithm_version, "score": None}


def convert(folder: Path, analysis_id, algorithm_version, provenance, reference):
    summary = json.loads((folder / "summary.json").read_text(encoding="utf-8-sig"))
    sets = summary["sets"]
    observed = summary["status"]
    if summary["schema"] != "motionbook-plank-research-v1" or (
        observed != "SUPPORTED_SET_CANDIDATES" if sets else observed not in NO_SET
    ):
        raise ValueError("Unexpected research output")
    catalog = artifact_catalog(folder)
    ids = {s["set_id"] for s in sets}
    if len(ids) != len(sets):
        raise ValueError("Duplicate set ID")
    counts, quality, holds, ranges = set_data(folder, ids)
    bases, available = reference_data(folder, ranges, reference["processingStatus"])
    recoveries, source_events = recovery_data(folder, available)
    reports = [make_set(item, quality[key], counts[key], holds[key], bases[key], recoveries, source_events)
               for item in sets for key in [item["set_id"]]]
    expert_count = sum(s["alignment"]["expert"]["availableChannelCount"] for s in reports)
    reference = reference | {"comparisonStatus": ("AVAILABLE_ON_OBSERVED_CHANNELS" if expert_count else
                                                  "NOT_REQUESTED" if reference["processingStatus"] == "NOT_REQUESTED"
                                                  else "WITHHELD"),
                             "comparableSetChannelCount": expert_count,
                             "cameraCompatibility": ("NOT_ESTABLISHED" if reference["processingStatus"] != "NOT_REQUESTED"
                                                     else "NOT_APPLICABLE"),
                             "independentValidation": "NOT_MEASURED"}
    if reference["processingStatus"] == "PROCESSED" and not expert_count:
        reference["reason"] = "NO_COMPARABLE_USER_REFERENCE_CHANNELS"
    feedback = [{"kind": "OBSERVATION", "axis": "continuity",
                 "text": f'세트 {r["setId"]}에서 지지 후보를 {r["continuity"]["observedSupportSeconds"]:.2f}초 관측했습니다.',
                 "evidence": [r["continuity"]["evidence"]]} for r in reports]
    mandatory = [hold | {"setId": item["setId"]} for item in reports for hold in item["holds"]]
    if reference["comparisonStatus"] == "WITHHELD":
        mandatory.append({"axis": "alignment", "basis": "expert",
                          "reason": reference["reason"], "evidence": evidence("REFERENCE_DEFINITIONS", reference="expert")})
    if not sets:
        mandatory.append({"axis": "continuity", "reason": observed, "evidence": evidence("SUPPORT_TIMELINE")})
    result = response_base(analysis_id, algorithm_version) | {
        "jobStatus": "COMPLETED" if sets else "NOT_COMPARABLE",
        "feedback": [item["text"] for item in feedback], "error": None,
        "plankDetails": {
            "observationStatus": observed, "durationSeconds": optional_number(summary["input"]["duration_s"]),
            "provenance": provenance, "referenceComparison": reference, "sets": reports,
            "frameStateCounts": summary["state_counts"], "feedbackEvidence": feedback, "mandatoryHolds": mandatory,
        },
        "artifacts": list(catalog.values()),
    }
    return result
