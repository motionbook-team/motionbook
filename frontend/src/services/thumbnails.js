const PREFIX = "motionbook:thumbnail:";

export function getThumbnail(id) {
  try { return localStorage.getItem(PREFIX + id); }
  catch { return null; }
}

export function removeThumbnail(id) {
  try { localStorage.removeItem(PREFIX + id); }
  catch { /* unavailable */ }
}

export async function saveThumbnail(id, file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("JPG, PNG, WebP 이미지만 사용할 수 있습니다.");
  if (file.size > 8 * 1024 * 1024)
    throw new Error("이미지는 8MB 이하여야 합니다.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    const scale = Math.max(640 / image.naturalWidth, 360 / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.drawImage(image, (640 - w) / 2, (360 - h) / 2, w, h);
    const data = canvas.toDataURL("image/jpeg", 0.8);
    try { localStorage.setItem(PREFIX + id, data); }
    catch { throw new Error("이미지를 저장할 공간이 부족합니다."); }
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}