import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  buildPlankUserReport,
  plankNoticeParagraphs,
} from "../src/services/plankUserReport.js";
const samples = {};
for (const name of [
  "completed",
  "reference",
  "reference-withheld",
  "not-comparable",
  "response-only",
]) {
  samples[name] = Object.fromEntries(
    await Promise.all(
      ["result", "summary", "detail"].map(async (key) => [
        key,
        JSON.parse(
          await readFile(
            new URL(
              `./fixtures/plank-narrative/${name}/${key}.json.fixture`,
              import.meta.url,
            ),
            "utf8",
          ),
        ),
      ]),
    ),
  );
}
const modelOf = (sample) =>
  buildPlankUserReport(
    sample.result,
    sample.result.jobStatus,
    sample.summary,
    sample.detail,
  );
for (const [name, sample] of Object.entries(samples))
  test(`${name}: short plain-language display keeps every original source object`, () => {
    const before = structuredClone(sample),
      model = modelOf(sample);
    assert.equal(model.cards.length, 4);
    for (const card of model.cards) assert.ok(card.sentences.length + 1 <= 3);
    assert.equal(model.source.result, sample.result);
    assert.equal(model.source.summary, sample.summary);
    assert.equal(model.source.detail, sample.detail);
    assert.equal(
      model.source.explanationIds.length,
      sample.summary.items.length,
    );
    assert.equal(
      model.source.evidenceIds.length,
      Object.keys(sample.detail.detail.evidence).length,
    );
    assert.deepEqual(sample, before);
    assert.equal(sample.result.score, null);
  });
test("different comparison bases remain independent, without a good/bad posture verdict", () => {
  const sample = structuredClone(samples.reference);
  const set = sample.result.plankDetails.sets[0];
  set.alignment.initial = {
    status: "AVAILABLE",
    channels: [{ status: "AVAILABLE", observedCounts: { IN_RANGE: 2 } }],
  };
  set.alignment.fixed = {
    status: "AVAILABLE",
    channels: [{ status: "AVAILABLE", observedCounts: { OUT_ABOVE: 3 } }],
  };
  const model = modelOf(sample),
    rows = model.comparisons.filter((x) => x.setId === set.setId);
  assert.match(rows.find((x) => x.basis === "initial").text, /비슷하게/);
  assert.match(rows.find((x) => x.basis === "fixed").text, /다르게/);
  assert.ok(
    !model.cards.some((x) =>
      /잘못된 자세예요|좋은 자세예요|나쁜 자세예요/.test(x.highlight),
    ),
  );
});
test("reentry and subsequent hold are distinct and unavailable recovery is not success", () => {
  const sample = structuredClone(samples.reference),
    set = sample.result.plankDetails.sets[0];
  for (const [counts, expected] of [
    [{ confirmedByResearchRule: 1 }, /잠시 유지한 것으로/],
    [{ reentryUnconfirmed: 1 }, /유지했는지는 알기 어려워요/],
    [{ noReentryObserved: 1 }, /확인하지 못했어요/],
  ]) {
    set.recovery.initial = { status: "CANDIDATES", counts };
    assert.match(
      modelOf(sample).comparisons.find(
        (x) => x.setId === set.setId && x.basis === "initial",
      ).recovery,
      expected,
    );
  }
  set.recovery.initial.status = "WITHHELD";
  assert.match(
    modelOf(sample).comparisons.find(
      (x) => x.setId === set.setId && x.basis === "initial",
    ).recovery,
    /확인하기 어려워요/,
  );
});
test("image axes and model side never become physical movement directions", () => {
  const model = modelOf(samples.reference);
  assert.deepEqual(model.consultation.ambiguousFeatures.sort(), ["q", "u"]);
  for (const row of model.changes) {
    assert.ok(
      !/왼쪽|오른쪽|(?:위로|아래로) 움직|종방향|횡방향|모델/.test(row.text),
    );
    if (row.type === "SAME_RUN_OBSERVED_SPAN")
      assert.match(row.text, /것처럼 보여요/);
    assert.ok(row.evidenceIds.length > 0);
  }
});
test("duplicate filming checks group their original explanation and evidence IDs", () => {
  const sample = samples.reference,
    model = modelOf(sample);
  assert.ok(model.checks.length < sample.summary.nextAttemptChecks.length);
  const expected = sample.summary.nextAttemptChecks.flatMap(
    (x) => x.evidenceIds,
  );
  const actual = model.checks.flatMap((x) => x.evidenceIds);
  assert.deepEqual([...new Set(actual)].sort(), [...new Set(expected)].sort());
});
test("unknown holds are retained internally and receive no invented interpretation", () => {
  const sample = structuredClone(samples.completed);
  sample.result.plankDetails.mandatoryHolds.push({
    reason: "UNCONFIRMED_NEW_REASON",
  });
  const model = modelOf(sample);
  assert.ok(
    model.consultation.unknownHoldCodes.includes("UNCONFIRMED_NEW_REASON"),
  );
  assert.ok(model.uncertainties.some((x) => x.includes("결론을 내리지")));
  assert.ok(
    !model.uncertainties.some((x) => x.includes("UNCONFIRMED_NEW_REASON")),
  );
});
test("missing observations stay unknown, and observed intervals are never added", () => {
  const model = modelOf(samples.completed);
  assert.deepEqual(
    model.segments.map((x) => x.seconds),
    ["1.6초", "1.8초"],
  );
  assert.ok(!JSON.stringify(model.cards).includes("3.4초"));
  const insufficient = modelOf(samples["not-comparable"]);
  assert.equal(insufficient.segments.length, 0);
  assert.ok(!JSON.stringify(insufficient.cards).includes("0.0초"));
});

