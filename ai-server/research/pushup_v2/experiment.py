"""Reproducible original-only comparison and research model artifact. Never deploys."""
from __future__ import annotations
import argparse,csv,json,random,sys,statistics
from pathlib import Path
import numpy as np
import xgboost as xgb
HERE=Path(__file__).resolve().parent
AI=HERE.parents[1]
sys.path.insert(0,str(AI))
from server.studio_features import features_from_pose as old_features
from features import SCHEMA,FEATURE_NAMES,features_from_pose

DEFAULT_ROOT=Path(r'C:\Users\M\Downloads\push_up\push_up')
MODEL_FILE='research-model.json'
MODEL_META='research-model-manifest.json'
PARAMS={"objective":"binary:logistic","eval_metric":"logloss","tree_method":"hist",
        "nthread":4,"seed":2026,"max_depth":2,"eta":.04,
        "min_child_weight":3,"reg_lambda":5.,"subsample":.9,"colsample_bytree":.9}
def load_original(root):
    with (root/'reviewed-labels-training.csv').open(encoding='utf-8-sig',newline='') as stream:
        rows=list(csv.DictReader(stream))
    if not rows:raise ValueError('NO_TRAINING_DATA')
    out=[]
    for row in rows:
        assert row['decision'] in ('allow','correct')
        pose=json.loads((root/'pose-10fps'/(row['id']+'.json')).read_text(encoding='utf-8'))
        orig,_=old_features(pose)
        new,quality=features_from_pose(pose)
        out.append({'id':row['id'],'subject':row['subjectId'],'view':row['cameraView'],
            'y':int(row['decision']=='correct'),'old':np.asarray(orig,np.float32),
            'geometry':new,'quality':quality})
    return out

def score(actual,estimated):
    y=np.asarray(actual,int);p=np.asarray(estimated,int)
    if len(y)==0:return None
    f=[]
    for c in (0,1):
        tp=int(((y==c)&(p==c)).sum())
        fp=int(((y!=c)&(p==c)).sum())
        fn=int(((y==c)&(p!=c)).sum())
        f.append(2*tp/max(1,2*tp+fp+fn))
    return {'count':len(y),'accuracy':round(float(np.mean(y==p)),4),
        'macroF1':round(float(np.mean(f)),4),
        'normalRecall':round(float(np.mean(p[y==0]==0)),4) if (y==0).any() else None,
        'badRecall':round(float(np.mean(p[y==1]==1)),4) if (y==1).any() else None,
        'falseAlarms':int(((y==0)&(p==1)).sum()),'missedBad':int(((y==1)&(p==0)).sum())}

def dm(rows,kind):
    features=np.vstack([z[kind] for z in rows]).astype(np.float32)
    return xgb.DMatrix(features,label=np.array([z['y'] for z in rows],int),missing=np.nan,
        feature_names=list(FEATURE_NAMES) if kind=='geometry' else None)

def fold_splits(rows):
    subjects=sorted({r['subject'] for r in rows})
    if len(subjects)<5:raise ValueError('NEED_5_INDEPENDENT_SUBJECTS')
    rng=random.Random(2026);rng.shuffle(subjects)
    folds=[subjects[i::5] for i in range(5)]
    for i in range(5):
        test=set(folds[i]);valid=set(folds[(i+1)%5])
        train=[r for r in rows if r['subject'] not in test|valid]
        validation=[r for r in rows if r['subject'] in valid]
        held=[r for r in rows if r['subject'] in test]
        assert not ({r['subject'] for r in train}&(test|valid))
        assert not ({r['subject'] for r in validation}&test)
        yield i,train,validation,held

