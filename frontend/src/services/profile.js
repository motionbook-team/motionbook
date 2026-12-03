import { apiRequest } from "./apiClient.js";
import { memberRequest } from "./memberClient.js";

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_DIMENSION = 12000;
const MAX_SOURCE_PIXELS = 50_000_000;
const PROFILE_IMAGE_SIZE = 256;
const PROFILE_IMAGE_QUALITY = 0.9;

export const profileApi = {
  nickname: (nickname) =>
    memberRequest("/auth/me/profile", { method: "PATCH", body: { nickname } }),
  image: (image) => {
    const body = new FormData();
    body.append("image", image);
    return apiRequest("/auth/me/profile-image", { method: "PUT", body });
  },
  deleteImage: () =>
    memberRequest("/auth/me/profile-image", { method: "DELETE" }),
  password: (currentPassword, newPassword) =>
    memberRequest("/auth/me/password", {
      method: "POST",
      body: { currentPassword, newPassword },
    }),
};

export function nicknameError(value) {
  const normalized = value.trim().normalize("NFC");
  if (
    [...normalized].length < 2 ||
    [...normalized].length > 30 ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u3164\uffa0\u115f\u1160]/u.test(
      normalized,
    )
  )
    return "닉네임은 2~30자로 입력하고 보이지 않는 문자는 제외해 주세요.";
  return "";
}

export function imageError(file) {
  if (!file) return "프로필 사진을 선택해 주세요.";
  if (file.type && !file.type.startsWith("image/"))
    return "이미지 파일을 선택해 주세요.";
  if (!file.size) return "비어 있는 파일은 사용할 수 없습니다.";
  if (file.size > MAX_SOURCE_BYTES)
    return "원본 사진은 20MB 이하로 선택해 주세요.";
  return "";
}

async function loadImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to the browser image decoder for formats supported by <img>.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("decode"));
      element.src = url;
    });
    return {
      image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(
      "이 브라우저에서 읽을 수 없는 이미지입니다. JPEG, PNG 또는 WebP로 변환해 주세요.",
    );
  }
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(
              new Error(
                "사진을 변환하지 못했습니다. 다른 사진을 선택해 주세요.",
              ),
            ),
      "image/jpeg",
      PROFILE_IMAGE_QUALITY,
    );
  });
}

export async function prepareProfileImage(file) {
  const validation = imageError(file);
  if (validation) throw new Error(validation);

  const decoded = await loadImage(file);
  try {
    const { width, height } = decoded;
    if (
      !width ||
      !height ||
      width > MAX_SOURCE_DIMENSION ||
      height > MAX_SOURCE_DIMENSION ||
      width * height > MAX_SOURCE_PIXELS
    ) {
      throw new Error(
        "사진은 가로·세로 12,000px 및 전체 5,000만 화소 이내여야 합니다.",
      );
    }

    const side = Math.min(width, height);
    const x = (width - side) / 2;
    const y = (height - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = PROFILE_IMAGE_SIZE;
    canvas.height = PROFILE_IMAGE_SIZE;

    const context = canvas.getContext("2d", { alpha: false });
    if (!context)
      throw new Error(
        "사진을 처리할 수 없습니다. 다른 브라우저에서 시도해 주세요.",
      );

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, PROFILE_IMAGE_SIZE, PROFILE_IMAGE_SIZE);
    context.drawImage(
      decoded.image,
      x,
      y,
      side,
      side,
      0,
      0,
      PROFILE_IMAGE_SIZE,
      PROFILE_IMAGE_SIZE,
    );

    const blob = await canvasToBlob(canvas);
    const name = file.name.replace(/\.[^.]+$/, "") || "profile";
    return new File([blob], `${name}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    decoded.release();
  }
}

export function passwordError(current, next, confirmation) {
  if (
    !current ||
    !next ||
    current.length > 128 ||
    next.length < 8 ||
    next.length > 128
  )
    return "현재 비밀번호를 입력하고 새 비밀번호는 8~128자로 입력해 주세요.";
  if (next !== confirmation) return "새 비밀번호 확인이 일치하지 않아요.";
  return "";
}

export function profileError(error) {
  if (error?.status === 401)
    return "로그인이 만료됐어요. 다시 로그인해 주세요.";
  if (error?.status === 429)
    return "비밀번호 확인 요청이 많아요. 5분 후 다시 시도해 주세요.";
  if (error?.status === 409)
    return "다른 비밀번호 변경이 먼저 완료됐어요. 다시 로그인해 주세요.";
  if (error?.status === 503 || !error?.status)
    return "회원 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
  return error.message || "변경하지 못했어요. 입력 내용을 확인해 주세요.";
}
