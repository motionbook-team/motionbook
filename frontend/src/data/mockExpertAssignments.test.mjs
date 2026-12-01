import assert from "node:assert/strict";
import test from "node:test";
import mockExperts from "./mockExperts.js";
import {
  mockExpertForCatalogItem,
  mockExpertForPackage,
  mockExpertForReference,
  mockPackageExpertIds,
  mockReferenceExpertIds,
} from "./mockExpertAssignments.js";

test("all six mock experts have at least one assigned public content item", () => {
  assert.equal(mockExperts.length, 6);
  for (const expert of mockExperts) {
    const assignedPackages = Object.values(mockPackageExpertIds).filter(
      (expertId) => expertId === expert.expertId,
    ).length;
    const assignedReferences = Object.values(mockReferenceExpertIds).filter(
      (expertId) => expertId === expert.expertId,
    ).length;
    assert.ok(assignedPackages + assignedReferences > 0, expert.displayName);
  }
});

test("the standalone goblet squat is assigned to the squat specialist", () => {
  const expert = mockExpertForReference("a4ebefef-c2e6-4edd-90eb-8ae54cd87257");
  assert.equal(expert?.expertId, "e107566f-77ce-43c2-8a72-2d807a252441");
  assert.equal(expert?.displayName, "김도윤");
});

test("package catalog cards resolve to their assigned mock expert", () => {
  assert.equal(
    mockExpertForPackage("4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d")?.displayName,
    "이서연",
  );
  assert.equal(
    mockExpertForCatalogItem({
      packageId: "af631e8e-9199-54a5-b393-aebfa22c9128",
    })?.displayName,
    "최민지",
  );
});

test("all nine packages and the standalone goblet squat use real demo-account UUIDs", () => {
  assert.equal(Object.keys(mockPackageExpertIds).length, 9);
  assert.deepEqual(mockPackageExpertIds, {
    "3219cb06-dab9-5a46-b663-181de850ec57":
      "e107566f-77ce-43c2-8a72-2d807a252441",
    "947886f6-142b-509b-b268-f630a9cb0f9e":
      "a1000000-0000-4000-8000-000000000005",
    "4e8d272b-b49c-5fe0-883c-153856172a0a":
      "a1000000-0000-4000-8000-000000000005",
    "6491daea-572c-5805-abe5-83393acbe127":
      "a1000000-0000-4000-8000-000000000005",
    "4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d":
      "a1000000-0000-4000-8000-000000000002",
    "0ddb487c-3879-54fd-87e4-448325185c03":
      "a1000000-0000-4000-8000-000000000003",
    "af631e8e-9199-54a5-b393-aebfa22c9128":
      "a1000000-0000-4000-8000-000000000004",
    "5cedb62f-9fcf-56bb-a1e3-6123082f6602":
      "a1000000-0000-4000-8000-000000000006",
    "4ae4ef80-b0e2-4241-a600-b9959ae0dc25":
      "e107566f-77ce-43c2-8a72-2d807a252441",
  });
  assert.deepEqual(mockReferenceExpertIds, {
    "a4ebefef-c2e6-4edd-90eb-8ae54cd87257":
      "e107566f-77ce-43c2-8a72-2d807a252441",
  });
});
