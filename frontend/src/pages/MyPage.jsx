import { Link } from "react-router";
import styles from "./MyPage.module.css";

const destinations = [
  { to: "/account", label: "내 정보 관리" },
  { to: "/studio", label: "자세 분석하기" },
  { to: "/my-learning", label: "내 학습실" },
  { to: "/history", label: "내 운동 기록" },
  { to: "/library", label: "내 라이브러리" },
  { to: "/history?tab=learning", label: "구매 내역" },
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
      </ul>
    </main>
  );
}
