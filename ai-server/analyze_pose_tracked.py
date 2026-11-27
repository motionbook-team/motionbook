"""Research-only YOLO pose tracking. Keeps the selected person ID fixed and abstains on ambiguity.

This module does not modify analyze_pose.py or any production/service model.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import math
from pathlib import Path
from typing import Any

import cv2
try:
    from ultralytics import YOLO
except ImportError:
    YOLO = None

CORE = (5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)
SKELETON = ((5, 7), (7, 9), (6, 8), (8, 10), (5, 6), (5, 11),
            (6, 12), (11, 12), (11, 13), (13, 15), (12, 14), (14, 16))
MIN_KEYPOINT_CONFIDENCE = 0.30


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def choose_initial_target(
    candidates: list[dict[str, Any]],
    initial_person_index: int | None = None,
    target_track_id: int | None = None,
) -> tuple[int | None, str]:
    """Choose only an explicit candidate or a single unambiguous person."""
    if target_track_id is not None:
        return int(target_track_id), "explicit_track_id"
    if initial_person_index is not None:
        if initial_person_index < 0 or initial_person_index >= len(candidates):
            raise ValueError(
                f"INITIAL_PERSON_INDEX_OUT_OF_RANGE: got {initial_person_index}, "
                f"but only {len(candidates)} tracked people are present"
            )
        track_id = candidates[initial_person_index].get("trackId")
        if track_id is None:
            return None, "selected_detection_has_no_track_id"
        return int(track_id), "explicit_initial_person_index"
    if len(candidates) == 1 and candidates[0].get("trackId") is not None:
        return int(candidates[0]["trackId"]), "single_person_auto"
    if len(candidates) > 1:
        return None, "manual_selection_required"
    return None, "waiting_for_person"


def status_for_target(
    selected_track_id: int | None,
    found: bool,
    missing_samples: int,
    max_occlusion_samples: int,
) -> tuple[str, int]:
    """Conservative status transition; never adopts a replacement track ID."""
    if selected_track_id is None:
        return ("AMBIGUOUS" if found else "LOST"), missing_samples
    if found:
        return ("REACQUIRED" if missing_samples > 0 else "TRACKING"), 0
    next_missing = missing_samples + 1
    return ("OCCLUDED" if next_missing <= max_occlusion_samples else "LOST"), next_missing


def _to_numpy(value):
    return None if value is None else value.detach().cpu().numpy()


def extract_candidates(result) -> list[dict[str, Any]]:
    boxes = result.boxes
    if boxes is None or len(boxes) == 0:
        return []
    xyxy = _to_numpy(boxes.xyxy)
    ids = _to_numpy(boxes.id)
    conf = _to_numpy(boxes.conf)
    points = result.keypoints
    xy_norm = _to_numpy(points.xyn) if points is not None else None
    kp_conf = _to_numpy(points.conf) if points is not None and points.conf is not None else None

    found = []
    for index, box in enumerate(xyxy):
        x1, y1, x2, y2 = [float(v) for v in box]
        track_id = int(ids[index]) if ids is not None else None
        candidate = {
            "trackId": track_id,
            "ultralyticsTrackId": track_id,
            "bbox": [round(x1, 2), round(y1, 2), round(x2, 2), round(y2, 2)],
            "detectionConfidence": round(float(conf[index]), 4) if conf is not None else None,
            "area": round(max(0.0, x2 - x1) * max(0.0, y2 - y1), 2),
            "_index": index,
        }
        if xy_norm is not None and index < len(xy_norm):
            coords = xy_norm[index]
            scores = kp_conf[index] if kp_conf is not None else [1.0] * len(coords)
            candidate["_keypoints"] = [
                [round(float(x), 6), round(float(y), 6), round(float(score), 4)]
                for (x, y), score in zip(coords, scores)
            ]
            candidate["visibleCore"] = sum(
                1 for joint in CORE if joint < len(scores) and float(scores[joint]) >= MIN_KEYPOINT_CONFIDENCE
            )
        else:
            candidate["_keypoints"] = None
            candidate["visibleCore"] = 0
        found.append(candidate)
    found.sort(key=lambda x: x["area"], reverse=True)
    return found


def _public_candidate(candidate: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in candidate.items() if not k.startswith("_")}


class FallbackIdentityTracker:
    """Conservative bbox + appearance association when Ultralytics returns no IDs."""
    def __init__(self, max_missing: int = 5):
        self.max_missing = max_missing
        self.next_id = 1
        self.tracks: dict[int, dict[str, Any]] = {}

    @staticmethod
    def _histogram(frame, bbox):
        height, width = frame.shape[:2]
        x1, y1, x2, y2 = [int(round(v)) for v in bbox]
        x1, x2 = max(0, x1), min(width, x2)
        y1, y2 = max(0, y1), min(height, y2)
        crop = frame[y1:y2, x1:x2]
        if crop.size == 0:
            return None
        crop = cv2.resize(crop, (48, 64), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [16, 8], [0, 180, 0, 256])
        cv2.normalize(hist, hist, alpha=1.0, norm_type=cv2.NORM_L1)
        return hist

    @staticmethod
    def _iou(a, b):
        ax1, ay1, ax2, ay2 = a
        bx1, by1, bx2, by2 = b
        x1, y1 = max(ax1, bx1), max(ay1, by1)
        x2, y2 = min(ax2, bx2), min(ay2, by2)
        intersection = max(0.0, x2 - x1) * max(0.0, y2 - y1)
        area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
        area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
        union = area_a + area_b - intersection
        return intersection / union if union > 0 else 0.0

    def _cost(self, frame, candidate, track):
        box = candidate["bbox"]
        old_box = track["bbox"]
        iou = self._iou(box, old_box)
        h, w = frame.shape[:2]
        acx, acy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        bcx, bcy = (old_box[0] + old_box[2]) / 2, (old_box[1] + old_box[3]) / 2
        distance = math.hypot((acx - bcx) / max(w, 1), (acy - bcy) / max(h, 1))
        area_a = max(1.0, candidate["area"])
        area_b = max(1.0, track["area"])
        size_ratio = min(area_a, area_b) / max(area_a, area_b)
        hist = self._histogram(frame, box)
        hist_score = 0.0
        if hist is not None and track.get("hist") is not None:
            hist_score = float(cv2.compareHist(hist, track["hist"], cv2.HISTCMP_CORREL))
        appearance_distance = max(0.0, min(1.0, (1.0 - hist_score) / 2.0))
        cost = 0.45 * (1.0 - iou) + 0.25 * min(distance / 0.25, 1.0) + 0.15 * (1.0 - size_ratio) + 0.15 * appearance_distance
        plausible = iou >= 0.03 or (distance <= 0.10 and size_ratio >= 0.35 and hist_score >= 0.05)
        return cost, plausible, hist

    def assign(self, frame, candidates):
        active = {tid: tr for tid, tr in self.tracks.items() if tr["missing"] <= self.max_missing}
        scored = []
        feature_cache = {}
        for di, candidate in enumerate(candidates):
            for tid, track in active.items():
                cost, plausible, hist = self._cost(frame, candidate, track)
                feature_cache[(di, tid)] = hist
                if plausible and cost <= 0.68:
                    scored.append((cost, di, tid))
        scored.sort()
        used_detections, used_tracks = set(), set()
        for pos, (cost, di, tid) in enumerate(scored):
            if di in used_detections or tid in used_tracks:
                continue
            alternatives = [x[0] for x in scored if x[1] == di and x[2] != tid and x[2] not in used_tracks]
            if alternatives and alternatives[0] - cost < 0.06:
                candidates[di]["trackId"] = None
                candidates[di]["associationMethod"] = "bbox_histogram"
                candidates[di]["associationStatus"] = "AMBIGUOUS"
                candidates[di]["associationCost"] = round(cost, 4)
                used_detections.add(di)
                continue
            candidate = candidates[di]
            hist = feature_cache.get((di, tid))
            if hist is None:
                hist = self._histogram(frame, candidate["bbox"])
            candidate["trackId"] = tid
            candidate["associationMethod"] = "bbox_histogram"
            candidate["associationStatus"] = "MATCHED"
            candidate["associationCost"] = round(cost, 4)
            self.tracks[tid] = {
                "bbox": candidate["bbox"], "area": candidate["area"],
                "hist": hist, "missing": 0,
            }
            used_detections.add(di)
            used_tracks.add(tid)
        for tid, track in active.items():
            if tid not in used_tracks:
                track["missing"] += 1
        for di, candidate in enumerate(candidates):
            if di in used_detections:
                continue
            tid = self.next_id
            self.next_id += 1
            candidate["trackId"] = tid
            candidate["associationMethod"] = "bbox_histogram"
            candidate["associationStatus"] = "NEW"
            candidate["associationCost"] = 0.0
            self.tracks[tid] = {
                "bbox": candidate["bbox"], "area": candidate["area"],
                "hist": self._histogram(frame, candidate["bbox"]), "missing": 0,
            }


def _draw_overlay(frame, candidates, chosen, status, writer):
    canvas = frame.copy()
    height, width = canvas.shape[:2]
    chosen_id = chosen.get("trackId") if chosen else None
    for item in candidates:
        x1, y1, x2, y2 = [int(round(v)) for v in item["bbox"]]
        is_target = chosen_id is not None and item.get("trackId") == chosen_id
        color = (40, 190, 90) if is_target else (80, 150, 230)
        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
        label = f"ID {item.get('trackId') if item.get('trackId') is not None else '?'}"
        cv2.putText(canvas, label, (x1, max(18, y1 - 7)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2, cv2.LINE_AA)
        if is_target and item.get("_keypoints"):
            pts = item["_keypoints"]
            for a, b in SKELETON:
                if a < len(pts) and b < len(pts) and pts[a][2] >= MIN_KEYPOINT_CONFIDENCE and pts[b][2] >= MIN_KEYPOINT_CONFIDENCE:
                    pa = (int(pts[a][0] * width), int(pts[a][1] * height))
                    pb = (int(pts[b][0] * width), int(pts[b][1] * height))
                    cv2.line(canvas, pa, pb, (40, 220, 220), 2, cv2.LINE_AA)
            for x, y, score in pts:
                if score >= MIN_KEYPOINT_CONFIDENCE:
                    cv2.circle(canvas, (int(x * width), int(y * height)), 3, (40, 60, 240), -1)
    title = f"target={chosen_id if chosen_id is not None else 'UNSELECTED'} | {status}"
    cv2.putText(canvas, title, (18, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                (20, 20, 240) if status in {"AMBIGUOUS", "LOST"} else (30, 180, 70),
                2, cv2.LINE_AA)
    writer.write(canvas)


def analyze_tracked(
    video: Path,
    output: Path,
    model_name: str | None = None,
    sample_fps: float = 5.0,
    tracker: str = "tracktrack.yaml",
    initial_person_index: int | None = None,
    target_track_id: int | None = None,
    max_occlusion_samples: int = 2,
    overlay_path: Path | None = None,
    device: str | None = None,
    max_samples: int | None = None,
    imgsz: int = 640,
    torch_threads: int = 1,
) -> dict[str, Any]:
    if YOLO is None:
        raise RuntimeError("Install ai-server/requirements.txt to run YOLO tracking.")
    if not video.is_file():
        raise FileNotFoundError(video)
    if not 1 <= sample_fps <= 30:
        raise ValueError("INVALID_SAMPLE_FPS")
    if max_occlusion_samples < 0:
        raise ValueError("INVALID_MAX_OCCLUSION_SAMPLES")
    if imgsz < 320 or imgsz > 1280:
        raise ValueError("INVALID_IMAGE_SIZE")
    if torch_threads < 1 or torch_threads > 16:
        raise ValueError("INVALID_TORCH_THREADS")
    try:
        import torch
        torch.set_num_threads(torch_threads)
        try:
            torch.set_num_interop_threads(1)
        except RuntimeError:
            pass
    except ImportError:
        pass

    model_name = str(model_name or os.environ.get("MOTIONBOOK_POSE_MODEL") or
                     (Path(__file__).resolve().parent.parent / "yolo26n-pose.pt"))
    model = YOLO(model_name)
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        raise ValueError("VIDEO_REJECTED: unable to open source video")
    fps = float(capture.get(cv2.CAP_PROP_FPS))
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if fps <= 0 or frame_count <= 0 or width <= 0 or height <= 0:
        capture.release()
        raise ValueError("VIDEO_REJECTED: invalid video metadata")

    writer = None
    if overlay_path is not None:
        overlay_path.parent.mkdir(parents=True, exist_ok=True)
        writer = cv2.VideoWriter(str(overlay_path), cv2.VideoWriter_fourcc(*"mp4v"),
                                 float(sample_fps), (width, height))
        if not writer.isOpened():
            capture.release()
            raise RuntimeError(f"OVERLAY_WRITER_FAILED: {overlay_path}")

    selected_id = int(target_track_id) if target_track_id is not None else None
    selection_decided = target_track_id is not None
    selection_mode = "explicit_track_id" if target_track_id is not None else "not_selected"
    initial_candidates: list[dict[str, Any]] = []
    tracker_backend = "motionbook_bbox_histogram_identity_layer"
    fallback_tracker = FallbackIdentityTracker()
    missing = 0
    samples: list[dict[str, Any]] = []
    counts = {"TRACKING": 0, "REACQUIRED": 0, "OCCLUDED": 0, "LOST": 0, "AMBIGUOUS": 0}
    frame_index = 0
    last_bucket = -1
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            bucket = int(frame_index * sample_fps / fps)
            if bucket == last_bucket:
                frame_index += 1
                continue
            last_bucket = bucket
            kwargs = {"conf": 0.25, "imgsz": imgsz, "verbose": False,
                      "persist": True, "tracker": tracker}
            if device:
                kwargs["device"] = device
            result = model.track(frame, **kwargs)[0]
            candidates = extract_candidates(result)
            # Keep Ultralytics IDs for comparison, but assign our own conservative
            # per-video identity IDs for selection and continuity.
            for candidate in candidates:
                candidate["trackId"] = None
            fallback_tracker.assign(frame, candidates)

            if not initial_candidates and candidates:
                initial_candidates = [_public_candidate(x) for x in candidates]
            if not selection_decided and candidates:
                chosen, mode = choose_initial_target(
                    candidates, initial_person_index=initial_person_index
                )
                if chosen is not None:
                    selected_id = chosen
                    selection_mode = mode
                    selection_decided = True
                elif mode == "manual_selection_required":
                    selection_mode = mode
                    selection_decided = True
                elif mode == "selected_detection_has_no_track_id":
                    selection_mode = mode
                    selection_decided = True

            chosen = next((x for x in candidates if selected_id is not None and
                           x.get("trackId") == selected_id), None)
            ambiguous_association = any(x.get("associationStatus") == "AMBIGUOUS" for x in candidates)
            if selected_id is None:
                status, missing = status_for_target(None, bool(candidates), missing, max_occlusion_samples)
            elif ambiguous_association:
                status, missing = "AMBIGUOUS", missing + 1
            else:
                status, missing = status_for_target(
                    selected_id, chosen is not None, missing, max_occlusion_samples
                )
            pose = chosen.get("_keypoints") if chosen and status in {"TRACKING", "REACQUIRED"} else None
            visible = int(chosen.get("visibleCore", 0)) if chosen and pose is not None else 0
            pose_usable = bool(pose is not None and visible >= 6)
            pose_status = "USABLE" if pose_usable else (
                "INSUFFICIENT_JOINTS" if pose is not None else "NO_CONFIRMED_TARGET"
            )
            counts[status] += 1
            sample = {
                "timeSeconds": round(frame_index / fps, 3),
                "frameIndex": frame_index,
                "selectedTrackId": selected_id,
                "trackStatus": status,
                "poseStatus": pose_status,
                "poseUsable": pose_usable,
                "visibleCore": visible,
                "bbox": chosen.get("bbox") if chosen and pose is not None else None,
                "detectionConfidence": chosen.get("detectionConfidence") if chosen and pose is not None else None,
                "keypoints": pose,
                "candidateTracks": [_public_candidate(x) for x in candidates],
            }
            samples.append(sample)
            if writer is not None:
                _draw_overlay(frame, candidates, chosen if pose is not None else None, status, writer)
            frame_index += 1
            if max_samples is not None and len(samples) >= max_samples:
                break
    finally:
        capture.release()
        if writer is not None:
            writer.release()

    tracked = counts["TRACKING"] + counts["REACQUIRED"]
    sample_count = len(samples)
    summary = {
        "sampleCount": sample_count,
        "trackingFrames": tracked,
        "occludedFrames": counts["OCCLUDED"],
        "lostFrames": counts["LOST"],
        "ambiguousFrames": counts["AMBIGUOUS"],
        "usablePoseFrames": sum(1 for x in samples if x["poseUsable"]),
        "trackPresenceRatio": round(tracked / sample_count, 4) if sample_count else 0.0,
        "usablePoseRatio": round(sum(1 for x in samples if x["poseUsable"]) / sample_count, 4) if sample_count else 0.0,
        "automaticTargetSwitches": 0,
        "identityContinuityVerifiedByHuman": False,
    }
    result_data = {
        "schemaVersion": 2,
        "analysisType": "research_only_tracked_pose",
        "sourceVideo": str(video.resolve()),
        "sourceVideoSha256": sha256_file(video),
        "model": model_name,
        "ultralyticsVersion": __import__("ultralytics").__version__,
        "tracker": tracker,
        "trackingBackend": tracker_backend,
        "sampleFps": sample_fps,
        "imageSize": imgsz,
        "torchThreads": torch_threads,
        "videoFps": fps,
        "videoDurationSeconds": round(frame_count / fps, 3),
        "frameWidth": width,
        "frameHeight": height,
        "selectedTrackId": selected_id,
        "targetSelectionMode": selection_mode,
        "targetSelectionRequired": selected_id is None,
        "initialCandidates": initial_candidates,
        "maxOcclusionSamples": max_occlusion_samples,
        "summary": summary,
        "statusCounts": counts,
        "samples": samples,
        "limitations": [
            "Tracker IDs are not proof of physical identity; review the overlay before accepting continuity.",
            "The selected track ID is never silently replaced with another person.",
            "AMBIGUOUS, OCCLUDED, and LOST samples contain no selected-person pose for posture evaluation.",
            "Track presence ratio is not a human-verified tracking accuracy score.",
            "Selected trackId is a conservative per-video bounding-box and HSV appearance identity ID; ultralyticsTrackId is retained for comparison only.",
        ],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(output.suffix + ".tmp")
    temp.write_text(json.dumps(result_data, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(output)
    return result_data


def main() -> int:
    parser = argparse.ArgumentParser(description="Research-only stable-person YOLO pose tracking")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--overlay", type=Path)
    parser.add_argument("--model", default=None)
    parser.add_argument("--tracker", default="tracktrack.yaml",
                        choices=["tracktrack.yaml", "botsort.yaml", "bytetrack.yaml"])
    parser.add_argument("--sample-fps", type=float, default=5.0)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--torch-threads", type=int, default=1)
    parser.add_argument("--initial-person-index", type=int, default=None,
                        help="Choose one person from first detections sorted by box area, largest first.")
    parser.add_argument("--target-track-id", type=int, default=None,
                        help="Keep this exact tracker ID; never auto-switch to another ID.")
    parser.add_argument("--max-occlusion-samples", type=int, default=2)
    parser.add_argument("--device", default=None)
    parser.add_argument("--max-samples", type=int, default=None)
    args = parser.parse_args()
    result = analyze_tracked(
        args.input, args.output, args.model, args.sample_fps, args.tracker,
        args.initial_person_index, args.target_track_id, args.max_occlusion_samples,
        args.overlay, args.device, args.max_samples, args.imgsz, args.torch_threads
    )
    print(json.dumps({
        "output": str(args.output),
        "selectedTrackId": result["selectedTrackId"],
        "targetSelectionMode": result["targetSelectionMode"],
        "targetSelectionRequired": result["targetSelectionRequired"],
        "summary": result["summary"],
        "statusCounts": result["statusCounts"],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
