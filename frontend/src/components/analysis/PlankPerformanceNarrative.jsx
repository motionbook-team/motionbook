import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  createNarrativeSession,
  narrativeStatusText,
} from "../../services/plankNarrative.js";
import { plankMeasurement } from "../../services/plankReportAdapter.js";
import {
  buildPlankUserReport,
  plankNoticeParagraphs,
} from "../../services/plankUserReport.js";
import shared from "../../pages/ReportPage.module.css";
import squat from "../../pages/SquatReport.module.css";
import styles from "./PlankAnalysisReport.module.css";

// A separate store is created immediately when member, analysis, result or transport changes.
export function PlankNarrativeBoundary({
  result,
  status,
  memberId,
  source,
  children,
}) {
  const session = useMemo(
    () => createNarrativeSession({ result, status, memberId, source }),
    [result, status, memberId, source],
  );
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);
  return children({
    ...state,
    refresh: session.refresh,
    loadDetail: session.loadDetail,
  });
}

export function PlankNarrativeNotice({ state, retry }) {
  if (!state || ["READY", "RESPONSE_ONLY"].includes(state.status)) return null;
  return (
    <section
      role="status"
      className={styles.notice}
      aria-label="수행 설명 상태"
    >
      <p>{narrativeStatusText[state.status] ?? narrativeStatusText.FAILED}</p>
      {retry && state.status !== "ABSENT" && (
        <button type="button" className="button" onClick={retry}>
          수행 설명 다시 확인
        </button>
      )}
    </section>
  );
}

function Observation({ row }) {
  return (
    <li
      data-explanation-id={row.id}
      data-evidence-ids={row.evidenceIds.join(" ")}
    >
      {row.time && <strong>{row.time} · </strong>}
      {row.text}
      {row.type === "RECOVERY_EXAMPLE" && row.referenceLabels.length > 0 && (
        <p>{row.referenceLabels.join(" · ")}에서 살펴본 내용이에요.</p>
      )}
      {row.bases.map((basis) => (
        <p key={basis.basis}>
          {basis.label}: {basis.text}
        </p>
      ))}
    </li>
  );
}

