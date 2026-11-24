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
  cleanupUploaded,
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
    throw new Error(
      "\ud328\ud0a4\uc9c0\uba85\uacfc 0\uc6d0 \uc774\uc0c1\uc758 \uc62c\ubc14\ub978 \ud310\ub9e4 \uac00\uaca9\uc744 \uc785\ub825\ud574 \uc8fc\uc138\uc694.",
    );
  }

  const uploaded = [];
  try {
    const uploadedIds = [];
    for (const row of rows) {
      if (row.referenceId) {
        uploadedIds.push(row.referenceId);
        continue;
      }
      onRow(row.key, { status: "\uc5c5\ub85c\ub4dc \uc911", error: "" });
      try {
        const saved = await upload(row);
        if (!saved?.referenceId)
          throw new Error(
            "\uc5c5\ub85c\ub4dc\ub41c \uc601\uc0c1 ID\ub97c \ud655\uc778\ud558\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4.",
          );
        uploaded.push({ referenceId: saved.referenceId, key: row.key });
        uploadedIds.push(saved.referenceId);
        onRow(row.key, {
          referenceId: saved.referenceId,
          status: "\ubd84\uc11d \uc9c4\ud589 \uc911",
          error: "",
        });
      } catch (reason) {
        onRow(row.key, {
          status: "\uc2e4\ud328",
          error:
            reason.message || "\uc601\uc0c1 \uc5c5\ub85c\ub4dc \uc2e4\ud328",
        });
        throw new Error(
          "\uc601\uc0c1 \ub4f1\ub85d \uc2e4\ud328: " +
            row.title +
            ": " +
            (reason.message ||
              "\ub2e4\uc2dc \uc5c5\ub85c\ub4dc\ud574 \uc8fc\uc138\uc694."),
        );
      }
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      priceKrw: Number(priceKrw),
      referenceIds: uploadedIds,
    };
    return editingId ? await update(editingId, payload) : await create(payload);
  } catch (failure) {
    if (cleanupUploaded) {
      const cleanupFailures = [];
      for (const item of [...uploaded].reverse()) {
        try {
          await cleanupUploaded(item.referenceId);
          onRow(item.key, {
            referenceId: null,
            status: "\ub300\uae30",
            error: "",
          });
        } catch (cleanupError) {
          cleanupFailures.push(cleanupError.message || item.referenceId);
        }
      }
      if (cleanupFailures.length) {
        throw new Error(
          "\ud328\ud0a4\uc9c0 \uc800\uc7a5\uc5d0 \uc2e4\ud328\ud588\uc2b5\ub2c8\ub2e4. " +
            "\uc784\uc2dc \uc601\uc0c1 \uc790\ub3d9 \uc815\ub9ac\ub97c \uc644\ub8cc\ud558\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4. " +
            "\ud655\uc778\ud574 \uc8fc\uc138\uc694.",
        );
      }
    }
    throw failure;
  }
}
