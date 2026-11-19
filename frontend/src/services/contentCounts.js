export function getContentCounts(videos, packages) {
  const packageVideoIds = new Set(
    packages.flatMap((item) => item.videos.map((video) => video.referenceId)),
  );
  const standaloneCount = videos.filter(
    (video) =>
      video.accessMode !== "PACKAGE_ONLY" &&
      (!packageVideoIds.has(video.referenceId) || video.accessMode === "BOTH"),
  ).length;

  return {
    contentCount: standaloneCount + packages.length,
    standaloneCount,
    totalVideos: videos.length,
    pendingCount: videos.filter(
      (video) => video.processingStatus === "PROCESSING",
    ).length,
  };
}
