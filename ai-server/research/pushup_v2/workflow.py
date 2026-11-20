"""New-video intake and independent holdout evaluation for pushup geometry-v2.
Unreviewed clips are never assigned posture labels. Research-only model.
"""
from __future__ import annotations
import argparse,csv,hashlib,json,os,sys,tempfile
from pathlib import Path
import numpy as np
import xgboost as xgb
HERE=Path(__file__).resolve().parent
from experiment import DEFAULT_ROOT,MODEL_FILE,MODEL_META,score
from features import SCHEMA,FEATURE_NAMES,features_from_pose

ROOT=DEFAULT_ROOT
INBOX=ROOT/'external-candidates'/'new-pushup-video-inbox.jsonl'
OUTPUT=ROOT/'geometry-v2'/'independent-holdout-report.json'
VALID_LABELS=('allow','correct')
def sha256(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for piece in iter(lambda:stream.read(1024*1024),b''):h.update(piece)
    return h.hexdigest()
def read_jsonl(path):
    if not path.exists():return []
    return [json.loads(line) for line in path.read_text(encoding='utf-8-sig').splitlines() if line.strip()]
def write_jsonl(path,records):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp')
    tmp.write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in records),encoding='utf-8')
    os.replace(tmp,path)

def register(source,inbox):
    incoming=json.loads(source.read_text(encoding='utf-8-sig'))
    if not isinstance(incoming,list):raise ValueError('SOURCE_MANIFEST_NOT_ARRAY')
    existing=read_jsonl(inbox)
    seen={r['sha256'] for r in existing}
    added=0;duplicates=0;invalid=0
    for x in incoming:
        path=Path(x.get('path',''))
        if not path.is_file() or path.suffix.lower() not in ('.mp4','.mov','.avi','.mkv'):
            invalid+=1;continue
        filehash=sha256(path)
        if x.get('sha256')!=filehash:
            invalid+=1;continue
        if filehash in seen:
            duplicates+=1;continue
        # External action labels and rep-count ground truths are not form-quality ground truths.
        row={'id':x['id'],'videoPath':str(path.resolve()),'posePath':None,
             'subjectId':None,'cameraView':'unknown','exerciseType':x.get('exerciseType','unknown'),
             'label':None,'reviewStatus':'pending','reviewedBy':None,
             'sourceId':x.get('sourceDataset','unknown'),'sourceUrl':x.get('sourceUrl'),
             'declaredLicense':x.get('declaredLicense','UNKNOWN'),
             'rightsVerifiedForCommercialModel':False,
             'sourceGroupId':x.get('groupId') or None,
             'purpose':'unlabeled_ood_only','sha256':filehash}
        existing.append(row);seen.add(filehash);added+=1
    write_jsonl(inbox,existing)
    print('REGISTERED',added,'DUPLICATES',duplicates,'INVALID',invalid,
          'TOTAL',len(existing),'INBOX',inbox)
    return {'added':added,'duplicates':duplicates,'invalid':invalid,'total':len(existing)}

