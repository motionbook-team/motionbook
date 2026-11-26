import assert from "node:assert/strict";
import { test } from "node:test";
import { coachSquatFeedback } from "../src/data/squatCoaching.js";
test("expert score and exact measurements survive without directional guesses", () => {
  for (const score of [98.7, 70.5, 25.2])
    for (const label of ["무릎 각도", "상체 기울기", "깊이", "타이밍"]) {
      const measurement = "평균 차이 12.7°, 하강 8.9%, 상승 15.2%였어요.";
      const input = `전문가 비교 · ${label} 유사도 ${score}점. ${measurement}`;
      const value = coachSquatFeedback(input);
      assert.equal(value.measurement, measurement);
      assert.ok(value.text.includes(`${Math.round(score)}점`));
      assert.doesNotMatch(value.text, /너무 굽|덜 굽|더 빠|더 느|회차/);
    }
});
test("positive, shallow and combined posture evidence stay distinct", () => {
  const good = coachSquatFeedback(
    "3회차 · 영상에서 목표로 설정한 평행 깊이에 도달했어요.",
  ).text;
  const shallow = coachSquatFeedback(
    "4회차 · 가장 낮은 구간에서도 허벅지가 목표 수평 범위보다 위에 있었어요.",
  ).text;
  const torso = coachSquatFeedback(
    "2회차 · 상체 기울기가 갑자기 바뀌는 구간이 관찰됐어요.",
  ).text;
  const depthTip = coachSquatFeedback(
    "측면 영상에서 가장 낮은 구간의 허벅지 기울기를 확인해 보세요.",
  ).text;
  assert.match(good, /목표한 스쿼트 깊이까지 잘 앉았어요/);
  assert.match(shallow, /엉덩이가 목표 높이보다 위에 있었어요/);
  assert.match(torso, /상체 각도가 갑자기 변하는 구간/);
  assert.match(depthTip, /의자에 앉듯/);
  assert.notEqual(good, shallow);
  assert.notEqual(shallow, depthTip);
});

test("expert explanations adapt to score and measurements without overclaiming", () => {
  const highKnee = coachSquatFeedback(
    "전문가 비교 · 무릎 각도 유사도 92.4점. 평균 각도 차이는 하강 3.2°, 상승 2.8°였어요.",
  );
  const lowKnee = coachSquatFeedback(
    "전문가 비교 · 무릎 각도 유사도 68.1점. 평균 각도 차이는 하강 14.2°, 상승 6.1°였어요.",
  );
  assert.match(highKnee.explanation, /전반적으로 잘 맞아요/);
  assert.match(lowKnee.explanation, /내려갈 때.*14\.2°/);
  assert.notEqual(highKnee.explanation, lowKnee.explanation);
  assert.doesNotMatch(lowKnee.explanation, /너무 굽|덜 굽|더 빠|더 느/);

  const timing = coachSquatFeedback(
    "전문가 비교 · 타이밍 유사도 74.0점. 평균 시간 차이는 하강 8.0%, 상승 19.5%였어요.",
  );
  assert.match(timing.explanation, /일어서는 구간.*19\.5%/);
  assert.doesNotMatch(timing.explanation, /빠르|느리|더 빠|더 느/);
});
test("unknown and unmeasurable messages preserve original evidence", () => {
  for (const text of [
    "관절이 가려져 측정할 수 없어요.",
    "",
    "새로운 서버 안내예요.",
  ])
    assert.deepEqual(coachSquatFeedback(text), { text });
});
