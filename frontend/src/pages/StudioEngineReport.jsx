import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useApp } from "../context/appContext.js";
import { loadStudioEngineReport } from "../services/studioEngineReport.js";
import HipAlignmentOverlay from "./HipAlignmentOverlay.jsx";
import styles from "./StudioEngineReport.module.css";

export default function StudioEngineReport() {
  const [params] = useSearchParams();
  const videoRef = useRef(null);
  const [slowMotion, setSlowMotion] = useState(false);
  const [showAlignment, setShowAlignment] = useState(false);
  const { file, videoUrl } = useApp();
  const record = loadStudioEngineReport(params.get("studioRun"));

  if (!record)
    return (
      <main className="shell inner-page">
        <h1>분석 결과를 찾을 수 없습니다</h1>
        <p>이 탭에 저장된 결과가 없습니다. 영상을 다시 분석해 주세요.</p>
        <Link to="/studio/pushup-lab" className={styles.back}>
          영상 분석으로 돌아가기
        </Link>
      </main>
    );

  const { result } = record;
  const variant = result.predictedLabel === "UNSUPPORTED_VARIANT";
  const flagged =
    result.predictedLabel === "ERROR" ||
    result.predictedLabel === "REVIEW_NEEDED";
  const flareUnassessable =
    !variant &&
    result.assessmentLimitations?.some?.(
      (item) => item.code === "ELBOW_FLARE_UNASSESSABLE",
    );
  const codes = [
    "HIP_LOW_SUSPECTED",
    "HIP_HIGH_SUSPECTED",
    "SHALLOW_DEPTH_SUSPECTED",
    "ELBOW_FLARE_SUSPECTED",
    "ELBOW_TUCKED_SUSPECTED",
    "LOWER_BODY_ONLY_SUSPECTED",
    "ARM_ASYMMETRY_SUSPECTED",
    "HEAD_ALIGNMENT_SUSPECTED",
  ];
  const rawItems =
    Array.isArray(result.coachingItems) && result.coachingItems.length
      ? result.coachingItems
      : result.coaching
        ? [result.coaching]
        : [];
  const issueItems = variant
    ? []
    : rawItems
        .filter(
          (item) =>
            codes.includes(item?.code) &&
            typeof item.message === "string" &&
            item.message.length > 0,
        )
        .filter(
          (item, index, items) =>
            items.findIndex((candidate) => candidate.code === item.code) ===
            index,
        );
  const hipCue = issueItems.find((item) =>
    ["HIP_LOW_SUSPECTED", "HIP_HIGH_SUSPECTED"].includes(item.code),
  );
  const specificCue = issueItems[0] || null;
  const canPreview = Boolean(videoUrl && file?.name === record.filename);
  const canShowAlignment = Boolean(
    hipCue && Array.isArray(result.poseTrace) && result.poseTrace.length,
  );

  const guidance = variant
    ? {
        title: "무릎을 대는 푸시업으로 보여요",
        reason:
          "일반 푸시업과 다른 동작입니다. 이 자세에 일반 푸시업 판정 기준을 적용하지 않습니다.",
        status: "다른 운동 방식",
      }
    : specificCue
      ? {
          title: specificCue.message,
          reason: specificCue.reason,
          status: "교정할 부분 발견",
        }
      : flagged
        ? {
            title: "교정할 부분을 확인하고 있어요",
            reason:
              "자세에서 주의할 신호가 있었지만, 정확히 어느 부분인지 아직 판단하기 어렵습니다.",
            status: "추가 확인 필요",
          }
        : flareUnassessable
          ? {
              title:
                "\uD314\uAFB8\uCE58 \uBC8C\uC5B4\uC9D0\uC740 \uD310\uC815\uD560 \uC218 \uC5C6\uC5B4\uC694",
              reason:
                "\uD604\uC7AC \uCD2C\uC601 \uAC01\uB3C4 \uB610\uB294 \uAD00\uC808 \uC778\uC2DD \uC0C1\uD0DC\uC5D0\uC11C \uC815\uBA74 \uC804\uC6A9 \uD314\uAFB8\uCE58 \uBC8C\uC5B4\uC9D0 \uAC80\uC0AC\uB97C \uC801\uC6A9\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uB2E4\uB978 \uAC80\uC0AC\uC5D0\uC11C \uC624\uB958\uB97C \uCC3E\uC9C0 \uBABB\uD588\uB2E4\uACE0 \uC774 \uC790\uC138\uAC00 \uC815\uC0C1\uC774\uB77C\uB294 \uB73B\uC740 \uC544\uB2D9\uB2C8\uB2E4.",
              status: "\uC77C\uBD80 \uD56D\uBAA9 \uD310\uC815 \uBD88\uAC00",
            }
          : {
              title: "큰 자세 문제는 발견되지 않았어요",
              reason:
                "이번 영상에서 학습된 오류 신호가 뚜렷하게 나타나지 않았습니다. 모든 동작이 정확하다는 뜻은 아닙니다.",
              status: "정상 가능성",
            };

  return (
    <main className="shell inner-page" aria-label="푸시업 자세 분석 결과">
      <div className={styles.heading}>
        <div>
          <div className="eyeline">MotionBook</div>
          <h1>푸시업 자세 분석</h1>
        </div>
        <Link to="/studio/pushup-lab" className={styles.back}>
          다른 영상 분석하기
        </Link>
      </div>
      <div className={styles.layout}>
        <section className={styles.hero}>
          <div className={styles.status}>
            <span
              className={
                variant
                  ? styles.dotVariant
                  : flagged || flareUnassessable
                    ? styles.dotError
                    : styles.dotNormal
              }
            />
            {issueItems.length
              ? `교정 포인트 ${issueItems.length}개`
              : guidance.status}
          </div>
          <div className={styles.mainFeedback}>
            <div className={styles.eyebrow}>
              {issueItems.length
                ? `감지된 교정 포인트 ${issueItems.length}개`
                : "자세 분석 결과"}
            </div>
            {issueItems.length ? (
              <div className={styles.issueList}>
                {issueItems.map((cue, index) => (
                  <article className={styles.issueRow} key={cue.code}>
                    <div className={styles.issueNumber} aria-hidden="true">
                      {index + 1}
                    </div>
                    <div className={styles.issueBody}>
                      <div className={styles.issueLabel}>
                        {
                          {
                            HIP_LOW_SUSPECTED: "엉덩이 위치",
                            HIP_HIGH_SUSPECTED: "엉덩이 위치",
                            SHALLOW_DEPTH_SUSPECTED: "내려가는 깊이",
                            ELBOW_FLARE_SUSPECTED: "팔꿈치 벌어짐",
                            ELBOW_TUCKED_SUSPECTED: "팔꿈치 밀착",
                            LOWER_BODY_ONLY_SUSPECTED: "상·하체 움직임",
                            ARM_ASYMMETRY_SUSPECTED: "좌우 팔 움직임",
                            HEAD_ALIGNMENT_SUSPECTED: "머리·목 정렬",
                          }[cue.code]
                        }
                      </div>
                      <h2 className={styles.error}>{cue.message}</h2>
                      <p className={styles.issueReason}>{cue.reason}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <>
                <div className={styles.feedbackCard}>
                  <div className={styles.feedbackIcon} aria-hidden="true">
                    {variant ? "↔" : flagged || flareUnassessable ? "!" : "✓"}
                  </div>
                  <div className={styles.feedbackContent}>
                    <div className={styles.feedbackLabel}>
                      {variant
                        ? "운동 방식 확인"
                        : flagged || flareUnassessable
                          ? "추가 확인 필요"
                          : "자세 확인"}
                    </div>
                    <h2
                      className={
                        variant
                          ? styles.variant
                          : flagged || flareUnassessable
                            ? styles.error
                            : styles.normal
                      }
                    >
                      {guidance.title}
                    </h2>
                  </div>
                </div>
                <p className={styles.reason}>{guidance.reason}</p>
              </>
            )}
          </div>
          {canShowAlignment && (
            <p className={styles.visualHint}>
              오른쪽 영상에서 <strong>자세선 보기</strong>를 누르면 엉덩이
              위치를 확인할 수 있어요.
            </p>
          )}
          <p className={styles.disclaimer}>AI의 예비 분석 결과입니다.</p>
        </section>
        <section className={styles.videoPanel} aria-label="분석한 영상">
          <div className={styles.videoHeading}>내 자세 다시 보기</div>
          <div className={styles.videoFrame}>
            {canPreview ? (
              <div className={styles.alignmentStage}>
                <video
                  ref={videoRef}
                  src={videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className={styles.video}
                />
                {showAlignment && canShowAlignment && (
                  <HipAlignmentOverlay
                    videoRef={videoRef}
                    trace={result.poseTrace}
                  />
                )}
              </div>
            ) : (
              <div className={styles.videoEmpty}>
                영상을 다시 보려면 영상 분석 화면에서 열어 주세요.
              </div>
            )}
          </div>
          {canPreview && (
            <div className={styles.videoActions}>
              {canShowAlignment && (
                <button
                  type="button"
                  aria-pressed={showAlignment}
                  className={showAlignment ? styles.playbackActive : ""}
                  onClick={() => setShowAlignment((value) => !value)}
                >
                  {showAlignment ? "자세선 숨기기" : "자세선 보기"}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = 0;
                    void videoRef.current.play().catch(() => {});
                  }
                }}
              >
                다시 보기
              </button>
              <button
                type="button"
                aria-pressed={slowMotion}
                className={slowMotion ? styles.playbackActive : ""}
                onClick={() => {
                  const next = !slowMotion;
                  setSlowMotion(next);
                  if (videoRef.current)
                    videoRef.current.playbackRate = next ? 0.5 : 1;
                }}
              >
                {slowMotion ? "정상 속도" : "느리게 보기"}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
