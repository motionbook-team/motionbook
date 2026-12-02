"""Relate existing PLANK samples and reference candidates within one archive."""

from itertools import combinations

from .performance_explanation import FEATURES, RANGE_LABELS, content_id


DIRECT = "OBSERVED_DEPENDENCIES"
SUPPORT = {"START_CANDIDATE", "ACTIVE"}
OUT = {"OUT_ABOVE", "OUT_BELOW"}


def frame_ranges(frames):
    """Losslessly encode a sparse collection of observed frames as inclusive runs."""
    runs = []
    for frame in sorted(set(frames)):
        if runs and frame == runs[-1][1] + 1:
            runs[-1][1] = frame
        else:
            runs.append([frame, frame])
    return runs


class TemporalRelations:
    def __init__(self, archive):
        self.archive = archive
        self.period = archive.summary["input"]["period_s"]
        self.scope = {key: archive.output.identity[key] for key in ("archiveSha256", "analysisId")
                      if key in archive.output.identity}
        self.spans = {}

    def frame(self, index):
        return self.archive.frames[index][1]

    def observed(self, index, channel):
        candidate, side, feature = channel
        item = self.archive.posture.get((index, side, feature))
        if item is None or index not in self.archive.frames:
            return False
        frame = self.frame(index)
        return (item[1]["trust"] == DIRECT and frame["tracker_id"] != ""
                and int(frame["segment"]) >= 0 and frame["set_id"] == str(candidate) and frame["state"] in SUPPORT)

    def connection_hold(self, start, end, channels, *, basis=None, allowed=RANGE_LABELS):
        """Check a displayed interval without asserting continuous physical motion."""
        previous = None
        for index in range(start, end + 1):
            if index not in self.archive.frames:
                return {"reason": "MISSING_FRAME", "frameIndex": index}
            frame = self.frame(index)
            if previous is not None:
                if float(frame["time_s"]) - float(previous["time_s"]) > 1.5 * self.period:
                    return {"reason": "TIMESTAMP_GAP", "frameIndex": index}
                if any(frame[key] != previous[key] for key in ("segment", "tracker_id")):
                    return {"reason": "TRACK_BOUNDARY", "frameIndex": index}
            if not all(self.observed(index, channel) for channel in channels):
                return {"reason": "DIRECT_FEATURE_OR_SUPPORT_UNAVAILABLE", "frameIndex": index}
            if basis and any(self.archive.posture[index, side, feature][1][basis] not in allowed
                             for _, side, feature in channels):
                return {"reason": "CONTINUOUS_REFERENCE_SAMPLES_UNAVAILABLE", "frameIndex": index}
            previous = frame
        return None

    def read_spans(self, explanations, representatives, evidence):
        for item in explanations:
            identifier = item["id"]
            if identifier in representatives:
                span = representatives[identifier]
                start, end = span["firstFrame"], span["lastFrame"]
                label = item["facts"]["stabilityLabel"]
            elif item["type"] == "ARCHIVED_TEMPORAL_INTERVAL":
                locator = next(evidence[key]["locator"] for key in item["evidenceIds"]
                               if evidence[key]["source"] == "reference-graph")
                source = self.research_runs[locator["id"]]["span"]
                start, end = source["start_frame"], source["end_frame_exclusive"] - 1
                label = item["facts"]["timeLabel"]
            else:
                continue
            feature = item["featureDependencies"][0]["feature"]
            channel = item["setCandidateId"], item["facts"]["modelSide"], feature
            if self.connection_hold(start, end, (channel,)):
                continue
            if any(self.archive.posture[index, channel[1], feature][1]["stability"] != label
                   for index in range(start, end + 1)):
                continue
            self.spans[identifier] = (channel, start, end, label)

    def make_relation(self, kind, left, right, **detail):
        payload = {"kind": kind, "fromId": left, "toId": right, **detail}
        return {"id": content_id("time", {"scope": self.scope, **payload}), **payload}

    def span_relations(self, feature_context):
        existing = {frozenset(row["explanationIds"]): row["sharedFrameRange"]
                    for row in feature_context["sharedSampleRelations"]}
        for (left, a), (right, b) in combinations(self.spans.items(), 2):
            a_key, a_start, a_end, _ = a
            b_key, b_start, b_end, _ = b
            if a_key[:2] != b_key[:2] or a_key[2] == b_key[2]:
                continue
            start, end = max(a_start, b_start), min(a_end, b_end)
            if start <= end:
                ref = existing.get(frozenset((left, right)))
                detail = {"sharedFeatureContextRelation": True} if ref == [start, end] else {"sharedFrames": [start, end]}
                yield self.make_relation("SAME_DIRECT_DISPLAY_SAMPLES", left, right, **detail)
                continue
            if b_end < a_start:
                left, right = right, left
                a_end, b_start = b_end, a_start
            hold = self.connection_hold(a_end, b_start, (a_key, b_key))
            yield self.make_relation("SPAN_ORDER_WITHHELD" if hold else "DISPLAY_SAMPLES_PRECEDE",
                                     left, right, bridgeFrames=[a_end, b_start], hold=hold)

    def event_anchor(self, row, channel, frame_column, seconds_column, allowed):
        index = int(row[frame_column])
        _, side, feature = channel
        if not self.observed(index, channel):
            return None
        frame = self.frame(index)
        posture = self.archive.posture[index, side, feature][1]
        if float(row[seconds_column]) != float(frame["time_s"]) or posture[row["reference"]] not in allowed:
            return None
        return {
            "frameIndex": index, "seconds": float(frame["time_s"]),
            "storedTemporalLabel": posture["stability"], "storedRangeLabel": posture[row["reference"]],
            "storedSupportState": frame["state"],
        }

    def events(self, explanations):
        examples = {item["facts"]["representativeSourceEventRow"]: item["id"] for item in explanations
                    if item["type"] == "RECOVERY_EXAMPLE"}
        for index, row in enumerate(self.archive.tables["events.csv"], 1):
            if row["feature"] not in FEATURES or not self.archive.allows_comparison(row, row["reference"]):
                continue
            channel = int(row["set_id"]), row["side"], row["feature"]
            source = self.archive.cite("events.csv", "HYPOTHETICAL_EVENT", [index])
            start, end = int(row["startFrame"]), int(row["lastOutFrame"])
            departure = self.event_anchor(row, channel, "startFrame", "start_s", OUT)
            reentry = self.event_anchor(row, channel, "reentryFrame", "reentry_s", {"IN_RANGE"}) if row["reentryFrame"] else None
            confirmed = self.event_anchor(row, channel, "confirmedFrame", "confirmed_s", {"IN_RANGE"}) if row["confirmedFrame"] else None
            outside = {frame for frame in range(start, end + 1) if self.observed(frame, channel)
                       and self.archive.posture[frame, channel[1], channel[2]][1][row["reference"]] in OUT}
            anchors_valid = (
                departure is not None and len(outside) == int(row["coreOutFrames"]) and end in outside
                and (not row["reentryFrame"] or (reentry is not None and reentry["frameIndex"] > end))
                and (not row["confirmedFrame"] or (confirmed is not None and reentry is not None
                     and confirmed["frameIndex"] >= reentry["frameIndex"]))
            )
            if anchors_valid and confirmed and self.connection_hold(
                reentry["frameIndex"], confirmed["frameIndex"], (channel,), basis=row["reference"], allowed={"IN_RANGE"}
            ):
                anchors_valid = False
            recovery = ("ANCHORS_UNVERIFIED" if not anchors_valid else "CONFIRMED_BY_RULE" if confirmed else
                        "REENTRY_UNCONFIRMED" if reentry else "NO_REENTRY_OBSERVED")
            event = {
                "classification": row["classification"],
                "setCandidateId": channel[0], "modelSide": channel[1], "feature": channel[2],
                "referenceBasis": row["reference"], "explanationId": examples.get(index),
                "leftCensoredOrUnknown": row["leftCensoredOrUnknown"] == "True",
                "rightCensored": row["rightCensored"] == "True",
                "firstRecordedOut": departure, "lastRecordedOutFrame": end,
                "lastOutSampleEndSeconds": float(row["lastOutSampleEnd_s"]),
                "directOutSampleRanges": frame_ranges(outside), "reentry": reentry, "confirmation": confirmed,
                "storedReentryFrame": int(row["reentryFrame"]) if row["reentryFrame"] else None,
                "storedConfirmationFrame": int(row["confirmedFrame"]) if row["confirmedFrame"] else None,
                "recoveryState": recovery, "anchorsVerified": anchors_valid,
                "unknownBeforeLastOut": int(row["unknownBeforeLastOut"]),
                "unknownTailFrames": int(row["unknownTailFrames"]),
            }
            if index in self.archive.episodes:
                event["researchEventEvidenceId"] = self.archive.episodes[index]
            if anchors_valid and reentry:
                hold = self.connection_hold(start, reentry["frameIndex"], (channel,), basis=row["reference"])
                event["recordedOutToReentry"] = {"directSequenceAvailable": hold is None, "hold": hold}
            yield source, event, channel, start, outside

    def event_relations(self, source, event, channel, first_out, outside):
        for identifier, (span_channel, start, end, _) in self.spans.items():
            if channel != span_channel:
                continue
            reentry = event["reentry"]
            if first_out <= end and start <= event["lastRecordedOutFrame"]:
                mutual = outside.intersection(range(start, end + 1))
                if not event["anchorsVerified"]:
                    yield self.make_relation("EVENT_RELATION_WITHHELD", identifier, source,
                                             reason="EVENT_ANCHORS_UNVERIFIED")
                elif mutual:
                    yield self.make_relation("DIRECT_OUT_SAMPLES_COINCIDE", identifier, source,
                                             sharedSampleRanges=frame_ranges(mutual))
                else:
                    yield self.make_relation("EVENT_BOUNDS_OVERLAP_ONLY", identifier, source,
                                             reason="NO_SHARED_DIRECT_OUT_SAMPLE")
            # No precedence inferred from censored event boundaries. The reentry is a separate anchor.
            if event["anchorsVerified"] and reentry and first_out <= end and start <= reentry["frameIndex"]:
                index = reentry["frameIndex"]
                hold = event["recordedOutToReentry"]["hold"]
                if hold:
                    yield self.make_relation("REENTRY_RELATION_WITHHELD", identifier, source, hold=hold)
                else:
                    kind = "REENTRY_AT_DISPLAY_SAMPLE" if index <= end else "DISPLAY_SAMPLES_PRECEDE_REENTRY"
                    yield self.make_relation(kind, identifier, source, reentryFrame=index,
                                             recoveryState=event["recoveryState"])

    def build(self, feature_context, *, research_runs=None):
        self.spans = {}
        self.research_runs = research_runs or {}
        output = self.archive.output
        representatives = feature_context["representativeSelection"]["byExplanationId"]
        self.read_spans(output.explanations, representatives, output.evidence)
        relations = list(self.span_relations(feature_context))
        events = {}
        original_evidence = set(output.evidence)
        for source, event, channel, first_out, outside in self.events(output.explanations):
            links = list(self.event_relations(source, event, channel, first_out, outside))
            if event["explanationId"] or links:
                events[source] = event
                relations.extend(links)
            elif source not in original_evidence:
                output.evidence.pop(source)
        return {
            "schema": "motionbook.plank.temporal-relations.v1", "scope": self.scope,
            "summary": {
                "displaySpanExplanationIds": list(self.spans),
                "continuityWithheldExplanationIds": [item["id"] for item in output.explanations
                                                     if item["type"] == "CONTINUITY_WITHHELD"],
                "researchRepresentationExplanationIds": [item["id"] for item in output.explanations
                                                         if item["type"] == "TEMPORAL_REPRESENTATION_DISAGREEMENT"],
                "focusSupportWithheldExplanationIds": [item["id"] for item in output.explanations
                                                       if item["type"] == "FOCUS_SUPPORT_WITHHELD"],
            },
            "detail": {"existingReferenceCandidatesByEvidenceId": events, "relations": relations},
            "timeEvidenceLimits": ["DISPLAY_SAMPLES_ARE_NOT_ONSET_OR_CONFIRMATION_TIMES",
                                   "WINDOW_MEMBER_FRAMES_AND_RESULT_AVAILABILITY_TIME_NOT_EXPORTED",
                                   "SHARED_OBSERVATIONS_DO_NOT_ESTABLISH_INDEPENDENT_OR_IDENTICAL_EVENTS"],
        }
