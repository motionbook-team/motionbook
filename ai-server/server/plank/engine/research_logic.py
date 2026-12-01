"""Auditable excerpts of MotionBook research. See reuse-manifest.json."""


import json
import numpy as np
COCO = [[5,7,9,11,13,15],[6,8,10,12,14,16]]


EPS = 1e-9


def cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def angles(a, b):
    usable = (np.linalg.norm(a, axis=-1) > EPS) & (np.linalg.norm(b, axis=-1) > EPS)
    return np.where(usable, np.degrees(np.arctan2(np.abs(cross(a, b)), (a * b).sum(axis=-1))), np.nan)


DEPENDENCIES = ((0, 1, 3), (0, 1, 3), (0, 1, 2))


def pelvis_geometry(points, minimum):
    """points[..., (shoulder, hip, knee, ankle), (x, y)] in source pixels."""
    shoulder, hip, knee, ankle = np.moveaxis(points, -2, 0)
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        axis, pelvis, thigh = ankle-shoulder, hip-shoulder, knee-hip
        axis_squared = np.sum(axis*axis,axis=-1)
        proximal = np.linalg.norm(pelvis,axis=-1)
        distal = np.linalg.norm(thigh,axis=-1)
        usable = np.isfinite(points).all(axis=-1)
        required = np.stack([usable[..., list(deps)].all(axis=-1) for deps in DEPENDENCIES],axis=-1)
        long_axis = np.isfinite(axis_squared) & (axis_squared > minimum**2)
        long_arms = (np.isfinite(proximal) & np.isfinite(distal) & (proximal>minimum) & (distal>minimum))
        consistent = np.stack((long_axis,long_axis,long_arms),axis=-1)
        values = np.stack((cross(axis,pelvis)/axis_squared, (axis*pelvis).sum(axis=-1)/axis_squared,
                           angles(-pelvis,thigh)),axis=-1)
    finite = np.isfinite(values)
    reasons = np.full(values.shape,"AVAILABLE",dtype="<U35")
    reasons[~finite] = "NUMERIC_NONFINITE"
    reasons[~consistent] = "DEGENERATE_OR_NONFINITE_VECTOR"
    reasons[~required] = "JOINT_MISSING_OR_INVALID"
    return np.where(required & consistent & finite,values,np.nan),reasons


JOINTS = ("shoulder","elbow","wrist","hip","knee","ankle")


SIDES = "LR"


S,E,W,H,K,A = range(6)


EDGES = ((S,E),(E,W),(S,H),(H,K),(K,A))


USE = {
    "q":(S,H,A), "u":(S,H,A), "thetaHip":(S,H,K), "elbow_deg":(S,E,W),
    "shoulder_deg":(H,S,E), "knee_deg":(H,K,A), "alignment_deg":(S,H,A),
    "torso_px":(S,H), "axis_px":(S,A), "thigh_over_torso":(S,H,K),
    "hip_rel_y_local":(S,H), "axis_direction_deg":(S,A),
}


NAMES = tuple(USE)


TRUNK_SPIKE = .055


EDGE_RESIDUAL = .035


LIMIT = 3


def number(x):
    return float(x) if np.isfinite(x) else None


def geometry(p, geo, ang):
    lower=geo(p[:,:,[S,H,K,A]],1e-6)[0]
    shoulder,elbow,wrist,hip,knee,ankle=np.moveaxis(p,2,0)
    trunk=np.linalg.norm(hip-shoulder,axis=-1)
    thigh=np.linalg.norm(knee-hip,axis=-1)
    axis=np.linalg.norm(ankle-shoulder,axis=-1)
    with np.errstate(divide="ignore",invalid="ignore"):
        return np.dstack([lower,ang(shoulder-elbow,wrist-elbow),ang(hip-shoulder,elbow-shoulder),
                          ang(hip-knee,ankle-knee),ang(shoulder-hip,ankle-hip),trunk,axis,
                          np.where(trunk>1e-6,thigh/trunk,np.nan),
                          np.where(trunk>1e-6,(hip-shoulder)[...,1]/trunk,np.nan),
                          np.where(axis>1e-6,np.degrees(np.arctan2((ankle-shoulder)[...,1],(ankle-shoulder)[...,0])),np.nan)])


