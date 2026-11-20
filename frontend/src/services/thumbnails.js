const PREFIX = "motionbook:thumbnail:";

export function getThumbnail(id) {
  try {
    return localStorage.getItem(PREFIX + id);
  } catch {
    return null;
  }
}

export function removeThumbnail(id) {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    // Server files are cleaned up by the backend when a video is deleted.
  }
}

export const videoThumbnailUrl = (id) =>
  "/api/references/" + encodeURIComponent(id) + "/thumbnail";

export const packageThumbnailUrl = (id) =>
  "/api/packages/" + encodeURIComponent(id) + "/thumbnail";

async function prepareJpeg(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("JPG, PNG, WebP 이미지만 등록할 수 있습니다.");
  }
  if (file.size === 0 || file.size > 8 * 1024 * 1024) {
    throw new Error("이미지는 8MB 이하여야 합니다.");
  }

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
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, (640 - width) / 2, (360 - height) / 2, width, height);
    const jpeg = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!jpeg) throw new Error("이미지를 변환할 수 없습니다.");
    return { jpeg, data: canvas.toDataURL("image/jpeg", 0.82) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function sendThumbnail(path, file) {
  const { jpeg, data } = await prepareJpeg(file);
  const form = new FormData();
  form.append("thumbnail", jpeg, "thumbnail.jpg");
  const response = await fetch(path, {
    method: "POST",
    headers: { "X-MotionBook-Auth": "1" },
    credentials: "same-origin",
    body: form,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || "대표 이미지 저장에 실패했습니다.");
  }
  return data;
}

export async function saveThumbnail(id, file) {
  const data = await sendThumbnail(
    "/api/experts/me/references/" + encodeURIComponent(id) + "/thumbnail",
    file,
  );
  try {
    localStorage.setItem(PREFIX + id, data);
  } catch {
    // Server is the persistent source of truth; local cache is optional.
  }
  return data;
}

export async function savePackageThumbnail(id, file) {
  return sendThumbnail(
    "/api/experts/me/packages/" + encodeURIComponent(id) + "/thumbnail",
    file,
  );
}
