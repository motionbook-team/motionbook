export function cardTilt(x, y, width, height, maxAngle = 3) {
  if (width <= 0 || height <= 0) return { x: 0, y: 0 };
  const horizontal = Math.max(-1, Math.min(1, (x / width - 0.5) * 2));
  const vertical = Math.max(-1, Math.min(1, (y / height - 0.5) * 2));
  return { x: -vertical * maxAngle, y: horizontal * maxAngle };
}
