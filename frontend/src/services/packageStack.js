export const MAX_PACKAGE_VIDEOS = 30;

export function emptyStackVideo(key) {
  return {
    key,
    file: null,
    title: "",
    exercise: "",
    direction: "SIDE",
    description: "",
    keyPoints: "",
    filmingGuide: "",
    difficulty: "",
    referenceId: null,
    status: "대기",
    error: "",
  };
}

export function validateStack(rows) {
  if (!rows.length || rows.length > MAX_PACKAGE_VIDEOS) {
    return "패키지는 영상 1~30개로 구성할 수 있습니다.";
  }
  for (const [index, row] of rows.entries()) {
    if (row.referenceId) continue;
    if (
      !row.file ||
      !row.title.trim() ||
      !row.exercise.trim() ||
      !row.direction
    ) {
      return `${index + 1}번째 영상의 파일·제목·운동 종류·촬영 방향을 입력해 주세요.`;
    }
    if (
      !/\.(mp4|mov|webm)$/i.test(row.file.name) ||
      row.file.size === 0 ||
      row.file.size > 200 * 1024 * 1024
    ) {
      return `${index + 1}번째 영상은 MP4/MOV/WebM, 200MB 이하만 등록할 수 있습니다.`;
    }
  }
  const ids = rows
    .filter((row) => row.referenceId)
    .map((row) => row.referenceId);
  if (new Set(ids).size !== ids.length)
    return "같은 영상을 중복 추가할 수 없습니다.";
  return null;
}

export async function saveStackPackage({
  rows,
  title,
  description,
  priceKrw,
  editingId,
  upload,
  create,
  update,
  onRow,
}) {
  const error = validateStack(rows);
  if (error) throw new Error(error);
  if (
    !title.trim() ||
    title.trim().length > 120 ||
    !Number.isInteger(Number(priceKrw)) ||
    priceKrw === "" ||
    Number(priceKrw) < 0
  ) {
    throw new Error("패키지명과 0원 이상의 올바른 판매 가격을 입력해 주세요.");
  }
  const uploadedIds = [];
  for (const row of rows) {
    if (row.referenceId) {
      uploadedIds.push(row.referenceId);
      continue;
    }
    onRow(row.key, { status: "업로드 중", error: "" });
    try {
      const saved = await upload(row);
      if (!saved?.referenceId)
        throw new Error("등록된 영상 번호를 확인하지 못했습니다.");
      uploadedIds.push(saved.referenceId);
      onRow(row.key, {
        referenceId: saved.referenceId,
        status: "분석 진행 중",
        error: "",
      });
    } catch (reason) {
      onRow(row.key, {
        status: "오류",
        error: reason.message || "영상 등록 실패",
      });
      throw new Error(
        `영상 "${row.title}" 등록 실패: ${reason.message || "알 수 없는 오류"}`,
      );
    }
  }
  const payload = {
    title: title.trim(),
    description: description.trim(),
    priceKrw: Number(priceKrw),
    referenceIds: uploadedIds,
  };
  return editingId ? update(editingId, payload) : create(payload);
}
