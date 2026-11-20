import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { analysisApi } from "../services/analyses.js";
import { getFeedbackSections } from "../data/analysisReport.js";
import {
  isCommonDetails,
  validateReportResult,
} from "../services/analysisReport.js";
import styles from "./ReportPage.module.css";

const names = { PUSHUP: "푸쉬업", SQUAT: "스쿼트", PLANK: "플랭크" };
const regions = {
  ELBOW: "팔꿈치",
  SHOULDER: "어깨",
  HIP: "골반",
  KNEE: "무릎",
};
const severities = { LOW: "낮음", MODERATE: "보통", HIGH: "큼" };
const postureNames = {
  NORMAL: "정상 자세",
  SHALLOW_DEPTH: "동작 깊이 부족",
  EXCESSIVE_FORWARD_LEAN: "상체 과도한 숙임",
  HIPS_TOO_HIGH: "골반이 높음",
  HIPS_TOO_LOW: "골반이 낮음",
  INCOMPLETE_EXTENSION: "관절 펴기 부족",
};

function formatMeasurement(value, unit) {
  return Number.isFinite(value) ? `${value}${unit}` : "정보 없음";
}

export function SquatDetailsSection({ result }) {
  const { exerciseId, analysisMode, squatDetails } = result;
  if (exerciseId !== "SQUAT" || analysisMode !== "PRECISION" || !squatDetails) {
    return null;
  }

  const { basicScore, expertScore, repetitions } = squatDetails;
  return (
    <section className={`${styles.feedback} ${styles.liveSection}`}>
      <h2>스쿼트 세부 분석</h2>
      <ul aria-label="세부 점수">
        <li>기본 자세 점수 · {formatMeasurement(basicScore, "점")}</li>
        <li>전문가 비교 점수 · {formatMeasurement(expertScore, "점")}</li>
      </ul>
      <h3>반복 횟수</h3>
      <ul>
        <li>완료 · {formatMeasurement(repetitions?.completed, "회")}</li>
        <li>얕은 시도 · {formatMeasurement(repetitions?.shallow, "회")}</li>
        <li>미완료 · {formatMeasurement(repetitions?.incomplete, "회")}</li>
      </ul>
    </section>
  );
}

