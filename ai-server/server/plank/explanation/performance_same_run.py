"""Bind a saved internal response to its own immutable, server-side PLANK run."""
from collections import Counter, defaultdict
import json
import math
from pathlib import PureWindowsPath
from uuid import UUID

from .performance_archive import ARCHIVE_FILES, DIRECT, SUPPORT, Archive, number
from .performance_dependencies import feature_context, feature_placements
from .performance_explanation import (
    BASES, FEATURES, RANGE_LABELS, WINDOW_LABELS, canonical, content_id, digest, explained_response,
    feature_subject, observed_range,
)
from .performance_temporal import TemporalRelations
from .performance_narrative import with_performance_narrative
from ..result import ARTIFACTS, REQUIRED_ARTIFACTS


class Unbound(ValueError):
    """A safe reason code, independent of paths, input values or exception text."""


def require(condition, reason):
    if not condition:
        raise Unbound(reason)


def fixed_child(parent, name, *, directory=False):
    path = parent / name
    check = path.is_dir if directory else path.is_file
    require(path.resolve() == path and not path.is_symlink(), "UNSAFE_RUN_PATH")
    require(check(), "DETAIL_FILES_MISSING")
    return path


def matches_result(archive, response):
    indexed = {item["key"]: item for item in response["artifacts"]}
    require(len(indexed) == len(response["artifacts"]) and REQUIRED_ARTIFACTS <= indexed.keys(),
            "ARTIFACT_MANIFEST_INCOMPLETE")
    for key in REQUIRED_ARTIFACTS:
        name, media = ARTIFACTS[key]
        spec = indexed[key]
        require(spec["mediaType"] == media and spec["sizeBytes"] == archive.file_sizes[name]
                and spec["sha256"] == archive.output.sources[name], "ARTIFACT_INTEGRITY_MISMATCH")
    detail = response["plankDetails"]
    provenance = detail["provenance"]
    summary, inference = archive.summary, archive.inference
    meta = summary["input"]
    require(meta == inference["video"]
            and meta["sha256"] == provenance["videoSha256"]
            and meta["timestamp_source"] == provenance["timestampSource"]
            and PureWindowsPath(meta["path"]).stem == provenance["userUploadId"]
            and summary["model"] == inference["model"]
            and summary["model"]["sha256"] == provenance["modelCheckpointSha256"]
            and summary["analysis_mode"] == inference["mode"] == provenance["observationMode"]
            and summary["status"] == detail["observationStatus"]
            and summary["state_counts"] == detail["frameStateCounts"]
            and summary["exercise_scope"] == "auto" and provenance["policyId"] == "EXISTING_STRICT_AUTO_V1"
            and response["algorithmVersion"] == "plank-research-v1+sha256." + provenance["prototypeSha256"],
            "USER_RUN_PROVENANCE_MISMATCH")
    ref, saved = detail["referenceComparison"], summary["experiential_reference"]
    if saved["status"] in ("EMPIRICAL_SUPPLIED_RANGE", "REFERENCE_UNUSABLE"):
        require(saved["sha256"] == ref["videoSha256"] and ref["comparisonStatus"] != "NOT_REQUESTED",
                "REFERENCE_PROVENANCE_MISMATCH")
        if saved["status"] == "REFERENCE_UNUSABLE":
            require(ref["comparisonStatus"] == "WITHHELD", "REFERENCE_PROVENANCE_MISMATCH")
    else:
        require(saved["status"] == "NOT_PROVIDED" and ref["comparisonStatus"] in ("NOT_REQUESTED", "WITHHELD"),
                "REFERENCE_PROVENANCE_MISMATCH")
    sets, service = archive.tables["sets.csv"], detail["sets"]
    require(len(sets) == len(service), "SET_SUMMARY_MISMATCH")
    for row, item in zip(sets, service, strict=True):
        require(int(row["set_id"]) == item["setId"]
                and row["start_status"] == item["continuity"]["startStatus"]
                and row["end_status"] == item["continuity"]["endStatus"]
                and all(number(row[key]) == item["continuity"][field] for key, field in (
                    ("start_s", "observedStartSeconds"), ("start_confirmation_s", "confirmedAtSeconds"),
                    ("end_candidate_s", "endCandidateSeconds"), ("possible_same_set_as", "possibleSameSetAs"),
                    ("supported_candidate_s", "observedSupportSeconds"),
                    ("continuity_withheld_s", "continuityWithheldSeconds"))), "SET_SUMMARY_MISMATCH")


