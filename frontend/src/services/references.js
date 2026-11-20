import { apiRequest } from "./apiClient.js";

/**
 * Reference-video APIs owned by the video/analysis workflow.
 * Account identity and role management remain in the auth module.
 */
export const DEV_EXPERT_ID = "00000000-0000-4000-8000-000000000001";

export const referenceExerciseApi = {
  list: () => apiRequest("/reference-exercises"),
};

export const referenceApi = {
  list: (filters = {}, { signal } = {}) => {
    const params = new URLSearchParams();
    if (filters.exerciseId) params.set("exerciseId", filters.exerciseId);
    if (filters.expertId) params.set("expertId", filters.expertId);
    const suffix = params.size ? "?" + params : "";
    return apiRequest("/references" + suffix, { signal });
  },

  get: (id, { signal } = {}) =>
    apiRequest("/references/" + encodeURIComponent(id), { signal }),

  publicVideoUrl: (id) =>
    "/api/references/" + encodeURIComponent(id) + "/video",

  mine: async (expertId = DEV_EXPERT_ID) => {
    const query = "?expertId=" + encodeURIComponent(expertId);
    const [videos, classificationResult] = await Promise.all([
      apiRequest("/experts/me/references" + query),
      apiRequest("/experts/me/reference-classification-status" + query)
        .then((rows) => ({ rows }))
        .catch(() => ({ rows: [] })),
    ]);
    // Classification metadata is optional: its failure must not hide owned videos.
    const classifications = classificationResult.rows;
    const byId = new Map(
      classifications.map((item) => [item.referenceId, item]),
    );

    return videos.map((video) => {
      const classification = byId.get(video.referenceId);
      return {
        ...video,
        classificationStatus: classification?.classificationStatus || "PENDING",
        rawExerciseName: classification?.rawExerciseName || "",
        classifiedExerciseName: classification?.displayName || "",
        aiStatus: classification?.aiStatus || "NOT_STARTED",
        aiError: classification?.aiError || "",
      };
    });
  },

  registerMine: ({
    video,
    title,
    priceKrw,
    exerciseId,
    newExerciseName,
    description,
    keyPoints,
    filmingGuide,
    difficulty,
    filmingDirection,
    packageUpload = false,
    expertId = DEV_EXPERT_ID,
  }) => {
    const form = new FormData();
    form.append("video", video);
    form.append("title", title);
    form.append("priceKrw", String(priceKrw));
    form.append("expertId", expertId);
    form.append("packageUpload", String(packageUpload));

    for (const [key, value] of Object.entries({
      exerciseId,
      newExerciseName,
      description,
      keyPoints,
      filmingGuide,
      difficulty,
      filmingDirection,
    })) {
      if (value) form.append(key, value);
    }

    return apiRequest("/experts/me/references", {
      method: "POST",
      body: form,
    });
  },

  updateMine: (id, fields, expertId = DEV_EXPERT_ID) =>
    apiRequest(
      "/experts/me/references/" +
        encodeURIComponent(id) +
        "?expertId=" +
        encodeURIComponent(expertId),
      {
        method: "PATCH",
        body: { ...fields, priceKrw: Number(fields.priceKrw) },
      },
    ),

  deleteMine: (id, expertId = DEV_EXPERT_ID) =>
    apiRequest(
      "/experts/me/references/" +
        encodeURIComponent(id) +
        "?expertId=" +
        encodeURIComponent(expertId),
      { method: "DELETE" },
    ),

  previewUrl: (id, expertId = DEV_EXPERT_ID) =>
    "/api/experts/me/references/" +
    encodeURIComponent(id) +
    "/video?expertId=" +
    encodeURIComponent(expertId),

  feedback: {
    get: (id) =>
      apiRequest("/references/" + encodeURIComponent(id) + "/feedback"),
    review: (id, data) =>
      apiRequest("/references/" + encodeURIComponent(id) + "/feedback/review", {
        method: "PUT",
        body: data,
      }),
    comment: (id, value) =>
      apiRequest(
        "/references/" + encodeURIComponent(id) + "/feedback/comments",
        { method: "POST", body: { body: value } },
      ),
    removeComment: (id, commentId) =>
      apiRequest(
        "/references/" +
          encodeURIComponent(id) +
          "/feedback/comments/" +
          commentId,
        { method: "DELETE" },
      ),
    like: (id, liked) =>
      apiRequest(
        "/references/" +
          encodeURIComponent(id) +
          "/feedback/like?liked=" +
          liked,
        { method: "PUT" },
      ),
  },

  adminClassificationList: () => apiRequest("/admin/reference-classifications"),

  adminClassify: (id, data) =>
    apiRequest("/admin/reference-classifications/" + encodeURIComponent(id), {
      method: "PATCH",
      body: data,
    }),

  adminRequestSuggestion: (id) =>
    apiRequest(
      "/admin/reference-classifications/" +
        encodeURIComponent(id) +
        "/suggestion",
      { method: "POST" },
    ),

  adminSimilar: (id) =>
    apiRequest(
      "/admin/reference-classifications/" + encodeURIComponent(id) + "/similar",
    ),

  adminIndex: (id) =>
    apiRequest(
      "/admin/reference-classifications/" + encodeURIComponent(id) + "/index",
      { method: "POST" },
    ),

  adminClassificationVideoUrl: (id) =>
    "/api/admin/reference-classifications/" + encodeURIComponent(id) + "/video",
};
