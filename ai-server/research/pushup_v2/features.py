"""MotionBook push-up geometry-only v2 (research). No time, view or confidence inputs to classifier."""
from __future__ import annotations
import math
import numpy as np

SCHEMA = "pushup-geometry-only-v2"
CONF = .45
SIDES = ((5,7,9,11,13,15),(6,8,10,12,14,16))
CHANNELS = ("elbow","hip","shoulder","knee","line","hip_deviation","arm_straightness","elbow_asymmetry")
STATS = ("median","p10","p90","spread")
PHASE_CHANNELS = ("elbow","hip","line","hip_deviation","arm_straightness","elbow_asymmetry")
FEATURE_NAMES = tuple(f"{x}_{st}" for x in CHANNELS for st in STATS) + tuple(
    f"{phase}_{x}" for phase in ("top","bottom") for x in PHASE_CHANNELS
) + tuple(f"bottom_minus_top_{x}" for x in ("hip","line","hip_deviation","arm_straightness"))
assert len(FEATURE_NAMES)==48
assert not any(term in n for n in FEATURE_NAMES for term in ("duration","coverage","fps","view","frame_count","confidence"))

def angle(a,b,c):
    u=a-b
    v=c-b
    den=float(np.linalg.norm(u)*np.linalg.norm(v))
    if den<1e-8:return float("nan")
    return float(np.degrees(np.arccos(np.clip(np.dot(u,v)/den,-1,1))))

def geometry(frame,aspect):
    pts=frame.get("keypoints")
    if not isinstance(pts,list) or len(pts)!=17:return np.full(len(CHANNELS),np.nan)
    pts=np.asarray(pts,dtype=float)
    if pts.shape!=(17,3):return np.full(len(CHANNELS),np.nan)
    xy=pts[:,:2].copy()
    xy[:,0]*=aspect
    conf=pts[:,2]
    def ok(*indices):
        return all(np.isfinite(xy[i]).all() and np.isfinite(conf[i]) and conf[i]>=CONF for i in indices)
    sides=[]
    arms=[]
    for s,e,w,h,k,a in SIDES:
        z={}
        z["elbow"]=angle(xy[s],xy[e],xy[w]) if ok(s,e,w) else np.nan
        z["hip"]=angle(xy[s],xy[h],xy[k]) if ok(s,h,k) else np.nan
        z["shoulder"]=angle(xy[e],xy[s],xy[h]) if ok(e,s,h) else np.nan
        z["knee"]=angle(xy[h],xy[k],xy[a]) if ok(h,k,a) else np.nan
        z["line"]=angle(xy[s],xy[h],xy[a]) if ok(s,h,a) else np.nan
        if ok(s,h,a):
            axis=xy[a]-xy[s]
            den=float(axis@axis)
            z["hip_deviation"]=abs(float(axis[0]*(xy[h,1]-xy[s,1])-axis[1]*(xy[h,0]-xy[s,0])))/den if den>1e-8 else np.nan
        else:z["hip_deviation"]=np.nan
        if ok(s,e,w):
            den=float(np.linalg.norm(xy[s]-xy[e])+np.linalg.norm(xy[e]-xy[w]))
            z["arm_straightness"]=float(np.linalg.norm(xy[s]-xy[w]))/den if den>1e-8 else np.nan
        else:z["arm_straightness"]=np.nan
        sides.append(z)
        arms.append(z["elbow"])
    def median(values):
        a=np.asarray(values,dtype=float)
        a=a[np.isfinite(a)]
        return float(np.median(a)) if len(a) else np.nan
    result=[median([s[k] for s in sides]) for k in CHANNELS[:-1]]
    asym=abs(arms[0]-arms[1]) if all(np.isfinite(arms)) else np.nan
    result.append(asym)
    return np.asarray(result,dtype=float)

def robust_summary(series):
    a=np.asarray(series,float)
    a=a[np.isfinite(a)]
    if len(a)<4:return [np.nan]*4
    p10,p90=np.percentile(a,[10,90])
    return [float(np.median(a)),float(p10),float(p90),float(p90-p10)]

def features_from_pose(pose):
    if pose.get("schemaVersion")!=1 or not isinstance(pose.get("samples"),list):
        raise ValueError("POSE_SCHEMA_INVALID")
    samples=pose["samples"]
    if len(samples)<8:raise ValueError("TOO_FEW_FRAMES")
    aspect=float(pose.get("aspectRatio",0))
    if not (math.isfinite(aspect) and aspect>0):raise ValueError("ASPECT_INVALID")
    a=np.asarray([geometry(s,aspect) for s in samples],float)
    elbow=a[:,0]
    observed=np.isfinite(elbow)
    if observed.sum()<5:raise ValueError("ELBOW_INVISIBLE")
    low,high=np.percentile(elbow[observed],[20,80])
    top=(elbow>=high)&observed
    bottom=(elbow<=low)&observed
    def phase_median(mask,col):
        x=a[mask,CHANNELS.index(col)]
        x=x[np.isfinite(x)]
        return float(np.median(x)) if len(x)>=2 else np.nan
    basic=[v for i in range(len(CHANNELS)) for v in robust_summary(a[:,i])]
    top_values=[phase_median(top,c) for c in PHASE_CHANNELS]
    bottom_values=[phase_median(bottom,c) for c in PHASE_CHANNELS]
    diffs=[phase_median(bottom,c)-phase_median(top,c) for c in ("hip","line","hip_deviation","arm_straightness")]
    f=np.asarray(basic+top_values+bottom_values+diffs,dtype=np.float32)
    if f.shape!=(len(FEATURE_NAMES),):raise AssertionError("FEATURE_SCHEMA_MISMATCH")
    if np.isinf(f).any():raise ValueError("NON_FINITE_FEATURE")
    metadata={"frames":len(samples),"elbowVisibleFraction":round(float(observed.mean()),4),
      "hipDeviationVisibleFraction":round(float(np.isfinite(a[:,5]).mean()),4)}
    return f,metadata
