"""Per-set reference comparisons and uncertainty-aware hypothetical events."""
import csv
import json

import numpy as np

import research_logic as r


TOL = {"q":.02,"u":.04,"thetaHip":6.,"alignment_deg":6.}
FIXED = {"q":0.,"thetaHip":180.,"alignment_deg":180.}
CORE = ("q","thetaHip")
DISPLAY = (*TOL,"elbow_deg")


def feature_rows(path):
    with path.open(encoding="utf-8") as stream:
        return [json.loads(row) for row in stream]


def feature_matrix(rows, names):
    def series(side):
        return [[row["features"][k] for k in names] for row in rows if row["side"] == side]
    return np.stack([series(s) for s in "LR"],axis=1)


def initial_reference(values, time, selected, threshold, period):
    for i in selected:
        if time[i]-time[selected[0]] > 1.5:
            break
        j = int(np.searchsorted(time,time[i]+.72-1e-8))
        if j >= len(time) or j > selected[-1] or time[j]-time[i] > .72+1.5*period:
            continue
        block = values[i:j+1]
        finite = block[np.isfinite(block)]
        if len(finite) < max(5,int(np.ceil(.8*len(block)))):
            continue
        if np.quantile(finite,.9)-np.quantile(finite,.1) <= threshold:
            return float(np.median(finite)),j
    return None,None


def cell_durations(time, period, duration):
    return np.clip(np.r_[time[1:],duration]-time,0,1.5*period)


def clean_reference(rows, time, frames, sets):
    if not sets:
        return {}
    # Expert videos use the same support gate. Empirical spread from direct observations only.
    longest = max(sets,key=lambda x:x["last_support_frame"]-x["observed_start_frame"])
    first,last = longest["start_confirmation_frame"],longest["last_support_frame"]
    result = {}
    for side in "LR":
        for k in TOL:
            values = [row["features"][k]["value"] for row in rows if
                      row["side"] == side and first <= row["frame"] <= last
                      and frames[row["frame"]]["state"] == "ACTIVE"
                      and row["features"][k]["status"] == "OBSERVED_DEPENDENCIES"]
            if len(values) >= 20:
                lower,upper = np.quantile(values,[.1,.9])
                result[(side,k)] = dict(center=float((lower+upper)/2),
                                         half_width=float((upper-lower)/2),
                                         n=len(values))
    return result


def csv_out(file, rows, fields=()):
    keys = list(dict.fromkeys([*fields,*(key for row in rows for key in row)]))
    with file.open("w",encoding="utf-8-sig",newline="") as stream:
        writer = csv.DictWriter(stream,fieldnames=keys)
        writer.writeheader()
        for row in rows:
            writer.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(list,dict)) else v for k,v in row.items()})


