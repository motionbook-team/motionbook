import { useState } from "react";
import { useApp } from "../context/appContext.js";

/**
 * 전문가 등록·관리(공통 영상 등록 실습): 입력값은 React 메모리에만 저장되고 서버로 전송되지 않습니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExpertManagePage() {
  const { data, experts, SetExperts, E } = useApp();
  // 전문가가 작성 중인 입력값은 이 페이지의 지역 상태입니다.
  // 영상 원본은 실제 서버로 전송되지 않으며, 현재는 파일명만 시연 데이터에 남깁니다.
  const [expertName, SetExpertName] = useState("");
  const [expertField, SetExpertField] = useState("");
  const [expertBio, SetExpertBio] = useState("");
  const [expertPrice, SetExpertPrice] = useState("");
  const [expertExercise, SetExpertExercise] = useState(0);
  const [expertVideo, SetExpertVideo] = useState(null);
  const [expertNotice, SetExpertNotice] = useState("");
  // TODO(A): 실제 전문가 프로필과 기준 영상 등록 API는 분리하여 호출합니다.
  // TODO(A/B): referenceId와 exerciseId를 공통 계약에 맞게 사용합니다.
  return (
    <main className="shell inner-page">
      <div className="eyeline">Expert studio / UI Preview</div>
      <h1>전문가 콘텐츠 관리</h1>
      <p className="lead">
        전문가 프로필과 기준 영상 상품을 직접 등록하는 화면입니다.
        로그인·판매·저장은 아직 구현되지 않아 입력 내용은 현재 화면에서만
        유지됩니다.
      </p>
      <div className="expert-manage-grid">
        <form
          className="expert-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!expertName.trim()) {
              SetExpertNotice("전문가 이름을 입력해 주세요.");
              return;
            }
            // 데모: 새 전문가+영상 정보 한 건을 React 메모리에 추가합니다.
            // 실제 서비스에서는 로그인된 전문가의 프로필과 영상 게시물을 분리 저장해야 합니다.
            const next = {
              id: Date.now(),
              name: expertName.trim(),
              field: expertField.trim() || "운동 전문가",
              bio: expertBio.trim() || "소개가 등록되지 않았습니다.",
              exerciseId: Number(expertExercise),
              price: expertPrice ? expertPrice + "원" : "가격 미정",
              videoName: expertVideo?.name || "기준 영상 미등록",
            };
            SetExperts((v) => [...v, next]);
            E(next.id);
            SetExpertNotice(
              "현재 화면에 미리보기로 등록했습니다. 서버에는 저장되지 않습니다.",
            );
            SetExpertName("");
            SetExpertField("");
            SetExpertBio("");
            SetExpertPrice("");
            SetExpertVideo(null);
          }}
        >
          <h2>프로필·기준 영상 등록</h2>
          <label>
            전문가 이름
            <input
              value={expertName}
              onChange={(e) => SetExpertName(e.target.value)}
              placeholder="이름 또는 활동명"
            />
          </label>
          <label>
            전문 분야
            <input
              value={expertField}
              onChange={(e) => SetExpertField(e.target.value)}
              placeholder="예: 하체 트레이닝"
            />
          </label>
          <label>
            소개
            <textarea
              value={expertBio}
              onChange={(e) => SetExpertBio(e.target.value)}
              rows="3"
              placeholder="전문가 소개"
            />
          </label>
          <label>
            운동 종목
            <select
              value={expertExercise}
              onChange={(e) => SetExpertExercise(e.target.value)}
            >
              {data.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            판매 금액 (원)
            <input
              type="number"
              min="0"
              value={expertPrice}
              onChange={(e) => SetExpertPrice(e.target.value)}
              placeholder="미정이면 비워두세요"
            />
          </label>
          <label>
            기준 영상
            <input
              type="file"
              accept="video/*"
              onChange={(e) => SetExpertVideo(e.target.files?.[0] || null)}
            />
          </label>
          <button className="button dark block" type="submit">
            미리보기 등록 ↗
          </button>
          {expertNotice && <p role="status">{expertNotice}</p>}
        </form>
        <div className="expert-list">
          <h2>등록 콘텐츠 미리보기</h2>
          {experts.map((e) => (
            <article key={e.id} className="expert-list-row">
              <strong>{e.name}</strong>
              <span>
                {data.find((x) => x.id === e.exerciseId)?.name} · {e.price}
              </span>
              <small>{e.videoName}</small>
              <button
                onClick={() => {
                  SetExperts((v) => v.filter((x) => x.id !== e.id));
                  SetExpertNotice("현재 화면에서 항목을 삭제했습니다.");
                }}
              >
                삭제
              </button>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
