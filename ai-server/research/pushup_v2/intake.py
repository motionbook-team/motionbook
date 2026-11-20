"""Safe, reproducible local-video registration and explicit human review."""
from pathlib import Path
import hashlib,json,os

EXTS={'.mp4','.mov','.avi','.mkv'}
def digest(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()
def load(path):
    if not path.exists():return []
    return [json.loads(line) for line in path.read_text(encoding='utf-8-sig').splitlines() if line.strip()]
def save(path,rows):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp')
    tmp.write_text(''.join(json.dumps(row,ensure_ascii=False)+'\n' for row in rows),encoding='utf-8')
    os.replace(tmp,path)
def scan(video_dir,inbox,source_id):
    import cv2
    if not video_dir.is_dir():raise ValueError('VIDEO_DIR_NOT_FOUND')
    rows=load(inbox)
    seen={r['sha256'] for r in rows}
    new=duplicates=invalid=0
    paths=sorted(p for p in video_dir.rglob('*') if p.is_file() and p.suffix.lower() in EXTS)
    for video in paths:
        h=digest(video)
        if h in seen:duplicates+=1;continue
        cap=cv2.VideoCapture(str(video))
        try:
            ok=cap.isOpened()
            if ok:ok,_=cap.read()
            if not ok:invalid+=1;continue
        finally:cap.release()
        rows.append({'id':'local:'+h[:16],'videoPath':str(video.resolve()),
            'posePath':None,'sha256':h,'sourceId':source_id,'sourceUrl':None,
            'subjectId':None,'sourceGroupId':None,'cameraView':'unknown',
            'exerciseType':'pending_confirmation','label':None,
            'reviewStatus':'pending','reviewedBy':None,
            'declaredLicense':'UNKNOWN','rightsVerifiedForCommercialModel':False,
            'purpose':'new_video_pending_review'})
        seen.add(h);new+=1
    save(inbox,rows)
    print('SCANNED',len(paths),'ADDED',new,'DUPLICATE',duplicates,'INVALID',invalid,
          'TOTAL_INBOX',len(rows),'PATH',inbox)
    return {'added':new,'duplicates':duplicates,'invalid':invalid}

def mark_reviewed(inbox,id,subject,view,label,reviewer,source_group=None):
    if label not in ('allow','correct'):raise ValueError('INVALID_LABEL')
    if view not in ('front','side','diagonal'):raise ValueError('INVALID_VIEW')
    if not subject or not reviewer:raise ValueError('SUBJECT_AND_REVIEWER_REQUIRED')
    rows=load(inbox)
    matches=[r for r in rows if r['id']==id]
    if len(matches)!=1:raise ValueError('VIDEO_ID_NOT_UNIQUE_OR_MISSING')
    record=matches[0]
    if not Path(record['videoPath']).is_file() or digest(record['videoPath'])!=record['sha256']:
        raise ValueError('VIDEO_CHANGED_OR_MISSING')
    record.update({'subjectId':subject,'sourceGroupId':source_group or subject,
        'cameraView':view,'exerciseType':'standard_pushup',
        'label':label,'reviewStatus':'reviewed','reviewedBy':reviewer,
        'purpose':'external_heldout_test_only'})
    save(inbox,rows)
    print('REVIEWED',id,'LABEL',label,'SUBJECT',subject,'VIEW',view,
          'COMMERCIAL_RIGHTS_NOT_INFERRED')
