"""2D support proxies and an auditable offline set state machine."""
import numpy as np

from research_logic import angles


START_SECONDS = 1.0
RELEASE_SECONDS = .45
MAX_UNKNOWN_SECONDS = .60
S,E,W,H,K,A = range(6)


def side_geometry(p):
    """Return evidence from direct points; missing evidence never votes to end."""
    shoulder, elbow, wrist, hip, knee, ankle = p
    trunk = hip-shoulder
    scale = np.linalg.norm(trunk)
    if not np.isfinite(scale) or scale < 10:
        return {}
    axis = ankle-shoulder
    axis_length = np.linalg.norm(axis)
    has_axis = np.isfinite(axis_length) and axis_length > .9*scale
    torso_vertical = abs(trunk[1])/scale
    forearm = wrist-elbow
    length = np.linalg.norm(forearm)
    arms = np.isfinite(length) and length > .10*scale
    elbow_angle = float(angles(shoulder-elbow,forearm)) if arms else None
    forearm_vertical = abs(forearm[1])/length if arms else None
    forearm_like = (elbow_angle is not None and 55 <= elbow_angle <= 126
                    and forearm_vertical <= .64 and (elbow[1]-shoulder[1]) >= .19*scale)
    straight_arm = (elbow_angle is not None and elbow_angle >= 146
                    and forearm_vertical >= .68 and (wrist[1]-shoulder[1]) > .45*scale)
    knee_angle = float(angles(hip-knee,ankle-knee)) if np.isfinite(p[[H,K,A]]).all() else None
    if knee_angle is not None and not np.isfinite(knee_angle):
        knee_angle = None
    low_axis = has_axis and abs(axis[1])/axis_length <= .49 and torso_vertical <= .60
    low_geometry = bool(forearm_like and low_axis and
                        abs(ankle[1]-elbow[1]) <= .67*scale and
                        np.dot(forearm,axis)/(length*axis_length) < .24)
    return dict(torso_px=float(scale), torso_vertical=float(torso_vertical),
                side_projection=bool(has_axis and abs(axis[0])/axis_length >= .84),
                elbow_deg=elbow_angle if elbow_angle is not None and np.isfinite(elbow_angle) else None,
                knee_deg=knee_angle, forearm_like=bool(forearm_like), low_geometry=low_geometry,
                straight_arm=bool(straight_arm), upright_release=bool(torso_vertical >= .75),
                kneeling_release=bool(forearm_like and knee_angle is not None and knee_angle < 134))


def signals(points, tracks, exercise):
    evidence = []
    for frame, track in zip(points,tracks,strict=True):
        sides = [side_geometry(p) for p in frame]
        result = "UNCERTAIN"
        reason = "SUPPORT_GEOMETRY_INCONCLUSIVE"
        selected = track["segment"] >= 0
        usable = [x for x in sides if x]
        proposed = [x for x in usable if x["low_geometry"]]
        scales = [x["torso_px"] for x in usable]
        # Forearm and a lifted leg can coexist; avoid forearm posture references in that case.
        spread = np.nan
        if scales and np.isfinite(frame[:,A]).all():
            spread = abs(frame[0,A,1]-frame[1,A,1])/float(np.median(scales))
        straight = sum(x["straight_arm"] for x in usable)
        if not selected or not usable:
            result, reason = "UNOBSERVABLE", track["ambiguityReason"] or "TARGET_OR_JOINTS_WITHHELD"
        elif exercise == "variant":
            result, reason = "VARIANT", "INPUT_DECLARED_VARIANT"
        elif straight >= 1 or (proposed and spread > .59):
            result, reason = "VARIANT", "NON_BASIC_OR_LEG_ASYMMETRY"
        elif not any(x["side_projection"] for x in usable):
            result, reason = "UNCERTAIN", "FORESHORTENED_OR_NON_LATERAL"
        else:
            knees = [x["knee_deg"] for x in proposed if x["knee_deg"] is not None]
            if knees and max(knees) >= 146:
                result, reason = "SUPPORT", "LOW_FOREARM_GEOMETRY_WITH_EXTENDED_LEG"
            elif knees and max(knees) >= 134:
                result, reason = "SOFT_SUPPORT", "FOREARM_GEOMETRY_WITH_BORDERLINE_KNEE"
            elif ((proposed and knees and max(knees) < 134) or
                  (usable and all(x["upright_release"] for x in usable))):
                result, reason = "RELEASE", "KNEE_FLEX_OR_UPRIGHT_PROXY"
        evidence.append(dict(signal=result,reason=reason,sides=sides,
                             ankle_vertical_spread=float(spread) if np.isfinite(spread) else None))
    return evidence