def extract_video_pose(video,out,model_file,max_seconds=0):
    import cv2
    from ultralytics import YOLO
    video=Path(video)
    cap=cv2.VideoCapture(str(video))
    if not cap.isOpened():raise ValueError('VIDEO_CANNOT_OPEN')
    fps=float(cap.get(cv2.CAP_PROP_FPS))
    width=float(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height=float(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if not (fps>9 and width>0 and height>0):
        cap.release();raise ValueError('INVALID_VIDEO_GEOMETRY_OR_FPS')
    model=YOLO(str(model_file))
    samples=[];batch=[];times=[]
    count=0;bucket=-1
    def flush():
        if not batch:return
        predicted=model.predict(batch,conf=.25,verbose=False,imgsz=640,batch=len(batch))
        for t,result in zip(times,predicted):
            if result.keypoints is None or len(result.keypoints)<1:
                samples.append({'time':round(t,3),'keypoints':None});continue
            scores=result.boxes.xyxy
            areas=(scores[:,2]-scores[:,0])*(scores[:,3]-scores[:,1])
            n=int(areas.argmax().item())
            xy=result.keypoints.xyn[n].cpu().numpy().tolist()
            conf=result.keypoints.conf
            c=conf[n].cpu().numpy().tolist() if conf is not None else [1.]*len(xy)
            if len(xy)!=17:raise ValueError('EXPECTED_17_COCO_JOINTS')
            points=[[round(float(a),5),round(float(b),5),round(float(v),4)]
                for (a,b),v in zip(xy,c)]
            samples.append({'time':round(t,3),'keypoints':points})
        batch.clear();times.clear()
    try:
        while True:
            ok,frame=cap.read()
            if not ok:break
            time=count/fps
            if max_seconds>0 and time>=max_seconds:break
            b=int(time*10+.5)
            if b!=bucket:
                bucket=b;batch.append(frame);times.append(time)
                if len(batch)>=12:flush()
            count+=1
        flush()
    finally:cap.release()
    if len(samples)<8:raise ValueError('INSUFFICIENT_POSE_FRAMES')
    valid=sum(bool(r.get('keypoints')) for r in samples)
    total=count/fps
    pose={'schemaVersion':1,'model':str(model_file),
          'aspectRatio':round(width/height,6),
          'videoDurationSeconds':round(total,3),'sampleFps':round(len(samples)/max(total,1e-5),3),
          'sampledFrames':len(samples),'validFrames':valid,'coverage':round(valid/len(samples),4),
          'samples':samples,'videoSha256':sha256(video),'extractionTruncated':max_seconds>0}
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(pose,ensure_ascii=False),encoding='utf-8')
    return len(samples)

def independent_evaluate(inbox,model_dir,output,extract_missing=False,pose_model=None):
    records=read_jsonl(inbox)
    config=json.loads((model_dir/MODEL_META).read_text(encoding='utf-8'))
    if config['featureSchema']!=SCHEMA or config['featureNames']!=list(FEATURE_NAMES):
        raise ValueError('MODEL_FEATURE_SCHEMA_MISMATCH')
    model=xgb.Booster()
    model.load_model(model_dir/MODEL_FILE)
    if model.num_features()!=len(FEATURE_NAMES):raise ValueError('MODEL_DIMENSION_MISMATCH')
    trained=set(config['trainedSubjectIds'])
    trainedvideo=set(config['trainedVideoIds'])
    seen=set();pred=[];skipped=[];changed=False
    for x in records:
        vid=x.get('id')
        if x.get('sha256') in seen:
            skipped.append({'id':vid,'reason':'duplicate_sha256'});continue
        seen.add(x.get('sha256'))
        if x.get('exerciseType')!='standard_pushup':
            skipped.append({'id':vid,'reason':'not_standard_pushup'});continue
        if x.get('reviewStatus')!='reviewed' or x.get('label') not in VALID_LABELS:
            skipped.append({'id':vid,'reason':'not_expert_reviewed'});continue
        subject=x.get('subjectId')
        if not isinstance(subject,str) or not subject.strip():
            skipped.append({'id':vid,'reason':'missing_subject_identity'});continue
        if subject in trained or vid in trainedvideo:
            skipped.append({'id':vid,'reason':'train_test_leakage'});continue
        vpath=Path(x.get('videoPath',''))
        if not vpath.is_file() or sha256(vpath)!=x.get('sha256'):
            skipped.append({'id':vid,'reason':'file_missing_or_hash_changed'});continue
        ppath=Path(x['posePath']) if x.get('posePath') else None
        if ppath is None or not ppath.is_file():
            if not extract_missing:
                skipped.append({'id':vid,'reason':'missing_pose_extract'});continue
            if pose_model is None or not pose_model.is_file():
                skipped.append({'id':vid,'reason':'pose_model_unavailable'});continue
            ppath=inbox.parent/'poses-v2'/(x['sha256']+'.json')
            try:
                extract_video_pose(vpath,ppath,pose_model)
                x['posePath']=str(ppath);changed=True
            except Exception as e:
                skipped.append({'id':vid,'reason':'pose_extract_failed:'+str(e)});continue
        try:
            pose=json.loads(ppath.read_text(encoding='utf-8'))
            if pose.get('videoSha256')!=x['sha256'] or pose.get('extractionTruncated'):
                raise ValueError('POSE_VIDEO_PROVENANCE_INVALID')
            feat,quality=features_from_pose(pose)
            risk=float(model.predict(xgb.DMatrix(feat.reshape(1,-1),
                feature_names=list(FEATURE_NAMES),missing=np.nan))[0])
            pred.append({'id':vid,'subjectId':subject,'view':x.get('cameraView','unknown'),
                'sourceId':x.get('sourceId','unknown'),'sourceGroupId':x.get('sourceGroupId') or subject,'truth':int(x['label']=='correct'),
                'predicted':int(risk>=float(config['threshold'])),
                'pCorrect':round(risk,6),'quality':quality,
                'license':x.get('declaredLicense'),'rightsVerified':x.get('rightsVerifiedForCommercialModel',False)})
        except Exception as e:
            skipped.append({'id':vid,'reason':'pose_invalid:'+str(e)})
    if changed:write_jsonl(inbox,records)
    unique_subjects={x['subjectId'] for x in pred}
    unique_groups={(x['sourceId'],x['sourceGroupId']) for x in pred}
    overall=score([x['truth'] for x in pred],[x['predicted'] for x in pred]) if pred else None
    perview={}
    for view in ('front','side','diagonal','unknown'):
        a=[x for x in pred if x['view']==view]
        if a:perview[view]=score([x['truth'] for x in a],[x['predicted'] for x in a])
    ready=len(unique_subjects)>=5 and len(unique_groups)>=5 and bool(pred) and len({x['truth'] for x in pred})==2
    report={'status':'INDEPENDENT_TEST_READY' if ready else 'INSUFFICIENT_NEW_REVIEWED_DATA',
      'externalOnly':True,'trainedSubjectsExcluded':True,'thresholdUnchanged':True,
      'reviewedScored':len(pred),'independentSubjects':len(unique_subjects),'independentSourceGroups':len(unique_groups),
      'unscored':len(skipped),'metrics':overall,'byView':perview,
      'passedDeploymentCriteria':False,'requiresMinIndependentSubjects':5,
      'warnings':['No scores for unreviewed or non-standard variants',
        'Correctness labels require human review; no inference from folder names',
        'Commercial usage needs separately verified rights and sufficient independent tests',
        'Research model cannot be promoted automatically'],
      'predictions':pred,'skipped':skipped}
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('EVALUATION',report['status'],'SCORED',len(pred),
          'INDEPENDENT_SUBJECTS',len(unique_subjects),'SKIPPED',len(skipped),'METRICS',overall)
    print('OUTPUT',output)
    return report

def main():
    a=argparse.ArgumentParser()
    commands=a.add_subparsers(dest='cmd',required=True)
    b=commands.add_parser('register')
    b.add_argument('--source',type=Path,required=True)
    b.add_argument('--inbox',type=Path,default=INBOX)
    c=commands.add_parser('evaluate')
    c.add_argument('--inbox',type=Path,default=INBOX)
    c.add_argument('--model-dir',type=Path,default=ROOT/'geometry-v2')
    c.add_argument('--output',type=Path,default=OUTPUT)
    c.add_argument('--extract-missing',action='store_true')
    c.add_argument('--pose-model',type=Path,default=Path(r'D:\academy\motionbook\yolo26n-pose.pt'))
    d=commands.add_parser('scan')
    d.add_argument('--video-dir',type=Path,required=True)
    d.add_argument('--source-id',default='local-review-batch')
    d.add_argument('--inbox',type=Path,default=INBOX)
    e=commands.add_parser('review')
    e.add_argument('--id',required=True)
    e.add_argument('--subject',required=True)
    e.add_argument('--view',required=True,choices=('front','side','diagonal'))
    e.add_argument('--label',required=True,choices=VALID_LABELS)
    e.add_argument('--reviewer',required=True)
    e.add_argument('--source-group')
    e.add_argument('--inbox',type=Path,default=INBOX)
    args=a.parse_args()
    if args.cmd=='register':
        register(args.source,args.inbox)
    elif args.cmd=='scan':
        from intake import scan
        scan(args.video_dir,args.inbox,args.source_id)
    elif args.cmd=='review':
        from intake import mark_reviewed
        mark_reviewed(args.inbox,args.id,args.subject,args.view,
                      args.label,args.reviewer,args.source_group)
    else:
        independent_evaluate(args.inbox,args.model_dir,args.output,
                             args.extract_missing,args.pose_model)
if __name__=='__main__':main()