test("unrequested expert comparison is distinct from withheld comparison in details too", () => {
  const noReference = modelOf(samples.completed);
  const withheld = modelOf(samples["reference-withheld"]);
  assert.ok(
    noReference.comparisons
      .filter((x) => x.basis === "expert")
      .every((x) => x.text === "전문가 영상과는 비교하지 않았어요."),
  );
  assert.ok(
    withheld.comparisons
      .filter((x) => x.basis === "expert")
      .every((x) => x.text.includes("어려워요")),
  );
});

test("DISPLAY is shown once by explanation ID and REFERENCE is never promoted to body text", () => {
  const sample = structuredClone(samples.reference);
  const original = modelOf(sample);
  assert.ok(original.changes.length > 0);
  assert.equal(
    new Set(original.changes.map((row) => row.id)).size,
    original.changes.length,
  );
  for (const row of original.changes)
    assert.ok(original.source.displayExplanationIds.includes(row.id));
  for (const placements of Object.values(sample.summary.summary.axisPlacements))
    for (const row of placements) row.mode = "REFERENCE";
  assert.equal(modelOf(sample).changes.length, 0);
  assert.equal(modelOf(sample).source.detail, sample.detail);
});

test("overlapping time ranges never merge distinct explanations or comparison bases", () => {
  const sample = structuredClone(samples.reference);
  const rows = sample.detail.detail.explanations.filter((row) =>
    modelOf(sample).changes.some((x) => x.id === row.id),
  );
  assert.ok(rows.length > 1);
  rows[1].timeRange = structuredClone(rows[0].timeRange);
  const model = modelOf(sample);
  assert.ok(model.changes.some((row) => row.id === rows[0].id));
  assert.ok(model.changes.some((row) => row.id === rows[1].id));
  const mixed = model.changes.find((row) => row.bases.length > 1);
  assert.ok(mixed);
  assert.equal(
    new Set(mixed.bases.map((x) => x.basis)).size,
    mixed.bases.length,
  );
});

test("reentry time without later confirmation stays uncertain; continuity gaps never mean exercise ended", () => {
  const sample = structuredClone(samples.reference);
  const candidate = sample.detail.detail.explanations.find(
    (x) =>
      x.type === "RECOVERY_EXAMPLE" &&
      modelOf(sample).changes.some((row) => row.id === x.id),
  );
  assert.ok(candidate);
  candidate.facts.reentrySeconds = 1.3;
  candidate.facts.confirmedSeconds = null;
  assert.match(
    modelOf(sample).changes.find((row) => row.id === candidate.id).text,
    /유지했는지는 알기 어려워요/,
  );
  candidate.facts.confirmedSeconds = 1.8;
  assert.match(
    modelOf(sample).changes.find((row) => row.id === candidate.id).text,
    /잠시 유지된 것으로/,
  );
  const segment = modelOf(sample).segments[0];
  assert.ok(
    segment.timing.some((row) => row.label.includes("알기 어려웠던 시간")),
  );
});

