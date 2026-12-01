import {
  adaptPlankReport,
  plankLabel as originalLabel,
  plankMeasurement,
} from "../../services/plankReportAdapter.js";
import shared from "../../pages/ReportPage.module.css";
import squat from "../../pages/SquatReport.module.css";
import styles from "./PlankAnalysisReport.module.css";

// Presentation only. Raw measurements, codes and per-basis evidence stay in the supplied result.
const labels = {
  SUPPORTED_SET_CANDIDATES: "플랭크 구간 확인",
  SUPPORT_CANDIDATE: "자세 확인",
  CONTINUITY_UNCERTAIN: "자세를 계속 유지했는지 확인하기 어려움",
  ONSET_UNCERTAIN: "시작 시점을 확인하기 어려움",
  RIGHT_CENSORED_CLIP: "영상이 끝나 종료 시점을 확인하기 어려움",
  CANDIDATES: "기준을 벗어나거나 돌아오는 움직임이 관측됨",
  AVAILABLE_ON_OBSERVED_CHANNELS: "확인된 자세에서 비교 가능",
  fixed: "고정 기준",
  initial: "자신의 처음 자세",
  expert: "전문가 영상 기준",
};
const plankLabel = (code) =>
  Object.hasOwn(labels, code) ? labels[code] : originalLabel(code);
const bases = ["fixed", "initial", "expert"];
const setName = (set) => `구간 ${set.id ?? "번호 미제공"}`;
const friendlyFeedback = (text) =>
  text
    .replaceAll("지지 자세 관측", "플랭크 자세가 확인된 시간")
    .replaceAll("세트 후보", "구간")
    .replaceAll("개인 초기 기준", "자신의 처음 자세")
    .replaceAll("연속성 확인 보류", "자세를 계속 유지했는지 확인하기 어려움")
    .replace(
      /세트 (\d+)에서 지지 후보를 ([\d.,]+)초 관측했습니다\./g,
      "구간 $1에서 플랭크 자세가 $2초 확인되었습니다.",
    );
const feedbackFor = (report) => [
  ...new Set(
    report.feedback
      .filter(
        (item) =>
          !/(채널|표본|사건 후보|모델\s*[LR]|\b(?:q|u)\b|관절각)/.test(
            item.text,
          ),
      )
      .map((item) => friendlyFeedback(item.text))
      .filter((text) => {
        // Omit only a complete sentence repeating the same interval duration.
        const match = text.match(
          /^구간 (\d+)에서 플랭크 자세가 ([\d.,]+)초 확인되었습니다\.$/,
        );
        return (
          !match ||
          !report.sets.some(
            (set) =>
              set.id === Number(match[1]) &&
              typeof set.continuity.observedSupportSeconds === "number" &&
              set.continuity.observedSupportSeconds ===
                Number(match[2].replaceAll(",", "")),
          )
        );
      })
      .map((text) =>
        text.replace(/(?<![\d.,+-])(\d[\d,]*(?:\.\d+)?)초/g, (_, value) =>
          plankMeasurement(
            { seconds: Number(value.replaceAll(",", "")) },
            "seconds",
          ),
        ),
      ),
  ),
];

