import { useState } from "react";
import { useAuth } from "../context/authContext.js";
import { referenceApi } from "../services/references.js";
import "./Commerce.css";

const DIRECTIONS = [
  { value: "FRONT", label: "정면" },
  { value: "SIDE", label: "측면" },
  { value: "BACK", label: "후면" },
  { value: "DIAGONAL", label: "사선" },
];
let seq = 0;
export default function BulkUploadPage({ onUploaded }) {
  const { member } = useAuth();
  const [items, setItems] = useState([]);
  const [running, setRunning] = useState(false);
  function add(files) {
    const next = Array.from(files || []).map((file) => ({
      key: ++seq,
      file,
      title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
      newExerciseName: "",
      filmingDirection: "SIDE",
      status: "대기",
      error: "",
    }));
    setItems((old) => [...old, ...next]);
  }
  function update(key, field, value) {
    setItems((old) =>
      old.map((item) =>
        item.key === key ? { ...item, [field]: value } : item,
      ),
    );
  }
  async function uploadAll() {
    if (!member) return;
    setRunning(true);
    let uploaded = false;
    const todo = items.filter((item) => item.status !== "완료");
    for (const item of todo) {
      if (
        !item.title.trim() ||
        !item.newExerciseName.trim() ||
        !item.filmingDirection
      ) {
        setItems((old) =>
          old.map((v) =>
            v.key === item.key
              ? {
                  ...v,
                  status: "오류",
                  error: "제목, 운동 종류, 촬영 방향을 입력해 주세요.",
                }
              : v,
          ),
        );
        continue;
      }
      if (
        item.file.size > 200 * 1024 * 1024 ||
        !/\.(mp4|mov|webm)$/i.test(item.file.name)
      ) {
        setItems((old) =>
          old.map((v) =>
            v.key === item.key
              ? {
                  ...v,
                  status: "오류",
                  error: "MP4/MOV/WebM 및 200MB 이하만 가능합니다.",
                }
              : v,
          ),
        );
        continue;
      }
      setItems((old) =>
        old.map((v) =>
          v.key === item.key ? { ...v, status: "업로드 중", error: "" } : v,
        ),
      );
      try {
        await referenceApi.registerMine({
          video: item.file,
          title: item.title.trim(),
          newExerciseName: item.newExerciseName.trim(),
          filmingDirection: item.filmingDirection,
          priceKrw: 0,
          expertId: member.memberId,
        });
        uploaded = true;
        setItems((old) =>
          old.map((v) => (v.key === item.key ? { ...v, status: "완료" } : v)),
        );
      } catch (error) {
        setItems((old) =>
          old.map((v) =>
            v.key === item.key
              ? { ...v, status: "오류", error: error.message }
              : v,
          ),
        );
      }
    }
    setRunning(false);
    if (uploaded) onUploaded?.();
  }
  return (
    <section className="commerce-multi-upload">
      <h3>여러 영상 한 번에 등록</h3>
      <p className="commerce-muted">
        영상을 먼저 등록한 뒤, YOLO 처리가 끝나면 패키지로 묶을 수 있습니다.
        영상은 등록 즉시 공개되지 않습니다.
      </p>
      <label className="commerce-drop">
        <strong>영상 파일 선택 (여러 개 가능)</strong>
        <span>MP4 · MOV · WebM / 영상당 200MB · 3분 이내</span>
        <input
          type="file"
          accept=".mp4,.mov,.webm"
          multiple
          disabled={running}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {items.map((item) => (
        <div key={item.key} className="commerce-video-row">
          <div className="commerce-row-header">
            <strong>{item.file.name}</strong>
            <span>{item.status}</span>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                setItems((old) => old.filter((v) => v.key !== item.key))
              }
            >
              제외
            </button>
          </div>
          <div className="commerce-form-grid">
            <label>
              영상 제목
              <input
                value={item.title}
                maxLength={120}
                disabled={running || item.status === "완료"}
                onChange={(e) => update(item.key, "title", e.target.value)}
              />
            </label>
            <label>
              운동 종류
              <input
                value={item.newExerciseName}
                maxLength={80}
                placeholder="예: 스쿼트"
                disabled={running || item.status === "완료"}
                onChange={(e) =>
                  update(item.key, "newExerciseName", e.target.value)
                }
              />
            </label>
            <label>
              촬영 방향
              <select
                value={item.filmingDirection}
                disabled={running || item.status === "완료"}
                onChange={(e) =>
                  update(item.key, "filmingDirection", e.target.value)
                }
              >
                {DIRECTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {item.error && (
            <p role="alert" className="commerce-error">
              {item.error}
            </p>
          )}
        </div>
      ))}
      {items.length > 0 && (
        <button
          type="button"
          className="button dark"
          disabled={
            running || !member || items.every((i) => i.status === "완료")
          }
          onClick={uploadAll}
        >
          {running ? "영상 등록 중..." : "대기 중인 영상 등록"}
        </button>
      )}
    </section>
  );
}