def analyze_sets(frames, sets, features, time, segment, info, goal, expert):
    n = len(time)
    period = info["period_s"]
    duration = cell_durations(time,period,info["duration_s"])
    matrix = feature_matrix(features,DISPLAY)
    observed = np.array([f["value"] if f["status"]=="OBSERVED_DEPENDENCIES" else np.nan
                         for f in matrix.flat],float).reshape(matrix.shape)
    active = np.array([f["state"] in ("START_CANDIDATE","ACTIVE") and f["set_id"] is not None for f in frames])
    core_idx = [DISPLAY.index(k) for k in CORE]
    complete = np.isfinite(observed[:,:,core_idx]).all(axis=2).any(axis=1)
    some = np.isfinite(observed).any(axis=(1,2))
    reference_rows, event_rows, axes = [],[],[]
    per_frame = [{"channels":{}, "feedback":[]} for _ in frames]
    for side_idx,side in enumerate("LR"):
        for k_idx,k in enumerate(DISPLAY):
            current = observed[:,side_idx,k_idx]
            tolerance = TOL.get(k,6.)
            stability, steps = r.temporal(current,time,segment,tolerance,
                                           [f["hold_reasons"] for f in matrix[:,side_idx,k_idx]])
            channels = []
            for i,item in enumerate(matrix[:,side_idx,k_idx]):
                result = dict(frame=i,time_s=float(time[i]),side=side,feature=k,
                    set_id=frames[i]["set_id"],exercise_state=frames[i]["state"],value=item["value"],
                    trust=item["status"], hold_reasons=item["hold_reasons"], dependency_source=item["dependency_source"],
                    stability=stability[i], step=steps[i], arbitrary_tolerance=tolerance,
                    fixed="NOT_ASSESSED",initial="NOT_ASSESSED",expert="NOT_ASSESSED",combined="NOT_ASSESSED",
                    recovery_fixed="NO_EVENT",recovery_initial="NO_EVENT",
                    recovery_expert="NO_EVENT",delta_initial=None,delta_fixed=None,delta_expert=None)
                channels.append(result)
                per_frame[i]["channels"][f"{side}.{k}"] = result
            if k in TOL:
                for cand in sets:
                    first,last = cand["observed_start_frame"],cand["span_last_frame"]
                    in_set = (np.arange(n)>=first) & (np.arange(n)<=last) & active
                    phase = np.flatnonzero(in_set & (segment == segment[first]))
                    ref_data = expert.get((side,k))
                    baseline, end = initial_reference(np.where(in_set,current,np.nan),time,phase,tolerance,period) if len(phase) else (None,None)
                    refs = (
                        ("fixed",FIXED.get(k),tolerance,None,"HYPOTHETICAL_GEOMETRY"),
                        ("initial",baseline,tolerance,end,"SAME_PERSON_EARLY_WINDOW"),
                        ("expert",ref_data["center"] if ref_data else None,
                         ref_data["half_width"] if ref_data else tolerance,None,
                         "SUPPLIED_VIDEO_P10_P90" if ref_data else "REFERENCE_NOT_AVAILABLE"),
                    )
                    for mode,ref,width,calibration_end,provenance in refs:
                        scope = in_set & (np.arange(n)>calibration_end if calibration_end is not None else True)
                        states,found = r.assess(r,current,ref,width,time,segment,period,scope)
                        ref_row = dict(set_id=cand["set_id"],side=side,feature=k,reference=mode,
                            center=ref,half_width=width,calibration_end_frame=calibration_end,provenance=provenance,
                            externally_validated=False,available_frames=int(np.sum(scope & (states!="UNAVAILABLE"))),
                            unavailable_frames=int(np.sum(scope & (states=="UNAVAILABLE"))),events=len(found))
                        reference_rows.append(ref_row)
                        for i in np.flatnonzero(scope):
                            channels[i][mode] = ("REFERENCE_UNAVAILABLE" if ref is None else states[i])
                            if ref is not None and np.isfinite(current[i]):
                                channels[i][f"delta_{mode}"] = float(current[i]-ref)
                        for e in found:
                            e.update(set_id=cand["set_id"],side=side,feature=k,reference=mode,
                                 shape=r.event_shape(e), classification="HYPOTHETICAL_EVENT")
                            e["reentry_delay_s"] = e["reentry_s"]-e["start_s"] if e["reentry_s"] is not None else None
                            event_rows.append(e)
                            start = e["startFrame"]
                            end_frame = e["confirmedFrame"]
                            stop = end_frame if end_frame is not None else int(e["lastOutFrame"])
                            if end_frame is None:
                                while stop+1<=last and segment[stop+1]==segment[start]:
                                    stop += 1
                            for i in range(start,stop+1):
                                state = states[i]
                                channels[i][f"recovery_{mode}"] = ("CONFIRMED_RULE" if i==end_frame else
                                    "REENTRY_CANDIDATE" if state=="IN_RANGE" else
                                    "OUT_OF_RANGE" if state.startswith("OUT") else "UNCERTAIN")
                            for i in range(stop+1,min(last+1,stop+2)):
                                if end_frame is None and channels[i][f"recovery_{mode}"]=="NO_EVENT":
                                    channels[i][f"recovery_{mode}"]="UNCERTAIN"
                    for i in np.flatnonzero(in_set):
                        channels[i]["combined"] = f'{channels[i]["fixed"]}|{channels[i]["initial"]}'
                for i,c in enumerate(channels):
                    if c["trust"] == "HELD_DEPENDENCY" and active[i] and k == "thetaHip":
                        per_frame[i]["feedback"].append(f"{side}: hip angle withheld")
                    if c["initial"].startswith("OUT"):
                        per_frame[i]["feedback"].append(f"{side} {k}: change relative to early hold")
            axes.extend(channels)

    def sum_time(mask):
        return round(float(duration[mask].sum()),6)

    for s in sets:
        lo,hi = s["observed_start_frame"],s["span_last_frame"]
        within = (np.arange(n)>=lo) & (np.arange(n)<=hi)
        limited = within & active & ~complete & some
        uncertain = within & np.array([f["state"] in ("UNCERTAIN","UNOBSERVABLE","OUT_OF_SCOPE") for f in frames])
        condition = "NO_GOAL"
        observed_s = sum_time(within & active)
        if goal:
            if observed_s > goal*.8 + 1e-8:
                condition = "OBSERVED_LOWER_BOUND_EXCEEDS_80_PERCENT"
            elif (s["start_status"]=="AFTER_RELEASE_CANDIDATE" and s["end_status"]=="RELEASE_CANDIDATE"
                  and not uncertain.any() and s["possible_same_set_as"] is None):
                condition = "OBSERVED_CANDIDATE_DOES_NOT_EXCEED_80_PERCENT"
            else:
                condition = "INDETERMINATE_BOUNDARY_OR_CONTINUITY"
        s.update(start_s=float(time[lo]),start_confirmation_s=float(time[s["start_confirmation_frame"]]),
                 end_candidate_s=float(time[s["end_frame"]]) if s["end_frame"] is not None else None,
                 last_support_s=float(time[s["last_support_frame"]]),span_observed_s=sum_time(within),
                 supported_candidate_s=observed_s, posture_core_observed_s=sum_time(within & active & complete),
                 partial_only_s=sum_time(limited), uncertain_s=sum_time(uncertain),
                 continuity_withheld_s=(sum_time(uncertain) if s["end_status"]=="CONTINUITY_UNCERTAIN" else 0.),
                 goal_s=goal,goal_research_check=condition,
                 hypothetical_events=sum(e["set_id"]==s["set_id"] for e in event_rows))
    cumulative = {}
    for i,frame in enumerate(frames):
        s = frame["set_id"]
        if s is not None and active[i]:
            cumulative[s] = cumulative.get(s,0.)+duration[i]
        frame["candidate_elapsed_s"] = round(cumulative.get(s,0.),3)
        frame["feedback"] = sorted(set(per_frame[i]["feedback"]))
    return reference_rows,event_rows,axes,per_frame
