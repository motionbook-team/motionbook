import { Link } from "react-router";
import styles from "./MyPage.module.css";

const destinations = [
  { to: "/studio", label: "자세 분석하기" },
  { to: "/history", label: "내 운동 기록" },
  { to: "/library", label: "내 라이브러리" },
];

export default function MyPage() {
  return (
    <main className="shell inner-page">
      <h1>마이페이지</h1>
      <ul className={styles.grid}>
        {destinations.map(({ to, label }) => (
          <li key={to}>
            <Link className={styles.card} to={to}>
              <span>{label}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          </li>
        ))}
        <li>
          <div className={styles.card}>
            <span>구매 내역</span>
            <span className={styles.pending}>준비 중</span>
          </div>
        </li>
      </ul>
    </main>
  );
}
