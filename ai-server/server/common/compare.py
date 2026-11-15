"""Evidence-based score and feedback. Score is similarity, not clinical correctness."""
from statistics import median, pstdev
from .align import aligned_difference
from .segments import kind, sample


def evaluate(reference, user):
    if kind(reference) != kind(user):
        raise ValueError("NOT_COMPARABLE")
    mode = kind(reference)
    if mode == "DYNAMIC":
        difference = aligned_difference(sample(reference), sample(user))
    else:
        reference_centers = {k: median(f["angles"][k] for f in reference if k in f["angles"])
                             for k in set().union(*(f["angles"] for f in reference))}
        user_centers = {k: median(f["angles"][k] for f in user if k in f["angles"])
                        for k in set().union(*(f["angles"] for f in user))}
        joints = set(reference_centers) & set(user_centers)
        if len(joints) < 3:
            raise ValueError("NOT_COMPARABLE")
        difference = sum(abs(reference_centers[k] - user_centers[k]) for k in joints) / len(joints)
        # Stability differences also matter in static movements.
        joint_stability = []
        for k in joints:
            ref = [f["angles"][k] for f in reference if k in f["angles"]]
            usr = [f["angles"][k] for f in user if k in f["angles"]]
            if len(ref) >= 5 and len(usr) >= 5:
                joint_stability.append(abs(pstdev(ref) - pstdev(usr)))
        if joint_stability:
            difference += 0.4 * median(joint_stability)
    # Calibration constant, subject to evaluation with real held-out videos.
    score = round(max(0, min(100, 100 * (1 - difference/90))), 1)
    return mode, difference, score