export default function PlankPerformanceNarrative({
  result,
  status,
  summary,
  detail,
  loadDetail,
}) {
  const model = buildPlankUserReport(result, status, summary, detail);
  const postureParagraphs = plankNoticeParagraphs([
    [model.cards[1].highlight, model.cards[1].sentences[0]],
    [
      model.cards[2].highlight,
      model.cards[2].sentences[1] ?? model.cards[2].sentences[0],
    ],
    [model.cards[3].highlight, model.cards[3].sentences[0]],
  ]);
  const boundaryNotices = [
    ...new Set(
      model.changes.map((row) => row.observationLimit).filter(Boolean),
    ),
  ];
  // Select separate examples by their explicit type/feature, never by overlap.
  // Other IDs keep their own body text in the disclosure.
  const visibleChanges = [
    ...new Map(
      [
        model.changes.find(
          (row) =>
            row.type === "SAME_RUN_OBSERVED_SPAN" &&
            row.features.includes("elbow_deg"),
        ),
        model.changes.find(
          (row) =>
            row.type === "SAME_RUN_OBSERVED_SPAN" &&
            !row.features.includes("elbow_deg"),
        ),
        model.changes.find(
          (row) =>
            row.type === "RECOVERY_EXAMPLE" &&
            typeof row.facts?.reentrySeconds === "number",
        ) ?? model.changes.find((row) => row.type === "RECOVERY_EXAMPLE"),
      ]
        .filter(Boolean)
        .map((row) => [row.id, row]),
    ).values(),
  ];
  const remainingChanges = model.changes.filter(
    (row) => !visibleChanges.some((shown) => shown.id === row.id),
  );
  return (
    <section className={styles.userReport} aria-label="내 플랭크 결과">
      <section
        className={`${shared.overview} ${styles.userSummary}`}
        aria-label="자세 유지"
      >
        <h2>자세 유지</h2>
        <p className={styles.userLead}>{model.summary}</p>
        {model.segments.length > 0 && (
          <ul className={styles.supportTimes}>
            {model.segments.map((segment) => (
              <li key={segment.id}>
                구간 {segment.id}:{" "}
                <strong>{segment.seconds ?? "시간을 확인하기 어려워요"}</strong>
              </li>
            ))}
          </ul>
        )}
        <p>
          영상에서 플랭크 자세가 확인된 시간이에요. 실제 운동한 전체 시간과는
          다를 수 있어요. 나뉜 시간은 더하지 않아요.
        </p>
        <p>
          구간 수는 실제 운동 세트 수가 아니에요. 자세가 잘 보이지 않았다고
          운동을 끝냈다는 뜻도 아니에요.
        </p>
        {model.responseOnly && (
          <p role="status">
            자세한 영상 자료가 없어 저장된 결과에서 확인할 수 있는 내용만
            보여드려요.
          </p>
        )}
        {model.uncertainties.length > 0 && (
          <ul className={styles.userNotice}>
            {model.uncertainties.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
      </section>
      {status !== "FAILED" && (
        <section
          className={`${squat.expertCard} ${styles.postureArea}`}
          aria-label="운동 자세"
        >
          <h2>운동 자세</h2>
          {postureParagraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {model.reference && <p role="status">{model.reference}</p>}
          <p>
            기준과의 차이와 운동 중 자세 변화는 서로 다른 내용이에요. 기준과
            다르다고 잘못된 자세라는 뜻은 아니에요.
          </p>
          {visibleChanges.length > 0 && (
            <ul className={styles.observationList}>
              {visibleChanges.map((row) => (
                <Observation key={row.id} row={row} />
              ))}
            </ul>
          )}
          {boundaryNotices.map((text) => (
            <p
              key={text}
              data-explanation-ids={model.changes
                .filter((row) => row.observationLimit === text)
                .map((row) => row.id)
                .join(" ")}
              data-evidence-ids={[
                ...new Set(
                  model.changes
                    .filter((row) => row.observationLimit === text)
                    .flatMap((row) => row.evidenceIds),
                ),
              ].join(" ")}
            >
              {text}
            </p>
          ))}
          {remainingChanges.length > 0 && (
            <p>그 밖에 확인한 내용은 아래 상세 보기에 모았어요.</p>
          )}
        </section>
      )}
      {status !== "FAILED" && (
        <section
          className={`${squat.feedbackCard} ${styles.userNext}`}
          aria-label="다음 운동 안내"
        >
          <h2>다음 운동에서는 이렇게 해보세요</h2>
          {model.checks.length ? (
            <ul>
              {model.checks.map((check) => (
                <li
                  key={check.text}
                  data-explanation-ids={check.explanationIds.join(" ")}
                  data-evidence-ids={check.evidenceIds.join(" ")}
                >
                  {check.text}
                </li>
              ))}
            </ul>
          ) : (
            <p>이번 결과에 추가 운동 안내는 없어요.</p>
          )}
        </section>
      )}
      <details
        className={styles.disclosure}
        data-report-detail="user"
        onToggle={(event) => {
          if (event.currentTarget.open && summary && !detail) loadDetail?.();
        }}
      >
        <summary>내 운동 자세 자세히 보기</summary>
        <div className={styles.disclosureBody}>
          {summary && !detail?.detail && (
            <PlankNarrativeNotice
              state={detail ?? { status: "PENDING" }}
              retry={loadDetail}
            />
          )}
          {model.segments.length > 0 && (
            <section aria-label="지속성 세부 분석">
              <h3>자세 유지 시간의 근거</h3>
              {model.segments.map((segment) => (
                <section key={segment.id}>
                  <h4>구간 {segment.id}</h4>
                  <ul>
                    {segment.timing.map((entry) => (
                      <li key={entry.label}>
                        {entry.label}: {entry.value}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <p>
                관측이 어려웠던 시간과 실제 자세를 푼 때는 구분해요. 종료처럼
                보인 시점만으로 운동 종료를 확정하지 않아요.
              </p>
            </section>
          )}
          {model.comparisons.length > 0 && (
            <section aria-label="정렬 및 회복 세부 분석">
              <h3>기준별 운동 자세와 돌아온 모습</h3>
              <p>
                기본 플랭크 자세 기준, 처음 운동을 시작했을 때의 자세, 전문가의
                자세는 서로 다른 기준이에요.
              </p>
              <div className={styles.userCompare}>
                {model.comparisons.map((row) => (
                  <section key={`${row.setId}-${row.basis}`}>
                    <h4>
                      구간 {row.setId} · {row.label}
                    </h4>
                    <p>{row.text}</p>
                    <p>{row.recovery}</p>
                  </section>
                ))}
              </div>
            </section>
          )}
          <section aria-label="안정성 세부 분석">
            <h3>운동 중 자세 변화</h3>
            <p>
              아래 내용은 서로 다른 관측 근거예요. 시간이 겹쳐도 같은
              움직임이라고 합치지 않았어요.
            </p>
          </section>
          {remainingChanges.length > 0 && (
            <section aria-label="추가 관측 근거">
              <h3>그 밖에 확인한 자세</h3>
              <ul className={styles.observationList}>
                {remainingChanges.map((row) => (
                  <Observation key={row.id} row={row} />
                ))}
              </ul>
            </section>
          )}
          {model.changes.some((row) => row.type === "RECOVERY_EXAMPLE") && (
            <section aria-label="재진입과 이후 유지의 시간 근거">
              <h3>돌아온 때와 유지가 확인된 때</h3>
              <ul>
                {model.changes
                  .filter((row) => row.type === "RECOVERY_EXAMPLE")
                  .map((row) => (
                    <li
                      key={row.id}
                      data-evidence-ids={row.evidenceIds.join(" ")}
                    >
                      {row.referenceLabels.join(" · ") || "기준 정보 없음"} ·{" "}
                      {row.time ?? "시간 정보 없음"}
                      <p>
                        기준 범위로 돌아온 때:{" "}
                        {plankMeasurement(row.facts, "reentrySeconds")} · 이후
                        유지가 확인된 때:{" "}
                        {plankMeasurement(row.facts, "confirmedSeconds")}
                      </p>
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </div>
      </details>
    </section>
  );
}
