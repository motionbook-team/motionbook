import { useEffect, useState } from "react";
import { Link } from "react-router";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import usePublicExperts from "../components/experts/usePublicExperts.js";
import {
  getMockExpertPresentation,
  isDemoExpert,
} from "../data/mockExpertPresentation.js";
import CatalogCarousel from "../components/videos/CatalogCarousel.jsx";
import carouselStyles from "../components/videos/CatalogCarousel.module.css";

const heroImages = [
  {
    src: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=1800&q=85",
    alt: "바벨 운동 장면",
  },
  {
    src: "https://images.pexels.com/photos/4662333/pexels-photo-4662333.jpeg?auto=compress&cs=tinysrgb&w=1800",
    alt: "맨몸 스쿼트 운동 장면",
  },
  {
    src: "https://miro.medium.com/0%2AB2kRBactSGUXpyvS",
    alt: "푸쉬업 운동 장면",
  },
];
import { useApp } from "../context/appContext.js";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import { mergePublicCatalog } from "../services/publicCatalog.js";
import ReferenceCards from "../components/videos/ReferenceCards.jsx";
import VideoState from "../components/videos/VideoState.jsx";

export default function HomePage() {
  const { go, photos } = useApp();
  const expertList = usePublicExperts("", 0, 6, "latest");
  const experts = expertList.items;
  const [references, setReferences] = useState([]);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [referencesError, setReferencesError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [heroIndex, setHeroIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroImages.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      referenceApi.list({}, { signal: controller.signal }),
      commerceApi.catalogAccess(),
      commerceApi.packages(),
    ])
      .then(([videos, rights, packages]) => {
        if (!controller.signal.aborted) {
          setReferences(mergePublicCatalog(videos, packages, rights));
          setReferencesError(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setReferencesError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setReferencesLoading(false);
      });
    return () => controller.abort();
  }, [refreshKey]);

  function retry() {
    setReferencesLoading(true);
    setReferencesError(null);
    setRefreshKey((value) => value + 1);
  }

  return (
    <main>
      <section className="hero">
        <div className="hero-slides" aria-hidden="true">
          {heroImages.map((image, index) => (
            <img
              key={image.src}
              className={`hero-slide${index === heroIndex ? " is-active" : ""}`}
              src={image.src}
              alt={image.alt}
              loading={index === 0 ? "eager" : "lazy"}
            />
          ))}
        </div>
        <div className="hero-shade"></div>
        <div className="shell hero-content">
          <p>움직임을 배우는 새로운 방법</p>
          <h1>
            움직임을 보고
            <br />
            <em>차이를 발견하다</em>
          </h1>
          <div className="hero-desc">
            전문가의 움직임을 살펴보고,
            <br />내 움직임과 비교하며 익혀보세요.
          </div>
          <button className="button light" onClick={() => go("library")}>
            영상 둘러보기 <span>↗</span>
          </button>
        </div>
        <div className="hero-bottom shell">
          <span>Move with intention.</span>
        </div>
      </section>
      <section className="shell section">
        <div className="section-intro">
          <div>
            <div className="eyeline">LIBRARY</div>
            <h2>
              어떤 자세를
              <br />
              배워볼까요?
            </h2>
          </div>
          <div className="intro-right">
            <p>
              전문가가 등록한 다양한 영상을 확인하고,
              <br />
              원하는 영상을 선택해 보세요.
            </p>
            <button className="underlink" onClick={() => go("library")}>
              영상 전체 보기 ↗
            </button>
          </div>
        </div>
        {referencesLoading ? (
          <p role="status">공개 영상을 불러오는 중입니다.</p>
        ) : referencesError ? (
          <VideoState type="error" compact onAction={retry} />
        ) : references.length ? (
          <ReferenceCards items={references.slice(0, 3)} libraryStyle />
        ) : (
          <VideoState type="empty" compact onAction={retry} />
        )}
      </section>
      <section className="shell experts-showcase">
        <div className="section-intro">
          <div>
            <div className="eyeline">EXPERTS</div>
            <h2>전문가를 만나보세요</h2>
          </div>
          <div className="intro-right">
            <p>
              다양한 분야의 전문가를 만나고,
              <br />
              나에게 맞는 운동과 코칭을 찾아보세요.
            </p>
            <button className="underlink" onClick={() => go("experts")}>
              전문가 전체 보기 ↗
            </button>
          </div>
        </div>
        {expertList.loading && (
          <p role="status">등록된 전문가 목록을 확인하는 중입니다.</p>
        )}
        {expertList.error && (
          <p role="status">등록된 전문가 목록을 불러오지 못했습니다.</p>
        )}
        <CatalogCarousel items={experts} label="전문가 프로필">
          <div className={carouselStyles.profileTrack}>
            {experts.map((person) => (
              <Link
                className="home-expert-card"
                key={person.expertId}
                to={"/experts/" + person.expertId}
              >
                <div className="home-expert-photo">
                  <ExpertPhoto
                    name={person.displayName}
                    url={
                      person.profileImageUrl ||
                      getMockExpertPresentation(person)?.profileImage
                    }
                  />
                  {isDemoExpert(person.expertId) && (
                    <span className="expert-demo-badge">DEMO</span>
                  )}
                  <span className="home-expert-cta">프로필 보기 ↗</span>
                </div>
                <div className="home-expert-info">
                  <div>
                    <span className="home-expert-field">
                      {person.specialties.join(" · ")}
                    </span>
                    <h3>{person.displayName}</h3>
                    {person.bio && (
                      <p className="home-expert-bio">{person.bio}</p>
                    )}
                  </div>
                  <span className="home-expert-arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </CatalogCarousel>
      </section>
      <section className="feature">
        <div className="shell feature-inner">
          <div>
            <div className="eyeline">ANALYSIS</div>
            <h2>
              느낌이 아닌
              <br />
              움직임의 차이를
            </h2>
            <p>
              전문가의 영상과 내가 촬영한 영상을 나란히 비교합니다.
              <br />
              움직임과 타이밍을 확인하며 연습의 방향을 찾아보세요.
            </p>
            <button className="button dark" onClick={() => go("studio")}>
              분석 스튜디오 보기 <span>↗</span>
            </button>
          </div>
          <div className="feature-images">
            <img src={photos[0]} alt="전문가 영상 참고 이미지" />
            <img src={photos[1]} alt="동작 비교 참고 이미지" />
            <span>전문가 영상</span>
            <span>나의 움직임</span>
          </div>
        </div>
      </section>
    </main>
  );
}
