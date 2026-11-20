"""Inspect HSiPu2 action-feature archive without pretending 10-frame CSVs are independent videos."""
from pathlib import Path
from zipfile import ZipFile
import io,csv,json,hashlib,collections
ROOT=Path(r'C:\Users\M\Downloads\push_up\push_up\external-candidates\hsipu2-public')
ZIP=ROOT/'HSiPu2.zip'
groups=collections.Counter()
prefixes=collections.defaultdict(collections.Counter)
frames=collections.Counter()
with ZipFile(ZIP) as z:
    names=[n for n in z.namelist() if n.endswith('.csv') and ('/fwcce/' in n or '/fwcz/' in n)]
    for name in names:
        bits=name.split('/')
        lab='normal' if 'standard'==bits[2] else 'bad'
        view='side' if bits[3]=='fwcce' else 'front'
        key=lab+'/'+view
        groups[key]+=1
        with z.open(name) as stream:
            data=list(csv.reader(io.TextIOWrapper(stream,encoding='utf-8-sig')))
        if len(data)>1:
            keyid=data[1][0].split('-')[0]
            prefixes[key][keyid]+=1
            frames[len(data)-1]+=1
manifest={'dataset':'HSiPu2',
 'sourceUrl':'https://github.com/mindayao/HSiPu2',
 'sourcePaper':'Zhang et al., HSiPu2, CVPR Workshops 2021',
 'repositoryLicense':'Apache-2.0',
 'rightsForCommercialModelSeparatelyVerified':False,
 'artifactType':'COCO17 joint-keypoint CSV sequences, not raw video files',
 'archivePath':str(ZIP),'sha256':hashlib.sha256(ZIP.read_bytes()).hexdigest(),
 'pushupSequenceCount':len(names),'classAndView':dict(groups),
 'groupPrefixesNotVerifiedAsIndividuals':{key:dict(n) for key,n in prefixes.items()},
 'framesPerSequence':dict(frames),'independentPeopleVerified':False,
 'eligibleAsIndependentFinalTest':False,
 'eligibleForAutomaticMergeIntoLegacy':False,
 'warnings':['10-frame sequences are highly overlapping excerpts, not independent video participants',
 'Source prefixes do not establish unique human identities',
 'Pose coordinate system and original camera aspect ratio are not documented as compatible with MotionBook',
 'Even if repository code license is Apache-2.0, commercial rights for human-image derivatives require review',
 'No artificial normal/bad video labels are generated'],
 'status':'INDEXED_QUARANTINED'}
(ROOT/'source-inventory.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print('INDEXED',len(names),'CLASS_VIEW',dict(groups))
print('GROUP_PREFIXES',{key:dict(n) for key,n in prefixes.items()})
print('FRAME_COUNTS',dict(frames))
print('OUTPUT',ROOT/'source-inventory.json')
