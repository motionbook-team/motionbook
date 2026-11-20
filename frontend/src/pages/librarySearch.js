export function matchesLibrarySearch(item, query, field = "title") {
  const term = String(query ?? "").trim().normalize("NFC").toLocaleLowerCase("ko-KR");
  if (!term) return true;
  const value = field === "expert"
    ? (item.expertName ?? item.expert?.name ?? "")
    : (item.title ?? "");
  return String(value).normalize("NFC").toLocaleLowerCase("ko-KR").includes(term);
}
