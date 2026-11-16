import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import LiveAnalysisReport from "./LiveAnalysisReport.jsx";
import { useApp } from "../context/appContext.js";
import { formatPrice } from "../data/demoData.js";
import { defaultReportExerciseId, getReportDemo } from "../data/reportDemo.js";
import styles from "./ReportPage.module.css";

const tabs = [
  { id: "result", label: "분석 결과" },
  { id: "feedback", label: "피드백" },
  { id: "history", label: "저장 기록" },
];

const feedbackGroups = [
  { key: "strengths", title: "잘한 점" },
  { key: "improvements", title: "개선할 점" },
  { key: "tips", title: "다음 운동 팁" },
];

const expertFeedbackPrefix = "전문가 비교 ·";

function isExpertFeedback(message) {
  return message.startsWith(expertFeedbackPrefix);
}

function getFeedbackSections(feedback, exerciseCode) {
  const sections = feedbackGroups.map(({ key, title }) => ({
    key,
    title,
    messages: feedback[key] ?? [],
  }));
  if (exerciseCode !== "SQUAT") return sections;

  const expertMessages = Object.values(feedback)
    .flat()
    .filter(isExpertFeedback);
  if (!expertMessages.length) return sections;

  return [
    ...sections.map((section) => ({
      ...section,
      messages: section.messages.filter(
        (message) => !isExpertFeedback(message),
      ),
    })),
    {
      key: "expert-comparison",
      title: "전문가 영상 비교 피드백",
      messages: [...new Set(expertMessages)],
    },
  ];
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

function totalScore(record, criteria) {
  return criteria.reduce((sum, { key }) => sum + record.scores[key], 0);
}

function measurementText(record) {
  return (record.measurements ?? [])
    .map(({ label, value, unit }) => `${label} ${value}${unit ?? ""}`)
    .join(" · ");
}

function assessment(score) {
  if (score >= 80) return "좋아요. 동작이 비교적 안정적이에요.";
  if (score >= 75)
    return "전반적으로 잘했어요. 피드백을 보고 한 가지씩 다듬어 보세요.";
  return "동작을 천천히 반복하면서 자세를 맞춰 보세요.";
}

function VideoPreview({ expert, item, videoUrl, file }) {
  return (
    <div className="comparison">
      <div>
        <h3>01　{expert.name} 전문가 동작</h3>
        <img src={item.img} alt="기준 이미지" />
        <small>
          동작 영상 영역 · 샘플 · {formatPrice(expert.price)} (판매 예시)
        </small>
      </div>
      <div>
        <h3>02　내 움직임</h3>
        {videoUrl ? (
          <video src={videoUrl} controls playsInline />
        ) : (
          <div className="no-video">아직 제출한 영상이 없습니다.</div>
        )}
        <small>{file?.name || "사용자 영상 영역"}</small>
      </div>
    </div>
  );
}

function RecordNotice({ record }) {
  return (
    <div className={styles.empty}>
      <h2>
        {record ? "분석을 완료하지 못했어요" : "아직 분석 결과가 없습니다"}
      </h2>
      <p>
        {record?.reason ?? "분석을 완료하면 점수와 피드백을 확인할 수 있어요."}
      </p>
    </div>
  );
}

function ScorePanel({ record, criteria }) {
  const score = totalScore(record, criteria);
  const maxScore = criteria.reduce((sum, { max }) => sum + max, 0);
  const percentage = maxScore > 0 ? (score / maxScore) * 100 : 0;
  const measurements = measurementText(record);
  return (
    <div className={styles.scoreGrid}>
      <section className={styles.overview}>
        <h2>종합 점수</h2>
        <div className={styles.gauge}>
          <svg viewBox="0 0 200 112" aria-hidden="true">
            <path className={styles.track} d="M12 100 A88 88 0 0 1 188 100" />
            <path
              className={styles.fill}
              d="M12 100 A88 88 0 0 1 188 100"
              pathLength="100"
              strokeDasharray={`${percentage} 100`}
            />
          </svg>
          <p className={styles.total}>
            <strong>{score}</strong> / {maxScore}점
          </p>
        </div>
        <p className={styles.assessment}>{assessment(percentage)}</p>
        {measurements && <p className={styles.meta}>{measurements}</p>}
      </section>
      <section className={styles.breakdown}>
        <h2>항목별 점수</h2>
        <ul>
          {criteria.map(({ key, label, max }) => (
            <li key={key}>
              <div className={styles.criterion}>
                <span>{label}</span>
                <span>
                  <strong>{record.scores[key]}</strong> / {max}점
                </span>
              </div>
              <progress
                aria-label={label}
                value={record.scores[key]}
                max={max}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ExerciseReport({ app, exercise, scenario }) {
  const { records, criteria } = getReportDemo(exercise.id, scenario);
  const [selectedId, setSelectedId] = useState(records[0]?.id);
  const [activeTab, setActiveTab] = useState(
    scenario === "empty" ? "history" : "result",
  );
  const tabRefs = useRef([]);
  const record = records.find(({ id }) => id === selectedId);
  const completed = record?.status === "completed";

  function activateTab(index) {
    setActiveTab(tabs[index].id);
    tabRefs.current[index]?.focus();
  }

  function handleTabKey(event, index) {
    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = destinations[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    activateTab(next);
  }

  return (
    <main className={`shell inner-page ${styles.report}`}>
      <div className="eyeline">Analysis / Demo</div>
      <h1>동작 비교 리포트</h1>
      <div className={styles.heading}>
        <p className="lead">{exercise.name} 자세 분석 결과</p>
        {record && (
          <span
            className={`${styles.status} ${completed ? styles.completed : styles.failed}`}
          >
            {completed ? "분석 완료" : "분석 실패"}
          </span>
        )}
      </div>
      <div className="warning">
        테스트 데이터 · 실제 영상 분석이나 DB 저장은 연결 전입니다.
      </div>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label={`${exercise.name} 분석 리포트`}
      >
        {tabs.map(({ id, label }, index) => (
          <button
            key={id}
            id={`report-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`report-panel-${id}`}
            tabIndex={activeTab === id ? 0 : -1}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            onClick={() => activateTab(index)}
            onKeyDown={(event) => handleTabKey(event, index)}
          >
            {label}
          </button>
        ))}
      </div>
      {tabs.map(({ id }) => (
        <section
          key={id}
          id={`report-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`report-tab-${id}`}
          tabIndex={0}
          hidden={activeTab !== id}
        >
          {activeTab === id && (
            <>
              {id !== "history" && record && (
                <p className={styles.recordDate}>
                  분석 일시{" "}
                  <time dateTime={record.analyzedAt}>
                    {dateFormat.format(new Date(record.analyzedAt))}
                  </time>
                </p>
              )}
              {id === "result" &&
                (completed ? (
                  <>
                    <ScorePanel record={record} criteria={criteria} />
                    {record.id === records[0]?.id &&
                      app.file &&
                      app.item.id === exercise.id && (
                        <div className={styles.preview}>
                          <VideoPreview {...app} />
                        </div>
                      )}
                  </>
                ) : (
                  <RecordNotice record={record} />
                ))}
              {id === "feedback" &&
                (completed ? (
                  <div className={styles.feedback}>
                    {getFeedbackSections(record.feedback, exercise.code).map(
                      ({ key, title, messages }) => (
                        <section key={key}>
                          <h2>{title}</h2>
                          <ul>
                            {messages.map((message) => (
                              <li key={message}>{message}</li>
                            ))}
                          </ul>
                        </section>
                      ),
                    )}
                  </div>
                ) : (
                  <RecordNotice record={record} />
                ))}
              {id === "history" &&
                (records.length ? (
                  <ul className={styles.history}>
                    {records.map((entry) => {
                      const measurements = measurementText(entry);
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(entry.id);
                              activateTab(0);
                            }}
                          >
                            <span>
                              <strong>{entry.exercise}</strong>
                              <span className={styles.meta}>
                                <time dateTime={entry.analyzedAt}>
                                  {dateFormat.format(
                                    new Date(entry.analyzedAt),
                                  )}
                                </time>
                                {measurements && ` · ${measurements}`}
                              </span>
                            </span>
                            <strong>
                              {entry.status === "completed"
                                ? `${totalScore(entry, criteria)}점`
                                : "분석 실패"}
                            </strong>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className={styles.empty}>
                    <h2>저장된 분석 기록이 없어요</h2>
                    <p>분석 결과가 저장되면 여기에서 다시 볼 수 있어요.</p>
                  </div>
                ))}
            </>
          )}
        </section>
      ))}
      <button
        className="underlink report-retry"
        onClick={() => app.go("studio", exercise.id)}
      >
        다른 영상 분석하기 ↗
      </button>
    </main>
  );
}

function DemoReportPage() {
  const app = useApp();
  const [params] = useSearchParams();
  const scenario = params.get("demo");

  const requestedExercise = app.data.find(
    ({ id }) => String(id) === params.get("exercise"),
  );
  // 직접 방문은 기존 스쿼트 시연을 열고, 촬영 흐름에서는 선택한 운동을 사용합니다.
  const defaultExercise = app.data.find(
    ({ id }) => id === defaultReportExerciseId,
  );
  const exercise =
    requestedExercise ??
    (app.file && !scenario ? app.item : defaultExercise) ??
    app.item;

  return (
    <ExerciseReport
      key={`${exercise.id}:${scenario}`}
      app={app}
      exercise={exercise}
      scenario={scenario}
    />
  );
}

export default function ReportPage() {
  const [params] = useSearchParams();
  return params.get("analysisId") ? <LiveAnalysisReport /> : <DemoReportPage />;
}
