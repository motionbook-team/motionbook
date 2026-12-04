import { mockExpertForCatalogItem } from "../data/mockExpertAssignments.js";

/** Keep public packages and standalone videos together across the home and library. */
export function mergePublicCatalog(videos = [], packages = [], rights = []) {
  const accessById = new Map(rights.map((right) => [right.referenceId, right]));
  const packageVideoIds = new Set(
    packages.flatMap((item) =>
      (item.videos || []).map((video) => video.referenceId),
    ),
  );
  return [
    ...packages.map((item) => ({
      ...item,
      kind: "PACKAGE",
      accessMode: Number(item.priceKrw) === 0 ? "FREE" : "INDIVIDUAL",
    })),
    ...videos
      .filter(
        (item) =>
          item.accessMode !== "PACKAGE_ONLY" &&
          !packageVideoIds.has(item.referenceId),
      )
      .map((item) => ({
        ...item,
        accessMode:
          accessById.get(item.referenceId)?.accessMode ?? item.accessMode,
        accessible: accessById.get(item.referenceId)?.accessible ?? false,
      })),
  ];
}

export function attachPublicExpertNames(items = [], experts = []) {
  const nameById = new Map(
    experts
      .filter((expert) => expert?.expertId && expert.displayName?.trim())
      .map((expert) => [expert.expertId, expert.displayName.trim()]),
  );

  return items.map((item) => {
    const assignedExpert = mockExpertForCatalogItem(item);
    const expertId = assignedExpert?.expertId ?? item.expertId;
    const expertName =
      nameById.get(expertId) ||
      item.expertName?.trim() ||
      item.expertDisplayName?.trim() ||
      "";

    return { ...item, expertName };
  });
}
