"""Exploratory push-up pose features. No production model changes.

Scale-invariant body coordinates; robust phase summaries from per-frame poses.
Designed for 10 FPS COCO-17 YOLO pose samples.
"""
import math
import numpy as np
from scipy.signal import find_peaks, savgol_filter

CONF=.45
JOINTS = {
 'left':(5,7,9,11,13,15),
 'right':(6,8,10,12,14,16),
}
GEOM=['elbow','hip','shoulder','knee','line','wrist_shoulder','wrist_width',
      'elbow_l','elbow_r','elbow_asym','body_sag_abs','body_sag_signed',
      'hand_along_body','hand_cross_body','body_tilt','torso_body_ratio',
      'arm_extension_ratio','elbow_distance_body']
BASIC_STATS=['median','p10','p90','spread']
PHASE_CHANNELS=['elbow','hip','line','wrist_shoulder','wrist_width',
                'body_sag_abs','hand_along_body','hand_cross_body',
                'arm_extension_ratio','elbow_asym']
EXTRA=['arm_motion_p90_p10','arm_motion_over_25','arm_near_extended_fraction',
       'arm_below_100_fraction','arm_below_120_fraction',
       'body_sag_over_10pct','body_sag_over_20pct','relative_cycle_count',
       'elbow_motion_jitter','elbow_visibility','top_visibility','bottom_visibility',
       'phase_body_sag_change','phase_line_change']
FEATURE_NAMES = [f'{n}_{s}' for n in GEOM for s in BASIC_STATS]
FEATURE_NAMES += [f'{q}_{f}' for q in ('top','bottom') for f in PHASE_CHANNELS]
FEATURE_NAMES += [f'bottom_minus_top_{f}' for f in PHASE_CHANNELS]
FEATURE_NAMES += EXTRA

def angle2(a,b,c):
    a,b,c=np.asarray(a,dtype=float),np.asarray(b,dtype=float),np.asarray(c,dtype=float)
    u=a-b;v=c-b;den=np.linalg.norm(u)*np.linalg.norm(v)
    if den<1e-6:return np.nan
    return float(np.degrees(np.arccos(np.clip(np.dot(u,v)/den,-1,1))))

def length(a,b):
    return float(np.linalg.norm(np.asarray(a)-np.asarray(b)))

def safe_median(vals):
    x=np.asarray(vals,dtype=float)
    x=x[np.isfinite(x)]
    return float(np.median(x)) if len(x) else np.nan

def summary(vals):
    x=np.asarray(vals,dtype=float)
    x=x[np.isfinite(x)]
    if not len(x):return [np.nan]*4
    return [float(np.median(x)),float(np.percentile(x,10)),float(np.percentile(x,90)),
            float(np.percentile(x,90)-np.percentile(x,10))]

def frame_geometry(row,aspect):
    raw=row.get('keypoints')
    if not isinstance(raw,list) or len(raw)!=17:return [np.nan]*len(GEOM)
    pts=np.array(raw,dtype=float)
    xy=pts[:,:2].copy()
    xy[:,0]*=aspect
    conf=pts[:,2]
    def seen(*ids):return all(np.isfinite(xy[i]).all() and conf[i]>=CONF for i in ids)
    def calc(fn,*ids):
        if not seen(*ids):return np.nan
        return fn(*[xy[i] for i in ids])
    v={}
    for side,(s,e,w,h,k,a) in JOINTS.items():
        v[side+'_elbow']=calc(angle2,s,e,w)
        v[side+'_hip']=calc(angle2,s,h,k)
        v[side+'_shoulder']=calc(angle2,e,s,h)
        v[side+'_knee']=calc(angle2,h,k,a)
        v[side+'_line']=calc(angle2,s,h,a)
        def handratio(spt,wpt,hpt):
            torso=length(spt,hpt)
            return length(spt,wpt)/torso if torso>1e-4 else np.nan
        v[side+'_wrist_shoulder']=calc(handratio,s,w,h)
        def alignment(spt,hpt,apt):
            axis=apt-spt;den=np.dot(axis,axis)
            if den<1e-8:return (np.nan,np.nan,np.nan)
            relative=hpt-spt
            t=np.dot(relative,axis)/den
            projected=spt+t*axis
            signed=(axis[0]*relative[1]-axis[1]*relative[0])/den
            return abs(signed),signed,length(spt,hpt)/max(math.sqrt(den),1e-8)
        v[side+'_align']=alignment(xy[s],xy[h],xy[a]) if seen(s,h,a) else (np.nan,)*3
        def hand(spt,wpt,hpt,apt):
            body=apt-spt;den=np.dot(body,body)
            if den<1e-8:return (np.nan,np.nan)
            wrist=wpt-spt
            longitudinal=np.dot(wrist,body)/den
            cross=(body[0]*wrist[1]-body[1]*wrist[0])/den
            return (longitudinal,abs(cross))
        v[side+'_hand']=hand(xy[s],xy[w],xy[h],xy[a]) if seen(s,w,h,a) else (np.nan,np.nan)
        v[side+'_tilt']=abs(xy[a][1]-xy[s][1])/max(length(xy[s],xy[a]),1e-6) if seen(s,a) else np.nan
        v[side+'_arm_ratio'] = calc(lambda spt,ept,wpt: length(spt,wpt)/max(length(spt,ept)+length(ept,wpt),1e-6),s,e,w)
        v[side+'_elbow_body'] = calc(lambda spt,ept,apt: abs((apt[0]-spt[0])*(ept[1]-spt[1])-(apt[1]-spt[1])*(ept[0]-spt[0]))/max(np.dot(apt-spt,apt-spt),1e-6),s,e,a)
    def mean2(field):
        z=np.array([v['left_'+field],v['right_'+field]],dtype=float)
        return float(np.mean(z[np.isfinite(z)])) if np.isfinite(z).any() else np.nan
    d={'elbow':mean2('elbow'),'hip':mean2('hip'),'shoulder':mean2('shoulder'),
       'knee':mean2('knee'),'line':mean2('line'),
       'wrist_shoulder':mean2('wrist_shoulder'),'wrist_width':np.nan,
       'elbow_l':v['left_elbow'],'elbow_r':v['right_elbow'],
       'elbow_asym':abs(v['left_elbow']-v['right_elbow']) if np.isfinite([v['left_elbow'],v['right_elbow']]).all() else np.nan,
       'body_sag_abs':safe_median([v[s+'_align'][0] for s in ('left','right')]),
       'body_sag_signed':safe_median([v[s+'_align'][1] for s in ('left','right')]),
       'hand_along_body':safe_median([v[s+'_hand'][0] for s in ('left','right')]),
       'hand_cross_body':safe_median([v[s+'_hand'][1] for s in ('left','right')]),
       'body_tilt':mean2('tilt'),'torso_body_ratio':safe_median([v[s+'_align'][2] for s in ('left','right')]),
       'arm_extension_ratio':mean2('arm_ratio'),'elbow_distance_body':mean2('elbow_body')}
    if seen(5,6,9,10,11,12):
        length_torso=(length(xy[5],xy[11])+length(xy[6],xy[12]))/2
        if length_torso>1e-5:d['wrist_width']=length(xy[9],xy[10])/length_torso
    return [d[f] for f in GEOM]

