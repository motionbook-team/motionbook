"""Link existing feature observations to explanations without evaluating the exercise."""

from itertools import combinations

from .performance_explanation import BASES, FEATURES, RANGE_LABELS, WINDOW_LABELS, feature_dependency


def sample_context(archive, frame_index, side):
    frame_row, frame = archive.frames[frame_index]
    feature_row, feature = archive.features[frame_index, side]
    channels = {}
    for name in FEATURES:
        posture_row, posture = archive.posture[frame_index, side, name]
        measurement = feature["features"][name]
        benchmarks = {}
        for basis in BASES:
            label = posture[basis]
            allowed = label in RANGE_LABELS and archive.allows_comparison(posture, basis)
            benchmarks[basis] = {
                "storedLabel": label,
                "available": allowed,
                "excludedByServiceChannel": label in RANGE_LABELS and not allowed,
            }
        channels[name] = {
            "value": measurement["value"],
            "computed": measurement["value"] is not None,
            "observationStatus": measurement["status"],
            "jointSources": measurement["dependency_source"],
            "holdReasons": measurement["hold_reasons"],
            "linearAnchors": measurement["linear_anchors"],
            "motionGuardBlocked": measurement["motion_guard_blocked"],
            "benchmarks": benchmarks,
            "temporal": {"storedLabel": posture["stability"], "available": posture["stability"] in WINDOW_LABELS},
            "postureEvidenceId": archive.cite("posture.csv", "FEATURE_ASSESSMENT_SAMPLE", [posture_row]),
        }
    return {
        "frameIndex": frame_index,
        "timestampSeconds": float(frame["time_s"]),
        "modelSide": side,
        "setCandidateId": int(frame["set_id"]) if frame["set_id"] else None,
        "trackSegment": int(frame["segment"]),
        "trackerId": int(frame["tracker_id"]) if frame["tracker_id"] else None,
        "lateralityState": frame["laterality"],
        "support": {"state": frame["state"], "signal": frame["signal"], "reason": frame["reason"]},
        "evidenceIds": [
            archive.cite("frames.csv", "SUPPORT_TIMELINE", [frame_row]),
            archive.cite("features.jsonl", "GEOMETRY_WITH_JOINT_LINEAGE", [feature_row]),
            archive.cite("tracking.jsonl", "TRACKED_POSE_SAMPLE", [frame_index + 1]),
            archive.cite("raw-pose.jsonl", "RAW_POSE_SAMPLE", [frame_index + 1]),
        ],
        "features": channels,
    }


def shared_intervals(spans):
    """Relate reported spans through shared source frames and joints only."""
    relations = []
    for left, right in combinations(spans, 2):
        a, b = left["facts"], right["facts"]
        start = max(a["firstFrame"], b["firstFrame"])
        stop = min(a["lastFrame"], b["lastFrame"])
        if left["setCandidateId"] != right["setCandidateId"] or a["modelSide"] != b["modelSide"] or start > stop:
            continue
        left_feature, right_feature = left["featureDependencies"][0], right["featureDependencies"][0]
        shared = set(left_feature["joints"]) & set(right_feature["joints"])
        if not shared:
            continue
        relations.append({
            "explanationIds": [left["id"], right["id"]],
            "relation": "SHARED_JOINTS_IN_OVERLAPPING_SAMPLES",
            "sharedFrameRange": [start, stop],
            "sharedJoints": sorted(shared),
            "sameDependencyGroup": left_feature["dependencyGroup"] == right_feature["dependencyGroup"],
            "additionalJointsByExplanationId": {
                item["id"]: sorted(set(feature["joints"]) - shared)
                for item, feature in ((left, left_feature), (right, right_feature))
            },
        })
    return relations


def feature_context(archive, sample_keys, representatives=None):
    spans = [item for item in archive.output.explanations if item["type"] == "SAME_RUN_OBSERVED_SPAN"]
    groups = {}
    for item in spans:
        dependency = item["featureDependencies"][0]
        key = item["setCandidateId"], item["facts"]["modelSide"], dependency["dependencyGroup"]
        groups.setdefault(key, []).append(item["id"])
    return {
        "schema": "motionbook.plank.feature-context.v1",
        "catalog": [feature_dependency(name) for name in FEATURES],
        "samples": [sample_context(archive, frame, side) for frame, side in sorted(sample_keys)],
        "representativeSelection": {
            "purpose": "DISPLAY_COVERAGE",
            "order": ["DESCENDING_DIRECT_SAMPLE_COUNT", "EARLIEST_FRAME", "MODEL_SIDE", "EXISTING_FEATURE_ORDER"],
            "featureOrder": list(FEATURES),
            "byExplanationId": representatives or {},
        },
        "dependencyGroups": [
            {"setCandidateId": set_id, "modelSide": side, "dependencyGroup": group, "explanationIds": ids}
            for (set_id, side, group), ids in groups.items()
        ],
        "sharedSampleRelations": shared_intervals(spans),
        "interpretationScope": "SHARED_OBSERVATION_INPUTS",
    }


def feature_placements(explanations, axes):
    """Place each span's prose once and expose reusable IDs in the other axis."""
    primary_axes = {item["id"]: item["axis"] for item in explanations if item["type"] == "SAME_RUN_OBSERVED_SPAN"}
    return {
        axis: [
            {"explanationId": identifier, "mode": "DISPLAY" if axis == primary_axes[identifier] else "REFERENCE"}
            for identifier in dict.fromkeys(items["detailExplanationIds"]) if identifier in primary_axes
        ]
        for axis, items in axes.items()
    }
