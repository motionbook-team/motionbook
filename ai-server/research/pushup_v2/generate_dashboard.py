"""Local HTML dashboard for completed data collection, research tests and independent gate."""
from pathlib import Path
import json,html
from urllib.parse import quote
ROOT=Path(r'C:\Users\M\Downloads\push_up\push_up')
comp=json.loads((ROOT/'geometry-v2/comparison.json').read_text(encoding='utf-8'))
new=json.loads((ROOT/'geometry-v2/independent-holdout-report.json').read_text(encoding='utf-8'))
hsi=json.loads((ROOT/'external-candidates/hsipu2-public/source-inventory.json').read_text(encoding='utf-8'))
videos=json.loads((ROOT/'external-candidates/pushupbench/source-manifest.json').read_text(encoding='utf-8'))
base=comp['baseline']['metrics'];geom=comp['geometryOnly']['metrics']
def p(x):return f'{100*x:.1f}%'
def esc(x):return html.escape(str(x),quote=True)
files=[]
for z in videos:
    uri='external-candidates/pushupbench/'+quote(Path(z['path']).name)
    files.append('<article><video controls preload="metadata" src="'+esc(uri)+'"></video><div class="body">'+
      '<strong>'+esc(Path(z['path']).stem)+'</strong><p>'+str(round(z['bytes']/1024/1024,1))+
      ' MB · 영상 재생 확인</p><p>자세 품질 라벨 없음 · 변형 푸시업</p></div></article>')
