import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { commerceApi } from "../services/commerce.js";
import { packageThumbnailUrl } from "../services/thumbnails.js";
import "./Commerce.css";

export default function PackageDetailPage() {
  const { id } = useParams();
  const { member } = useAuth();
  const [p, setPackage] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([
      commerceApi.package(id),
      member ? commerceApi.purchases() : Promise.resolve([]),
    ])
      .then(([item, owned]) => {
        if (alive) {
          setPackage(item);
          setPurchases(owned);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [id, member]);
  const owned = purchases.some(
    (r) =>
      r.productType === "PACKAGE" &&
      r.productId === id &&
      r.status !== "REFUNDED",
  );
  async function buy() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await commerceApi.demoPurchase("PACKAGE", id);
      setPurchases(await commerceApi.purchases());
      setNotice(
        "개발용 테스트 구매가 완료되었습니다. 포함 영상 전체를 이용할 수 있습니다.",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!p && !error)
    return (
      <main className="shell commerce-page">패키지를 불러오는 중입니다.</main>
    );
  return (
    <main className="shell commerce-page">
      <Link to="/packages">← 전체 패키지</Link>
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      {p && (
        <>
          <img
            src={packageThumbnailUrl(p.packageId)}
            className="commerce-cover"
            alt=""
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
          <h1>{p.title}</h1>
          <p>{p.description}</p>
          <div className="commerce-panel">
            <strong className="commerce-price">
              {p.priceKrw.toLocaleString("ko-KR")}원
            </strong>
            <p className="commerce-muted">
              포함 영상 {p.videos.length}개 · 영상 시청 + 각 영상 AI 자세 비교
              모두 포함
            </p>
            {!member && (
              <Link className="button dark" to="/login">
                로그인 후 구매
              </Link>
            )}
            {member && !owned && p.publicationStatus === "PUBLISHED" && (
              <button
                type="button"
                className="button dark"
                disabled={busy}
                onClick={buy}
              >
                {busy ? "처리 중..." : "테스트 구매 (실제 결제 없음)"}
              </button>
            )}
            {owned && (
              <p className="commerce-success">
                구매한 패키지입니다. 강의를 선택해 학습하세요.
              </p>
            )}
            {notice && (
              <p role="status" className="commerce-success">
                {notice}
              </p>
            )}
          </div>
          <h2>강의 목록</h2>
          <div className="commerce-list">
            {p.videos.map((video, index) => (
              <div className="commerce-list-item" key={video.referenceId}>
                <strong>{index + 1}강</strong>
                <div className="commerce-grow">
                  <strong>{video.title}</strong>
                  <small>{video.filmingDirection || "촬영 정보 없음"}</small>
                </div>
                {owned && (
                  <Link to={"/videos/" + video.referenceId}>
                    영상 시청 · 자세 비교
                  </Link>
                )}
                {!owned && <span className="commerce-muted">구매 후 이용</span>}
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
