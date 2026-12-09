import {
  getFeedbackSections,
  getReportScores,
  toAnalysisReport,
} from "../../data/analysisReport.js";
import { coachSquatFeedback } from "../../data/squatCoaching.js";
import styles from "./SquatUserReport.module.css";

// Reuse stored scores only; feedback and AI grading remain unchanged.
export function squatScoreDisplay(result) {
  if (result.exerciseId !== "SQUAT" || result.analysisMode !== "PRECISION")
    return null;
  const scores = getReportScores(toAnalysisReport(result));
  const messages = [
    ...(Array.isArray(result.squatDetails?.feedback?.expertComparison)
      ? result.squatDetails.feedback.expertComparison
      : []),
    ...(Array.isArray(result.feedback) ? result.feedback : []),
  ].filter((message) => typeof message === "string");
  const expert = ["깊이", "상체 기울기", "타이밍", "무릎 각도"].map(
    (metric) => {
      const values = [
        ...new Set(
          messages.flatMap((message) => {
            const source = message.trim().replace(/^\d+\s*회차\s*·\s*/, "");
            if (!source.startsWith(`전문가 비교 · ${metric} `)) return [];
            const value = coachSquatFeedback(source).score;
            return Number.isFinite(value) && value >= 0 && value <= 100
              ? [value]
              : [];
          }),
        ),
      ];
      // Conflicting values are not averaged or replaced by an invented score.
      return values.length === 1 ? values[0] : null;
    },
  );
  return {
    ...scores,
    score: scores.score === null ? null : Math.round(scores.score),
    expert,
  };
}

function ScoreBar({ label, value }) {
  const displayed = Math.round(value);
  return (
    <div className={styles.scoreItem}>
      <div className={styles.scoreLine}>
        <span>{label}</span>
        <strong>{displayed} / 100점</strong>
      </div>
      <progress aria-label={`${label} 점수`} max="100" value={displayed} />
    </div>
  );
}

function SquatScorePanel({ scores }) {
  return (
    <div className={styles.scoreGrid}>
      <section className={`${styles.card} ${styles.scoreOverview}`}>
        <h2>종합 점수</h2>
        {scores.score === null ? (
          <p>표시할 종합 점수가 없습니다.</p>
        ) : (
          <div
            className={styles.gauge}
            role="img"
            aria-label={`종합 점수 ${scores.score} / 100점`}
          >
            <svg viewBox="0 0 200 112" aria-hidden="true">
              <path className={styles.track} d="M12 100 A88 88 0 0 1 188 100" />
              <path
                className={styles.fill}
                d="M12 100 A88 88 0 0 1 188 100"
                pathLength="100"
                strokeDasharray={`${scores.score} 100`}
              />
            </svg>
            <p className={styles.total}>
              <strong>{scores.score}</strong> / 100점
            </p>
          </div>
        )}
      </section>
      {scores.breakdown.length > 0 && (
        <section className={styles.card}>
          <h2>항목별 점수</h2>
          {scores.breakdown.map(({ key, label, value }) => (
            <ScoreBar key={key} label={label} value={value} />
          ))}
        </section>
      )}
    </div>
  );
}
export function squatUserReport(result) {
  const sections = getFeedbackSections(
    {
      feedback: result.squatDetails?.feedback,
      feedbackMessages: result.feedback,
    },
    "SQUAT",
  );
  const unique = (values) => [...new Set(values.filter(Boolean))];
  const clean = (message) => {
    const source = message.replace(/^\d+\s*회차\s*·\s*/, "");
    // Never use score-based expert coaching to infer a movement or correction.
    if (/전문가 비교 ·/.test(source)) {
      return source.replace(/(?:유사도\s*)?\d+(?:\.\d+)?점\.?\s*/g, "").trim();
    }
    if (/점수|\d+(?:\.\d+)?\s*점/.test(source)) return "";
    return coachSquatFeedback(source).text;
  };
  const group = (key) =>
    unique(
      sections
        .filter((s) => s.key === key)
        .flatMap((s) => s.messages)
        .map(clean),
    );
  const improvements = group("improvements");
  const strengths = group("strengths").filter((m) => !improvements.includes(m));
  const tips = group("tips").filter(
    (m) => !improvements.includes(m) && !strengths.includes(m),
  );
  const general = group("general").filter(
    (m) => ![...improvements, ...strengths, ...tips].includes(m),
  );
  const expert = group("expert-comparison");
  const expertSources = sections
    .filter((section) => section.key === "expert-comparison")
    .flatMap((section) => section.messages);
  const metrics = [
    ["앉는 깊이", "깊이"],
    ["상체 자세", "상체 기울기"],
    ["동작 속도", "타이밍"],
    ["움직임 조절", "무릎 각도"],
  ];
  const matchesMetric = (message, metric) =>
    message === `전문가 비교 · ${metric}` ||
    message.startsWith(`전문가 비교 · ${metric} `);
  const expertNotes = expert.filter(
    (message) => !metrics.some(([, metric]) => matchesMetric(message, metric)),
  );
  const cards = metrics.map(([title, metric]) => ({
    title,
    messages: expert
      .filter((m) => matchesMetric(m, metric))
      .map((m) =>
        expertSummary(
          metric,
          m,
          expertSources.find((source) => clean(source) === m),
        ),
      ),
  }));
  const completed = result.squatDetails?.repetitions?.completed;
  return {
    cards,
    strengths,
    improvements,
    tips,
    general,
    expert,
    expertNotes,
    completed: Number.isInteger(completed) && completed >= 0 ? completed : null,
    repetitions: [
      ["shallow", "얕게 앉은 시도"],
      ["incomplete", "끝까지 마치지 못한 시도"],
    ].flatMap(([key, label]) => {
      const value = result.squatDetails?.repetitions?.[key];
      return Number.isInteger(value) && value >= 0
        ? [`${label}: ${value}회`]
        : [];
    }),
  };
}

