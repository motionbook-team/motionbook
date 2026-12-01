import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  DEMO_EXPERT_IDS,
  getMockContentPresentation,
  getMockExpertPresentation,
  isDemoExpert,
} from "./mockExpertPresentation.js";

const publicFile = (name) =>
  fileURLToPath(new URL(`../../public/${name}`, import.meta.url));

test("all six database demo experts have a portrait and dedicated hero image", async () => {
  assert.equal(DEMO_EXPERT_IDS.length, 6);
  for (const expertId of DEMO_EXPERT_IDS) {
    const presentation = getMockExpertPresentation({ expertId });
    assert.ok(isDemoExpert(expertId), expertId);
    assert.ok(presentation?.profileImage, expertId);
    assert.ok(presentation?.heroImage, expertId);
    await access(publicFile(presentation.profileImage.slice(1)));
    await access(publicFile(presentation.heroImage.slice(1)));
  }
});

test("all nine public packages have a matching content image", async () => {
  const packageIds = [
    "3219cb06-dab9-5a46-b663-181de850ec57",
    "947886f6-142b-509b-b268-f630a9cb0f9e",
    "4e8d272b-b49c-5fe0-883c-153856172a0a",
    "6491daea-572c-5805-abe5-83393acbe127",
    "4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d",
    "0ddb487c-3879-54fd-87e4-448325185c03",
    "af631e8e-9199-54a5-b393-aebfa22c9128",
    "5cedb62f-9fcf-56bb-a1e3-6123082f6602",
    "4ae4ef80-b0e2-4241-a600-b9959ae0dc25",
  ];
  for (const packageId of packageIds) {
    const presentation = getMockContentPresentation({ packageId });
    assert.ok(presentation?.thumbnail, packageId);
    await access(publicFile(presentation.thumbnail.slice(1)));
  }
});

test("the standalone goblet squat video uses the correct title and thumbnail", () => {
  const presentation = getMockContentPresentation({
    referenceId: "a4ebefef-c2e6-4edd-90eb-8ae54cd87257",
  });
  assert.equal(presentation?.headline, "고블릿 스쿼트 동작");
  assert.equal(presentation?.thumbnail, "/expert-content-squat.jpg");
});

test("squat profiles and content use a squat-specific thumbnail", () => {
  assert.equal(
    getMockExpertPresentation({ expertId: DEMO_EXPERT_IDS[0] })?.heroImage,
    "/expert-content-squat.jpg",
  );
  for (const packageId of [
    "3219cb06-dab9-5a46-b663-181de850ec57",
    "4ae4ef80-b0e2-4241-a600-b9959ae0dc25",
  ]) {
    assert.equal(
      getMockContentPresentation({ packageId })?.thumbnail,
      "/expert-content-squat.jpg",
    );
  }
  assert.equal(
    getMockContentPresentation({
      referenceId: "a4ebefef-c2e6-4edd-90eb-8ae54cd87257",
    })?.thumbnail,
    "/expert-content-squat.jpg",
  );
});
