"""Regression checks for the research-only pose v2 and independent-video pipeline."""
import copy,json,tempfile,unittest
from pathlib import Path
import numpy as np
from features import FEATURE_NAMES,features_from_pose
from experiment import DEFAULT_ROOT,load_original,fold_splits
from workflow import register,independent_evaluate

ROOT=DEFAULT_ROOT
HERE=Path(__file__).resolve().parent
class PoseFeatureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pose=json.loads((ROOT/'pose-10fps'/'good/subject_001_push_up_good_side.mp4.json').read_text(encoding='utf-8'))

    def test_no_metadata_feature_inputs(self):
        banned=('duration','frame_count','sample_fps','fps','coverage','camera_view','confidence')
        self.assertEqual(len(FEATURE_NAMES),48)
        for name in FEATURE_NAMES:
            self.assertFalse(any(x in name for x in banned),(name,banned))

    def test_duration_view_and_fps_changes_have_no_effect(self):
        original,_=features_from_pose(self.pose)
        modified=copy.deepcopy(self.pose)
        modified['videoDurationSeconds']=101.0
        modified['sampleFps']=30
        modified['coverage']=0.1
        modified['cameraView']='front'
        modified['sourceFolder']='bad'
        for frame in modified['samples']:
            frame['time']+=1234.0
        other,_=features_from_pose(modified)
        np.testing.assert_array_equal(original,other)

    def test_16_9_coordinate_scaling_invariance(self):
        original,_=features_from_pose(self.pose)
        scaled=copy.deepcopy(self.pose)
        original_ratio=scaled['aspectRatio']
        scaled['aspectRatio']=original_ratio/1.5
        for frame in scaled['samples']:
            if not frame.get('keypoints'):continue
            for k in frame['keypoints']:
                k[0]*=1.5
        other,_=features_from_pose(scaled)
        np.testing.assert_allclose(original,other,rtol=0,atol=.0001,equal_nan=True)

    def test_unreliable_pose_rejected(self):
        broken=copy.deepcopy(self.pose)
        for item in broken['samples']:
            item['keypoints']=None
        with self.assertRaisesRegex(ValueError,'ELBOW_INVISIBLE'):
            features_from_pose(broken)

class TrainingProtocolTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows=load_original(ROOT)
    def test_136_originals_no_kaggle(self):
        self.assertEqual(len(self.rows),136)
        self.assertEqual(len({r['subject'] for r in self.rows}),24)
    def test_no_subject_overlap(self):
        for i,train,val,test in fold_splits(self.rows):
            a={x['subject'] for x in train}
            b={x['subject'] for x in val}
            c={x['subject'] for x in test}
            self.assertFalse(a&b or a&c or b&c)
            self.assertEqual(len(train)+len(val)+len(test),136)

class EvaluationSafetyTests(unittest.TestCase):
    def test_unreviewed_nonstandard_not_scored(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)/'result.json'
            report=independent_evaluate(ROOT/'external-candidates'/'new-pushup-video-inbox.jsonl',
                ROOT/'geometry-v2',out)
            self.assertEqual(report['reviewedScored'],0)
            self.assertGreaterEqual(report['unscored'],3)
            self.assertEqual(report['status'],'INSUFFICIENT_NEW_REVIEWED_DATA')
            self.assertIsNone(report['metrics'])

    def test_train_test_same_subject_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            d=Path(d)
            src=json.loads((ROOT/'external-candidates'/'pushupbench'/'source-manifest.json').read_text(encoding='utf-8'))
            rec=src[0]
            fake={'id':'new-labelled-video-1',
                  'videoPath':rec['path'],'posePath':str(ROOT/'pose-10fps'/'good/subject_001_push_up_good_side.mp4.json'),
                  'sha256':rec['sha256'],'exerciseType':'standard_pushup',
                  'reviewStatus':'reviewed','label':'allow',
                  'subjectId':'subject_001','cameraView':'side'}
            manifest=d/'input.jsonl'
            manifest.write_text(json.dumps(fake)+'\n',encoding='utf-8')
            report=independent_evaluate(manifest,ROOT/'geometry-v2',d/'result.json')
            self.assertEqual(report['reviewedScored'],0)
            self.assertEqual(report['skipped'][0]['reason'],'train_test_leakage')

    def test_import_idempotency(self):
        source=ROOT/'external-candidates'/'pushupbench'/'source-manifest.json'
        with tempfile.TemporaryDirectory() as d:
            inbox=Path(d)/'inbox.jsonl'
            first=register(source,inbox)
            second=register(source,inbox)
            self.assertEqual(first['added'],3)
            self.assertEqual(second['added'],0)
            self.assertEqual(second['duplicates'],3)
class IntakeWorkflowTests(unittest.TestCase):
    def test_scanner_is_idempotent_and_does_not_label(self):
        from intake import scan,load
        video_dir=ROOT/'external-candidates'/'pushupbench'
        with tempfile.TemporaryDirectory() as d:
            inbox=Path(d)/'scan.jsonl'
            a=scan(video_dir,inbox,'test-source')
            b=scan(video_dir,inbox,'test-source')
            self.assertEqual(a['added'],3)
            self.assertEqual(b['added'],0)
            self.assertEqual(b['duplicates'],3)
            self.assertTrue(all(x['label'] is None and x['reviewStatus']=='pending' for x in load(inbox)))

    def test_mismatched_video_pose_cannot_enter_evaluation(self):
        from intake import save
        src=json.loads((ROOT/'external-candidates'/'pushupbench'/'source-manifest.json').read_text(encoding='utf-8'))[0]
        with tempfile.TemporaryDirectory() as d:
            d=Path(d)
            row={'id':'fake-independent-video','videoPath':src['path'],
                'posePath':str(ROOT/'pose-10fps'/'good/subject_001_push_up_good_side.mp4.json'),
                'sha256':src['sha256'],'exerciseType':'standard_pushup','reviewStatus':'reviewed',
                'label':'allow','subjectId':'brand-new-person-unique','sourceId':'test',
                'sourceGroupId':'new-group','cameraView':'side'}
            manifest=d/'manifest.jsonl'
            save(manifest,[row])
            r=independent_evaluate(manifest,ROOT/'geometry-v2',d/'report.json')
            self.assertEqual(r['reviewedScored'],0)
            self.assertIn('POSE_VIDEO_PROVENANCE_INVALID',r['skipped'][0]['reason'])

if __name__=='__main__':
    unittest.main(verbosity=2)