// Reuse squatCoaching's existing display criteria (rounded similarity >= 85;
// phase gap >= 3 degrees / 5 percentage points). These are presentation rules,
// not a new AI grading scheme. Unsigned differences never establish direction.
function expertSummary(metric, message, original) {
  const unit = metric === "타이밍" ? "%" : "°";
  const down = message.match(new RegExp(`하강 (\\d+(?:\\.\\d+)?)${unit}`));
  const up = message.match(new RegExp(`상승 (\\d+(?:\\.\\d+)?)${unit}`));
  const depth = message.match(/평균 (\d+(?:\.\d+)?)%\(허벅지 길이 기준\)/);
  if (!(down && up) && !(metric === "깊이" && depth))
    return "자세한 비교 내용은 아래의 ‘내 운동 자세 자세히 보기’에서 확인해 주세요.";
  const score = original ? coachSquatFeedback(original).score : undefined;
  if (!Number.isFinite(score))
    return "자세한 비교 내용은 아래의 ‘내 운동 자세 자세히 보기’에서 확인해 주세요.";
  const subject = {
    깊이: "앉는 깊이가",
    "상체 기울기": "상체의 기울기가",
    타이밍: "내려가고 일어서는 동작에 걸린 시간이",
    "무릎 각도": "무릎을 굽히고 펴는 움직임이",
  }[metric];
  if (Math.round(score) >= 85) return `${subject} 전문가 영상과 비슷했어요.`;
  const summary = `${subject} 전문가 영상과 차이가 있었어요.`;
  if (
    down &&
    up &&
    Math.abs(Number(down[1]) - Number(up[1])) >= (metric === "타이밍" ? 5 : 3)
  ) {
    const larger = Number(down[1]) > Number(up[1]) ? "내려갈 때" : "일어설 때";
    const smaller = Number(down[1]) > Number(up[1]) ? "일어설 때" : "내려갈 때";
    return `${summary} ${smaller}보다 ${larger} 전문가와의 차이가 더 컸어요.`;
  }
  return summary;
}

