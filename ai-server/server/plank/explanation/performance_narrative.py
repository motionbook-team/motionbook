"""Build a read-only user narrative over one existing PLANK explanation."""

from collections import defaultdict

from .performance_explanation import BASES, BOUNDS, RANGE_LABELS, WINDOW_LABELS, canonical
from .performance_temporal import TemporalRelations


AXES = ("continuity", "alignment", "stability", "recovery")
OUTCOMES = {"ANALYSIS_FAILED", "OBSERVATION_INSUFFICIENT"}
SUMMARIES = {
    "SUPPORT_CANDIDATE", "CONTINUITY_WITHHELD", "BASIS_SUMMARY", "BASIS_NOT_ASSESSED",
    "TEMPORAL_SAMPLE_SUMMARY", "RECOVERY_SUMMARY", "SUPPLIED_REFERENCE_WITHHELD",
    "PARTIAL_FEATURE_COVERAGE", "FOCUS_SUPPORT_WITHHELD", *OUTCOMES,
}
CHECK_CATEGORIES = {
    "CHECK_TRANSITION_ON_VIDEO": "REVIEW_OBSERVED_PERFORMANCE",
    "CHECK_OBSERVABILITY": "IMPROVE_CAPTURE_OR_OBSERVATION",
    "CHECK_REENTRY_ON_VIDEO": "CONFIRM_UNRESOLVED_FINDING",
}


def study_scope(identity):
    return {key: identity[key] for key in ("archiveSha256", "analysisId") if key in identity}