def cues(points, times, seg):
    n=len(seg)
    trunk=np.linalg.norm(points[:,:,H]-points[:,:,S],axis=-1)
    scale=np.full(n,np.nan)
    for i in range(n):
        past=(times>=times[i]-.4)&(np.arange(n)<i)&(seg==seg[i])&(seg[i]>=0)
        values=trunk[past]; values=values[np.isfinite(values)&(values>10)]
        if len(values):
            scale[i]=np.median(values)
    delta=np.full(points.shape,np.nan)
    same=(seg[1:]==seg[:-1]) & (seg[:-1]>=0)
    delta[1:]=np.where(same[:,None,None,None],points[1:]-points[:-1],np.nan)
    step=np.linalg.norm(delta,axis=-1)
    speed=np.full(step.shape,np.nan)
    speed[1:]=step[1:]/np.diff(times)[:,None,None]
    # Acceleration is the norm of velocity change divided by midpoint time spacing.
    velocity=delta[1:]/np.diff(times)[:,None,None,None]
    accel=np.full(step.shape,np.nan)
    accel[2:]=np.linalg.norm(velocity[1:]-velocity[:-1],axis=-1)/((times[2:]-times[:-2])/2)[:,None,None]
    with np.errstate(divide="ignore", invalid="ignore"):
        normalized=step/scale[:,None,None]
        direction=(delta[1:]*delta[:-1]).sum(axis=-1)/(step[1:]*step[:-1])
    edge_residual=np.full(step.shape,np.nan)
    edge_support=np.zeros(step.shape,int)
    for a,b in EDGES:
        length=np.linalg.norm(points[:,:,a]-points[:,:,b],axis=-1)
        err=np.full(length.shape,np.nan)
        previous=length[:-2]; following=length[2:]
        ok=(seg[:-2]>=0)&(seg[:-2]==seg[1:-1])&(seg[1:-1]==seg[2:])
        err[1:-1]=np.where(ok[:,None],
            np.abs(length[1:-1]-(previous+following)/2)/scale[1:-1,None],np.nan)
        for j in (a,b):
            edge_residual[:,:,j]=np.fmax(edge_residual[:,:,j],err)
            edge_support[:,:,j]+=err>=EDGE_RESIDUAL
    reversal=np.full(step.shape,np.nan)
    reversal[1:-1]=np.where(direction[1:]<=-.5,np.minimum(normalized[1:-1],normalized[2:]),np.nan)
    spike=reversal>=TRUNK_SPIKE
    # Protect coherent multi-step motion on a joint or an incident neighbor, over a local ±2-frame window.
    progress=np.zeros(step.shape,bool)
    progress[2:]=(normalized[2:]>=.020)&(normalized[1:-1]>=.020)&(direction[1:]>=.65)
    # Keep the per-joint flag as the mask guard; adjacent joints additionally protect interpolation.
    expanded=progress.copy()
    for off in (-2,-1,1,2):
        for i in range(n):
            j=i+off
            if 0<=j<n and seg[i]>=0 and seg[i]==seg[j]:
                expanded[i]|=progress[j]
    neighbor_progress=expanded.copy()
    for a,b in EDGES:
        neighbor_progress[:,:,a]|=expanded[:,:,b]
        neighbor_progress[:,:,b]|=expanded[:,:,a]
    shape=spike&(edge_support>0)
    return {"scale":scale,"step":step,"speed":speed,"accel":accel,"step_over_trunk":normalized,
            "edge_residual":edge_residual,"edge_support":edge_support,"reversal_strength":reversal,"spike":spike,"shape":shape,
            "progress":expanded,"neighbor_progress":neighbor_progress}


