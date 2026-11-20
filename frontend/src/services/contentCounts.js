export function isStandaloneContentVideo(video, packageVideoIds) {
  return video.accessMode !== "PACKAGE_ONLY" &&
    (!packageVideoIds.has(video.referenceId) || video.accessMode === "BOTH");
}

export function getContentCounts(videos, packages) {
  const packageVideoIds = new Set(
    packages.flatMap((item) => item.videos.map((video) => video.referenceId)),
  );
  const standaloneCount = videos.filter((video) =>
    isStandaloneContentVideo(video, packageVideoIds),
  ).length;

  return {
    // Count each package once; count videos only when also offered independently.
    contentCount: standaloneCount + packages.length,
    standaloneCount,
    totalVideos: videos.length,
    pendingCount: videos.filter(
      (video) => video.processingStatus === "PROCESSING",
    ).length,
  };
}
