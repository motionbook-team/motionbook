"""Experimental *severe* simultaneous arm-bend asymmetry in front-oriented videos.

Does not detect all asymmetry: camera projection, occlusion and mismatched
movements commonly make 2D elbow differences misleading.
"""
import numpy as np

CONF = .60
MIN_FRAMES = 18
MIN_VISIBLE_SHARE = .70
MIN_FRONT_WIDTH_RATIO = 1.50
MIN_MEDIAN_DIFF_DEG = 45.0
MIN_FRACTION_OVER_40 = .65
MIN_ARM_MOTION_DEG = 14.0


def _angle(a,b,c):
    x=a-b; y=c-b
    n=np.linalg.norm(x)*np.linalg.norm(y)
    if n < 1.e-6: return float("nan")
    return float(np.degrees(np.arccos(np.clip(float(x@y)/n,-1,1))))


def arm_asymmetry_evidence(pose:dict) -> dict:
    samples=pose.get("samples") or []
    aspect=float(pose.get("aspectRatio") or 1.)
    rows=[]
    for sample in samples:
        pts=np.asarray(sample.get("keypoints"),float)
        if pts.shape!=(17,3) or not np.isfinite(pts).all():
            continue
        ids=[5,6,7,8,9,10,11,12]
        if min(pts[ids,2])<CONF:
            continue
        xy=pts[:,:2].copy();xy[:,0]*=aspect
        torso=np.mean([np.linalg.norm(xy[5]-xy[11]),np.linalg.norm(xy[6]-xy[12])])
        if torso < .04:continue
        front_ratio=np.linalg.norm(xy[5]-xy[6])/torso
        l=_angle(xy[5],xy[7],xy[9])
        r=_angle(xy[6],xy[8],xy[10])
        if np.isfinite([l,r]).all():
            rows.append([l,r,front_ratio])
    n=len(rows)
    total=len(samples)
    seen=n/max(total,1)
    if n:
        arr=np.asarray(rows,float)
        diff=np.abs(arr[:,0]-arr[:,1])
        median_diff=float(np.median(diff))
        fraction_over=float(np.mean(diff>40.))
        front_ratio=float(np.median(arr[:,2]))
        motion_l=float(np.percentile(arr[:,0],90)-np.percentile(arr[:,0],10))
        motion_r=float(np.percentile(arr[:,1],90)-np.percentile(arr[:,1],10))
    else:
        median_diff=fraction_over=front_ratio=motion_l=motion_r=0.
    suspected=bool(
        n>=MIN_FRAMES and seen>=MIN_VISIBLE_SHARE
        and front_ratio>=MIN_FRONT_WIDTH_RATIO
        and median_diff>=MIN_MEDIAN_DIFF_DEG
        and fraction_over>=MIN_FRACTION_OVER_40
        and min(motion_l,motion_r)>=MIN_ARM_MOTION_DEG
    )
    return {
        "severeArmAsymmetrySuspected":suspected,
        "visibleFrames":n,
        "visibleFraction":round(seen,4),
        "medianElbowDifferenceDegrees":round(median_diff,3) if n else None,
        "fractionOver40Degrees":round(fraction_over,4),
        "frontOrientationRatio":round(front_ratio,4) if n else None,
        "leftMotionDegrees":round(motion_l,3) if n else None,
        "rightMotionDegrees":round(motion_r,3) if n else None,
        "verifiedAccuracy":False,
        "isRepetitionSpecific":False,
        "basis":"Simultaneously visible strongly unequal elbow flexion in a front-like 2D view",
    }