function NextObservation({ holds, limit = 3 }) {
  const reasons = new Set(holds.map((item) => item.reason));
  const messages = [];
  const onset =
    reasons.has("ONSET_UNCERTAIN") || reasons.has("LEFT_CENSORED_CLIP");
  const ending = reasons.has("RIGHT_CENSORED_CLIP");
  if (onset && ending)
    messages.push(
      "이번 영상에서는 플랭크를 정확히 언제 시작하고 끝냈는지 확인하기 어려웠습니다. 다음 촬영에서는 운동 시작 전부터 자세를 완전히 풀 때까지 담아 주세요.",
    );
  else if (onset)
    messages.push(
      "이번 영상에서는 플랭크를 정확히 언제 시작했는지 확인하기 어려웠습니다. 다음 촬영에서는 운동 시작 전부터 담아 주세요.",
    );
  else if (ending)
    messages.push(
      "영상이 끝나 플랭크 자세를 완전히 풀었는지 확인하기 어려웠습니다. 다음 촬영에서는 자세를 완전히 풀 때까지 담아 주세요.",
    );
  const explanations = {
    CONTINUITY_UNCERTAIN:
      "일부 구간에서는 플랭크 자세를 계속 유지했는지 확인하기 어려웠습니다.",
    OBSERVATION_UNCERTAIN: "일부 구간은 자세를 분명하게 확인하기 어려웠습니다.",
    FEATURES_PARTLY_WITHHELD:
      "일부 신체 움직임은 확인할 근거가 충분하지 않았습니다.",
    POSSIBLE_SAME_SET:
      "나뉘어 표시된 구간이 한 번의 수행일 수 있어 시간을 합산하지 않았습니다.",
    RECOVERY_OR_BOUNDARY_UNCERTAIN:
      "기준 범위로 돌아왔는지 또는 관측 구간이 끝난 것인지 구분하기 어려웠습니다.",
    REFERENCE_UNAVAILABLE:
      "비교에 사용할 기준이 없어 해당 비교는 판단하지 않았습니다.",
    REFERENCE_OBSERVATIONS_INSUFFICIENT:
      "기준 영상에서 자세를 충분히 확인하지 못해 비교를 보류했습니다.",
    LOW_CONFIDENCE:
      "관절 위치를 분명하게 확인하지 못한 부분은 판단하지 않았습니다.",
    INSUFFICIENT_WINDOW: "자세를 연속해서 확인할 수 있는 구간이 부족했습니다.",
  };
  for (const reason of reasons) {
    if (
      reason === "ONSET_UNCERTAIN" ||
      reason === "LEFT_CENSORED_CLIP" ||
      reason === "RIGHT_CENSORED_CLIP"
    )
      continue;
    messages.push(
      Object.hasOwn(explanations, reason)
        ? explanations[reason]
        : plankLabel(reason),
    );
  }
  return messages.length ? (
    <ul className={styles.holdList}>
      {[...new Set(messages)].slice(0, limit).map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  ) : (
    <p className={styles.muted}>추가로 안내할 판단 보류 항목이 없습니다.</p>
  );
}

function BasisResults({ report, axis }) {
  return (
    <div className={styles.bases}>
      {bases.map((base) => (
        <section key={base}>
          <h4>{plankLabel(base)}</h4>
          {report.sets.length ? (
            report.sets.map((set, index) => {
              const data = set[axis][base];
              return (
                <p key={index}>
                  {setName(set)} · {plankLabel(data?.status)}
                  {data?.reason && <small>{plankLabel(data.reason)}</small>}
                  {axis === "recovery" && data?.status === "CANDIDATES" && (
                    <small>
                      {typeof data.counts?.confirmedByResearchRule ===
                        "number" &&
                      Number.isFinite(data.counts.confirmedByResearchRule) &&
                      data.counts.confirmedByResearchRule > 0
                        ? "기준 범위로 돌아와 일정 시간 유지한 것이 확인됨"
                        : "기준 복귀·유지 확인 여부는 확정할 수 없습니다."}
                    </small>
                  )}
                </p>
              );
            })
          ) : (
            <p>비교할 구간 정보가 없습니다.</p>
          )}
        </section>
      ))}
    </div>
  );
}

function AxisCard({ title, index, report }) {
  return (
    <article
      className={`${squat.expertCard} ${styles.axisCard}`}
      aria-label={`${title} 핵심 결과`}
    >
      <h2>
        <span className={styles.axisNumber}>0{index + 1}</span>
        {title}
      </h2>
      {index === 0 ? (
        <>
          <p className={styles.muted}>플랭크 자세가 확인된 시간</p>
          <dl className={styles.durationList}>
            {report.sets.map((set, position) => (
              <div key={position}>
                <dt>{setName(set)}</dt>
                <dd>
                  {plankMeasurement(set.continuity, "observedSupportSeconds")}
                </dd>
              </div>
            ))}
          </dl>
          {!report.sets.length && <p>확인된 구간이 없습니다.</p>}
        </>
      ) : index === 2 ? (
        <p className={styles.axisDescription}>
          자세 변화의 구간별 설명은 제공되지 않았습니다. 이 결과만으로 안정성을
          평가하지 않습니다.
        </p>
      ) : (
        <>
          <p className={styles.axisDescription}>
            {index === 1
              ? "각 기준의 비교 가능 여부입니다. 관측이 있다는 것만으로 올바른 자세를 뜻하지 않습니다."
              : "기준 범위로 돌아와 유지했는지는 기준마다 따로 확인합니다."}
          </p>
          <details className={styles.axisDetails}>
            <summary>
              {index === 1 ? "기준별 비교 결과 보기" : "기준별 복귀 확인 보기"}
            </summary>
            <BasisResults
              report={report}
              axis={index === 1 ? "alignment" : "recovery"}
            />
          </details>
        </>
      )}
    </article>
  );
}

function ObservationGroups({ report }) {
  const groups = report.sets.map((set) => ({
    id: set.id,
    title: setName(set),
    holds: [...set.holds],
  }));
  const general = [];
  for (const hold of report.holds) {
    const id = hold.setId ?? hold.evidence?.selector?.set_id;
    const group =
      Number.isInteger(id) && id > 0
        ? groups.find((item) => item.id === id)
        : null;
    if (group) group.holds.push(hold);
    else general.push(hold);
  }
  if (general.length)
    groups.push({ id: "general", title: "전체 영상", holds: general });
  const visible = groups.filter((group) => group.holds.length);
  return visible.length ? (
    <div className={styles.observationGrid}>
      {visible.map((group, index) => (
        <article
          className={squat.feedbackCard}
          key={index}
          aria-label={`${group.title} 확인 사항`}
        >
          <h3>{group.title}</h3>
          <NextObservation holds={group.holds} limit={Infinity} />
        </article>
      ))}
    </div>
  ) : (
    <p>추가로 안내할 판단 보류 항목이 없습니다.</p>
  );
}

function Feedback({ messages }) {
  return messages.length ? (
    <ul className={styles.feedbackList}>
      {messages.map((text) => (
        <li key={text}>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  ) : (
    <p>표시할 피드백이 제공되지 않았습니다.</p>
  );
}

export default function PlankAnalysisReport({ result, status }) {
  const report = adaptPlankReport(result, status);
  if (!report.valid)
    return (
      <section className={`${shared.empty} ${styles.report}`} role="alert">
        <h1>운동 분석 리포트</h1>
        <p>{report.message}</p>
      </section>
    );
  const completed = report.status === "COMPLETED";
  const feedback = feedbackFor(report);
  return (
    <section
      className={`${styles.report} ${shared.report}`}
      aria-label="PLANK 관측형 분석 보고서"
    >
      <header className={styles.heading}>
        <div>
          <p className={styles.eyeline}>Analysis / Report</p>
          <h1>운동 분석 리포트</h1>
        </div>
        <div className={shared.heading}>
          <p className={styles.muted}>플랭크 · 관측형 자세 분석</p>
          <span
            className={`${shared.status} ${completed ? shared.completed : report.status === "FAILED" ? shared.failed : styles.withheldStatus}`}
          >
            {plankLabel(report.status)}
          </span>
        </div>
      </header>
      {!completed ? (
        <section
          className={shared.empty}
          role={report.status === "FAILED" ? "alert" : "status"}
        >
          <h2>
            {report.status === "FAILED"
              ? "분석을 완료하지 못했습니다"
              : "자세를 충분히 확인할 수 없습니다"}
          </h2>
          <p>
            {report.status === "FAILED"
              ? "분석이 실패해 관측 결과를 제공할 수 없습니다."
              : plankLabel(report.details?.observationStatus)}
          </p>
          {report.status === "NOT_COMPARABLE" && (
            <p>
              관측 자료가 부족해 비교할 수 없습니다. 운동을 하지 않았거나 자세가
              나빴다는 뜻은 아닙니다.
            </p>
          )}
        </section>
      ) : (
        <>
          <section
            className={`${shared.overview} ${styles.overview}`}
            aria-label="관측 결과 요약"
          >
            <dl className={styles.summary}>
              <div>
                <dt>전체 영상 길이</dt>
                <dd>{plankMeasurement(report.details, "durationSeconds")}</dd>
              </div>
              <div>
                <dt>확인 결과</dt>
                <dd>{plankLabel(report.details.observationStatus)}</dd>
              </div>
              <div>
                <dt>확인된 구간</dt>
                <dd>
                  {Array.isArray(report.details.sets)
                    ? `${report.sets.length}개`
                    : "정보 미제공"}
                </dd>
              </div>
            </dl>
            {report.reference.comparisonStatus === "WITHHELD" && (
              <p className={styles.notice} role="status">
                전문가 기준 비교 보류 · {plankLabel(report.reference.reason)}.
                사용자 자체 관측과 다른 기준의 유효한 결과는 유지합니다.
              </p>
            )}
            <p className={styles.summaryNote}>
              확인된 시간은 실제 운동 유지 시간으로 단정하지 않습니다. 나뉜
              구간의 시간을 합산하지 않습니다.
            </p>
          </section>
          <div className={styles.axes}>
            {["지속성", "정렬", "안정성", "회복"].map((title, index) => (
              <AxisCard
                key={title}
                title={title}
                index={index}
                report={report}
              />
            ))}
          </div>
          {feedback.length > 0 && (
            <section
              className={`${squat.feedbackCard} ${styles.coreFeedback}`}
              aria-label="핵심 피드백"
            >
              <h2>관측 결과 안내</h2>
              <Feedback messages={feedback.slice(0, 3)} />
            </section>
          )}
          <section aria-label="다음 수행에서 확인할 부분">
            <h2>추가 확인이 필요한 관측</h2>
            <ObservationGroups report={report} />
          </section>
          <div className={styles.disclosures}>
            <details
              className={styles.disclosure}
              data-report-detail="reference"
            >
              <summary>비교 기준 안내</summary>
              <section
                className={styles.disclosureBody}
                aria-label="기준 영상 비교"
              >
                <h2>비교 기준의 의미</h2>
                <p>
                  고정 기준은 정해진 신체 배치 기준이며, 자신의 처음 자세는
                  개인의 초기 관측을 뜻합니다. 전문가 영상 기준은 해당 영상에서
                  얻은 경험적 기준입니다. 서로 다른 기준을 하나의 자세 평가로
                  합치지 않습니다.
                </p>
                <dl className={styles.measurements}>
                  <div>
                    <dt>기준 영상 처리 상태</dt>
                    <dd>
                      {report.reference.processingStatus === "NOT_REQUESTED"
                        ? "처리 미요청"
                        : plankLabel(report.reference.processingStatus)}
                    </dd>
                  </div>
                  <div>
                    <dt>기준 영상 비교 상태</dt>
                    <dd>{plankLabel(report.reference.comparisonStatus)}</dd>
                  </div>
                </dl>
                {report.reference.reason && (
                  <p>{plankLabel(report.reference.reason)}</p>
                )}
                <p className={styles.muted}>
                  경험적 기준의 교육적 타당성과 효과는 별도로 검증되지
                  않았습니다.
                </p>
              </section>
            </details>
            {feedback.length > 3 && (
              <details
                className={styles.disclosure}
                data-report-detail="feedback"
              >
                <summary>추가 피드백</summary>
                <div className={styles.disclosureBody}>
                  <Feedback messages={feedback.slice(3)} />
                </div>
              </details>
            )}
          </div>
        </>
      )}
    </section>
  );
}
