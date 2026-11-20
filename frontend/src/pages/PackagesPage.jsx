import { useEffect, useState } from "react";
import { Link } from "react-router";
import { commerceApi } from "../services/commerce.js";
import { packageThumbnailUrl } from "../services/thumbnails.js";
import "./Commerce.css";

export default function PackagesPage() {
  const [packages, setPackages] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    commerceApi
      .packages()
      .then((data) => {
        if (alive) setPackages(data);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <main className="shell commerce-page">
      <h1>전문가 운동 패키지</h1>
      <p className="commerce-muted">
        한 번 구매하면 포함된 모든 영상을 시청하고, 각 영상으로 AI 자세 비교를
        할 수 있습니다.
      </p>
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      <div className="commerce-grid">
        {packages.map((p) => (
          <article key={p.packageId} className="commerce-product">
            <img
              src={packageThumbnailUrl(p.packageId)}
              className="commerce-cover"
              alt=""
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
            <h3>{p.title}</h3>
            <p className="commerce-muted">{p.description}</p>
            <div>{p.videos.length}개 강의</div>
            <strong className="commerce-price">
              {p.priceKrw.toLocaleString("ko-KR")}원
            </strong>
            <Link className="button dark" to={"/packages/" + p.packageId}>
              패키지 자세히 보기
            </Link>
          </article>
        ))}
      </div>
      {!error && packages.length === 0 && (
        <p className="commerce-muted">현재 판매 중인 패키지가 없습니다.</p>
      )}
    </main>
  );
}