test("observation boundary wording distinguishes missing before/after without asserting video editing", () => {
  const sample = structuredClone(samples.reference);
  const candidate = sample.detail.detail.explanations.find(
    (x) =>
      x.type === "RECOVERY_EXAMPLE" &&
      modelOf(sample).changes.some((row) => row.id === x.id),
  );
  for (const [left, right, expected] of [
    [true, true, /이 변화의 전후/],
    [true, false, /나타나기 전 모습/],
    [false, true, /이 변화 이후의 움직임/],
    [false, false, null],
  ]) {
    candidate.facts.leftCensoredOrUnknown = left;
    candidate.facts.rightCensored = right;
    const text = modelOf(sample).changes.find(
      (row) => row.id === candidate.id,
    ).observationLimit;
    if (expected) assert.match(text, expected);
    else assert.equal(text, null);
    assert.doesNotMatch(text ?? "", /잘려|편집/);
  }
});

test("only identical display sentences are suppressed, distinct holds and sources remain", () => {
  const paragraphs = plankNoticeParagraphs([
    ["영상만으로는 정확히 알기 어려워요.", "시작을 확인하지 못했어요."],
    ["영상만으로는 정확히 알기 어려워요.", "이후 유지를 확인하지 못했어요."],
  ]);
  assert.equal(
    paragraphs.join(" ").split("영상만으로는 정확히 알기 어려워요.").length - 1,
    1,
  );
  assert.ok(paragraphs.join(" ").includes("시작을 확인하지 못했어요."));
  assert.ok(paragraphs.join(" ").includes("이후 유지를 확인하지 못했어요."));
  const sample = samples["not-comparable"],
    before = structuredClone(sample);
  modelOf(sample);
  assert.deepEqual(sample, before);
});

test("actual 1.64–1.80 second evidence does not imply that the 7.96 second video ended", () => {
  const sample = samples.reference;
  const explanation = sample.detail.detail.explanations.find(
    (row) =>
      row.type === "RECOVERY_EXAMPLE" &&
      row.timeRange?.startSeconds === 1.64 &&
      row.timeRange?.endSeconds === 1.8,
  );
  assert.ok(explanation);
  assert.equal(explanation.facts.rightCensored, true);
  assert.equal(explanation.facts.leftCensoredOrUnknown, false);
  const row = modelOf(sample).changes.find((row) => row.id === explanation.id);
  assert.equal(
    row.observationLimit,
    "이 변화 이후의 움직임을 충분히 확인하지 못했어요.",
  );
  assert.deepEqual(row.evidenceIds, explanation.evidenceIds);
  assert.equal(row.facts, explanation.facts);
  assert.doesNotMatch(row.observationLimit, /영상.*끝|잘림|잘려/);
});

test("actual recovery uncertainty retains holds but never implies a video boundary", () => {
  for (const name of ["completed", "reference", "reference-withheld"]) {
    const sample = samples[name],
      before = structuredClone(sample),
      model = modelOf(sample);
    const text =
      "기준 범위로 돌아왔는지, 돌아온 뒤 유지됐는지 충분히 확인하지 못한 구간이 있어요.";
    assert.equal(model.uncertainties.filter((x) => x === text).length, 1);
    assert.ok(
      !model.uncertainties.includes(
        "자세가 돌아온 것인지 영상이 끝난 것인지 구분하기 어려워요.",
      ),
    );
    assert.deepEqual(sample, before);
    assert.equal(model.source.detail, sample.detail);
  }
});

test("RIGHT_CENSORED_CLIP wording remains unchanged independently of recovery holds", () => {
  const sample = structuredClone(samples.completed);
  sample.result.plankDetails.sets = [];
  sample.result.plankDetails.mandatoryHolds = [
    { reason: "RIGHT_CENSORED_CLIP" },
  ];
  const model = buildPlankUserReport(sample.result, "COMPLETED");
  assert.deepEqual(model.uncertainties, [
    "영상이 끝나 운동을 언제 마쳤는지 알기 어려워요.",
  ]);
});
