"""Constrained dynamic time warping with a path-length normalized average cost."""
import math

def frame_difference(a, b):
    common = set(a["angles"]) & set(b["angles"])
    if len(common) < 3:
        return None
    return sum(abs(a["angles"][key] - b["angles"][key]) for key in common) / len(common)


def aligned_difference(reference, user):
    n, m = len(reference), len(user)
    # Bound complexity and disallow implausibly large speed changes.
    if not n or not m or max(n, m) > 2.5 * min(n, m):
        raise ValueError("NOT_COMPARABLE")
    previous = [(math.inf, 0)] * (m+1)
    previous[0] = (0.0, 0)
    band = max(12, abs(n-m)+int(max(n,m)*0.35))
    for i in range(1, n+1):
        current = [(math.inf, 0)] * (m+1)
        center = i*m/n
        for j in range(max(1, int(center-band)), min(m, int(center+band))+1):
            diff = frame_difference(reference[i-1], user[j-1])
            if diff is None:
                continue
            cost, count = min(previous[j], current[j-1], previous[j-1], key=lambda x: x[0])
            if math.isfinite(cost):
                current[j] = (cost+diff, count+1)
        previous = current
    cost, steps = previous[m]
    if not math.isfinite(cost) or not steps:
        raise ValueError("NOT_COMPARABLE")
    return cost / steps
