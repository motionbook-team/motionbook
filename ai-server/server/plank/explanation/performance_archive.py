"""Read existing research rows and relation graphs without recomputing candidates."""
from collections import Counter, defaultdict
import csv
import io
import json
from pathlib import PureWindowsPath

from .performance_dependencies import feature_context
from .performance_explanation import (
    BASES, FEATURES, RANGE_LABELS, WINDOW_LABELS, Explanation, canonical, describe_support,
    digest, feature_subject, observed_range,
)
from .performance_temporal import TemporalRelations
from .performance_narrative import with_performance_narrative


DIRECT = "OBSERVED_DEPENDENCIES"
SUPPORT = {"START_CANDIDATE", "ACTIVE"}
FRAME_HOLDS = {"UNCERTAIN", "UNOBSERVABLE", "OUT_OF_SCOPE"}
ARCHIVE_FILES = ("summary.json", "frames.csv", "sets.csv", "posture.csv", "events.csv", "references.csv",
                 "tracking.jsonl", "features.jsonl", "inference.json", "raw-pose.jsonl")


def number(value):
    return float(value) if value not in ("", None) else None


def graph_span(span):
    return observed_range(span["start_s"], span["end_s_exclusive"], "EXCLUSIVE")


class Archive:
    def __init__(self, root):
        self.root = root
        rows = {name: (root / name).read_bytes() for name in ARCHIVE_FILES}
        self.summary = summary = json.loads(rows["summary.json"])
        self.inference = json.loads(rows["inference.json"])
        if summary["schema"] != "motionbook-plank-research-v1":
            raise ValueError("Unsupported archive schema")
        self.video_sha = summary["input"]["sha256"]
        self.output = Explanation("SAVED_ANALYSIS_ARCHIVE", {"videoSha256": self.video_sha,
                                   "modelCheckpointSha256": summary["model"]["sha256"],
                                   "observationStatus": summary["status"], "archiveSchema": summary["schema"],
                                   "observationMode": summary["analysis_mode"]})
        for name, raw in rows.items():
            self.output.source(name, digest(raw))
        self.file_sizes = {name: len(raw) for name, raw in rows.items()}
        self.output.identity["archiveSha256"] = digest(canonical(self.output.sources).encode())
        self.tables = {}
        for name, raw in rows.items():
            if name.endswith(".csv"):
                self.tables[name] = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
        self.frames = {int(r["frame"]): (i, r) for i, r in enumerate(self.tables["frames.csv"], 1)}
        self.posture = {(int(r["frame"]), r["side"], r["feature"]): (i, r)
                        for i, r in enumerate(self.tables["posture.csv"], 1)}
        self.features = {(row["frame"], row["side"]): (i, row) for i, row in enumerate(
            map(json.loads, rows["features.jsonl"].splitlines()), 1)}
        self.raw = [json.loads(line) for line in rows["raw-pose.jsonl"].splitlines()]
        self.tracking = [json.loads(line) for line in rows["tracking.jsonl"].splitlines()]
        self.episodes = {}
        self.comparison_channels = None
        self.observation_status = summary["status"]

    def allows_comparison(self, row, base):
        return (self.comparison_channels is None
                or (row["set_id"], row["side"], row["feature"], base) in self.comparison_channels)

    def cite(self, source, level, rows):
        """Use one-based data rows, excluding the header for CSV."""
        return self.output.cite(level, source, {"dataRows": list(rows)})

    def graph(self, path, name, schema, *, reference=False):
        raw = path.read_bytes()
        data = json.loads(raw)
        session = data["session"]
        declared = {PureWindowsPath(file["path"]).name: file["sha256"] for file in session["sources"]}
        required = {"frames.csv", "posture.csv", "sets.csv", "events.csv", "tracking.jsonl", "inference.json"}
        if reference:
            required.add("references.csv")
        if (data["schema"] != schema or session["video_sha256"] != self.video_sha
            or session["frame_count"] != len(self.frames) or not required <= declared.keys()
            or any(self.output.sources.get(name) != sha for name, sha in declared.items())):
            raise ValueError("Research graph is from a different archive")
        self.output.source(name, digest(raw))
        return data

    def retain_holds(self):
        grouped = defaultdict(list)
        for i, r in self.frames.values():
            if r["state"] in FRAME_HOLDS:
                grouped["frames.csv", (r["set_id"], r["state"], r["reason"])].append(i)
        for i, r in self.posture.values():
            if r["trust"] != DIRECT or r["stability"] in ("INSUFFICIENT_WINDOW", "OBSERVATION_UNCERTAIN", "OBSERVATION_SUSPECT"):
                grouped["posture.csv", (r["set_id"], r["side"], r["feature"], r["trust"], r["hold_reasons"], r["stability"])].append(i)
            if r["exercise_state"] in SUPPORT and r["set_id"]:
                for base in BASES:
                    if r[base] not in RANGE_LABELS and r["feature"] != "elbow_deg":
                        grouped["posture.csv", (r["set_id"], r["side"], r["feature"], base, r[base])].append(i)
        fields = {
            3: ("set_id", "state", "reason"),
            5: ("set_id", "side", "feature", "reference", "comparisonState"),
            6: ("set_id", "side", "feature", "trust", "hold_reasons", "stability"),
        }
        for (source, key), rows in sorted(grouped.items()):
            original = dict(zip(fields[len(key)], key, strict=True))
            if "hold_reasons" in original:
                original["hold_reasons"] = json.loads(original["hold_reasons"])
            self.output.holds.append({"evidenceId": self.cite(source, "HELD_IN_SOURCE", rows), "original": original})

    def describe_sets(self):
        previous = {}
        for index, row in enumerate(self.tables["sets.csv"], 1):
            key = int(row["set_id"])
            evidence = self.cite("sets.csv", "SET_CANDIDATE", [index])
            prior = int(row["possible_same_set_as"]) if row.get("possible_same_set_as") else None
            decision = self.support_decisions(row)
            refs = [anchor["evidenceId"] for anchor in decision.values()]
            first, last = decision["candidateStart"], decision["lastSupport"]
            facts = {
                "setId": key, "observedStartSeconds": number(row["start_s"]),
                "confirmedAtSeconds": number(row["start_confirmation_s"]),
                "observedSupportSeconds": number(row["supported_candidate_s"]),
                "uncertainSeconds": number(row["uncertain_s"]), "endCandidateSeconds": number(row["end_candidate_s"]),
                "endStatus": row["end_status"], "startStatus": row["start_status"],
                "possibleSameSetAs": prior, "spanEndSeconds": decision["recordedSpanEnd"]["seconds"],
                "releaseConfirmedAtSeconds": decision.get("releaseConfirmation", {}).get("seconds"),
                "spanObservedSeconds": number(row["span_observed_s"]),
                "supportDecisions": decision,
            }
            context = self.continuity_trace(previous[prior][1], first) if prior in previous else None
            describe_support(self.output, facts, evidence, previous[prior][0] if prior in previous else None,
                             refs, continuity_trace=context)
            previous[key] = evidence, last
            self.describe_windows_and_bases(key, facts["observedStartSeconds"], facts["spanEndSeconds"])

    def support_decisions(self, row):
        columns = {
            "candidateStart": "observed_start_frame", "startConfirmation": "start_confirmation_frame",
            "lastSupport": "last_support_frame", "recordedSpanEnd": "span_last_frame",
            "releaseCandidate": "end_frame", "releaseConfirmation": "end_confirmed_frame",
        }
        decisions = {}
        for role, column in columns.items():
            if not row.get(column):
                continue
            frame = int(row[column])
            index, sample = self.frames[frame]
            decisions[role] = {"frame": frame, "seconds": float(sample["time_s"]),
                               "state": sample["state"], "signal": sample["signal"], "reason": sample["reason"],
                               "evidenceId": self.cite("frames.csv", "SUPPORT_TIMELINE", [index])}
        return decisions

    def continuity_trace(self, last, next_start):
        """Attach archived evidence between two candidates already linked by the engine."""
        rows_by_state = defaultdict(list)
        for frame in range(last["frame"] + 1, next_start["frame"]):
            index, sample = self.frames[frame]
            rows_by_state[sample["state"]].append(index)
        observed = [
            {"state": state, "evidenceId": self.cite("frames.csv", "CANDIDATE_TRANSITION_SAMPLES", rows)}
            for state, rows in sorted(rows_by_state.items())
        ]
        return {"timeRange": observed_range(last["seconds"], next_start["seconds"], "CANDIDATE_TRANSITION_ANCHORS"),
                "evidenceIds": [last["evidenceId"], next_start["evidenceId"], *(x["evidenceId"] for x in observed)],
                "facts": {"previousLastSupport": last, "nextCandidateStart": next_start, "transitionStateEvidence": observed}}

    def describe_windows_and_bases(self, set_id, start, end):
        active = [(i, r) for i, r in self.posture.values()
                  if r["set_id"] == str(set_id) and r["exercise_state"] in SUPPORT and r["trust"] == DIRECT]
        interval = observed_range(start, end, "LAST_ARCHIVED_SAMPLE")
        if active:
            counts = Counter(r["stability"] for _, r in active)
            words = [text for name, text in WINDOW_LABELS.items() if counts[name]]
            if words or counts["INSUFFICIENT_WINDOW"]:
                text = "시간 특징에서 " + ", ".join(words) + " 표본이 관측됐습니다." if words else "변화를 분류할 시간창이 부족했습니다."
                if words and counts["INSUFFICIENT_WINDOW"]:
                    text += " 시간창 부족으로 분류하지 못한 표본도 있습니다."
                self.output.add("TEMPORAL_SAMPLE_SUMMARY", "stability", text,
                                (self.cite("posture.csv", "TEMPORAL_SAMPLES", [i for i, _ in active]),),
                                set_id=set_id, time_range=interval,
                                availability="PARTIAL" if words and counts["INSUFFICIENT_WINDOW"] else "SUPPORTED" if words else "WITHHELD",
                                limits=("SAMPLES_NOT_MOVEMENT_EVENTS",), facts={"windowSampleCounts": dict(counts)})
        for base, label in BASES.items():
            ref_rows = [i for i, r in enumerate(self.tables["references.csv"], 1)
                        if r["set_id"] == str(set_id) and r["reference"] == base]
            if not ref_rows:
                continue
            refs = [self.cite("references.csv", "REFERENCE_DEFINITIONS", ref_rows)]
            comparison = [(i, r) for i, r in active if r[base] in RANGE_LABELS and self.allows_comparison(r, base)]
            ranges = [word for code, word in RANGE_LABELS.items() if any(r[base] == code for _, r in comparison)]
            if comparison:
                refs.append(self.cite("posture.csv", "REFERENCE_COMPARISON", [i for i, _ in comparison]))
            self.output.add("BASIS_SUMMARY" if comparison else "BASIS_NOT_ASSESSED", "alignment",
                            f"{label}에 대해 {'·'.join(ranges)} 관측이 있었습니다." if comparison else f"{label}으로 비교 가능한 직접 관측을 확인하지 못했습니다.",
                            refs, availability="SUPPORTED" if comparison else "WITHHELD", set_id=set_id,
                            time_range=interval, features=(r["feature"] for _, r in comparison), bases=(base,),
                            limits=("RANGE_IS_NOT_POSTURE_QUALITY",) if comparison else ("NO_COMPARABLE_CHANNEL",))

    def describe_focus(self, frame):
        index, support = self.frames[frame]
        frame_ev = self.cite("frames.csv", "SUPPORT_TIMELINE", [index])
        time = float(support["time_s"])
        if support["state"] in FRAME_HOLDS:
            self.output.add("FOCUS_SUPPORT_WITHHELD", "continuity",
                            f"{time:.2f}초에는 지지 배치를 확인하기 어려웠습니다. 이 관측만으로 운동을 멈춘 시점은 정할 수 없습니다.",
                            (frame_ev,), availability="WITHHELD", time_range=observed_range(time, time, "POINT"),
                            set_id=int(support["set_id"]) if support["set_id"] else None,
                            limits=(support["state"], support["reason"]))
        for side in "LR":
            pos, row = self.features[frame, side]
            values = {name: row["features"][name] for name in FEATURES if name in row["features"]}
            grouped = {state: [name for name, f in values.items() if f["status"] == state]
                       for state in (DIRECT, "ESTIMATED_DEPENDENCY", "HELD_DEPENDENCY", "DEGENERATE")}
            if not grouped[DIRECT] or not any(grouped[x] for x in grouped if x != DIRECT):
                continue
            witness = self.cite("features.jsonl", "GEOMETRY_WITH_JOINT_LINEAGE", [pos])
            track = self.cite("tracking.jsonl", "SELECTED_OBSERVATION", [frame+1])
            posture = self.cite("posture.csv", "REFERENCE_COMPARISON",
                                [self.posture[frame, side, f][0] for f in values])
            raw = self.cite("raw-pose.jsonl", "RAW_MODEL_OBSERVATION", [frame+1])
            labels = lambda names: "·".join(FEATURES[n][0] for n in names)
            text = f'{time:.2f}초 모델 {side} 측에서 {labels(grouped[DIRECT])}을 직접 관측으로 계산했습니다.'
            if grouped["ESTIMATED_DEPENDENCY"]:
                text += f' {labels(grouped["ESTIMATED_DEPENDENCY"])}에는 추정 관절이 포함됐습니다.'
            held = grouped["HELD_DEPENDENCY"] + grouped["DEGENERATE"]
            if held:
                text += f" {labels(held)}은 계산을 보류했습니다."
            limits = ["MODEL_SIDE_UNVERIFIED", "PARTIAL_FEATURE_COVERAGE"]
            if support["state"] not in SUPPORT:
                limits.append("BASIS_COMPARISON_WITHHELD_AT_THIS_TIME")
            item = self.output.add("FEATURES_WITH_MIXED_OBSERVABILITY", "alignment", text,
                                   (raw, track, witness, frame_ev, posture), availability="PARTIAL",
                                   set_id=int(support["set_id"]) if support["set_id"] else None,
                                   time_range=observed_range(time, time, "POINT"), features=values,
                                   limits=limits, facts={"modelSide": side, "frame": frame, "features": values})
            if held:
                self.output.check_next(item, "CHECK_OBSERVABILITY",
                                       f"{time:.2f}초 부근에서 화면 밖으로 벗어나거나 다른 부위에 가려진 관절이 있는지 영상을 확인해 보세요.")

    def describe_recovery(self):
        groups = defaultdict(list)
        for index, item in enumerate(self.tables["events.csv"], 1):
            if not self.allows_comparison(item, item["reference"]):
                continue
            state = ("CONFIRMED_BY_RULE" if item["confirmed_s"] else
                     "REENTRY_UNCONFIRMED" if item["reentry_s"] else "NO_REENTRY_OBSERVED")
            groups[item["set_id"], item["reference"], state].append((index, item))
        labels = {
            "CONFIRMED_BY_RULE": "범위에 다시 들어온 뒤 유지 조건을 충족했습니다.",
            "REENTRY_UNCONFIRMED": "범위에 다시 들어왔지만 이후 유지 조건 충족은 확인하지 못했습니다.",
            "NO_REENTRY_OBSERVED": "범위를 벗어난 후보가 있었고 이후 범위 재진입을 관측하지 못했습니다.",
        }
        for (set_id, base, state), group in sorted(groups.items()):
            index, row = group[0]
            witness = self.cite("events.csv", "HYPOTHETICAL_EVENT", [index])
            refs = [witness]
            if index in self.episodes:
                refs.append(self.episodes[index])
            end = number(row["confirmed_s"]) or number(row["reentry_s"]) or number(row["lastOutSampleEnd_s"])
            right_censored = row["rightCensored"] == "True"
            left_censored = row["leftCensoredOrUnknown"] == "True"
            suffix = " 이후 확인에 필요한 구간 전체를 평가하지 못했습니다." if right_censored else ""
            if left_censored:
                suffix += " 이탈 이전의 경계도 확인되지 않았습니다."
            subject = feature_subject(row["feature"], row["side"])
            example = self.output.add("RECOVERY_EXAMPLE", "recovery", f'{BASES[base]}에서 {number(row["start_s"]):.2f}초의 이탈 후보가 기록됐습니다. 대상 특징은 {subject}입니다. {labels[state]}{suffix}',
                            refs, set_id=int(set_id), time_range=observed_range(number(row["start_s"]), end, "EVENT_EVIDENCE"),
                            features=(row["feature"],), bases=(base,),
                            availability="SUPPORTED" if state == "CONFIRMED_BY_RULE" else "PARTIAL",
                            limits=("HYPOTHETICAL_EVENT", "REENTRY_NOT_PHYSIOLOGICAL_RECOVERY",
                                    *(("LEFT_CENSORED_OR_UNKNOWN",) if left_censored else ()),
                                    *(("RIGHT_CENSORED",) if right_censored else ())),
                            facts={"state": state, "reentrySeconds": number(row["reentry_s"]),
                                   "confirmedSeconds": number(row["confirmed_s"]), "rightCensored": right_censored,
                                   "leftCensoredOrUnknown": left_censored,
                                   "representativeSourceEventRow": index})
            if state == "REENTRY_UNCONFIRMED" and not any(c["kind"] == "CHECK_REENTRY_ON_VIDEO" for c in self.output.confirmations):
                self.output.check_next(example, "CHECK_REENTRY_ON_VIDEO",
                                       "표시된 재진입 시각 이후에도 몸통과 다리가 영상에서 계속 보이는지 확인해 보세요.")

    def describe_event_graph(self, graph):
        for event in graph["episodes"]:
            index = event["source_event_index"]
            if self.tables["events.csv"][index-1] != event["source"]:
                raise ValueError("Event graph row disagrees with the archive")
            self.episodes[index] = self.output.cite("HYPOTHETICAL_EVENT", "event-graph",
                                                    {"collection": "episodes", "id": event["id"]})
        supports = {item["id"]: item for item in graph["support_states"]}
        for support in supports.values():
            if support["state"] not in FRAME_HOLDS:
                continue
            if support["set_id"] is None:
                continue
            ref = self.output.cite("SUPPORT_TIMELINE", "event-graph", {"collection": "support_states", "id": support["id"]})
            self.output.holds.append({"evidenceId": ref, "original": {"state": support["state"], "reasons": support["reasons"],
                                      "span": graph_span(support["span"]), "set_id": support["set_id"]}})

    def describe_reference_graph(self, graph, event_graph):
        used = set()
        movements = {item["id"]: item for item in graph["movement_runs"]}
        if event_graph and graph["session"]["policy"] != event_graph["session"]["policy"]:
            raise ValueError("Research graphs use different policies")
        self.describe_movement_runs(movements.values())
        for relation in graph["connections"]:
            category = relation["classification"]
            basis = relation["reference"]
            if category not in ("CHANGE_OUTSIDE", "CHANGE_INSIDE", "SMALL_VARIATION_OUTSIDE"):
                continue
            movement = movements[relation["movement_id"]]
            feature = relation["feature"]
            key = (int(relation["set_id"]), relation["side"], FEATURES[feature][1], category)
            if key in used:
                continue
            span = relation["overlap"]
            rows = [self.frames[i] for i in range(span["start_frame"], span["end_frame_exclusive"])]
            if not rows or any(row["state"] not in SUPPORT or row["set_id"] != str(key[0]) for _, row in rows):
                continue
            refs = [self.cite("frames.csv", "SUPPORT_TIMELINE", [i for i, _ in rows])]
            refs.append(self.output.cite("TEMPORAL_CHANGE", "reference-graph",
                                         {"collection": "movement_runs", "id": relation["movement_id"]}))
            refs.append(self.output.cite("REFERENCE_COMPARISON", "reference-graph",
                                         {"collection": "reference_runs", "id": relation["comparison_id"]}))
            subject = feature_subject(feature, relation["side"])
            direction = RANGE_LABELS[relation["range_label"]]
            if category == "SMALL_VARIATION_OUTSIDE":
                text = f"지지 배치가 관측된 구간에서 {subject}의 변동은 작았고, {BASES[basis]}의 {direction}였습니다."
            else:
                text = f"지지 배치가 관측되는 동안 {subject}에서 {WINDOW_LABELS[movement['stability_label']]}가 나타났고, 이 표본은 {BASES[basis]}의 {direction}였습니다."
            self.output.add(category, "alignment", text, refs, set_id=key[0], time_range=graph_span(span),
                            features=(feature,), bases=(basis,), subject=subject,
                            limits=("TEMPORAL_COINCIDENCE_ONLY", "SHARED_FEATURES_ARE_NOT_INDEPENDENT"),
                            facts={"movementId": relation["movement_id"], "comparisonId": relation["comparison_id"],
                                   "modelSide": relation["side"], "timeLabel": relation["stability_label"],
                                   "rangeLabel": relation["range_label"]})
            used.add(key)
        self.describe_basis_disagreement(graph)

    def describe_movement_runs(self, movements):
        selected = {}
        for movement in movements:
            label = movement["stability_label"]
            set_id = movement["set_id"]
            features_known = movement["feature"] in FEATURES
            if label not in WINDOW_LABELS or not movement["eligible"] or set_id is None or not features_known:
                continue
            start, stop = movement["span"]["start_frame"], movement["span"]["end_frame_exclusive"]
            if not all(self.frames[frame][1]["state"] in SUPPORT for frame in range(start, stop)):
                continue
            key = (int(set_id), label)
            size = stop - start
            if key not in selected or size > selected[key][0]:
                selected[key] = (size, movement)
        for (set_id, label), (_, movement) in sorted(selected.items()):
            feature, side = movement["feature"], movement["side"]
            witness = self.output.cite("TEMPORAL_CHANGE", "reference-graph",
                                       {"collection": "movement_runs", "id": movement["id"]})
            self.output.add("ARCHIVED_TEMPORAL_INTERVAL", "stability",
                            f"지지 배치가 관측된 구간에서 {feature_subject(feature, side)}에 {WINDOW_LABELS[label]} 표본이 이어졌습니다.",
                            (witness,), set_id=set_id, time_range=graph_span(movement["span"]), features=(feature,),
                            limits=("ARCHIVED_INTERVAL_NOT_NEW_SEGMENTATION", "PHYSICAL_MOVEMENT_UNCONFIRMED"),
                            facts={"movementId": movement["id"], "timeLabel": label, "modelSide": side})

    def describe_basis_disagreement(self, graph):
        """Select an existing stable-outside run and its same-sample initial comparison."""
        by_coverage = sorted(graph["connections"], key=lambda item: (-item["samples"], item["movement_id"]))
        for item in by_coverage:
            if (item["reference"], item["classification"], item["feature"]) != ("fixed", "SMALL_VARIATION_OUTSIDE", "q"):
                continue
            span = item["overlap"]
            frames = range(span["start_frame"], span["end_frame_exclusive"])
            side = item["side"]
            rows = [self.posture[frame, side, "q"] for frame in frames]
            if not rows or any(row["trust"] != DIRECT or row["initial"] != "IN_RANGE" or
                               row["fixed"] != item["range_label"] or row["set_id"] != str(item["set_id"])
                               for _, row in rows):
                continue
            ref = self.output.cite("REFERENCE_COMPARISON", "reference-graph",
                                   {"collection": "reference_runs", "id": item["comparison_id"]})
            samples = self.cite("posture.csv", "MATCHED_REFERENCE_SAMPLES", [index for index, _ in rows])
            self.output.add("BASIS_DISAGREEMENT", "alignment",
                            f"같은 {feature_subject('q', side)} 표본이 고정 기하 기준의 {RANGE_LABELS[item['range_label']]}이고 개인 초기 기준의 범위 안이었습니다. 두 기준은 비교 대상이 다릅니다.",
                            (ref, samples), set_id=int(item["set_id"]), time_range=graph_span(span),
                            bases=("fixed", "initial"), features=("q",),
                            limits=("SAME_SAMPLES_NOT_INDEPENDENT", "RANGE_IS_NOT_POSTURE_QUALITY"))
            break

    def describe_time_study(self, path, case_id):
        """Reuse the archived §69 comparison only after matching the input feature and raw pixels."""
        raw = path.read_bytes()
        data = json.loads(raw)
        if data["schema_version"] != 1:
            raise ValueError("Unsupported time study schema")
        case = data["cases"][case_id]
        side = case["model_side"]
        indexes = {"L": {"shoulder": 5, "hip": 11, "knee": 13, "ankle": 15},
                   "R": {"shoulder": 6, "hip": 12, "knee": 14, "ankle": 16}}
        if side not in indexes or not case["observation_rows"]:
            raise ValueError("Expected archived video observations for the requested study")
        for stored in case["observation_rows"]:
            f = stored["frame"]
            pose = stored.get("stored_raw_pose") or {}
            track = self.tracking[f]
            if (float(self.frames[f][1]["time_s"]) != stored["time_s"] or
                self.frames[f][1]["state"] != stored["support"] or track["trackerId"] != pose.get("tracker_id") or
                track["candidateIndex"] != pose.get("candidate_index")):
                raise ValueError("Time study frames disagree with this archive")
            for name, measured in stored["saved_features"].items():
                if self.features[f, side][1]["features"][name]["value"] != measured:
                    raise ValueError("Time study features disagree with this archive")
            if pose.get("candidate_index") is not None:
                candidate = self.raw[f]["candidates"][pose["candidate_index"]]
                for joint, indexes_by_side in indexes[side].items():
                    if candidate["keypointsPx"][indexes_by_side] != pose["raw_joint_pixels_and_confidence"][joint]["xyc"]:
                        raise ValueError("Time study raw coordinates disagree with this archive")
        self.output.source("time-study", digest(raw))
        comparisons = {r["basis"]: r for r in case["integration"]["relations"] if r["profiles"] == ["raw", "med40"]}
        display = comparisons.get("EXACT_SHARED_DISPLAY_TIMES_RAW_VS_EXPRESSION")
        union = comparisons.get("RAW_ON_EXACT_SOURCE_UNION")
        if not display or display["kind"] != "DIRECTION_DISAGREEMENT":
            return
        left, right = (display["facts"][f"{k}_fit"]["slope_q_u"][0] for k in ("left", "right"))
        if left * right >= 0:
            return
        first, last = case["focus_frame_labels"]
        refs = [self.output.cite("TEMPORAL_REPRESENTATION_COMPARISON", "time-study", {"caseId": case_id, "relationId": display["id"]})]
        facts = {"comparisonBasis": display["basis"], "representation": "raw_vs_med40",
                 "scaledQSlopesPerSecond": [left, right], "modelSide": side}
        text = "같은 표시 시각에서 원시 특징과 0.40초 후행 중앙값의 골반 횡방향 상대 위치 추세가 서로 다르게 나타났습니다."
        if union and union["facts"]["left_fit"]:
            refs.append(self.output.cite("TEMPORAL_REPRESENTATION_COMPARISON", "time-study",
                                         {"caseId": case_id, "relationId": union["id"]}))
            facts["sameSourceSpanRawSlopePerSecond"] = union["facts"]["left_fit"]["slope_q_u"][0]
            facts["sameSourceFrames"] = union["facts"]["unique_source_frames"]
            text += " 두 표현이 참조한 원본 범위를 맞춘 비교도 별도로 남겼습니다."
        self.output.add("TEMPORAL_REPRESENTATION_DISAGREEMENT", "stability", text, refs, availability="PARTIAL",
                        time_range=observed_range(float(self.frames[first][1]["time_s"]),
                                                  float(self.frames[last][1]["time_s"]), "LAST_DISPLAY_SAMPLE"),
                        features=("q",), limits=("OFFLINE_RESEARCH_CONTEXT_ONLY", "SHARED_SOURCE_FRAMES",
                                                "MOVEMENT_DIRECTION_UNCONFIRMED"), facts=facts)