class PerformanceNarrative:
    def __init__(self, report, archive=None):
        self.report = report
        self.explanations = {entry["id"]: entry for entry in report["explanations"]}
        self.supports = {e["setCandidateId"]: e for e in self.explanations.values()
                         if e["type"] == "SUPPORT_CANDIDATE"}
        self.cards = {}
        self.details = {}
        self.temporal = report.get("temporalRelations", {})
        self.scope = study_scope(report["sourceIdentity"])
        self.archive = archive
        if archive is not None and (
            study_scope(archive.output.identity) != self.scope or
            any(report["sourceFiles"].get(key) != value for key, value in archive.output.sources.items()) or
            (self.temporal and self.temporal["scope"] != self.scope)
        ):
            raise ValueError("Performance narrative requires the same explanation archive")
        self.timeline = TemporalRelations(archive) if archive is not None else None
        self.samples = {(s["frameIndex"], s["modelSide"]): s
                        for s in report.get("featureContext", {}).get("samples", ())}
        self.focus_holds = [e for e in self.explanations.values() if e["type"] == "FOCUS_SUPPORT_WITHHELD"]
        self.placements = {axis: [] for axis in AXES}
        self.span_primary = {
            item["explanationId"]: axis
            for axis, items in report.get("userView", {}).get("featureSpanPlacements", {}).items()
            for item in items if item["mode"] == "DISPLAY"
        }

    def add(self, entry, *, text=None, links=(), axes=(), **facts):
        identifier = entry["id"]
        primary = self.span_primary.get(identifier, entry["axis"])
        self.cards[identifier] = {"ko": text} if text is not None else {"presentationFromExplanationId": identifier}
        self.details[identifier] = {
            "explanationIds": list(dict.fromkeys((identifier, *links))),
            "setCandidateId": entry["setCandidateId"],
            "timeRangeFromExplanationId": identifier,
            **facts,
        }
        for axis in dict.fromkeys((primary, *axes)):
            self.placements[axis].append({"itemId": identifier, "mode": "DISPLAY" if axis == primary else "REFERENCE"})

    def span_frames(self, entry, representative):
        if representative:
            return range(representative["firstFrame"], representative["lastFrame"] + 1)
        times = entry["timeRange"]
        return [i for i, (_, frame) in self.archive.frames.items()
                if times["startSeconds"] <= float(frame["time_s"]) < times["endSeconds"]]

    def context(self, candidate, side, frames):
        first, last = self.timeline.frame(frames[0]), self.timeline.frame(frames[-1])
        return {"setCandidateId": candidate, "modelSide": side, "trackSegment": int(first["segment"]),
                "trackerId": int(first["tracker_id"]), "directSampleFrameRange": [frames[0], frames[-1]],
                "sampleSeconds": [float(first["time_s"]), float(last["time_s"])]}

    def span(self, entry, representative, event_refs, temporal_refs):
        frames = self.span_frames(entry, representative)
        candidate, side = entry["setCandidateId"], entry["facts"]["modelSide"]
        feature = entry["featureDependencies"][0]
        support = self.supports.get(candidate)
        if not frames or not support or self.timeline.connection_hold(frames[0], frames[-1],
                                                                      ((candidate, side, feature["feature"]),)):
            return
        labels = entry["facts"].get("referenceRangeLabels")
        if labels is None:
            labels = {}
            rows = [self.archive.posture[i, side, feature["feature"]][1] for i in frames]
            for base in BASES:
                label = rows[0][base]
                if label in RANGE_LABELS and all(row[base] == label and self.archive.allows_comparison(row, base)
                                                  for row in rows):
                    labels[base] = label
        scope = self.context(candidate, side, frames)
        start, end = scope["sampleSeconds"]
        when = f"{start:.2f}초" if start == end else f"{start:.2f}~{end:.2f}초"
        label = entry["facts"].get("stabilityLabel") or entry["facts"]["timeLabel"]
        if label == "SMALL_VARIATION":
            motion = "의 변동이 작았습니다."
        else:
            motion = f"의 시간 변화는 ‘{WINDOW_LABELS[label]}’로 기록됐습니다."
        text = f"{when}에 지지 배치가 관측된 표본에서 모델 {side} 쪽 {feature['label']}{motion}"
        if labels:
            comparison = ", ".join(f"{BASES[base]} {RANGE_LABELS[value]}" for base, value in labels.items())
            text += f" 같은 표본을 비교하면 {comparison}에 해당했습니다."
        axes = ["continuity", "stability"]
        if labels:
            axes.append("alignment")
        relevant_events = [key for key, event in event_refs.items()
                           if (event["setCandidateId"], event["modelSide"], event["feature"]) ==
                           (candidate, side, feature["feature"])]
        self.add(entry, text=text, links=(support["id"],), axes=axes,
                 observationContext=scope, dependencyGroup=feature["dependencyGroup"],
                 referenceBases=list(labels), temporalRelationIds=temporal_refs,
                 referenceCandidateEvidenceIds=relevant_events,
                 selectionFromExplanationId=entry["id"] if representative else None)

    def recovery(self, entry, evidence_id, event):
        reentry = event["reentry"]
        first = event["firstRecordedOut"]
        side, candidate = event["modelSide"], event["setCandidateId"]
        support = self.supports.get(candidate)
        feature = entry["featureDependencies"][0]
        basis = event["referenceBasis"]
        if not (event["anchorsVerified"] and support and reentry and
                event["recordedOutToReentry"]["directSequenceAvailable"] and
                candidate == entry["setCandidateId"] and event["feature"] == feature["feature"] and
                basis in entry["referenceBases"]):
            self.add(entry, referenceCandidateEvidenceIds=[evidence_id])
            return
        last = event["confirmation"] or reentry
        channel = candidate, side, event["feature"]
        if self.timeline.connection_hold(first["frameIndex"], last["frameIndex"], (channel,), basis=basis):
            self.add(entry, referenceCandidateEvidenceIds=[evidence_id])
            return
        scope = self.context(candidate, side, [first["frameIndex"], last["frameIndex"]])
        text = (f"지지 배치가 관측된 표본에서 모델 {side} 쪽 {feature['label']}의 "
                f"{BASES[basis]} 이탈 후보가 {first['seconds']:.2f}초에 기록됐습니다. "
                f"{reentry['seconds']:.2f}초에는 같은 기준 범위 안으로 다시 들어왔습니다.")
        if event["confirmation"]:
            text += f" {last['seconds']:.2f}초에 기준 범위 유지 조건을 충족했습니다."
        else:
            text += " 재진입 이후 기준 범위 유지는 확인하지 못했습니다."
        if event["leftCensoredOrUnknown"]:
            text += " 이탈 이전의 경계는 확인되지 않았습니다."
        if event["rightCensored"]:
            text += " 이후 확인에 필요한 구간 전체를 평가하지 못했습니다."
        axes = ["continuity", "alignment"]
        if first["storedTemporalLabel"] in WINDOW_LABELS:
            text += f" 첫 이탈 표본의 시간 분류는 ‘{WINDOW_LABELS[first['storedTemporalLabel']]}’였습니다."
            axes.append("stability")
        self.add(entry, text=text, links=(support["id"],), axes=axes,
                 observationContext=scope, dependencyGroup=feature["dependencyGroup"], referenceBases=[basis],
                 referenceCandidateEvidenceIds=[evidence_id])

    def partial_observation(self, entry):
        facts = entry["facts"]
        key = facts["frame"], facts["modelSide"]
        sample = self.samples.get(key)
        if sample is None or sample["setCandidateId"] != entry["setCandidateId"]:
            self.add(entry)
            return
        direct_temporal = [feature for feature, reading in sample["features"].items()
                           if reading["observationStatus"] == "OBSERVED_DEPENDENCIES" and reading["temporal"]["available"]]
        links = [hold["id"] for hold in self.focus_holds
                 if hold["setCandidateId"] == sample["setCandidateId"]
                 and set(hold["evidenceIds"]).intersection(sample["evidenceIds"])]
        axes = ["continuity"] if links else []
        if direct_temporal:
            axes.append("stability")
        self.add(entry, links=links, axes=axes, featureSample={"frameIndex": key[0], "modelSide": key[1]},
                 directlyObservedTemporalFeatures=direct_temporal)

    def support_presentation(self, entry):
        if entry["facts"].get("startStatus") != "AFTER_RELEASE_CANDIDATE":
            return None
        if any(candidate < entry["setCandidateId"] and support["facts"].get("endStatus") == "RELEASE_CANDIDATE"
               for candidate, support in self.supports.items()):
            return None
        # The stored claim text participates in its ID. Clarify only the rendered copy.
        return entry["presentation"]["ko"].replace(
            BOUNDS["AFTER_RELEASE_CANDIDATE"],
            "앞선 프레임에서 해제 신호로 분류된 배치가 관측됐습니다. 이전 지지 구간의 해제 확인 기록은 없습니다.",
            1,
        )

    def feedback(self):
        displayed = {category: [] for category in CHECK_CATEGORIES.values()}
        grouped = {}
        for index, check in enumerate(self.report["nextAttemptChecks"]):
            category = CHECK_CATEGORIES.get(check["kind"])
            if category is None or check["explanationId"] not in self.explanations:
                continue
            signature = (check["kind"], canonical(check["timeRange"]), check["presentation"]["ko"])
            sources = grouped.setdefault(signature, [])
            if not sources:
                displayed[category].append(index)
            sources.append(index)
        return displayed, {str(sources[0]): sources for sources in grouped.values()}

    def build(self):
        status = self.report["sourceIdentity"].get("jobStatus")
        outcome_ids = [e["id"] for e in self.explanations.values() if e["type"] in OUTCOMES]
        overview_key = "OBSERVATION_WITHHELD" if outcome_ids or status in {"FAILED", "NOT_COMPARABLE"} else (
            "LINKED_OBSERVATION" if self.archive is not None else "RESPONSE_SUMMARY")
        has_support = bool(self.supports) and not outcome_ids and status not in {"FAILED", "NOT_COMPARABLE"}
        displayed = self.temporal.get("summary", {}).get("displaySpanExplanationIds", [])
        detail = self.temporal.get("detail", {})
        events = detail.get("existingReferenceCandidatesByEvidenceId", {})
        by_recovery = {item["explanationId"]: (identifier, item) for identifier, item in events.items()
                       if item["explanationId"] is not None}
        relations = defaultdict(list)
        out_refs = defaultdict(dict)
        for relation in detail.get("relations", ()):
            left, right = relation["fromId"], relation["toId"]
            if left in displayed and (right in displayed or right in events):
                relations[left].append(relation["id"])
                if right in displayed:
                    relations[right].append(relation["id"])
                if relation["kind"] == "DIRECT_OUT_SAMPLES_COINCIDE":
                    out_refs[left][right] = events[right]
        representatives = self.report.get("featureContext", {}).get("representativeSelection", {}).get("byExplanationId", {})
        changes = []
        uncertainty = []
        for identifier, entry in self.explanations.items():
            kind = entry["type"]
            if not has_support and kind not in OUTCOMES:
                continue
            if entry["availability"] != "SUPPORTED":
                uncertainty.append(identifier)
            if kind in SUMMARIES:
                if kind == "CONTINUITY_WITHHELD":
                    links = [self.supports[candidate]["id"]
                             for candidate in (entry["facts"]["possibleSameSetAs"], entry["setCandidateId"])
                             if candidate in self.supports]
                    self.add(entry, links=links)
                else:
                    text = self.support_presentation(entry) if kind == "SUPPORT_CANDIDATE" else None
                    self.add(entry, text=text, referenceBases=entry["referenceBases"])
            elif self.archive is not None and identifier in displayed:
                self.span(entry, representatives.get(identifier), out_refs[identifier], relations[identifier])
            elif self.archive is not None and identifier in by_recovery:
                self.recovery(entry, *by_recovery[identifier])
            elif self.archive is not None and kind == "FEATURES_WITH_MIXED_OBSERVABILITY":
                self.partial_observation(entry)
            elif self.archive is not None and kind in {"BASIS_DISAGREEMENT", "TEMPORAL_REPRESENTATION_DISAGREEMENT"}:
                self.add(entry, referenceBases=entry["referenceBases"])
            if identifier in self.cards and kind not in SUMMARIES:
                changes.append(identifier)
        if has_support:
            overview_ids = [e["id"] for e in self.supports.values()]
            overview_ids.extend(e["id"] for e in self.explanations.values() if e["type"] == "CONTINUITY_WITHHELD")
            overview = ("영상에서 지지 배치가 보인 구간을 중심으로, 확인할 수 있었던 자세와 변화를 연결했습니다."
                        if self.archive else "응답에 포함된 구간별 관측과 기준 비교를 확인할 수 있습니다.")
            overview += " 지지 구간 후보의 수만으로 실제 운동 세트 수를 확정할 수 없습니다."
            if representatives:
                overview += " 자세 변화는 관측된 구간 중 일부를 골라 보여 드립니다."
        else:
            overview_ids = outcome_ids
            overview = None
        changes.sort(key=lambda key: self.explanations[key]["timeRange"]["startSeconds"])
        feedback_display, feedback_sources = self.feedback()
        return {
            "schema": "motionbook.plank.performance-narrative.v1",
            "summary": {
                "mode": overview_key, "overview": {"ko": overview, "explanationIds": overview_ids},
                "axisPlacements": self.placements, "presentationByItemId": self.cards, "detailItemIdsInTimeOrder": changes,
                "uncertaintyExplanationIds": uncertainty, "preservedHoldsPointer": "/preservedHolds",
                "feedbackCheckIndexesByCategory": feedback_display,
            },
            "detail": {
                "scope": self.scope, "itemsById": self.details,
                "feedbackSourceIndexesByDisplayIndex": feedback_sources,
                "selection": {
                    "method": "EXISTING_REPRESENTATIVE_SAMPLES_OR_RECORDED_ANCHORS",
                    "representativeSelectionPointer": "/featureContext/representativeSelection" if representatives else None,
                },
                "interpretationLimits": ["SELECTED_SAMPLES_ONLY", "SUPPORT_CANDIDATES_ARE_VIDEO_OBSERVATIONS",
                                         "SHARED_INPUTS_ARE_NOT_INDEPENDENT_EVENTS",
                                         "DISPLAY_ORDER_DOES_NOT_ESTABLISH_PHYSICAL_ORDER_OR_CAUSE"],
            },
        }


def with_performance_narrative(report, archive=None):
    return {**report, "performanceNarrative": PerformanceNarrative(report, archive).build()}