def smoothed(a):
    values=np.asarray(a,dtype=float)
    finite=np.isfinite(values)
    if finite.sum()<6:return np.full_like(values,np.nan)
    interp=np.interp(np.arange(len(values)),np.flatnonzero(finite),values[finite])
    window=min(9,len(values) if len(values)%2 else len(values)-1)
    return savgol_filter(interp,window,2) if window>=5 else interp

def enhanced_features(pose):
    arr=np.asarray([frame_geometry(x,float(pose['aspectRatio'])) for x in pose['samples']],dtype=float)
    n=len(arr)
    result=[]
    for j in range(len(GEOM)):result.extend(summary(arr[:,j]))
    arm=smoothed(arr[:,GEOM.index('elbow')])
    finite=np.isfinite(arr[:,0])
    if np.isfinite(arm).sum()>=8:
        p20,p80=np.percentile(arm,[20,80])
        bottom=(arm<=p20)&finite;top=(arm>=p80)&finite
    else:
        top=bottom=np.zeros(n,dtype=bool)
    def meanphase(mask,name):
        vec=arr[mask,GEOM.index(name)]
        return float(np.nanmedian(vec)) if np.isfinite(vec).any() else np.nan
    for mask in (top,bottom):
        result.extend([meanphase(mask,name) for name in PHASE_CHANNELS])
    t=[meanphase(top,name) for name in PHASE_CHANNELS]
    b=[meanphase(bottom,name) for name in PHASE_CHANNELS]
    result.extend(np.asarray(b)-np.asarray(t))
    observed_arm=arr[finite,0]
    swing=float(np.percentile(observed_arm,90)-np.percentile(observed_arm,10)) if len(observed_arm) else np.nan
    vals=arr[:,GEOM.index('body_sag_abs')]
    vals=vals[np.isfinite(vals)]
    def fraction(data,cond):
        return float(np.mean(cond(data))) if len(data) else np.nan
    if np.isfinite(arm).any():
        dips=find_peaks(-arm,prominence=25,distance=8)[0]
        cyclic=len(dips)/max(float(pose.get('videoDurationSeconds') or n/10),1e-6)
        jitter=float(np.mean(abs(np.diff(arm,2)))) if len(arm)>=3 else np.nan
    else:cyclic=jitter=np.nan
    result.extend([swing,float(swing>=25) if np.isfinite(swing) else np.nan,
        fraction(observed_arm,lambda x:x>=160),
        fraction(observed_arm,lambda x:x<100),
        fraction(observed_arm,lambda x:x<120),
        fraction(vals,lambda x:x>.10),
        fraction(vals,lambda x:x>.20),
        cyclic,jitter,float(finite.mean()),float(top.mean()),float(bottom.mean()),
        b[PHASE_CHANNELS.index('body_sag_abs')]-t[PHASE_CHANNELS.index('body_sag_abs')],
        b[PHASE_CHANNELS.index('line')]-t[PHASE_CHANNELS.index('line')]])
    assert len(result)==len(FEATURE_NAMES),(len(result),len(FEATURE_NAMES))
    return np.asarray(result,dtype=np.float32)
