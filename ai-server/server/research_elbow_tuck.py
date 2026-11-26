"""Conservative suspected tucked-elbow / rearward-hand setup in side-like 2D push-ups.

This detects a joint *configuration* seen in a reviewed sample, not proven
physical rib contact. View gates intentionally prevent front-view guesses.
"""
import numpy as np

MIN_CONF = .55
MIN_FRAMES = 15
MIN_VISIBLE_SHARE = .55
MIN_HORIZONTAL_AXIS = .70
MIN_BODY_LENGTH = .30
MIN_WRIST_ALONG = .85
MAX_ELBOW_ALONG = .65
MAX_ELBOW_LATERAL = .35


def elbow_tuck_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1.)
    values = []
    for sample in samples:
        k = np.asarray(sample.get("keypoints"), float)
        if k.shape != (17, 3) or not np.isfinite(k).all():
            continue
        xy = k[:, :2].copy()
        xy[:, 0] *= aspect
        sides = []
        for shoulder, elbow, wrist, hip, ankle in ((5, 7, 9, 11, 15), (6, 8, 10, 12, 16)):
            ids = (shoulder, elbow, wrist, hip, ankle)
            if min(k[list(ids), 2]) < MIN_CONF:
                continue
            body = xy[ankle] - xy[shoulder]
            body_len = np.linalg.norm(body)
            torso = xy[hip] - xy[shoulder]
            torso_len = np.linalg.norm(torso)
            if (body_len < MIN_BODY_LENGTH or torso_len < .05
                    or abs(body[0]) / body_len < MIN_HORIZONTAL_AXIS):
                continue
            to_elbow = xy[elbow] - xy[shoulder]
            to_wrist = xy[wrist] - xy[shoulder]
            elbow_along = float(np.dot(torso, to_elbow) / torso_len**2)
            wrist_along = float(np.dot(torso, to_wrist) / torso_len**2)
            lateral = abs(float(torso[0] * to_elbow[1] - torso[1] * to_elbow[0])) / torso_len**2
            sides.append([elbow_along, wrist_along, lateral])
        if sides:
            values.append(np.median(sides, axis=0))
    count = len(values)
    arr = np.asarray(values, float) if count else np.empty((0, 3), float)
    med = np.median(arr, axis=0) if count else [None, None, None]
    share = count / max(len(samples), 1)
    suspected = bool(
        count >= MIN_FRAMES and share >= MIN_VISIBLE_SHARE
        and med[1] >= MIN_WRIST_ALONG
        and med[0] <= MAX_ELBOW_ALONG
        and med[2] <= MAX_ELBOW_LATERAL
    )
    return {
        "elbowTuckedSuspected": suspected,
        "observedFrames": count,
        "visibleFraction": round(share, 4),
        "medianElbowAlongTorso": round(float(med[0]), 4) if count else None,
        "medianWristAlongTorso": round(float(med[1]), 4) if count else None,
        "medianElbowLateralOffset": round(float(med[2]), 4) if count else None,
        "verifiedAccuracy": False,
        "isRepetitionSpecific": False,
        "basis": "Sustained projected elbow and wrist arrangement near trunk on side-like 2D view",
    }
