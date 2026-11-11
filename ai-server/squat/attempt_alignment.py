"""Internal attempt identities shared by the squat pipeline."""

def basic_manifest(angles, report, result, source):
    frames = {row["time_seconds"]: row["frame"] for row in angles}
    detected = report.get("attempt_detection", {}).get("attempts", [])
    rows = []
    seen = set()
    for kind, windows, scores, end_key in (
        ("completed", report["repetitions"], result["repetitions"], "completed_seconds"),
        ("shallow", [row for row in detected if row["status"] == "shallow"
                     and row.get("end_seconds") is not None], result["shallow_attempts"], "end_seconds"),
    ):
        keys = ("start_seconds", "deepest_seconds", end_key)
        by_window = {tuple(row[key] for key in keys): row for row in scores}
        if len(by_window) != len(scores):
            raise ValueError("Duplicate scored attempt window.")
        for window in windows:
            start, bottom, end = (window[key] for key in keys)
            frame_ids = [frames[time] for time in (start, bottom, end)]
            if not frame_ids[0] <= frame_ids[1] <= frame_ids[2] or frame_ids[0] == frame_ids[2]:
                raise ValueError("Invalid attempt frame order.")
            identity = ":".join(map(str, frame_ids))
            if identity in seen:
                raise ValueError("Duplicate attempt frame identity.")
            seen.add(identity)
            scored = by_window.get((start, bottom, end), {})
            rows.append({
                "id": identity, "kind": kind, "score": scored.get("total_score"),
                "start_seconds": start, "deepest_seconds": bottom, "completed_seconds": end,
                "min_knee_angle_deg": window["min_knee_angle_deg"],
                "scoring_descent_start_seconds": scored.get("scoring_descent_start_seconds", start),
            })
    windows = sorted(tuple(map(int, row["id"].split(":"))) for row in rows)
    if any(current[0] < previous[2] for previous, current in zip(windows, windows[1:])):
        raise ValueError("Overlapping attempt windows.")
    return {
        "source": source, "attempts": rows,
        "incomplete_attempt_count": sum(row["status"] == "incomplete" for row in detected),
        "unassessable_attempt_count": sum(row["status"] == "unassessable" for row in detected),
    }