def held(points, reason, flags, name):
    out=points.copy()
    why=reason.copy()
    flags=flags & np.isfinite(out).all(axis=-1)
    why[flags]=name
    out[flags]=np.nan
    return out,why


def interpolate(points, reason, times, seg, max_gap, motion, scale, guarded):
    out,why=points.copy(),reason.copy()
    veto=np.zeros(reason.shape,bool)
    anchors={}
    allowed=("LOW_CONFIDENCE","COORD_MISSING") if guarded else ("LOW_CONFIDENCE","COORD_MISSING","POLICY_C_SUSPECT")
    for s,j in np.ndindex(points.shape[1:3]):
        good=np.isfinite(points[:,s,j]).all(axis=-1)
        cuts=np.r_[0,np.flatnonzero(good[1:]!=good[:-1])+1,len(good)]
        for lo,hi in zip(cuts[:-1],cuts[1:]):
            if good[lo] or lo==0 or hi==len(good) or hi-lo>max_gap:
                continue
            if seg[lo-1]<0 or np.any(seg[lo-1:hi+1]!=seg[lo-1]):
                continue
            if not np.isin(reason[lo:hi,s,j],allowed).all():
                continue
            a,b=points[lo-1,s,j],points[hi,s,j]
            span=hi-lo+1
            # Require both anchor geometry and quiet, observable context before filling.
            if guarded and (motion[lo-1:hi+1,s,j].any() or not np.isfinite(scale[lo])
                            or np.linalg.norm(b-a)/scale[lo] > .035*span):
                veto[lo:hi,s,j]=True
                continue
            alpha=((times[lo:hi]-times[lo-1])/(times[hi]-times[lo-1]))[:,None]
            out[lo:hi,s,j]=(1-alpha)*a+alpha*b
            why[lo:hi,s,j]="LINEAR_GUARDED" if guarded else "LINEAR_POLICY_C"
            for i in range(lo,hi):
                anchors[i,s,j]=(int(lo-1),int(hi))
    return out,why,veto,anchors


def feature_snapshot(file, vid, rows, time, seg, values, reasons, veto, anchors):
    for i,r in enumerate(rows):
        for side,s in enumerate(SIDES):
            features={}
            for index,(name, deps) in enumerate(USE.items()):
                val=number(values[i,side,index])
                sources={JOINTS[j]:str(reasons[i,side,j]) for j in deps}
                observed=lambda tag: tag=="RAW_YOLO26N" or tag.startswith("LINEAR_") or tag.startswith("REESTIMATED_")
                hold=[tag for tag in sources.values() if not observed(tag)]
                features[name]={"value":val,"dependency_source":sources,
                    "status":"HELD_DEPENDENCY" if val is None and hold else "DEGENERATE" if val is None
                             else "ESTIMATED_DEPENDENCY" if any(x!="RAW_YOLO26N" for x in sources.values()) else "OBSERVED_DEPENDENCIES",
                    "hold_reasons":sorted(set(hold)),
                    "linear_anchors":{JOINTS[j]:anchors[i,side,j] for j in deps if (i,side,j) in anchors},
                    "motion_guard_blocked":any(veto[i,side,j] for j in deps)}
            record={"video":vid,"frame":i,"t_s":float(time[i]),"side":s,
                    "segment":int(seg[i]),"tracker":r["trackerId"],"tracking_state":r["trackingState"],
                    "laterality_state":r["lateralityState"],"features":features}
            file.write(json.dumps(record,ensure_ascii=False,allow_nan=False,separators=(",",":"))+"\n")


JOINT_CONFIDENCE = 0.50


def tracked_quality(candidate):
    if candidate is None or candidate["keypoints"] is None:
        return 0.0
    points = np.asarray(candidate["keypoints"], dtype=float)[COCO]
    return float(np.mean((points[..., 2] >= JOINT_CONFIDENCE) & np.isfinite(points[..., :2]).all(axis=-1)))