cards=''.join(files)
htmltext='''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MotionBook 푸시업 v2 연구 현황</title><style>
body{font:15px/1.65 system-ui,'Malgun Gothic',sans-serif;background:#f4f7fc;color:#192438;margin:0}
main{max-width:1100px;margin:auto;padding:36px 24px 60px}h1{font-size:28px;margin:0}
p{color:#4e5e72}h2{font-size:20px;margin:32px 0 14px}.subtitle{font-size:13px;color:#63748b}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:21px 0}
.stat,.panel,article{background:#fff;border:1px solid #e0e7ef;border-radius:12px}
.stat{padding:16px}.stat b{font-size:25px;display:block}.stat small{color:#6a7588}
.panel{padding:20px 24px}.warning{border-left:4px solid #cf9342;background:#fff8e9;padding:14px 18px;border-radius:6px}
table{width:100%;border-collapse:collapse}td,th{text-align:right;padding:12px 16px;border-bottom:1px solid #e6ebf2}
td:first-child,th:first-child{text-align:left}th{background:#edf2f8}
.media{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.media article{overflow:hidden}
video{display:block;background:#1d273a;width:100%;aspect-ratio:16/9}.body{padding:14px}
.body p{font-size:12px}.body strong{font-size:13px;overflow-wrap:anywhere}
.notes{font-size:13px;color:#50647b}.muted{color:#6b7a92}
@media(max-width:850px){.media{grid-template-columns:1fr 1fr}.stats{grid-template-columns:1fr 1fr}}
@media(max-width:580px){.media{grid-template-columns:1fr}}
</style></head><body><main>
<h1>MotionBook 푸시업 AI — 데이터 확보 및 모델 개선 현황</h1>
<p class="subtitle">2026년 11월 19일 · 학원 PC에서 실행한 연구 · 실제 서비스 모델 미변경</p>
<div class="stats">
<div class="stat"><b>2,853</b><small>별도 출처 관절 시퀀스</small></div>
<div class="stat"><b>3개</b><small>추가 확보 MP4 영상</small></div>
<div class="stat"><b>11개</b><small>자동 검증 테스트 통과</small></div>
<div class="stat"><b>0개</b><small>독립 정답 영상 확보</small></div>
</div>
<section class="panel"><h2 style="margin-top:0">새 모델 비교 — 기존 원본 136개</h2>
<table><thead><tr><th>방법</th><th>정확도</th><th>정상 판별률</th><th>교정 필요 판별률</th></tr></thead>
<tbody><tr><td>기존 모델</td><td>__BA__</td><td>__BN__</td><td>__BB__</td></tr>
<tr><td>영상 길이·촬영각도 표시 제거 모델</td><td>__GA__</td><td>__GN__</td><td>__GB__</td></tr></tbody></table>
<p class="warning"><b>배포 보류:</b> 새 모델은 메타데이터 변경에 영향을 받지 않지만 기존 영상에서 정상 자세를 모두 잘못 판단했습니다. 실제 서비스에는 적용하지 않았습니다.</p></section>
<h2>새로 확보한 외부 자료</h2>
<div class="panel"><p><b>HSiPu2</b> — 공개 저장소:
<a href="https://github.com/mindayao/HSiPu2">GitHub 자료 출처</a>.
푸시업 정상 678개, 비정상 2,175개가 포함된 <b>10프레임 관절 CSV 2,853개</b>를 저장했습니다.
자료 속에 원본 MP4 영상이 포함된 것은 아닙니다.</p>
<p class="notes">원본 기록 구분값은 fwcce1, fwcce2, fwcz2 세 가지로, 2,853명의 서로 다른 촬영자를 의미하지 않습니다.
라이선스는 저장소에 Apache-2.0으로 표시되지만 인물 영상 유래 데이터의 상업적 재사용 권리는 별도 확인해야 합니다.
따라서 기존 모델과 자동 혼합하지 않았습니다.</p></div>
<h2>추가 MP4 3개 · 재생 확인</h2>
<p>출처: <a href="https://huggingface.co/datasets/anonymousatom/pushupbench">PushUpBench</a>.
푸시업 변형 동작이며 자세 정답이 없어 검증 및 학습 집계에서는 제외했습니다.</p>
<div class="media">__VIDEOCARDS__</div>
<h2>새 영상 자동 검사</h2>
<div class="panel"><p>새 표준 푸시업 영상을 <b>incoming-new-videos</b> 폴더에 넣고,
프로젝트 폴더의 <b>RUN-NEW-VIDEO-CHECK.cmd</b>를 실행하면 중복 검사 및 새 영상 등록을 진행합니다.
사람이 정상/교정 필요를 확인한 영상에만 YOLO 관절 분석과 독립 모델 평가를 실행합니다.</p>
<p><b>평가 현황:</b> __REVIEWED__개 정답 검수 완료 · __PENDING__개 검수 또는 운동 유형 미충족 · 새로운 독립 촬영자 __SUBJECTS__명.
새로 검수된 서로 다른 촬영자 5명 이상, 정상과 비정상 모두 확보되기 전에는 성능 승인을 내리지 않습니다.</p>
<p class="notes">새 영상과 원본 학습 데이터의 촬영자 중복·파일 변조·관절 데이터 혼동을 차단하며,
평가 영상은 재학습에 자동으로 합치지 않습니다. 연구 모델이 기준을 통과하더라도 자동 배포하지 않습니다.</p></div>
<p class="muted">원본 작업은 보존했습니다. 저장소의 기존 미완료 변경 파일은 건드리지 않았습니다.</p>
</main></body></html>'''
text=htmltext.replace('__BA__',p(base['accuracy'])).replace('__BN__',p(base['normalRecall'])).replace('__BB__',p(base['badRecall']))
text=text.replace('__GA__',p(geom['accuracy'])).replace('__GN__',p(geom['normalRecall'])).replace('__GB__',p(geom['badRecall']))
text=text.replace('__VIDEOCARDS__',cards).replace('__REVIEWED__',str(new['reviewedScored']))
text=text.replace('__PENDING__',str(new['unscored'])).replace('__SUBJECTS__',str(new['independentSubjects']))
out=ROOT/'pushup-v2-research-status.html'
out.write_text(text,encoding='utf-8')
print('DASHBOARD_READY',out,'BYTES',out.stat().st_size,'VIDEOS',len(videos))
