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