def verify_observations(archive, upload_id):
    count = archive.summary["input"]["frame_count"]
    require(count == len(archive.raw) == len(archive.tracking) == len(archive.frames)
            and len(archive.tables["frames.csv"]) == count
            and len(archive.features) == 2 * count and len(archive.posture) == count * len(FEATURES) * 2
            and len(archive.tables["posture.csv"]) == len(archive.posture), "TIMELINE_SHAPE_MISMATCH")
    prior = -math.inf
    for i, (raw, tracked) in enumerate(zip(archive.raw, archive.tracking, strict=True)):
        _, frame = archive.frames[i]
        pts = float(frame["time_s"])
        tracker = int(frame["tracker_id"]) if frame["tracker_id"] else None
        require(math.isfinite(pts) and pts > prior and raw["frame"] == tracked["frameIndex"] == i
                and pts == raw["time"] == tracked["timestampSec"]
                and tracker == tracked["trackerId"] and int(frame["segment"]) == tracked["segment"]
                and frame["tracking"] == tracked["trackingState"] and frame["laterality"] == tracked["lateralityState"],
                "TIMELINE_OR_TRACK_MISMATCH")
        prior = pts
        selected = tracked["candidateIndex"]
        if selected is not None:
            require(any(c["candidateIndex"] == selected for c in raw["candidates"]), "RAW_CANDIDATE_MISMATCH")
        for side in "LR":
            _, feature = archive.features[i, side]
            require(feature["t_s"] == pts and feature["segment"] == tracked["segment"] and feature["tracker"] == tracker
                    and feature["video"] == upload_id and feature["laterality_state"] == frame["laterality"],
                    "FEATURE_PROVENANCE_MISMATCH")
            for name in FEATURES:
                _, posture = archive.posture[i, side, name]
                geometry = feature["features"][name]
                require(float(posture["time_s"]) == pts and posture["set_id"] == frame["set_id"]
                        and posture["exercise_state"] == frame["state"] and posture["trust"] == geometry["status"]
                        and number(posture["value"]) == geometry["value"]
                        and json.loads(posture["dependency_source"]) == geometry["dependency_source"],
                        "FEATURE_PROVENANCE_MISMATCH")
                if geometry["status"] == DIRECT:
                    require(selected is not None, "RAW_CANDIDATE_MISMATCH")


def bound_archive(response, runs_root):
    uid = response["analysisId"]
    try:
        require(isinstance(uid, str) and str(UUID(uid)) == uid, "INVALID_ANALYSIS_ID")
    except ValueError:
        raise Unbound("INVALID_ANALYSIS_ID") from None
    parent = runs_root.resolve(strict=True)
    run = fixed_child(parent, uid, directory=True)
    terminal = fixed_child(run, "result.json").read_bytes()
    require(canonical(json.loads(terminal)) == canonical(response), "FINAL_RESPONSE_MISMATCH")
    path = fixed_child(run, "analysis", directory=True)
    for name in ARCHIVE_FILES:
        fixed_child(path, name)
    archive = Archive(path)
    matches_result(archive, response)
    verify_observations(archive, response["plankDetails"]["provenance"]["userUploadId"])
    archive.output.source("result.json", digest(terminal))
    return archive


def observed_spans(archive):
    """Group existing per-feature labels for display only. Break at gaps and tracking changes."""
    period = archive.summary["input"]["period_s"]
    channels = defaultdict(list)
    for _, row in archive.posture.values():
        if (row["trust"] == DIRECT and row["exercise_state"] in SUPPORT and row["set_id"]
                and row["stability"] in WINDOW_LABELS):
            channels[row["side"], row["feature"]].append(row)
    for channel in sorted(channels):
        previous, current = None, []
        def signature(row):
            frame = archive.frames[int(row["frame"])][1]
            return row["set_id"], row["stability"], range_labels(archive, row), frame["segment"], frame["tracker_id"]
        for row in sorted(channels[channel], key=lambda r: int(r["frame"])):
            adjacent = (previous is not None and int(row["frame"]) == int(previous["frame"]) + 1
                        and float(row["time_s"]) - float(previous["time_s"]) <= 1.5 * period)
            if current and (not adjacent or signature(row) != signature(previous)):
                yield current
                current = []
            current.append(row)
            previous = row
        if current:
            yield current


def span_rank(span):
    row = span[0]
    return -len(span), int(row["frame"]), row["side"], tuple(FEATURES).index(row["feature"])


def range_labels(archive, row):
    return {base: row[base] for base in BASES if row[base] in RANGE_LABELS and archive.allows_comparison(row, base)}


