"""최종 채점에 사용된 전문가 비교의 측정 차이를 설명합니다."""

import json
from pathlib import Path
from statistics import fmean


PREFIX = "전문가 비교 · "


def _measurement(item, field):
    value = item
    for key in field:
        value = value[key]
    if type(value) in (int, float) and 0 <= value < float("inf"):
        return value
    return None


def _metric_means(attempts, metric, fields):
    summaries = []
    for attempt in attempts:
        summary = attempt["items"].get(metric)
        if not summary or summary["valid"] is not True:
            continue
        score = _measurement(summary, ("score",))
        if score is None or score > 100:
            continue

        # 비교 코드와 같은 유효 쌍을 사용하고, 시도마다 동일한 비중을 둡니다.
        measurements = []
        for pair in attempt["pairs"]:
            if pair["comparable"] is not True:
                continue
            item = pair["items"].get(metric)
            if not item or item["valid"] is not True:
                continue
            values = tuple(_measurement(item, field) for field in fields)
            if None not in values:
                measurements.append(values)
        if measurements:
            summaries.append((score, *(fmean(values) for values in zip(*measurements, strict=True))))
    return tuple(fmean(values) for values in zip(*summaries, strict=True))


def _describe(final, comparison):
    if final["status"] != "calculated":
        return []
    common_ids = set(final["common_attempt_ids"])
    attempts = [
        row for row in comparison["attempt_alignment"]["attempts"]
        if row["id"] in common_ids and row["status"] == "comparable"
    ]
    messages = []
    # 상체 오차는 비교 단계에서 이미 좌우 방향을 보정한 값입니다.
    phase_errors = tuple(("phases", phase, "mean_absolute_error_deg") for phase in ("descent", "ascent"))
    for metric, label in (("knee_angle", "무릎 각도"), ("torso_tilt", "상체 기울기")):
        means = _metric_means(attempts, metric, phase_errors)
        if means:
            score, descent, ascent = means
            messages.append(f"{PREFIX}{label} 유사도 {score:.1f}점. 평균 각도 차이는 "
                            f"하강 {descent:.1f}°, 상승 {ascent:.1f}°였어요.")

    means = _metric_means(attempts, "depth", (("error",),))
    if means:
        score, depth = means
        messages.append(f"{PREFIX}깊이 유사도 {score:.1f}점. 최저점에서 엉덩이와 무릎의 상대 높이는 "
                        f"기준 영상과 평균 {depth:.1%}(허벅지 길이 기준) 차이가 났어요.")

    means = _metric_means(attempts, "timing", (("phases", "descent"), ("phases", "ascent")))
    if means:
        score, descent, ascent = means
        messages.append(f"{PREFIX}타이밍 유사도 {score:.1f}점. 평균 시간 차이는 하강 {descent:.1%}, "
                        f"상승 {ascent:.1%}였어요. 상승에는 다시 선 자세를 확인하는 시간이 포함돼요.")
    return messages


def load_expert_feedback(final_score_path):
    """저장된 비교 결과에서 문구를 만들고, 자료가 없으면 기본 결과만 사용할 수 있게 합니다."""
    final_path = Path(final_score_path)
    try:
        final = json.loads(final_path.read_bytes())
        comparison = json.loads(final_path.with_name("expert-comparison.json").read_bytes())
        return _describe(final, comparison)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return []
