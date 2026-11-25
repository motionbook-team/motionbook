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
  assert.match(good, /잘 앉았어요/);
  assert.match(shallow, /불편하지 않은 범위/);
  assert.match(torso, /상체가 갑자기/);
  assert.notEqual(good, shallow);
});
test("unknown and unmeasurable messages preserve original evidence", () => {
  for (const text of [
    "관절이 가려져 측정할 수 없어요.",
    "",
    "새로운 서버 안내예요.",
  ])
    assert.deepEqual(coachSquatFeedback(text), { text });
});
