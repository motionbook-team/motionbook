"""Track pose candidates conservatively and preserve the lineage of derived points."""
import json
from pathlib import Path

import numpy as np

import research_logic as r


class BoxTracks:
    """One-to-one overlap association with a short gap lifetime. IDs are hypotheses."""
    def __init__(self):
        self.last = {}
        self.next_id = 0

    def update(self, candidates, time):
        self.last = {tid:(box,t) for tid,(box,t) in self.last.items() if time-t <= .55}
        options = sorted((r.iou(c["boxXyxyNormalized"],box), c["candidateIndex"], tid)
                         for c in candidates for tid,(box,t) in self.last.items())
        mapped, used = {}, set()
        for overlap,index,tid in reversed(options):
            if overlap < .35:
                break
            if index not in mapped and tid not in used:
                mapped[index] = tid
                used.add(tid)
        for c in candidates:
            index = c["candidateIndex"]
            if index not in mapped:
                mapped[index] = self.next_id
                self.next_id += 1
            self.last[mapped[index]] = (c["boxXyxyNormalized"],time)
        return mapped


def lateral_spike(previous, points, visible):
    if previous is None:
        return False
    old, seen = previous
    common = (seen & visible).all(axis=0)
    if common.sum() < 3:
        return False
    scale = np.linalg.norm(points[:,0]-points[:,3],axis=1)
    if not np.isfinite(scale).all() or np.min(scale) < 5:
        return False
    direct = np.linalg.norm(points[:,common]-old[:,common],axis=-1).mean()
    swapped = np.linalg.norm(points[:,common]-old[::-1,common],axis=-1).mean()
    return bool(direct > .13*scale.mean() and swapped < .52*direct)


def track(raw, width, height, period):
    tracks = BoxTracks()
    selector = r.Selector("IOU_TRACKED")
    trackers, segments = [], np.full(len(raw),-1,int)
    pixels = np.full((len(raw),2,6,2),np.nan)
    reasons = np.full((len(raw),2,6),"IDENTITY_WITHHELD",dtype="<U42")
    confidence = np.full((len(raw),2,6),np.nan)
    last_i, segment, previous = -1,-1,None
    last_accept = None
    for i,row in enumerate(raw):
        now = row["time"]
        detections = row["candidates"]
        mapping = tracks.update(detections,now)
        if last_accept is not None and now-last_accept > 1.15 and selector.locked is not None:
            selector = r.Selector("IOU_TRACKED")
        decision = selector.select(i, {"candidates":detections,"time":now}, mapping)
        decision.pop("candidateKeypoints")
        if decision["candidateIndex"] is not None:
            candidate = detections[decision["candidateIndex"]]
            joint = np.array(candidate["keypointsPx"])[r.COCO]
            xy = joint[:,:,:2]
            visible = (joint[:,:,2] >= .50) & np.isfinite(joint).all(axis=-1)
            in_frame = ((xy >= 0) & (xy <= [width,height])).all(axis=-1)
            visible &= in_frame
            same = (
                i > 0 and last_i == i-1 and trackers[-1]["trackerId"] == decision["trackerId"]
                and now-raw[i-1]["time"] <= 1.5*period
            )
            if same and lateral_spike(previous,xy,visible):
                decision["lateralityState"] = "AUTO_LATERALITY_SUSPECT"
                reasons[i] = "LATERALITY_WITHHELD"
            else:
                if not same:
                    segment += 1
                last_i = i
                last_accept = now
                segments[i] = segment
                confidence[i] = joint[:,:,2]
                pixels[i,visible] = xy[visible]
                reasons[i] = np.where(visible,"RAW_YOLO26N",np.where(in_frame,"LOW_CONFIDENCE","OUT_OF_FRAME"))
                previous = xy,visible
        decision["segment"] = int(segments[i])
        decision["association"] = mapping
        trackers.append(decision)
    return trackers, segments, pixels, reasons, confidence


def construct_features(out, vid, trackers, time, segments, pixels, reasons):
    cues = r.cues(pixels,time,segments)
    masked, src = r.held(pixels,reasons,cues["shape"] & ~cues["progress"],"REVERSING_SPIKE_WITH_EDGE")
    corrected, source, veto, anchors = r.interpolate(masked,src,time,segments,r.LIMIT,
                                                       cues["neighbor_progress"],cues["scale"],True)
    values = r.geometry(corrected,r.pelvis_geometry,r.angles)
    with (out/"features.jsonl").open("w",encoding="utf-8") as f:
        r.feature_snapshot(f,vid,trackers,time,segments,values,source,veto,anchors)
    return masked, corrected, source, values
