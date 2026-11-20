/** Pixels per second; the center stays still and speed rises toward either edge. */
export function edgeScrollVelocity(position, width) {
  if (!(width > 0)) return 0;
  const proportion = Math.max(0, Math.min(1, position / width));
  const zone = 0.32;
  const intensity = proportion < zone
    ? -(zone - proportion) / zone
    : proportion > 1 - zone
      ? (proportion - (1 - zone)) / zone
      : 0;
  return Math.sign(intensity) * 850 * Math.abs(intensity) ** 1.6;
}