def iou(a, b):
    if a is None or b is None:
        return 0.0
    a, b = np.array(a), np.array(b)
    intersection = np.maximum(np.minimum(a[2:], b[2:]) - np.maximum(a[:2], b[:2]), 0).prod()
    union = np.prod(a[2:] - a[:2]) + np.prod(b[2:] - b[:2]) - intersection
    return float(intersection / union) if union > 0 else 0.0


class Selector:
    """Keeps the first supported track; does not assign a new tracker ID to it."""

    def __init__(self, method, policy="conservative"):
        self.method = method
        self.policy = policy
        self.locked = None
        self.streak_id = None
        self.streak = 0
        self.last = None
        self.last_box = None

    def select(self, frame, sample, mapping):
        candidates = sample["candidates"]
        counts = len(candidates)
        entries = {c["candidateIndex"]: c for c in candidates}
        by_track = {track: entries[index] for index, track in mapping.items()}
        evidence = {
            "detections": counts, "linkedDetections": len(mapping),
            "detectors": [{"candidateIndex": c["candidateIndex"], "trackerId": mapping.get(c["candidateIndex"]),
                           "confidence": c["boxConfidence"], "jointAvailability": tracked_quality(c),
                           "boxNormalized": c["boxXyxyNormalized"],
                           "centerNormalized": [(c["boxXyxyNormalized"][i] + c["boxXyxyNormalized"][i+2])/2
                                                for i in range(2)] if c["boxXyxyNormalized"] else None,
                           "areaNormalized": ((c["boxXyxyNormalized"][2] - c["boxXyxyNormalized"][0])
                                              * (c["boxXyxyNormalized"][3] - c["boxXyxyNormalized"][1]))
                           if c["boxXyxyNormalized"] else None} for c in candidates],
            "lockedTrackerId": self.locked,
        }
        chosen, state, reason = None, "TRACK_LOST", None
        if not counts:
            self.streak = 0
            reason = "NO_DETECTION"
        elif self.method == "Baseline":
            if counts > 1:
                state, reason = "AUTO_AMBIGUOUS", "MULTIPLE_CANDIDATES"
            elif candidates[0]["keypoints"] is None:
                reason = "NO_KEYPOINTS"
            else:
                chosen, state = candidates[0], "FRAME_ONLY"
        elif counts > 1 and (self.policy == "conservative" or self.locked not in by_track):
            self.streak = 0
            state, reason = "AUTO_AMBIGUOUS", "MULTIPLE_CANDIDATES"
        elif self.locked is None:
            c = candidates[0]
            tid = mapping.get(c["candidateIndex"])
            if tid is None or tracked_quality(c) < 0.50:
                self.streak = 0
                reason = "NO_QUALIFYING_LINK"
            else:
                self.streak = self.streak + 1 if self.streak_id == tid else 1
                self.streak_id = tid
                evidence["qualifyingConsecutiveFrames"] = self.streak
                if self.streak >= 3:
                    self.locked = tid
                    chosen, state = c, "AUTO_TRACKED"
                else:
                    state, reason = "AUTO_AMBIGUOUS", "INITIAL_TRACK_NOT_STABLE"
        elif self.locked not in by_track:
            state, reason = "AUTO_AMBIGUOUS", "LOCKED_ID_MISSING_OR_NEW_ID"
        else:
            c = by_track[self.locked]
            overlap = iou(self.last_box, c["boxXyxyNormalized"])
            gap = frame - self.last - 1
            quality = tracked_quality(c)
            evidence.update(overlapWithLastAcceptedBox=overlap, gapFrames=gap, targetJointAvailability=quality)
            if quality < 0.50:
                reason = "LOW_TARGET_JOINT_AVAILABILITY"
            elif counts > 1 and (gap > 3 or overlap < 0.50):
                state, reason = "AUTO_AMBIGUOUS", "COMPETING_CANDIDATES_NEAR_RECONNECTION"
            elif gap > 0 and (gap > 30 or overlap < 0.40):
                state, reason = "AUTO_AMBIGUOUS", "RECONNECTION_NEEDS_REVIEW"
            elif gap == 0 and overlap < 0.20:
                state, reason = "AUTO_AMBIGUOUS", "ABRUPT_BOX_CHANGE"
            else:
                chosen, state = c, "AUTO_RECONNECTED" if gap else "AUTO_TRACKED"
        tracker = None
        if chosen is not None:
            tracker = mapping.get(chosen["candidateIndex"])
            self.last, self.last_box = frame, chosen["boxXyxyNormalized"]
        evidence["lockedTrackerId"] = self.locked
        evidence["acceptedAmidMultiple"] = chosen is not None and counts > 1
        return {
            "frameIndex": frame, "timestampSec": sample["time"],
            "candidateIndex": chosen["candidateIndex"] if chosen else None,
            "trackerId": tracker, "proposedPersonId": f"auto-track-{tracker}" if tracker is not None else None,
            "targetSelectionState": "AUTO_PROPOSED" if chosen else "WITHHELD",
            "trackingState": state, "trackingEvidence": evidence, "ambiguityReason": reason,
            "candidateKeypoints": chosen["keypoints"] if chosen else None,
            "lateralityState": "MODEL_LABELS_UNVERIFIED" if chosen else "UNOBSERVED",
            "source": "AUTOMATIC_RESEARCH_ONLY", "humanVerified": False,
        }


