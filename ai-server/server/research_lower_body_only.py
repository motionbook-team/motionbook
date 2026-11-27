"""Conservative lower-body-only movement candidate in fixed-camera side footage.

Requires a nearly stationary shoulder/wrist, moving hip, planted ankle,
and small elbow movement. Distinct from validated rep-level error labels.
"""
import numpy as np
from scipy.signal import savgol_filter

CONF=.60
MIN_FRAMES=25
MIN_SHARE=.70
MIN_BODY_AXIS=.65
MIN_HIP_SPREAD=.12
MAX_SHOULDER_SPREAD=.035
MIN_MOTION_RATIO=3.5
MAX_HAND_ANCHOR=.05
MAX_FOOT_ANCHOR=.05
MAX_ELBOW_SPREAD=15.0


def _angle(a,b,c):
    x=a-b;y=c-b
    den=np.linalg.norm(x)*np.linalg.norm(y)
    if den < 1e-6:return float("nan")
    return float(np.rad2deg(np.arccos(np.clip(float(x@y)/den,-1,1))))


def lower_body_only_evidence(pose:dict)->dict:
    samples=pose.get("samples") or []
    aspect=float(pose.get("aspectRatio") or 1.)
    records=[]
    for i,sample in enumerate(samples):
        pts=np.asarray(sample.get("keypoints"),float)
        if pts.shape!=(17,3) or not np.isfinite(pts).all():
            continue
        xy=pts[:,:2].copy();xy[:,0]*=aspect
        side=[]
        for sh,el,wr,hip,ank in ((5,7,9,11,15),(6,8,10,12,16)):
            idx=[sh,el,wr,hip,ank]
            if min(pts[idx,2])<CONF:continue
            length=np.linalg.norm(xy[ank]-xy[sh])
            if length<.30 or abs(xy[ank,0]-xy[sh,0])/length<MIN_BODY_AXIS:
                continue
            elbow=_angle(xy[sh],xy[el],xy[wr])
            if not np.isfinite(elbow):continue
            side.append([
                xy[sh,1],xy[wr,1],xy[hip,1],xy[ank,1],length,elbow
            ])
        if side:
            records.append((i,np.median(side,axis=0)))
    n=len(records)
    total=len(samples)
    seen=n/max(total,1)
    result={
        "lowerBodyOnlySuspected":False,
        "visibleFrames":n,
        "visibleFraction":round(seen,4),
        "shoulderMotion":None,
        "hipMotion":None,
        "motionRatio":None,
        "handAnchorMotion":None,
        "footAnchorMotion":None,
        "verifiedAccuracy":False,
        "isRepetitionSpecific":False,
        "basis":"Hip moves while shoulder and planted hand/foot remain nearly stationary in side-like 2D view",
    }
    if n<MIN_FRAMES or seen<MIN_SHARE:return result
    indices=np.array([idx for idx,_ in records],float)
    vals=np.array([row for _,row in records])
    base=float(np.median(vals[:,4]))
    if not np.isfinite(base) or base<.30:return result
    # Normalize by one *fixed* length across the clip to avoid
    # manufactured motion caused by changing pose or camera scale.
    ys=vals[:,:4]/base
    elbow=vals[:,5]
    if len(ys)>=9:
        window=min(9,len(ys) if len(ys)%2 else len(ys)-1)
        ys=savgol_filter(ys,window,2,axis=0)
        elbow=savgol_filter(elbow,window,2)
    def span(v):
        return float(np.percentile(v,90)-np.percentile(v,10))
    shoulder=span(ys[:,0]-ys[:,1])
    hip=span(ys[:,2]-ys[:,3])
    hand=span(ys[:,1])
    foot=span(ys[:,3])
    elbow_swing=span(elbow)
    ratio=hip/max(shoulder,.001)
    suspected=bool(
        hip>=MIN_HIP_SPREAD and shoulder<=MAX_SHOULDER_SPREAD
        and ratio>=MIN_MOTION_RATIO
        and hand<=MAX_HAND_ANCHOR and foot<=MAX_FOOT_ANCHOR
        and elbow_swing<=MAX_ELBOW_SPREAD
    )
    result.update({
        "lowerBodyOnlySuspected":suspected,
        "shoulderMotion":round(shoulder,4),
        "hipMotion":round(hip,4),
        "motionRatio":round(ratio,3),
        "handAnchorMotion":round(hand,4),
        "footAnchorMotion":round(foot,4),
        "elbowMotionDegrees":round(elbow_swing,3),
    })
    return result