def explained_archive(root, focus=(), event_path=None, reference_path=None, time_study=None, study_case=None):
    archive = Archive(root)
    focus = sorted(set(focus))
    archive.retain_holds()
    if not archive.tables["sets.csv"]:
        ev = archive.output.cite("RUN_OUTCOME", "summary.json", {"jsonPointer": "/status"})
        archive.output.add("OBSERVATION_INSUFFICIENT", "continuity",
                           "영상에서 플랭크 지지 구간 후보를 확인할 만큼 관측이 충분하지 않았습니다.",
                           (ev,), availability="WITHHELD", limits=(archive.observation_status,))
    archive.describe_sets()
    for frame in focus:
        if frame not in archive.frames:
            raise ValueError("Requested focus frame does not exist")
        archive.describe_focus(frame)
    events = archive.graph(event_path, "event-graph", "plank-research-temporal-relations-v1") if event_path else None
    if events:
        archive.describe_event_graph(events)
    reference = None
    if reference_path:
        reference = archive.graph(reference_path, "reference-graph", "plank-research-movement-reference-v1", reference=True)
        archive.describe_reference_graph(reference, events)
    archive.describe_recovery()
    if time_study:
        archive.describe_time_study(time_study, study_case)
    context = feature_context(archive, {(frame, side) for frame in focus for side in "LR"}) if (
        focus or reference or events or time_study) else None
    temporal = None
    if context is not None:
        runs = {item["id"]: item for item in reference["movement_runs"]} if reference else None
        temporal = TemporalRelations(archive).build(context, research_runs=runs)
    report = archive.output.result()
    if focus:
        report["featureContext"] = context
    if temporal is not None:
        report["temporalRelations"] = temporal
    return with_performance_narrative(report, archive)
