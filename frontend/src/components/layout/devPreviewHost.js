export function isLocalPreviewHost(
  hostname = typeof window === "undefined" ? "" : window.location.hostname,
) {
  return hostname === "127.0.0.1" || hostname === "localhost";
}