def describe_observed_spans(archive):
    output = archive.output
    picks = {}
    for span in observed_spans(archive):
        first = span[0]
        set_id, label = int(first["set_id"]), first["stability"]
        keys = [(set_id, label)]
        ranges = range_labels(archive, first)
        if ranges.get("fixed") in ("OUT_ABOVE", "OUT_BELOW") and ranges.get("initial") == "IN_RANGE":
            keys.append((set_id, "BASIS_DIFFERENCE"))
        if label == "SMALL_VARIATION" and any(value in ("OUT_ABOVE", "OUT_BELOW") for value in ranges.values()):
            keys.append((set_id, "SMALL_VARIATION_OUTSIDE"))
        for key in keys:
            if key not in picks or span_rank(span) < span_rank(picks[key]):
                picks[key] = span
    by_span = {}
    for (_, category), span in picks.items():
        by_span.setdefault(id(span), (span, []))[1].append(category)
    representatives = {}
    sample_keys = set()
    for span, categories in sorted(by_span.values(), key=lambda pick: span_rank(pick[0])):
        first, last = span[0], span[-1]
        start, stop = int(first["frame"]), int(last["frame"])
        side, feature = first["side"], first["feature"]
        posture = archive.cite("posture.csv", "DIRECT_FEATURE_SAMPLES",
                               [archive.posture[n, side, feature][0] for n in range(start, stop + 1)])
        frames = archive.cite("frames.csv", "SUPPORT_TIMELINE", [archive.frames[n][0] for n in range(start, stop + 1)])
        joints = archive.cite("features.jsonl", "GEOMETRY_WITH_JOINT_LINEAGE",
                              [archive.features[n, side][0] for n in range(start, stop + 1)])
        ranges = range_labels(archive, first)
        comparison = " ".join(f"{BASES[base]} 비교 결과는 ‘{RANGE_LABELS[label]}’입니다." for base, label in ranges.items())
        begin, end = float(first["time_s"]), float(last["time_s"])
        time = f"{begin:.2f}초" if start == stop else f"{begin:.2f}~{end:.2f}초"
        phrase = WINDOW_LABELS[first["stability"]]
        sentence = f"{time}에 지지 배치가 관측됐습니다. 같은 구간에서 {feature_subject(feature, side)}의 시간 특징은 ‘{phrase}’였습니다."
        item = output.add("SAME_RUN_OBSERVED_SPAN", "alignment" if ranges else "stability", sentence + (" " + comparison if comparison else ""),
                   (frames, joints, posture), set_id=int(first["set_id"]), features=(feature,), bases=ranges,
                   subject=feature_subject(feature, side), time_range=observed_range(begin, end, "LAST_DIRECT_SAMPLE"),
                   limits=("COINCIDENCE_ONLY", "EXISTING_WINDOW_LABELS_NOT_NEW_EVENTS"),
                   facts={"firstFrame": start, "lastFrame": stop, "modelSide": side,
                          "stabilityLabel": first["stability"], "referenceRangeLabels": ranges})
        representatives[item["id"]] = {
            "selectedFor": sorted(categories),
            "directSampleCount": len(span),
            "firstFrame": start,
            "lastFrame": stop,
            "firstSampleSeconds": begin,
            "lastSampleSeconds": end,
            "elapsedBetweenSamplesSeconds": end - begin,
            "observationStatus": DIRECT,
            "feature": feature,
            "dependencyGroup": item["featureDependencies"][0]["dependencyGroup"],
        }
        sample_keys.update(((start, side), (stop, side)))
    return representatives, sample_keys


def compose_bound(archive, baseline, response):
    output = archive.output
    output.kind = "SERVICE_RESPONSE_WITH_SAME_RUN_ARCHIVE"
    output.identity.update(baseline["sourceIdentity"])
    output.sources.update(baseline["sourceFiles"])
    output.evidence.update(baseline["evidence"])
    output.holds.extend(baseline["preservedHolds"])
    archive.comparison_channels = {
        (str(item["setId"]), c["side"], c["feature"], base)
        for item in response["plankDetails"]["sets"]
        for base, comparison in item["alignment"].items()
        for c in comparison["channels"] if c["status"] == "AVAILABLE"
    }
    archive.retain_holds()
    representatives, sample_keys = {}, set()
    if response["jobStatus"] == "NOT_COMPARABLE":
        output.explanations.extend(baseline["explanations"])
        output.confirmations.extend(baseline["nextAttemptChecks"])
    else:
        archive.describe_sets()
        archive.describe_recovery()
        representatives, sample_keys = describe_observed_spans(archive)
        # Show one existing partial-observation example per candidate, without counting issues.
        partial = {}
        for (frame, _), (_, row) in archive.features.items():
            candidate = archive.frames[frame][1]["set_id"]
            statuses = {row["features"][f]["status"] for f in FEATURES}
            if candidate and DIRECT in statuses and len(statuses) > 1:
                partial.setdefault(candidate, frame)
        for frame in sorted(set(partial.values())):
            archive.describe_focus(frame)
            sample_keys.update((frame, side) for side in "LR")
        output.explanations.extend(
            entry for entry in baseline["explanations"] if entry["type"] in (
                "SUPPLIED_REFERENCE_WITHHELD", "RECOVERY_SUMMARY", "PARTIAL_FEATURE_COVERAGE"))
    context = feature_context(archive, sample_keys, representatives)
    temporal = TemporalRelations(archive).build(context)
    report = output.result()
    report["featureContext"] = context
    report["temporalRelations"] = temporal
    report["unavailableInSource"] = [value for value in report["unavailableInSource"]
                                     if value != "EXACT_TEMPORAL_INTERVALS_AND_REFERENCE_RELATIONS"]
    report["unavailableInSource"].extend(("INDEPENDENT_HUMAN_TRUTH", "RESEARCH_EVENT_RELATION_GRAPH"))
    return report