def split_sets(time, period, evidence, segments, track_ids=None):
    signal = [e["signal"] for e in evidence]
    frames = [dict(frame=i,time_s=float(t),state={
        "SUPPORT":"START_CANDIDATE","RELEASE":"PREPARATION","VARIANT":"OUT_OF_SCOPE",
        "SOFT_SUPPORT":"UNCERTAIN","UNCERTAIN":"UNCERTAIN","UNOBSERVABLE":"UNOBSERVABLE"}[signal[i]],set_id=None)
        for i,t in enumerate(time)]
    results = []
    start_i = None
    pending_release = None
    pending_unknown = None
    last = None
    unconfirmed_predecessor = None
    witnessed_release = False
    idle_release_start = None
    active = None

    def seal(end_i, end_reason, confirmation=None):
        nonlocal active, last, pending_unknown, pending_release, unconfirmed_predecessor, witnessed_release, start_i
        active.update(last_support_frame=last, span_last_frame=end_i, end_status=end_reason, end_frame=None)
        if end_reason == "RELEASE_CANDIDATE":
            active["end_frame"] = pending_release
            active["end_confirmed_frame"] = confirmation
            frames[end_i+1]["state"] = "END_CANDIDATE"
            witnessed_release = True
            unconfirmed_predecessor = None
        elif end_reason == "CONTINUITY_UNCERTAIN":
            unconfirmed_predecessor = active["set_id"]
            witnessed_release = False
        result_id = active["set_id"]
        for j in range(active["observed_start_frame"],end_i+1):
            frames[j]["set_id"] = result_id
        results.append(active)
        active,last,pending_unknown,pending_release = None,None,None,None
        # A new candidate must build its own support window after this one is sealed.
        start_i = None

    for i,sample in enumerate(signal):
        adjacent = i > 0 and time[i]-time[i-1] <= 1.5*period
        if not adjacent and i:
            if active is not None:
                seal(i-1,"CONTINUITY_UNCERTAIN")
            start_i = None
        if active is not None and sample in ("SUPPORT","SOFT_SUPPORT"):
            changed_id = track_ids is not None and track_ids[last] != track_ids[i]
            long_gap = i>last+1 and time[i]-time[last+1]>MAX_UNKNOWN_SECONDS+1e-8
            if changed_id or long_gap:
                seal(i-1,"CONTINUITY_UNCERTAIN")
        if active is not None:
            if sample in ("SUPPORT","SOFT_SUPPORT"):
                pending_release,pending_unknown = None,None
                last = i
                frames[i]["state"] = "ACTIVE"
                continue
            if sample == "RELEASE":
                pending_release = i if pending_release is None else pending_release
                pending_unknown = None
                if time[i]-time[pending_release] >= RELEASE_SECONDS-1e-8:
                    seal(pending_release-1,"RELEASE_CANDIDATE",i)
                else:
                    frames[i]["state"] = "INTERRUPTION_CANDIDATE"
                continue
            pending_release = None
            pending_unknown = last+1 if pending_unknown is None else pending_unknown
            if time[i]-time[pending_unknown] >= MAX_UNKNOWN_SECONDS-1e-8:
                seal(i,"CONTINUITY_UNCERTAIN")
            else:
                continue
        if sample == "RELEASE":
            if idle_release_start is None or not adjacent:
                idle_release_start = i
            if time[i]-time[idle_release_start] >= RELEASE_SECONDS-1e-8:
                witnessed_release = True
                unconfirmed_predecessor = None
            start_i = None
            continue
        idle_release_start = None
        if sample != "SUPPORT":
            start_i = None
        else:
            if start_i is None or not adjacent or segments[i] != segments[i-1]:
                start_i = i
            if time[i]-time[start_i] >= START_SECONDS-1e-8:
                start_status = ("AFTER_RELEASE_CANDIDATE" if witnessed_release else
                                "LEFT_CENSORED_CLIP" if time[start_i] <= .24 else "ONSET_UNCERTAIN")
                active = dict(set_id=len(results)+1, observed_start_frame=start_i,
                              start_confirmation_frame=i,start_status=start_status,
                              possible_same_set_as=unconfirmed_predecessor)
                last = i
                for j in range(start_i,i+1):
                    frames[j]["state"] = "START_CANDIDATE" if j == start_i else "ACTIVE"
                witnessed_release = False
    if active is not None:
        seal(len(time)-1,"RIGHT_CENSORED_CLIP")
    return frames,results
