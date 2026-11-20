export function chooseLibrarySections(items, fullView = null) {
  const packageItems = items.filter((item) => Boolean(item.packageId));
  const videoItems = items.filter((item) => !item.packageId);
  const showAll = fullView === "packages" || fullView === "videos";
  return {
    packageItems,
    videoItems,
    visiblePackages: showAll ? packageItems : packageItems.slice(0, 10),
    visibleVideos: showAll ? videoItems : videoItems.slice(0, 10),
  };
}
