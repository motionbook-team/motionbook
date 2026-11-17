import { useEffect, useState } from "react";
import { commerceApi } from "../services/commerce.js";
import {
  packageThumbnailUrl,
  savePackageThumbnail,
} from "../services/thumbnails.js";
import "./Commerce.css";

export default function PackageManager() {
  const [videos, setVideos] = useState([]);
  const [packages, setPackages] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priceKrw, setPriceKrw] = useState("0");
  const [newPrices, setNewPrices] = useState({});
  const [selected, setSelected] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [thumbnailRevision, setThumbnailRevision] = useState(0);

  async function refresh() {
    const [vs, ps] = await Promise.all([
      commerceApi.myVideos(),
      commerceApi.mine(),
    ]);
    setVideos(vs);
    setPackages(ps);
  }
  useEffect(() => {
    let alive = true;
    Promise.all([commerceApi.myVideos(), commerceApi.mine()])
      .then(([vs, ps]) => {
        if (alive) {
          setVideos(vs);
          setPackages(ps);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  function toggle(id) {
    setSelected((items) =>
      items.includes(id) ? items.filter((v) => v !== id) : [...items, id],
    );
  }
  function move(id, delta) {
    setSelected((old) => {
      const arr = [...old];
      const idx = arr.indexOf(id);
      const next = idx + delta;
      if (idx < 0 || next < 0 || next >= arr.length) return old;
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      return arr;
    });
  }
  function edit(p) {
    setEditingId(p.packageId);
    setTitle(p.title);
    setDescription(p.description);
    setPriceKrw(String(p.priceKrw));
    setSelected(p.videos.map((v) => v.referenceId));
    setError("");
    setNotice("");
  }
  function reset() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setPriceKrw("0");
    setSelected([]);
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = {
        title,
        description,
        priceKrw: Number(priceKrw),
        referenceIds: selected,
      };
      if (editingId) await commerceApi.update(editingId, data);
      else await commerceApi.create(data);
      await refresh();
      reset();
      setNotice(
        "패키지가 임시저장되었습니다. 준비 완료 후 판매 등록을 눌러 주세요.",
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function action(fn, message) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await refresh();
      setNotice(message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const ready = videos.filter(
    (v) => v.processing_status === "READY" && !v.hidden,
  );
  return (
    <section className="commerce-panel">
      <h2>패키지 관리</h2>
      <p className="commerce-muted">
        등록된 영상을 묶어 판매합니다. 구매 시 포함된 모든 영상의 시청과 AI 자세
        비교 권한을 함께 부여합니다.
      </p>
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="commerce-success">
          {notice}
        </p>
      )}
      <h3>{editingId ? "패키지 수정" : "새 패키지 만들기"}</h3>
      <form className="commerce-stack" onSubmit={save}>
        <label>
          패키지명
          <input
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          소개
          <textarea
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          가격 (원)
          <input
            required
            type="number"
            min="0"
            step="1"
            value={priceKrw}
            onChange={(e) => setPriceKrw(e.target.value)}
          />
        </label>
        <h4>포함 영상 선택 및 재생 순서 ({selected.length}개)</h4>
        {ready.length === 0 && (
          <p className="commerce-muted">
            분석 준비가 완료된 영상이 없습니다. 영상을 먼저 등록해 주세요.
          </p>
        )}
        <div className="commerce-list">
          {ready.map((video) => (
            <div key={video.reference_id} className="commerce-list-item">
              <label className="commerce-grow">
                <input
                  type="checkbox"
                  checked={selected.includes(video.reference_id)}
                  disabled={busy}
                  onChange={() => toggle(video.reference_id)}
                />{" "}
                {video.title}
                <small>
                  {video.filming_direction || "촬영 방향 미지정"} ·{" "}
                  {video.publication_status === "PUBLISHED"
                    ? "공개"
                    : "임시저장"}
                </small>
              </label>
              {selected.includes(video.reference_id) && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => move(video.reference_id, -1)}
                    aria-label={video.title + " 위로 이동"}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => move(video.reference_id, 1)}
                    aria-label={video.title + " 아래로 이동"}
                  >
                    ↓
                  </button>
                  <span>{selected.indexOf(video.reference_id) + 1}강</span>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="commerce-toolbar">
          <button
            className="button dark"
            disabled={busy || selected.length === 0}
            type="submit"
          >
            {editingId ? "수정 저장" : "패키지 임시저장"}
          </button>
          {editingId && (
            <button type="button" disabled={busy} onClick={reset}>
              새 패키지 작성
            </button>
          )}
        </div>
      </form>
      <h3>등록 패키지</h3>
      <div className="commerce-grid">
        {packages.map((p) => (
          <article key={p.packageId} className="commerce-product">
            <img
              src={packageThumbnailUrl(p.packageId) + "?v=" + thumbnailRevision}
              className="commerce-cover"
              alt=""
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
            <h3>{p.title}</h3>
            <label className="commerce-muted">
              패키지 대표 이미지 등록
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file)
                    void action(async () => {
                      await savePackageThumbnail(p.packageId, file);
                      setThumbnailRevision((n) => n + 1);
                    }, "대표 이미지가 저장되었습니다.");
                  event.target.value = "";
                }}
              />
            </label>
            <div className="commerce-muted">
              {p.publicationStatus === "PUBLISHED"
                ? "판매 중"
                : p.publicationStatus === "ARCHIVED"
                  ? "판매 중단"
                  : "임시저장"}
            </div>
            <div>
              {p.videos.length}개 영상 · {p.priceKrw.toLocaleString("ko-KR")}원
            </div>
            {p.publicationStatus === "PUBLISHED" && (
              <div className="commerce-toolbar">
                <label>
                  새 판매 가격 (원)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={busy}
                    value={newPrices[p.packageId] ?? String(p.priceKrw)}
                    onChange={(event) =>
                      setNewPrices((prev) => ({
                        ...prev,
                        [p.packageId]: event.target.value,
                      }))
                    }
                  />
                </label>
                <button
                  type="button"
                  disabled={
                    busy ||
                    !Number.isInteger(
                      Number(newPrices[p.packageId] ?? p.priceKrw),
                    ) ||
                    Number(newPrices[p.packageId] ?? p.priceKrw) < 0
                  }
                  onClick={() =>
                    action(
                      () =>
                        commerceApi.updatePrice(
                          p.packageId,
                          Number(newPrices[p.packageId] ?? p.priceKrw),
                        ),
                      "새 가격을 적용했습니다. 기존 구매 금액은 유지됩니다.",
                    )
                  }
                >
                  가격 적용
                </button>
              </div>
            )}
            <div className="commerce-toolbar">
              {p.publicationStatus !== "ARCHIVED" && (
                <button type="button" disabled={busy} onClick={() => edit(p)}>
                  수정
                </button>
              )}
              {p.publicationStatus !== "PUBLISHED" &&
                p.publicationStatus !== "ARCHIVED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      action(
                        () => commerceApi.publish(p.packageId),
                        "패키지를 판매 등록했습니다.",
                      )
                    }
                  >
                    판매 등록
                  </button>
                )}
              {p.publicationStatus === "PUBLISHED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    action(
                      () => commerceApi.archive(p.packageId),
                      "새 판매를 중단했습니다. 기존 구매 권한은 유지됩니다.",
                    )
                  }
                >
                  판매 중단
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      <h3>개별 영상 공개</h3>
      <p className="commerce-muted">
        패키지로 판매할 영상은 위에서 패키지를 판매 등록하면 자동으로
        공개됩니다. 무료로 공개할 영상만 아래 버튼을 사용하세요.
      </p>
      <div className="commerce-list">
        {ready
          .filter((v) => v.publication_status === "DRAFT")
          .map((v) => (
            <div key={v.reference_id} className="commerce-list-item">
              <span className="commerce-grow">{v.title}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  action(
                    () => commerceApi.publishVideo(v.reference_id),
                    "영상이 공개되었습니다.",
                  )
                }
              >
                {Number(v.price_krw) > 0
                  ? "개별 유료 영상 판매 시작"
                  : "무료 영상 공개"}
              </button>
            </div>
          ))}
      </div>
    </section>
  );
}
