"""Headless, timestamp-aligned video and feature chart generation."""
import subprocess
from pathlib import Path

import cv2
import numpy as np

from video_io import decode


WIDTH,HEIGHT,FOOTER = 960,540,196
OBS = [(192,234,164),(248,206,73)]
HELD = (87,155,255)
EST = (60,222,246)
WHITE = (242,242,233)
CONNECTIONS = ((0,1),(1,2),(0,3),(3,4),(4,5))


def label(canvas, text, x, y, color=WHITE, scale=.61, weight=1):
    cv2.putText(canvas,text,(x,y),cv2.FONT_HERSHEY_SIMPLEX,scale,color,weight,cv2.LINE_AA)


def annotated(image, i, frame, person, raw, clean, sources, evidence, channel):
    h,w = image.shape[:2]
    scale = min(WIDTH/w,HEIGHT/h)
    size = (round(w*scale),round(h*scale))
    x0,y0 = (WIDTH-size[0])//2,(HEIGHT-size[1])//2
    canvas = np.full((HEIGHT+FOOTER,WIDTH,3),[30,25,19],np.uint8)
    canvas[y0:y0+size[1],x0:x0+size[0]] = cv2.resize(image,size,interpolation=cv2.INTER_AREA)
    selected = person["candidateIndex"]

    def point(p):
        if not np.isfinite(p).all():
            return None
        x,y = (round(float(p[0])*scale)+x0,round(float(p[1])*scale)+y0)
        return (x,y) if x0<=x<x0+size[0] and y0<=y<y0+size[1] else None

    if selected is not None and person["segment"]>=0:
        indices = [[5,7,9,11,13,15],[6,8,10,12,14,16]]
        old = np.array(raw["candidates"][selected]["keypointsPx"])[indices]
        for side in (0,1):
            coords = [point(xy) for xy in clean[side]]
            for a,b in CONNECTIONS:
                if coords[a] and coords[b] and sources[side,a]==sources[side,b]=="RAW_YOLO26N":
                    cv2.line(canvas,coords[a],coords[b],OBS[side],2,cv2.LINE_AA)
            for j,xy in enumerate(coords):
                if xy:
                    if sources[side,j]=="RAW_YOLO26N":
                        cv2.circle(canvas,xy,4,OBS[side],-1,cv2.LINE_AA)
                    else:
                        cv2.circle(canvas,xy,5,EST,2,cv2.LINE_AA)
                else:
                    held = point(old[side,j,:2]) if old[side,j,2] >= .2 else None
                    if held:
                        cv2.drawMarker(canvas,held,HELD,cv2.MARKER_TILTED_CROSS,13,2,cv2.LINE_AA)
    elif raw["candidates"]:
        for c in raw["candidates"]:
            x,y,a,b = c["boxXyxyNormalized"]
            cv2.rectangle(canvas,(x0+round(x*size[0]),y0+round(y*size[1])),
                          (x0+round(a*size[0]),y0+round(b*size[1])),HELD,1,cv2.LINE_AA)

    def tag(s):
        return s.replace("_"," ").lower()

    def qtext(item):
        return f'{item["value"]:+.3f}' if item["value"] is not None else "withheld"

    q = channel["channels"]
    left,right = q["L.q"],q["R.q"]
    chosen = right if right["value"] is not None else left
    side = chosen["side"]
    hip = q[f"{side}.thetaHip"]
    rec = hip["recovery_initial"]
    if rec == "NO_EVENT":
        rec = hip["recovery_fixed"]
    label(canvas,f'PLANK RESEARCH   f{i}  {frame["time_s"]:.2f}s  |  {tag(frame["state"])}',18,HEIGHT+27,weight=2)
    prior = frame.get("possible_same_set_as")
    link = f" (may continue #{prior})" if prior is not None else ""
    label(canvas,f'Candidate #{frame["set_id"] or "-"}{link}  |  observed support {frame["candidate_elapsed_s"]:.2f}s  |  {tag(person["trackingState"])}',18,HEIGHT+55,scale=.55)
    label(canvas,f'q L {qtext(left)} / R {qtext(right)}   |   {side} fixed: {tag(chosen["fixed"])}   |   initial: {tag(chosen["initial"])}',
          18,HEIGHT+82,scale=.53)
    label(canvas,f'{side} hip stability: {tag(hip["stability"])}   |   recovery: {tag(rec)}',18,HEIGHT+108,scale=.53)
    label(canvas,tag(evidence["reason"])[:100],18,HEIGHT+134,EST if frame["set_id"] is None else WHITE,scale=.54)
    label(canvas,"Dots: model L/R   |   Orange X: held raw point   |   Yellow ring: interpolated   |   Research candidates",18,HEIGHT+164,OBS[1],.52)
    return canvas


