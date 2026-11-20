"""Quick real public video smoke test: pose extraction only, no posture claim."""
from pathlib import Path
import json
import numpy as np
from workflow import extract_video_pose
from features import features_from_pose
ROOT=Path(r'C:\Users\M\Downloads\push_up\push_up\external-candidates\pushupbench')
VIDEO=ROOT/'36f0d07e_0716_box push-ups_[11].mp4'
OUTPUT=ROOT/'smoke-pose-6sec.json'
MODEL=Path(r'D:\academy\motionbook\yolo26n-pose.pt')
frames=extract_video_pose(VIDEO,OUTPUT,MODEL,max_seconds=6)
pose=json.loads(OUTPUT.read_text(encoding='utf-8'))
vec,q=features_from_pose(pose)
changed={**pose,'videoDurationSeconds':100,'sampleFps':2,'cameraView':'front','coverage':.0}
other,_=features_from_pose(changed)
assert np.array_equal(vec,other,equal_nan=True)
print('SMOKE_OK',frames,'features',len(vec),'finite',int(np.isfinite(vec).sum()),
      'quality',q,'output',OUTPUT,flush=True)
