import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyStackVideo,
  validateStack,
  saveStackPackage,
} from "../src/services/packageStack.js";

const video = (key, overrides = {}) => ({
  ...emptyStackVideo(key),
  file: { name: `squat${key}.mp4`, size: 4096 },
  title: `스쿼트 ${key}`,
  exercise: "스쿼트",
  direction: "SIDE",
  ...overrides,
});

test("패키지 상품은 최소 영상 한 개와 각 영상 메타데이터가 필요하다", () => {
  assert.match(validateStack([]), /1~30개/);
  assert.match(validateStack([video(1, { file: null })]), /파일/);
  assert.match(validateStack([video(1, { exercise: "" })]), /운동 종류/);
  assert.match(
    validateStack([video(1, { file: { name: "bad.exe", size: 100 } })]),
    /MP4/,
  );
  assert.equal(validateStack([video(1)]), null);
});

test("한 게시물에 추가된 영상은 순서대로 업로드하고 한 패키지로 묶는다", async () => {
  const uploads = [];
  const progress = [];
  let payload;
  const result = await saveStackPackage({
    rows: [video(1), video(2), video(3)],
    title: "스쿼트 교정",
    description: "전체 과정",
    priceKrw: "19000",
    editingId: null,
    upload: async (row) => {
      uploads.push(row.key);
      return { referenceId: "ref-" + row.key };
    },
    create: async (data) => {
      payload = data;
      return { title: data.title, packageId: "p1" };
    },
    update: () => assert.fail("새 패키지는 update를 호출하지 않습니다."),
    onRow: (key, change) => progress.push({ key, ...change }),
  });
  assert.deepEqual(uploads, [1, 2, 3]);
  assert.deepEqual(payload.referenceIds, ["ref-1", "ref-2", "ref-3"]);
  assert.equal(payload.priceKrw, 19000);
  assert.equal(result.packageId, "p1");
  assert.equal(progress.filter((p) => p.referenceId).length, 3);
});

test("두 번째 업로드 실패 시 첫 번째 성공 파일을 재업로드하지 않고 재시도", async () => {
  const rows = [video(1), video(2), video(3)];
  const uploaded = [];
  const patch = (key, change) => {
    const row = rows.find((item) => item.key === key);
    Object.assign(row, change);
  };
  const upload = async (row) => {
    uploaded.push(row.key);
    if (row.key === 2 && uploaded.filter((i) => i === 2).length === 1)
      throw new Error("일시적인 오류");
    return { referenceId: "ref-" + row.key };
  };
  const args = {
    rows,
    title: "이어 올리기",
    description: "",
    priceKrw: "100",
    editingId: null,
    upload,
    create: async (payload) => payload,
    update: () => assert.fail(),
    onRow: patch,
  };
  await assert.rejects(
    () => saveStackPackage(args),
    /\uC601\uC0C1 \uB4F1\uB85D \uC2E4\uD328/,
  );
  assert.equal(rows[0].referenceId, "ref-1");
  assert.equal(rows[1].referenceId, null);
  const saved = await saveStackPackage(args);
  assert.deepEqual(uploaded, [1, 2, 2, 3]);
  assert.deepEqual(saved.referenceIds, ["ref-1", "ref-2", "ref-3"]);
});

test("기존 영상과 신규 업로드 영상 혼합, 기존 패키지 수정", async () => {
  const result = await saveStackPackage({
    rows: [
      video(1, { referenceId: "existing", file: null, exercise: "" }),
      video(2),
    ],
    title: "혼합 패키지",
    description: "",
    priceKrw: "0",
    editingId: "package-123",
    upload: async () => ({ referenceId: "new" }),
    create: () => assert.fail(),
    update: async (id, body) => {
      assert.equal(id, "package-123");
      return body;
    },
    onRow: () => {},
  });
  assert.deepEqual(result.referenceIds, ["existing", "new"]);
  assert.equal(result.priceKrw, 0);
});

test("failed package creation removes temporary uploaded videos", async () => {
  const rows = [video(1), video(2)];
  const cleaned = [];
  const patch = (key, change) => {
    Object.assign(
      rows.find((item) => item.key === key),
      change,
    );
  };
  await assert.rejects(
    () =>
      saveStackPackage({
        rows,
        title: "Failed package",
        description: "",
        priceKrw: "1000",
        editingId: null,
        upload: async (row) => ({ referenceId: `temp-${row.key}` }),
        create: async () => {
          throw new Error("Package save failed");
        },
        update: async () => assert.fail("update must not run"),
        cleanupUploaded: async (id) => {
          cleaned.push(id);
        },
        onRow: patch,
      }),
    /Package save failed/,
  );
  assert.deepEqual(cleaned, ["temp-2", "temp-1"]);
  assert.equal(rows[0].referenceId, null);
  assert.equal(rows[1].referenceId, null);
  assert.equal(rows[0].status, "\uB300\uAE30");
});
