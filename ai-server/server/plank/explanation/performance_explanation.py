"""Compose a versioned explanation from one saved PLANK execution. No inference."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path


BASES = {"fixed": "고정 기하 기준", "initial": "개인 초기 기준", "expert": "제공된 전문가 영상 기준"}
FEATURES = {
    "q": ("골반의 횡방향 상대 위치", "shoulder-hip-ankle"),
    "u": ("골반의 종방향 상대 위치", "shoulder-hip-ankle"),
    "alignment_deg": ("전신 정렬 영상각", "shoulder-hip-ankle"),
    "thetaHip": ("고관절 영상각", "shoulder-hip-knee"),
    "elbow_deg": ("팔꿈치 영상각", "shoulder-elbow-wrist"),
}
RANGE_LABELS = {"IN_RANGE": "범위 안", "OUT_ABOVE": "범위 위", "OUT_BELOW": "범위 아래"}
WINDOW_LABELS = {
    "SMALL_VARIATION": "작은 변동", "SUDDEN_CHANGE_CANDIDATE": "급격한 변화 후보",
    "VARIABLE_CANDIDATE": "변동 후보", "DRIFT_CANDIDATE": "점진적 변화 후보",
}
BOUNDS = {
    "ONSET_UNCERTAIN": "영상에서 실제 시작 시점은 확인하기 어려웠습니다.",
    "AFTER_RELEASE_CANDIDATE": "앞서 해제 후보가 관측됐습니다.",
    "LEFT_CENSORED_CLIP": "영상 시작 경계에 가까워 앞선 수행은 확인하기 어렵습니다.",
    "CONTINUITY_UNCERTAIN": "이후 관측이 불확실해 지지가 계속됐는지 판단을 보류했습니다.",
    "RIGHT_CENSORED_CLIP": "영상 끝까지 해제 확인을 완료하지 못했습니다.",
}
STATUS_LABELS = {"COMPLETED", "NOT_COMPARABLE", "FAILED"}


def canonical(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":"))


def digest(raw):
    return sha256(raw).hexdigest()


def content_id(prefix, value):
    return f"{prefix}-{digest(canonical(value).encode())}"


def observed_range(start, end=None, bound="NOT_EXPORTED"):
    return {"startSeconds": start, "endSeconds": end, "endBound": bound}


def feature_subject(feature, side):
    return f"모델 {side} 측 {FEATURES[feature][0]}"


def feature_dependency(feature):
    label, group = FEATURES[feature]
    return {"feature": feature, "label": label, "dependencyGroup": group,
            "joints": group.split("-"), "derivedFrom": ["q", "u"] if feature == "alignment_deg" else []}


class Explanation:
    """A sidecar with stable IDs and explicit input locations for each claim."""

    def __init__(self, kind, identity):
        self.kind = kind
        self.identity = identity
        self.evidence = {}
        self.sources = {}
        self.explanations = []
        self.confirmations = []
        self.holds = []

    def source(self, name, sha):
        if name in self.sources and self.sources[name] != sha:
            raise ValueError("Evidence source changed")
        self.sources[name] = sha

    def cite(self, level, source, locator, *, upstream=None):
        evidence = {"level": level, "source": source, "sourceSha256": self.sources[source], "locator": locator}
        if upstream is not None:
            evidence["upstreamReference"] = upstream
        key = content_id("ev", evidence)
        self.evidence.setdefault(key, evidence)
        return key

    def add(self, code, axis, text, refs, *, availability="SUPPORTED", set_id=None,
            time_range=None, features=(), bases=(), limits=(), facts=None, subject=None):
        if not refs or any(ref not in self.evidence for ref in refs):
            raise ValueError("An explanation must cite input evidence")
        if any(base not in BASES for base in bases):
            raise ValueError("Unknown comparison basis")
        item = {
            "type": code, "axis": axis, "subject": subject or axis, "setCandidateId": set_id,
            "timeRange": time_range or observed_range(None), "availability": availability,
            "featureDependencies": [feature_dependency(feature) for feature in dict.fromkeys(features)],
            "referenceBases": list(bases), "facts": facts or {},
            "evidenceIds": list(dict.fromkeys(refs)), "limitations": list(dict.fromkeys(limits)),
            "presentation": {"ko": text},
        }
        item["id"] = content_id("ex", item)
        self.explanations.append(item)
        return item

    def check_next(self, item, kind, text):
        entry = {"kind": kind, "explanationId": item["id"], "timeRange": item["timeRange"],
                 "evidenceIds": item["evidenceIds"], "presentation": {"ko": text}}
        self.confirmations.append(entry)

    def result(self):
        missing = []
        if self.kind == "SERVICE_RESPONSE_ONLY":
            missing.extend(("FRAME_JOINT_AND_FEATURE_LINEAGE", "EXPORTED_EVENT_BOUNDARIES", "EXACT_TEMPORAL_INTERVALS"))
        elif "reference-graph" not in self.sources:
            missing.append("EXACT_TEMPORAL_INTERVALS_AND_REFERENCE_RELATIONS")
        if "time-study" not in self.sources:
            missing.append("RESEARCH_TEMPORAL_REPRESENTATION_COMPARISON")
        return deepcopy({
            "schema": "motionbook.plank.performance-explanation.v1",
            "sourceMode": self.kind, "sourceIdentity": self.identity, "sourceFiles": self.sources,
            "unavailableInSource": missing,
            "evidence": self.evidence, "explanations": self.explanations,
            "nextAttemptChecks": self.confirmations, "preservedHolds": self.holds,
        })


def describe_support(output, features, witness, previous_witness=None, unknown_refs=(), *, continuity_trace=None):
    start = features["observedStartSeconds"]
    confirmed = features["confirmedAtSeconds"]
    duration = features["observedSupportSeconds"]
    end_candidate = features.get("endCandidateSeconds")
    end = end_candidate if end_candidate is not None else features.get("spanEndSeconds")
    title = f'{features["setId"]}번 지지 구간 후보'
    text = f"{title}는 {start:.2f}초에 나타났고 {confirmed:.2f}초에 시작 조건을 충족했습니다."
    text += f" 지지 배치가 관측된 구간의 합계는 {duration:.2f}초입니다."
    if end_candidate is not None:
        text += f" {end_candidate:.2f}초에 해제 후보가 기록됐습니다."
        if features.get("releaseConfirmedAtSeconds") is not None:
            text += f' {features["releaseConfirmedAtSeconds"]:.2f}초에 해제 조건을 충족했습니다.'
    for code in (features.get("startStatus"), features.get("endStatus")):
        if code in BOUNDS:
            text += " " + BOUNDS[code]
    limits = [code for code in (features.get("startStatus"), features.get("endStatus")) if code in BOUNDS]
    if end_candidate is not None and features.get("releaseConfirmedAtSeconds") is None:
        limits.append("RELEASE_CONFIRMATION_TIME_NOT_EXPORTED")
    uncertain = features.get("uncertainSeconds", 0)
    if uncertain > 0:
        text += f" 이 구간 후보 안에는 지지 여부를 판단하기 어려운 {uncertain:.2f}초도 있었습니다."
    bound = "RELEASE_CANDIDATE" if end_candidate is not None else "LAST_ARCHIVED_SAMPLE" if end is not None else "NOT_EXPORTED"
    interval = observed_range(start, end, bound)
    item = output.add("SUPPORT_CANDIDATE", "continuity", text, (witness, *unknown_refs),
                      availability="PARTIAL" if limits or uncertain else "SUPPORTED",
                      set_id=features["setId"], time_range=interval, subject=title,
                      limits=["VISUAL_SUPPORT_PROXY", "ACTUAL_TOTAL_DURATION_UNKNOWN", *limits], facts=features)
    if features.get("possibleSameSetAs") is not None:
        trace = continuity_trace or {}
        linked = output.add("CONTINUITY_WITHHELD", "continuity",
                            f'{features["possibleSameSetAs"]}번과 {features["setId"]}번 후보 사이의 실제 휴식과 재개는 확인하지 못했습니다.',
                            (previous_witness, witness, *trace.get("evidenceIds", ())), availability="WITHHELD", set_id=features["setId"],
                            time_range=trace.get("timeRange", observed_range(start, bound="NEXT_CANDIDATE_START")),
                            limits=("POSSIBLE_SAME_SET", "REST_OR_RESTART_UNCONFIRMED"),
                            facts={"possibleSameSetAs": features["possibleSameSetAs"], **trace.get("facts", {})})
        output.check_next(linked, "CHECK_TRANSITION_ON_VIDEO",
                          "두 후보 사이에서 지지를 실제로 풀고 쉬었는지 영상을 다시 확인해 보세요. 화면으로 알기 어려우면 판단을 보류해도 됩니다.")
    return item


def explained_response(response):
    """Accept only the internal schema; no artifact is treated as loaded from metadata."""
    if (response.get("exerciseId"), response.get("analysisMode"), response.get("resultKind"),
        response.get("resultSchemaVersion"), response.get("score")) != ("PLANK", "PRECISION", "OBSERVATION", 1, None) or "score" not in response:
        raise ValueError("Expected a schema 1 PLANK observation result with an explicit null score")
    status = response["jobStatus"]
    if status not in STATUS_LABELS:
        raise ValueError("Unknown job status")
    output = Explanation("SERVICE_RESPONSE_ONLY", {
        "analysisId": response["analysisId"], "jobStatus": status, "resultKind": "OBSERVATION",
        "score": None, "algorithmVersion": response["algorithmVersion"],
    })
    output.source("response", digest(canonical(response).encode()))
    details = response.get("plankDetails")
    if status == "FAILED":
        why = output.cite("RUN_OUTCOME", "response", {"jsonPointer": "/jobStatus"})
        output.add("ANALYSIS_FAILED", "continuity", "분석 결과를 얻지 못해 수행을 설명할 수 없습니다.", (why,),
                   availability="WITHHELD", limits=("ANALYSIS_FAILED",))
        return output.result()
    sets = details["sets"]
    if bool(sets) != (status == "COMPLETED"):
        raise ValueError("Set candidates disagree with the run status")
    artifacts = {item["key"] for item in response["artifacts"]}

    def cite(path, level, reference=None):
        retained = reference if isinstance(reference, dict) and reference.get("artifactKey") in artifacts else None
        return output.cite(level, "response", {"jsonPointer": path}, upstream=retained)

    for i, item in enumerate(details["mandatoryHolds"]):
        ev = cite(f"/plankDetails/mandatoryHolds/{i}", "HELD_IN_SOURCE", item.get("evidence"))
        output.holds.append({"evidenceId": ev, "original": item})
    if not sets:
        ev = cite("/plankDetails/observationStatus", "RUN_OUTCOME")
        item = output.add("OBSERVATION_INSUFFICIENT", "continuity",
                          "영상에서 플랭크 지지 구간 후보를 확인할 만큼 관측이 충분하지 않았습니다.",
                          (ev,), availability="WITHHELD", limits=(details["observationStatus"],))
        output.check_next(item, "CHECK_OBSERVABILITY", "영상에서 전완, 몸통, 다리가 함께 보이는지 확인해 보세요.")
        return output.result()
    by_id = {}
    for index, item in enumerate(sets):
        prefix = f"/plankDetails/sets/{index}"
        set_id = item["setId"]
        continuity = item["continuity"]
        hold_refs = []
        for i, hold in enumerate(item["holds"]):
            ev = cite(f"{prefix}/holds/{i}", "HELD_IN_SOURCE", hold.get("evidence"))
            output.holds.append({"evidenceId": ev, "original": hold, "setCandidateId": set_id})
            if hold["axis"] == "continuity":
                hold_refs.append(ev)
        ev = cite(f"{prefix}/continuity", "SET_CANDIDATE", continuity["evidence"])
        observation_ev = cite(f"{prefix}/observation", "OBSERVATION_COVERAGE")
        support = dict(continuity, setId=set_id, uncertainSeconds=item["observation"]["uncertainSeconds"])
        support.pop("evidence")
        describe_support(output, support, ev, by_id.get(continuity["possibleSameSetAs"]), (observation_ev, *hold_refs))
        by_id[set_id] = ev
        add_response_axes(output, item, set_id, prefix, cite, observation_ev)
    comparison = details["referenceComparison"]
    if comparison["comparisonStatus"] == "WITHHELD":
        refs = [cite("/plankDetails/referenceComparison", "REFERENCE_COMPARISON")]
        refs.extend(cite(f"/plankDetails/sets/{i}/alignment", "REFERENCE_COMPARISON") for i in range(len(sets)))
        checked = any(s["alignment"][base]["availableChannelCount"] > 0 for s in sets for base in ("fixed", "initial"))
        text = "제공된 전문가 영상과의 비교는 보류했습니다."
        if checked:
            text += " 사용자 영상에서 비교할 수 있었던 고정 기하 또는 개인 초기 기준 결과는 남았습니다."
        output.add("SUPPLIED_REFERENCE_WITHHELD", "alignment", text, refs, availability="PARTIAL" if checked else "WITHHELD",
                   bases=("expert",), limits=(comparison.get("reason") or "REFERENCE_COMPARISON_WITHHELD",),
                   facts={"selfComparisonAvailable": checked})
    return output.result()


def add_response_axes(output, item, set_id, prefix, cite, observation_ev):
    interval = observed_range(item["continuity"]["observedStartSeconds"], bound="SET_SUMMARY_WITHOUT_END")
    for base, basis_label in BASES.items():
        basis = item["alignment"][base]
        active = [c for c in basis["channels"] if c["status"] == "AVAILABLE"]
        if active:
            features = list(dict.fromkeys(c["feature"] for c in active))
            range_parts = [label for key, label in RANGE_LABELS.items()
                           if any(c["observedCounts"].get(key, 0) for c in active)]
            direction = "·".join(range_parts)
            output.add("BASIS_SUMMARY", "alignment",
                       f"{basis_label}으로 비교 가능한 특징에서 {direction} 관측이 있었습니다.",
                       (cite(f"{prefix}/alignment/{base}", "REFERENCE_COMPARISON"),), set_id=set_id,
                       time_range=interval, features=features, bases=(base,),
                       availability="PARTIAL" if len(active) < len(basis["channels"]) else "SUPPORTED",
                       limits=("SUMMARY_HAS_NO_FRAME_ALIGNMENT", "RANGE_IS_NOT_POSTURE_QUALITY"),
                       facts={"channels": [{"side": c["side"], "feature": c["feature"],
                                            "observedSampleCounts": c["observedCounts"]} for c in active]})
        else:
            output.add("BASIS_NOT_ASSESSED", "alignment", f"{basis_label}으로 비교할 수 있는 특징을 확인하지 못했습니다.",
                       (cite(f"{prefix}/alignment/{base}", "REFERENCE_COMPARISON"),), availability="WITHHELD",
                       set_id=set_id, time_range=interval, bases=(base,),
                       limits=tuple(c["reason"] for c in basis["channels"] if c.get("reason")) or ("NO_COMPARABLE_CHANNEL",))
        recovery = item["recovery"][base]
        counts = recovery["counts"]
        if not counts["candidateEvents"]:
            continue
        parts = []
        if counts["confirmedByResearchRule"]:
            parts.append("범위에 다시 들어온 뒤 유지 조건을 충족한 기록이 있습니다.")
        if counts["reentryUnconfirmed"]:
            parts.append("범위에 다시 들어왔지만 이후 유지를 확인하지 못한 기록이 있습니다.")
        if counts["noReentryObserved"]:
            parts.append("범위 재진입을 관측하지 못한 기록이 있습니다.")
        output.add("RECOVERY_SUMMARY", "recovery", f"{basis_label}에 대한 이탈 후보 중 " + " ".join(parts),
                   (cite(f"{prefix}/recovery/{base}", "EVENT_AGGREGATE", recovery.get("representativeEvidence")),),
                   availability="PARTIAL" if counts["boundaryUncertain"] or counts["reentryUnconfirmed"] or counts["noReentryObserved"] else "SUPPORTED",
                   set_id=set_id, time_range=interval, bases=(base,),
                   limits=("EXACT_EVENT_TIME_NOT_EXPORTED", "REENTRY_NOT_PHYSIOLOGICAL_RECOVERY"),
                   facts={"criterionCandidateCounts": counts})
    windows = item["stability"]["featureSampleCounts"]
    labels = [label for name, label in WINDOW_LABELS.items() if windows.get(name)]
    gaps = windows.get("INSUFFICIENT_WINDOW", 0)
    ev = cite(f"{prefix}/stability", "TEMPORAL_AGGREGATE", item["stability"]["evidence"])
    if labels or gaps:
        text = ("시간 특징에서 " + ", ".join(labels) + " 표본이 관측됐습니다.") if labels else ""
        if gaps:
            text += " 시간창이 부족해 변화를 분류하지 못한 표본도 있습니다." if text else "시간창이 부족해 변화를 분류하기 어려웠습니다."
        output.add("TEMPORAL_SAMPLE_SUMMARY", "stability", text, (ev,),
                   availability="PARTIAL" if labels and gaps else "SUPPORTED" if labels else "WITHHELD",
                   set_id=set_id, time_range=interval, limits=("SAMPLES_NOT_MOVEMENT_EVENTS", "TIMING_NOT_EXPORTED"),
                   facts={"windowSampleCounts": windows})
    quality = item["observation"]["featureSampleCounts"]
    if quality.get("OBSERVED_DEPENDENCIES") and sum(quality.values()) > quality["OBSERVED_DEPENDENCIES"]:
        output.add("PARTIAL_FEATURE_COVERAGE", "alignment", "직접 관측으로 계산한 특징이 있었고, 일부 특징은 추정되거나 계산을 보류했습니다.",
                   (observation_ev,), availability="PARTIAL", set_id=set_id, time_range=interval,
                   limits=("FRAME_CONCURRENCE_NOT_EXPORTED",),
                   facts={"featureSampleCounts": quality, "featureHoldReasonSampleCounts": item["observation"]["featureHoldReasonSampleCounts"]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--response", type=Path)
    inputs.add_argument("--archive", type=Path)
    parser.add_argument("--runs-root", type=Path, help="Server-owned runs directory for same-run response evidence")
    parser.add_argument("--event-graph", type=Path)
    parser.add_argument("--reference-graph", type=Path)
    parser.add_argument("--time-study", type=Path)
    parser.add_argument("--study-case")
    parser.add_argument("--focus-frame", type=int, action="append", default=[])
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.response and (args.event_graph or args.reference_graph or args.time_study or args.study_case or args.focus_frame):
        parser.error("Archive options cannot be applied to a service response")
    if args.runs_root and not args.response:
        parser.error("--runs-root requires --response")
    if bool(args.time_study) != bool(args.study_case):
        parser.error("Set --time-study and --study-case together")
    if args.response:
        response = json.loads(args.response.read_text(encoding="utf-8-sig"))
        if args.runs_root:
            from performance_same_run import explained_same_run
            result = explained_same_run(response, args.runs_root)
        else:
            from performance_narrative import with_performance_narrative
            result = with_performance_narrative(explained_response(response))
    else:
        from performance_archive import explained_archive
        result = explained_archive(args.archive, args.focus_frame, args.event_graph, args.reference_graph,
                                   args.time_study, args.study_case)
    with args.output.open("x", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