export function ReportFeedbackSection({ result }) {
  const common = result.analysisMode === "COMMON_COMPARISON";
  const precisionSquat =
    result.analysisMode === "PRECISION" && result.exerciseId === "SQUAT";
  const feedback = result.squatDetails?.feedback;
  const sections =
    precisionSquat && getFeedbackSections({ feedback }, "SQUAT").length > 0
      ? getFeedbackSections(
          { feedback, feedbackMessages: result.feedback },
          "SQUAT",
        )
      : [{ key: "feedback", messages: result.feedback ?? [] }];
  const seen = new Set();

  return (
    <section className={styles.feedback}>
      <h2>{common ? "비교 피드백" : "자세 피드백"}</h2>
      {sections.map(({ key, title, messages }) => {
        const uniqueMessages = precisionSquat
          ? messages.filter((message) => {
              const text = typeof message === "string" ? message.trim() : "";
              if (!text || seen.has(text)) return false;
              seen.add(text);
              return true;
            })
          : messages;
        if (!uniqueMessages.length) return null;

        return (
          <Fragment key={key}>
            {title && <h3>{title}</h3>}
            <ul>
              {uniqueMessages.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </Fragment>
        );
      })}
    </section>
  );
}

function getResultErrorMessage(error) {
  if (error === "invalid-result") {
    return "지원되지 않거나 올바르지 않은 분석 결과입니다.";
  }
  switch (error?.status) {
    case 401:
      return "분석 결과를 조회하려면 로그인이 필요합니다. 로그인 상태를 확인해 주세요.";
    case 403:
      return "해당 분석 결과에 접근할 권한이 없습니다.";
    case 404:
      return "분석 결과를 찾을 수 없습니다. 분석 번호를 확인하거나 다시 분석해 주세요.";
    case 409:
      return "아직 조회할 수 있는 완료된 분석 결과가 없습니다. 분석 상태를 확인한 뒤 다시 시도해 주세요.";
    default:
      return "결과를 조회하지 못했습니다.";
  }
}

export function ReportResultError({ error }) {
  return (
    <section className={styles.empty} role="alert">
      <h2>분석 결과를 표시할 수 없습니다</h2>
      <p>{getResultErrorMessage(error)}</p>
      <button type="button" onClick={() => window.location.reload()}>
        다시 조회
      </button>
    </section>
  );
}

export default function LiveAnalysisReport() {
  const [params] = useSearchParams();
  const analysisId = params.get("analysisId");
  const [state, setState] = useState({
    analysisId: null,
    loading: true,
    result: null,
    error: "",
  });
  const [detailState, setDetailState] = useState({
    analysisId: null,
    details: null,
    error: "",
  });

  useEffect(() => {
    const controller = new AbortController();
    analysisApi
      .result(analysisId, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        const valid = validateReportResult(result, analysisId);
        setState({
          analysisId,
          loading: false,
          result: valid ? result : null,
          error: valid ? "" : "invalid-result",
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({
            analysisId,
            loading: false,
            result: null,
            error: { status: error?.status },
          });
        }
      });
    return () => controller.abort();
  }, [analysisId]);

  const hasCurrentResult = state.analysisId === analysisId;
  const result = hasCurrentResult ? state.result : null;
  const currentError = hasCurrentResult ? state.error : "";
  const loading = !hasCurrentResult || state.loading;
  const common = result?.analysisMode === "COMMON_COMPARISON";
  const modelInference = result?.analysisMode === "MODEL_INFERENCE";

  useEffect(() => {
    if (!common || !result) return;
    const controller = new AbortController();
    analysisApi
      .details(result.analysisId, { signal: controller.signal })
      .then((details) => {
        if (controller.signal.aborted) return;
        const valid = isCommonDetails(details, result);
        setDetailState({
          analysisId: result.analysisId,
          details: valid ? details : null,
          error: valid ? "" : "상세 비교 결과가 일치하지 않습니다.",
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDetailState({
            analysisId: result.analysisId,
            details: null,
            error: "상세 비교 결과를 불러오지 못했습니다.",
          });
        }
      });
    return () => controller.abort();
  }, [common, result]);

  const hasCurrentDetails = detailState.analysisId === result?.analysisId;
  const details = common && hasCurrentDetails ? detailState.details : null;
  const detailLoading = common && !hasCurrentDetails;
  const detailError = common && hasCurrentDetails ? detailState.error : "";
  return (
    <main className={`shell inner-page ${styles.report}`}>
      <div className="eyeline">Analysis / Report</div>
      <h1>운동 분석 리포트</h1>
      {loading && <p role="status">실제 분석 결과를 불러오고 있습니다.</p>}
      {currentError && <ReportResultError error={currentError} />}
      {result && (
        <>
          <div className={styles.heading}>
            <p className="lead">
              {names[result.exerciseId] || result.exerciseId} ·{" "}
              {common
                ? "전문가 영상 유사도 비교"
                : modelInference
                  ? "자체 학습 XGBoost 자세 판정"
                  : "운동별 정밀 자세 분석"}
            </p>
            <span className={`${styles.status} ${styles.completed}`}>
              분석 완료
            </span>
          </div>
          <p className={styles.recordDate}>분석 번호: {result.analysisId}</p>
          <div className={styles.scoreGrid}>
            <section className={styles.overview}>
              <h2>
                {modelInference
                  ? "AI 자세 판정"
                  : common
                    ? "영상 유사도"
                    : "종합 점수"}
              </h2>
              {modelInference ? (
                <>
                  <p className={styles.liveTotal}>
                    <strong>
                      {postureNames[result.predictedLabel] ||
                        result.predictedLabel}
                    </strong>
                  </p>
                  <p className={styles.liveNote}>
                    모델 예측 확률: {Math.round(result.confidence * 100)}% ·
                    관절 인식 품질: {Math.round(result.poseQuality * 100)}%
                  </p>
                  <p className={styles.liveNote}>
                    예측 확률은 자세 정확도 점수나 안전성 보증이 아닙니다.
                  </p>
                </>
              ) : (
                <p className={styles.liveTotal}>
                  <strong>{result.score}</strong> / 100점
                </p>
              )}
              {common && (
                <p className={styles.liveNote}>
                  2D 동작 유사도이며 자세의 정확도나 안전성을 보증하지 않습니다.
                </p>
              )}
            </section>
            <ReportFeedbackSection result={result} />
          </div>

          {common && (
            <section className={`${styles.feedback} ${styles.liveSection}`}>
              <h2>동작 비교 세부 결과</h2>
              {detailLoading && (
                <p role="status">세부 비교 결과를 불러오는 중입니다.</p>
              )}
              {detailError && (
                <p role="status">
                  점수와 피드백은 정상 조회되었습니다. 세부 정보: {detailError}
                </p>
              )}
              {details && (
                <>
                  <p>
                    비교 방식:{" "}
                    {details.mode === "DYNAMIC"
                      ? "움직임 구간 비교"
                      : details.mode === "STATIC"
                        ? "정적 자세 비교"
                        : "미지정"}
                  </p>
                  <p>
                    관절 관측 품질: {Math.round(details.confidence * 100)}%
                    (분석 데이터 품질 지표)
                  </p>
                  {details.differences.length > 0 ? (
                    <ul>
                      {details.differences.map((entry, index) => (
                        <li key={index}>
                          {regions[entry.region] || entry.region || "관절"} ·
                          기준 영상과 각도 차이{" "}
                          {typeof entry.angleDifference === "number" &&
                          Number.isFinite(entry.angleDifference)
                            ? `${entry.angleDifference}°`
                            : "측정 불가"}
                          {severities[entry.severity]
                            ? ` · 차이 ${severities[entry.severity]}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>표시할 관절별 각도 차이 정보가 없습니다.</p>
                  )}
                </>
              )}
            </section>
          )}

          {modelInference && (
            <section className={`${styles.feedback} ${styles.liveSection}`}>
              <h2>자체 AI 모델 정보</h2>
              <p>모델: XGBoost · 버전: {result.modelVersion}</p>
              <p>판정 유형: {result.predictedLabel}</p>
              <p>
                현재 단계에서는 영상 전체의 자세 유형을 분류하며, 전문가 평가
                점수는 제공하지 않습니다.
              </p>
            </section>
          )}
          <SquatDetailsSection result={result} />
          <section className={`${styles.feedback} ${styles.liveSection}`}>
            <h2>분석 영상</h2>
            <p>
              현재 결과 조회 API에는 영상 재생 주소가 포함되어 있지 않습니다.
              임의의 영상을 대신 표시하지 않습니다.
            </p>
          </section>
          <p className={styles.liveSection}>
            {modelInference ? (
              <Link to="/studio">AI 스튜디오로 돌아가기</Link>
            ) : (
              <Link to="/library">라이브러리로 돌아가기</Link>
            )}
          </p>
        </>
      )}
    </main>
  );
}
