import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import ReferenceCards from "../components/videos/ReferenceCards.jsx";
import { commerceApi } from "../services/commerce.js";
import { expertProfileApi } from "../services/expertProfiles.js";
import { mergePublicCatalog } from "../services/publicCatalog.js";
import { referenceApi } from "../services/references.js";
import mockExperts from "../data/mockExperts.js";
import styles from "./ExpertsPage.module.css";

export default function ExpertDetailPage() {
  const { expertId } = useParams();
  const mockProfile = mockExperts.find((item) => item.expertId === expertId);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState(null);
  const key = expertId + ":" + attempt;

  useEffect(() => {
    const abort = new AbortController();
    const update = (data) => {
      if (!abort.signal.aborted) setResponse({ key, ...data });
    };
    async function load() {
      if (mockProfile) {
        update({ profile: mockProfile, items: [] });
        return;
      }

      let profile;
      try {
        profile = await expertProfileApi.detail(expertId, abort.signal);
      } catch (error) {
        update({ profileError: error });
        return;
      }
      update({ profile });
      if (abort.signal.aborted) return;
      try {
        const [videos, packages, rights] = await Promise.all([
          referenceApi.list({ expertId }, { signal: abort.signal }),
          commerceApi.packages(expertId),
          commerceApi.catalogAccess(),
        ]);
        const items = mergePublicCatalog(videos, packages, rights).map(
          (item) => ({
            ...item,
            expertDisplayName: profile.displayName,
          }),
        );
        update({ profile, items });
      } catch (error) {
        update({ profile, contentError: error });
      }
    }
    load();
    return () => abort.abort();
  }, [expertId, key, mockProfile]);

  const current = response?.key === key ? response : null;
  const expert = current?.profile;
  const retry = () => setAttempt((value) => value + 1);

  return (
    <main className="shell inner-page">
      <Link className="back" to="/experts">
        ← 전문가 목록
      </Link>
      {current?.profileError ? (
        current.profileError.status === 404 ||
        current.profileError.status === 400 ? (
          <h1>전문가를 찾을 수 없습니다.</h1>
        ) : (
          <p role="alert">
            프로필을 불러오지 못했습니다.{" "}
            <button className="button" type="button" onClick={retry}>
              다시 시도
            </button>
          </p>
        )
      ) : !expert ? (
        <p role="status">공개 프로필을 불러오는 중입니다.</p>
      ) : (
        <>
          <div className={styles.detailHeader}>
            <div className={"expert-profile-photo " + styles.detailPhoto}>
              <ExpertPhoto
                name={expert.displayName}
                url={expert.profileImageUrl}
              />
            </div>
            <div>
              <h1>{expert.displayName}</h1>
              {expert.specialties.length > 0 && (
                <p className="lead">{expert.specialties.join(" · ")}</p>
              )}
            </div>
          </div>
          {expert.isMock && (
            <p className={styles.mockNotice}>
              데모용 가상 전문가 계정입니다. 실제 회원이나 자격 정보가 아닙니다.
            </p>
          )}
          <div className="expert-panel">
            {expert.bio && (
              <section>
                <h2>자기소개</h2>
                <p className={styles.profileText}>{expert.bio}</p>
              </section>
            )}
            {expert.experienceSummary && (
              <section>
                <h2>경력</h2>
                <p className={styles.profileText}>{expert.experienceSummary}</p>
              </section>
            )}
            {expert.coachingPhilosophy && (
              <section>
                <h2>지도 철학</h2>
                <p className={styles.profileText}>
                  {expert.coachingPhilosophy}
                </p>
              </section>
            )}
            {expert.credentials.length > 0 && (
              <section>
                <h2>자격증</h2>
                <p className="fineprint">전문가가 직접 기재한 정보입니다.</p>
                <ul>
                  {expert.credentials.map((item, index) => (
                    <li key={index}>
                      {item.name} · {item.issuer}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <h2>공개 영상 및 패키지</h2>
          {current.contentError ? (
            <p role="alert">
              콘텐츠를 불러오지 못했습니다.{" "}
              <button className="button" type="button" onClick={retry}>
                다시 시도
              </button>
            </p>
          ) : !current.items ? (
            <p role="status">콘텐츠를 불러오는 중입니다.</p>
          ) : current.items.length ? (
            <ReferenceCards items={current.items} libraryStyle />
          ) : (
            <p>공개한 영상이나 패키지가 없습니다.</p>
          )}
        </>
      )}
    </main>
  );
}
