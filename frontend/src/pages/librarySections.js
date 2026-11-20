export const LIBRARY_PAGE_SIZE = 10;

export function chooseLibrarySections(items, fullView = null, page = 1) {
  const packageItems = items.filter((item) => Boolean(item.packageId));
  const videoItems = items.filter((item) => !item.packageId);
  const showAll = fullView === "packages" || fullView === "videos";
  const selectedCount = fullView === "packages" ? packageItems.length : videoItems.length;
  const pageCount = showAll ? Math.max(1, Math.ceil(selectedCount / LIBRARY_PAGE_SIZE)) : 1;
  const safePage = Number.isSafeInteger(page) ? Math.max(1, Math.min(page, pageCount)) : 1;
  const offset = (safePage - 1) * LIBRARY_PAGE_SIZE;
  return {
    packageItems,
    videoItems,
    visiblePackages: showAll && fullView === "packages"
      ? packageItems.slice(offset, offset + LIBRARY_PAGE_SIZE)
      : packageItems.slice(0, LIBRARY_PAGE_SIZE),
    visibleVideos: showAll && fullView === "videos"
      ? videoItems.slice(offset, offset + LIBRARY_PAGE_SIZE)
      : videoItems.slice(0, LIBRARY_PAGE_SIZE),
    page: safePage,
    pageCount,
  };
}
