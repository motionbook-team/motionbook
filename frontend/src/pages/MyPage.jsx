import { Link } from "react-router";
import styles from "./MyPage.module.css";

const destinations = [
  { to: "/my-learning", label: "내 학습실" },
  { to: "/history", label: "내 운동 기록" },
  { to: "/history?tab=learning", label: "구매 내역" },
  { to: "/account", label: "내 정보 관리" },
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
