import mockExperts from "./mockExperts.js";

const byId = new Map(mockExperts.map((expert) => [expert.expertId, expert]));

export const mockPackageExpertIds = {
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
};

export const mockReferenceExpertIds = {
  "a4ebefef-c2e6-4edd-90eb-8ae54cd87257":
    "e107566f-77ce-43c2-8a72-2d807a252441",
};

export function mockExpertForPackage(packageId) {
  return byId.get(mockPackageExpertIds[packageId]) || null;
}

export function mockExpertForReference(referenceId) {
  return byId.get(mockReferenceExpertIds[referenceId]) || null;
}

export function mockExpertForCatalogItem(item) {
  return item?.packageId
    ? mockExpertForPackage(item.packageId)
    : mockExpertForReference(item?.referenceId);
}