def render(out, video, ffmpeg, meta, time, frames, tracks, raw, clean, sources, evidence, data):
    fps = float(np.clip(1/meta["period_s"],1,60))
    count = max(1,round(meta["duration_s"]*fps))
    index = np.clip(np.searchsorted(time,np.arange(count)/fps+1e-7,side="right")-1,0,len(time)-1)
    command = [str(ffmpeg),"-hide_banner","-loglevel","error","-n","-f","rawvideo","-pixel_format","bgr24",
               "-video_size",f"{WIDTH}x{HEIGHT+FOOTER}","-framerate",str(fps),"-i","pipe:0","-an",
               "-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-movflags","+faststart",str(out/"analysis.mp4")]
    still_index = next((i for i,f in enumerate(frames) if f["state"]=="ACTIVE" and f["time_s"]>=3.),len(time)//2)
    output_i = 0
    with subprocess.Popen(command,stdin=subprocess.PIPE) as encoder:
        try:
            for i,frame in decode(video,len(time)):
                copies = 0
                while output_i < count and index[output_i] == i:
                    output_i += 1
                    copies += 1
                if copies or i==still_index:
                    image = annotated(frame,i,frames[i],tracks[i],raw[i],clean[i],sources[i],evidence[i],data[i])
                    if copies:
                        encoder.stdin.write(image.tobytes()*copies)
                    if i==still_index:
                        ok,png = cv2.imencode(".png",image)
                        if ok:
                            png.tofile(str(out/"analysis-preview.png"))
        finally:
            encoder.stdin.close()
        if encoder.wait() or output_i != count:
            raise RuntimeError("FFmpeg did not encode all scheduled preview frames")
    return dict(output_fps=fps,output_frames=count,time_mapping="previous source PTS at each CFR output timestamp")


def graph(out, time, frames, axes, sets, events):
    from matplotlib.figure import Figure
    from matplotlib.backends.backend_agg import FigureCanvasAgg

    fig = Figure(figsize=(11,8),layout="constrained")
    FigureCanvasAgg(fig)
    panels = fig.subplots(4,1,sharex=True)
    for panel,key in zip(panels,("q","u","thetaHip","elbow_deg"),strict=True):
        for side,color in zip("LR",("#5671a8","#13746b")):
            selected = [r for r in axes if r["feature"]==key and r["side"]==side]
            observed = [r["value"] if r["trust"]=="OBSERVED_DEPENDENCIES" else np.nan for r in selected]
            estimated = [r["value"] if r["trust"]=="ESTIMATED_DEPENDENCY" else np.nan for r in selected]
            panel.plot(time,observed,color=color,label=f"Model {side}",linewidth=1.35)
            panel.scatter(time,estimated,s=7,c="#e4a82a")
        for s in sets:
            panel.axvspan(s["start_s"],s["last_support_s"],color="#89c5ac",alpha=.13)
        subset = [e for e in events if e["side"]=="R" and e["reference"]=="initial" and e["feature"]==key]
        for e in subset:
            panel.axvspan(e["start_s"],e["lastOutSampleEnd_s"],color="#d4804c",alpha=.30)
            if e["reentry_s"] is not None:
                panel.axvline(e["reentry_s"],color="#d4804c",linewidth=.7,ls=":")
        for i,frame in enumerate(frames):
            if frame["state"]=="UNOBSERVABLE" and i<len(time)-1:
                panel.axvspan(time[i],time[i+1],color="#8b8b98",alpha=.15,linewidth=0)
        panel.set_ylabel(key)
        panel.grid(alpha=.15)
    panels[0].legend(loc="upper right",ncol=2)
    panels[-1].set_xlabel("Original video presentation time (s)")
    fig.suptitle("Observed features | green: support candidate, grey: unobservable, orange: initial-reference excursion")
    fig.savefig(out/"features-timeseries.png",dpi=125)
