"""Export the two narrative views from isolated copies of saved real runs."""
import argparse
import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from uuid import UUID


sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ai-server"))
from server.plank.narratives import ARCHIVE_FILES, Narratives


def export(source, target, *, response_only=False):
    original = (source / "result.json").read_bytes()
    result = json.loads(original)
    key = UUID(result["analysisId"])
    assert result["score"] is None and result["resultKind"] == "OBSERVATION"
    with TemporaryDirectory() as scratch:
        root = Path(scratch)
        run = root / str(key)
        (run / "analysis").mkdir(parents=True)
        (run / "result.json").write_bytes(original)
        if not response_only:
            for name in ARCHIVE_FILES:
                shutil.copyfile(source / "analysis" / name, run / "analysis" / name)
        narratives = Narratives(root)
        try:
            narratives.generate(key)
            summary = narratives.lookup(key, "summary")
            detail = narratives.lookup(key, "detail")
        finally:
            narratives.close()
    expected = "RESPONSE_ONLY" if response_only else "READY"
    assert summary["status"] == detail["status"] == expected
    story = detail["detail"]["performanceNarrative"]
    assert summary["summary"] == story["summary"]
    report = detail["detail"]
    assert {row["id"] for row in summary["items"]} == {row["id"] for row in report["explanations"]}
    assert all(set(item["evidenceIds"]) <= report["evidence"].keys()
               for item in (*report["explanations"], *report["nextAttemptChecks"]))
    for response in (summary, detail):
        response.pop("userUploadId")
        response.pop("videoSha256")
    target.mkdir(parents=True)
    for name, item in (("result", result), ("summary", summary), ("detail", detail)):
        (target / (name + ".json")).write_text(json.dumps(item, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    assert (source / "result.json").read_bytes() == original
    return {
        "jobStatus": result["jobStatus"], "score": result["score"], "narrativeStatus": expected,
        "referenceStatus": result["plankDetails"]["referenceComparison"]["comparisonStatus"],
        "algorithmVersion": result["algorithmVersion"], "summaryMode": story["summary"]["mode"],
        "evidenceCount": len(report["evidence"]), "controlledMissingArchive": response_only,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    names = ("completed", "reference", "reference-withheld", "not-comparable")
    for name in (*names, "out"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    rows = {name: export(getattr(args, name.replace("-", "_")), args.out / name) for name in names}
    rows["response-only"] = export(args.completed, args.out / "response-only", response_only=True)
    (args.out / "index.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    print(f"Exported {len(rows)} views from saved real results without inference")


if __name__ == "__main__":
    main()