UNKNOWN, IN, OUT = -1, 0, 1


def state_series(values, baseline, thresholds, eligible):
    valid = np.isfinite(values) & np.isfinite(baseline[None, :]) & eligible[:, None]
    out = valid & (np.abs(values - baseline[None, :]) > thresholds)
    single = np.where(valid, np.where(out, OUT, IN), UNKNOWN)
    combined = np.where(out.any(axis=1), OUT, np.where(valid.all(axis=1), IN, UNKNOWN))
    return np.column_stack((single, combined))


def collect(states, estimated, frames, time, seg, focus, recovery, frame_period):
    """Keep observed in-range/out-of-range runs separate from the grouped event."""
    last = len(states)
    stop = np.r_[time[1:], time[-1]+frame_period]
    elapsed = np.clip(stop-time, 0, frame_period)
    cuts = np.r_[0, np.flatnonzero(seg[1:] != seg[:-1]) + 1, last]
    events = []
    for lo, hi in zip(cuts[:-1], cuts[1:], strict=True):
        if seg[lo] < 0:
            continue
        event = None
        normal_start = None
        uncertain_before = False
        for i in range(lo, hi):
            state = states[i]
            if state == OUT:
                if event is None:
                    event = {"startFrame": int(frames[i]), "start_s": float(time[i]),
                             "leftCensoredOrUnknown": bool(i == lo or uncertain_before),
                             "outFrames": 0, "outRuns": 0, "coreOutFrames": 0, "out_s": 0.0,
                             "unknownBeforeLastOut": 0, "unknownTailFrames": 0, "estimatedOutFrames": 0}
                if i == lo or states[i-1] != OUT:
                    event["outRuns"] += 1
                event["unknownBeforeLastOut"] += event["unknownTailFrames"]
                event["unknownTailFrames"] = 0
                event["outFrames"] += 1
                event["coreOutFrames"] += int(focus[i])
                event["out_s"] += float(elapsed[i])
                event["estimatedOutFrames"] += int(estimated[i])
                event["lastOutFrame"] = int(frames[i])
                event["lastOutSampleEnd_s"] = float(time[i]+elapsed[i])
                normal_start = None
                uncertain_before = False
            elif state == UNKNOWN:
                if event:
                    event["unknownTailFrames"] += 1
                normal_start = None
                uncertain_before = True
            else:
                uncertain_before = False
                if not event:
                    continue
                if normal_start is None:
                    normal_start = i
                if time[i]-time[normal_start] >= recovery - 1e-9:
                    event.update({"reentryFrame": int(frames[normal_start]),
                                  "reentry_s": float(time[normal_start]),
                                  "confirmedFrame": int(frames[i]), "confirmed_s": float(time[i]),
                                  "estimatedRecoveryFrames": int(estimated[normal_start:i+1].sum()),
                                  "rightCensored": False,
                                  "span_s": float(time[normal_start]-event["start_s"])})
                    events.append(event)
                    event, normal_start = None, None
        if event:
            event.update({"reentryFrame": int(frames[normal_start]) if normal_start is not None else None,
                          "reentry_s": float(time[normal_start]) if normal_start is not None else None,
                          "confirmedFrame": None, "confirmed_s": None,
                          "estimatedRecoveryFrames": int(estimated[normal_start:hi].sum())
                          if normal_start is not None else 0, "rightCensored": True,
                          "span_s": float((time[normal_start] if normal_start is not None
                                           else event["lastOutSampleEnd_s"])-event["start_s"])})
            events.append(event)
    return events