def user_view(report, response):
    axes = ("continuity", "alignment", "stability", "recovery")
    selected = {axis: [] for axis in axes}
    for axis in axes:
        entries = [item for item in report["explanations"] if item["axis"] == axis]
        if axis == "stability":
            for item in report["explanations"]:
                if item["type"] == "SAME_RUN_OBSERVED_SPAN" and item not in entries:
                    entries.append(item)
        summary = [item["id"] for item in entries if item["type"] in (
            "SUPPORT_CANDIDATE", "CONTINUITY_WITHHELD", "OBSERVATION_INSUFFICIENT", "ANALYSIS_FAILED",
            "TEMPORAL_SAMPLE_SUMMARY", "PARTIAL_FEATURE_COVERAGE", "BASIS_SUMMARY", "RECOVERY_SUMMARY")]
        samples = [item["id"] for item in entries if item["type"] in (
            "SAME_RUN_OBSERVED_SPAN", "FEATURES_WITH_MIXED_OBSERVABILITY", "FOCUS_SUPPORT_WITHHELD",
            "RECOVERY_EXAMPLE", "SUPPLIED_REFERENCE_WITHHELD")]
        selected[axis] = {"summaryExplanationIds": summary, "detailExplanationIds": samples}
    status = (response.get("plankDetails") or {}).get("referenceComparison", {}).get("comparisonStatus")
    labels = {"NOT_REQUESTED": "비교할 전문가 영상이 제공되지 않았습니다.",
              "WITHHELD": "전문가 영상은 제공됐으나 이 결과에서 해당 기준 비교를 보류했습니다.",
              "AVAILABLE_ON_OBSERVED_CHANNELS": "관측이 가능한 일부 특징에 전문가 영상 기준을 적용했습니다."}
    context = None
    if status in labels:
        witness = {"level": "REFERENCE_COMPARISON", "source": "response",
                   "sourceSha256": report["sourceFiles"]["response"],
                   "locator": {"jsonPointer": "/plankDetails/referenceComparison/comparisonStatus"}}
        key = content_id("ev", witness)
        report["evidence"][key] = witness
        context = {"status": status, "presentation": {"ko": labels[status]}, "evidenceIds": [key]}
    return {"axes": selected, "referenceContext": context,
            "importantUncertaintyIds": [x["id"] for x in report["explanations"] if x["type"] in (
                "CONTINUITY_WITHHELD", "FOCUS_SUPPORT_WITHHELD", "PARTIAL_FEATURE_COVERAGE", "SUPPLIED_REFERENCE_WITHHELD", "OBSERVATION_INSUFFICIENT")
                or (x["axis"] == "recovery" and x["availability"] == "PARTIAL")],
            "nextAttemptChecks": report["nextAttemptChecks"]}


def explained_same_run(response, runs_root):
    baseline = explained_response(response)
    report = baseline
    linked_archive = None
    try:
        require(response["jobStatus"] != "FAILED", "NO_ANALYSIS_FOR_FAILED_RUN")
        archive = bound_archive(response, runs_root)
        report = compose_bound(archive, baseline, response)
    except Unbound as problem:
        link = {"status": "RESPONSE_ONLY", "reason": str(problem)}
    except FileNotFoundError:
        link = {"status": "RESPONSE_ONLY", "reason": "DETAIL_FILES_MISSING"}
    except (OSError, RuntimeError, ValueError, KeyError, IndexError, TypeError, OverflowError):
        link = {"status": "RESPONSE_ONLY", "reason": "DETAIL_FILES_INVALID_OR_UNREADABLE"}
    else:
        linked_archive = archive
        link = {"status": "BOUND_TO_SERVER_RUN", "reason": None,
                "verifiedAgainstResponse": sorted(REQUIRED_ARTIFACTS),
                "otherFiles": "TRUSTED_RUN_DIRECTORY_WITH_CROSS_CHECKED_PROVENANCE_NOT_RESPONSE_DIGESTED"}
    report["evidenceLink"] = link
    report["userView"] = user_view(report, response)
    if "featureContext" in report:
        report["userView"]["featureSpanPlacements"] = feature_placements(report["explanations"], report["userView"]["axes"])
    return with_performance_narrative(report, linked_archive)
