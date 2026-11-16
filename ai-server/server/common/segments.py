"""Select static posture or motion-based comparison using observed pose change."""
from statistics import median


def kind(frames):
    spans = []
    for name in set().union(*(set(f["angles"]) for f in frames)):
        values = sorted(f["angles"][name] for f in frames if name in f["angles"])
        if len(values) >= max(6, int(len(frames) * 0.6)):
            p10, p90 = values[int((len(values)-1)*0.1)], values[int((len(values)-1)*0.9)]
            spans.append(p90 - p10)
    if len(spans) < 3:
        raise ValueError("NOT_COMPARABLE")
    return "DYNAMIC" if median(sorted(spans, reverse=True)[:2]) >= 22 else "STATIC"


def sample(frames, limit=120):
    if len(frames) <= limit:
        return frames
    return [frames[round(i * (len(frames)-1) / (limit-1))] for i in range(limit)]