def temporal(values, t, seg, tolerance, reasons):
    states, deltas = [], []
    for i, value in enumerate(values):
        delta = None
        if not np.isfinite(value):
            state = "OBSERVATION_SUSPECT" if any(
                reason.startswith(("TEMPORAL", "STRUCTUR", "REVERSING_SPIKE")) for reason in (reasons[i] or [])
            ) else "OBSERVATION_UNCERTAIN"
        else:
            j = int(np.searchsorted(t, t[i] - .48 - 1e-9))
            block = values[j:i+1]
            connected = bool(np.all(seg[j:i+1] == seg[i]) and seg[i] >= 0)
            if i > 0 and seg[i-1] == seg[i] and np.isfinite(values[i-1]):
                delta = float(value - values[i-1])
            if delta is not None and abs(delta) > tolerance * .6:
                state = "SUDDEN_CHANGE_CANDIDATE"
            elif (t[i] - t[j] < .39 or not connected or not np.isfinite(block).all()
                  or np.any(np.diff(t[j:i+1]) > .06)):
                state = "INSUFFICIENT_WINDOW"
            else:
                first, middle, last = (float(np.median(part)) for part in np.array_split(block, 3))
                steps = np.diff([first, middle, last])
                if abs(last - first) >= tolerance * .5 and steps[0] * steps[1] > 0:
                    state = "DRIFT_CANDIDATE"
                elif np.ptp(block) < tolerance * .5:
                    state = "SMALL_VARIATION"
                else:
                    state = "VARIABLE_CANDIDATE"
        states.append(state)
        deltas.append(delta)
    return states, deltas


def event_shape(event):
    if event["outRuns"] > 1:
        return "REPEATED_OUT_RUNS_WITHIN_EVENT"
    if event["out_s"] >= .40 - 1e-9:
        return "SUSTAINED_OUT_CANDIDATE"
    if event["unknownBeforeLastOut"] or event["unknownTailFrames"]:
        return "SHORT_OBSERVED_WITH_GAP"
    if event["rightCensored"] and event["reentryFrame"] is None:
        return "SHORT_OBSERVED_CENSORED"
    return "TEMPORARY_OUT_CANDIDATE"


def assess(events_module, values, ref, tolerance, times, segments, period, eligible):
    frames = np.arange(len(times))
    tags = events_module.state_series(values[:, None], np.array([ref if ref is not None else np.nan]),
                                      np.array([tolerance]), eligible)[:, 0]
    directions = np.full(len(times), "UNAVAILABLE", dtype=object)
    directions[tags == events_module.IN] = "IN_RANGE"
    directions[(tags == events_module.OUT) & (values > (ref or 0))] = "OUT_ABOVE"
    directions[(tags == events_module.OUT) & (values < (ref or 0))] = "OUT_BELOW"
    # Split also when source timestamps have a hole, even if tracker segment IDs match.
    breaks = np.r_[True, (np.diff(times) > 1.5 * period) | (segments[1:] != segments[:-1])]
    contiguous = np.where(eligible & (segments >= 0), breaks.cumsum(), -1)
    found = events_module.collect(tags, np.zeros(len(times), bool), frames, times, contiguous, eligible, 1., period)
    return directions, found