function Messages({ messages, limit }) {
  return messages
    .slice(0, limit ?? messages.length)
    .map((message) => <p key={message}>{message}</p>);
}

export default function SquatUserReport({ result }) {
  const report = squatUserReport(result);
  const scores = squatScoreDisplay(result);
  return (
    <article className={styles.report}>
      <div className="eyeline">Analysis / Report</div>
      <div className={styles.heading}>
        <h1>스쿼트 운동 분석 결과</h1>
        <span className={styles.badge}>분석 완료</span>
      </div>
      {scores && <SquatScorePanel scores={scores} />}
      <section className={styles.card} aria-labelledby="squat-overview">
        <h2 id="squat-overview">전체 운동 결과 요약</h2>
        <p>
          영상에서 확인된 자세를 정리했어요. 잘한 부분과 신경 쓸 부분을 함께
          확인해 보세요.
        </p>
        <Messages messages={report.general} limit={2} />
      </section>
      <section className={styles.card}>
        <h2>완료한 운동 횟수</h2>
        <p className={styles.count}>
          {report.completed === null
            ? "확인할 수 없어요"
            : `${report.completed}회`}
        </p>
        <p>분석에서 끝까지 마친 것으로 확인된 횟수예요.</p>
      </section>
      <section className={styles.section}>
        <h2>자세 피드백</h2>
        {report.strengths.length > 0 && report.improvements.length > 0 && (
          <p className={styles.note}>
            반복 동작마다 자세가 달라 잘한 점과 개선할 점이 함께 있을 수 있어요.
          </p>
        )}
        <div className={styles.feedbackGrid}>
          {[
            ["strengths", "✓", "잘한 점"],
            ["improvements", "!", "개선할 점"],
            ["tips", "💡", "다음 운동 팁"],
          ].map(([key, icon, title]) => (
            <section
              key={key}
              className={`${styles.card} ${styles.feedbackCard} ${styles[key]}`}
            >
              <h3>
                <span aria-hidden="true">{icon}</span>
                {title}
              </h3>
              {report[key].length ? (
                <ul>
                  {report[key].slice(0, 3).map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              ) : (
                <p>이번 분석에는 해당 안내가 없어요.</p>
              )}
            </section>
          ))}
        </div>
      </section>
      <section className={styles.section}>
        <h2>전문가 영상 비교 피드백</h2>
        <p>전문가와 다른 부분이 있다고 해서 잘못된 자세라는 뜻은 아니에요.</p>
        {!report.expert.length && <p>전문가와 비교한 자세 정보가 없어요.</p>}
        <Messages messages={report.expertNotes} />
        <div className={styles.grid}>
          {report.cards.map((card, index) => (
            <section className={styles.card} key={card.title}>
              <h3>{card.title}</h3>
              {scores?.expert[index] !== null &&
                scores?.expert[index] !== undefined && (
                  <ScoreBar label={card.title} value={scores.expert[index]} />
                )}
              {card.messages.length ? (
                <Messages messages={card.messages} limit={1} />
              ) : (
                <p>이 항목을 비교할 정보가 없어요.</p>
              )}
            </section>
          ))}
        </div>
      </section>
      <details className={styles.card}>
        <summary>내 운동 자세 자세히 보기</summary>
        {[
          [
            "추가 자세 피드백",
            [
              ...report.strengths.slice(3),
              ...report.improvements.slice(3),
              ...report.tips.slice(3),
            ],
          ],
          [
            "전문가 비교 측정 근거",
            report.expert.filter((m) => !report.expertNotes.includes(m)),
          ],
          ["반복 횟수 상세", report.repetitions],
          ["추가 안내", report.general.slice(2)],
        ]
          .filter(([, values]) => values.length)
          .map(([title, values]) => (
            <section key={title}>
              <h3>{title}</h3>
              <Messages messages={values} />
            </section>
          ))}
      </details>
    </article>
  );
}