def crossvalidate(rows,kind):
    predictions=[];model_sizes=[];folds=[]
    for i,train,validation,held in fold_splits(rows):
        m=xgb.train(PARAMS,dm(train,kind),num_boost_round=200,
                    evals=[(dm(validation,kind),'validation')],
                    early_stopping_rounds=25,verbose_eval=False)
        n=m.best_iteration+1
        model_sizes.append(n)
        pr=m.predict(dm(held,kind),iteration_range=(0,n))
        for row,risk in zip(held,pr):
            predictions.append({'id':row['id'],'subjectId':row['subject'],'view':row['view'],
                 'actual':row['y'],'risk':round(float(risk),6),
                 'predicted':int(risk>=.5),'fold':i})
        folds.append({'id':i,'trainSubjects':len({r['subject'] for r in train}),
            'validationSubjects':len({r['subject'] for r in validation}),
            'testSubjects':len({r['subject'] for r in held}),
            'testClips':len(held),'trees':n})
    metrics=score([z['actual'] for z in predictions],[z['predicted'] for z in predictions])
    byview={}
    for view in ('front','side','diagonal'):
        p=[z for z in predictions if z['view']==view]
        byview[view]=score([z['actual'] for z in p],[z['predicted'] for z in p])
    return {'metrics':metrics,'byView':byview,'predictions':predictions,
            'folds':folds,'medianBestTrees':int(statistics.median(model_sizes))}

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--root',type=Path,default=DEFAULT_ROOT)
    ap.add_argument('--output',type=Path,default=DEFAULT_ROOT/'geometry-v2')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    rows=load_original(args.root)
    old=crossvalidate(rows,'old')
    geom=crossvalidate(rows,'geometry')
    # Repeated model search on these subjects limits interpretation of comparisons.
    gates={'minAccuracy':.80,'minNormalRecall':.65,'minBadRecall':.90}
    candidate=geom['metrics']
    suitable=bool(candidate['accuracy']>=gates['minAccuracy'] and
        candidate['normalRecall']>=gates['minNormalRecall'] and
        candidate['badRecall']>=gates['minBadRecall'])
    summary={'status':'RESEARCH_ONLY_NOT_DEPLOYED','source':'originalReviewedOnly',
      'subjects':len({x['subject'] for x in rows}),'clips':len(rows),
      'featureSchema':SCHEMA,'featureNames':list(FEATURE_NAMES),
      'excludesClassifierInputs':['video_duration','sample_fps','pose_coverage','camera_view'],
      'protocol':'same subject-disjoint 5 folds, next fold validation, fixed 0.5 classifier threshold',
      'baseline':old,'geometryOnly':geom,'promotionCriteria':gates,
      'promotionEligible':False,'passMetricThresholdsOnly':suitable,
      'warnings':['No independent new-person validation data available',
          'Reused subject folds in many experiments; best CV result is selection-biased',
          'No Kaggle data used','Not related to deployed similarity-based pushup analyzer',
          'Do not commercial-train on unlabeled or license-uncleared clips']}
    (args.output/'comparison.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
    def sample_pair(before,after):
        a={p['id']:p for p in before['predictions']}
        b={p['id']:p for p in after['predictions']}
        fixed=sum(a[i]['actual']!=a[i]['predicted'] and b[i]['actual']==b[i]['predicted'] for i in a)
        regressed=sum(a[i]['actual']==a[i]['predicted'] and b[i]['actual']!=b[i]['predicted'] for i in a)
        return fixed,regressed
    fixes,regs=sample_pair(old,geom)
    print('BASELINE',old['metrics'])
    print('GEOMETRY_ONLY',geom['metrics'])
    print('PAIRED_FIXED',fixes,'REGRESSED',regs)
    # Research-only artifact uses all originals, ntrees selected from fold validation.
    ntrees=geom['medianBestTrees']
    model=xgb.train(PARAMS,dm(rows,'geometry'),num_boost_round=ntrees,verbose_eval=False)
    model.save_model(args.output/MODEL_FILE)
    manifest={'featureSchema':SCHEMA,'featureNames':list(FEATURE_NAMES),
       'modelType':'xgboost-binary-pushup-research','binaryClasses':['allow','correct'],
       'threshold':.5,'sampleCount':len(rows),'trainedSubjectIds':sorted({z['subject'] for z in rows}),
       'trainedVideoIds':[z['id'] for z in rows],
       'dataSource':'reviewed original data only','researchOnly':True,
       'independentTestPassed':False,'commercialRightsVerified':False,
       'boostingRounds':ntrees,'modelFile':MODEL_FILE,'promotionEligible':False}
    (args.output/MODEL_META).write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print('SAVED',args.output/'comparison.json',args.output/MODEL_META)
    if suitable:
        print('METRIC_GATE_PASSED_BUT_INDEPENDENT_HOLDOUT_REQUIRED')
    else:print('METRIC_GATE_FAILED_NO_DEPLOYMENT')
if __name__=='__main__':main()
