import { useEffect, useState } from "react";
import { referenceApi } from "../../services/references.js";

/**
 * 운영자 영상 관리 중 차지환 담당 범위만 구현합니다.
 * 회원/신고 관리 화면은 유제훈 담당이므로 수정하지 않습니다.
 */
export default function AdminVideoPanel() {
  const [items, setItems] = useState([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try { setItems(await referenceApi.adminList()); }
    catch (error) { setNotice("영상 목록을 가져오지 못했습니다: " + error.message); }
  }

  useEffect(() => {
    let active = true;
    referenceApi.adminList()
      .then((videos) => { if (active) setItems(videos); })
      .catch((error) => {
        if (active) setNotice("영상 목록을 가져오지 못했습니다: " + error.message);
      });
    return () => { active = false; };
  }, []);

  async function toggle(item) {
    setBusy(true);
    try {
      await referenceApi.adminHide(item.referenceId, !item.hidden);
      setNotice(item.hidden ? "영상 숨김을 해제했습니다." : "영상을 숨김 처리했습니다.");
      await refresh();
    } catch (error) { setNotice("처리 실패: " + error.message); }
    finally { setBusy(false); }
  }

  async function remove(item) {
    if (!window.confirm('"' + item.title + '" 영상을 완전히 삭제할까요?')) return;
    setBusy(true);
    try {
      await referenceApi.adminDelete(item.referenceId);
      setNotice("영상이 삭제됐습니다.");
      await refresh();
    } catch (error) { setNotice("삭제 실패: " + error.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="expert-panel" style={{ gridColumn: "1 / -1" }}>
      <h2>동작 영상 관리 · 실제 서버 연결</h2>
      <p>영상 목록, 숨김, 숨김 해제, 삭제가 실제로 저장됩니다. 로그인 연동 전 로컬 개발용입니다.</p>
      {notice && <p role="status">{notice}</p>}
      {!items.length && <p>서버에 등록된 영상이 없습니다.</p>}
      {items.map((item) => (
        <article className="expert-list-row" key={item.referenceId}>
          <strong>{item.title}</strong>
          <small>{item.exerciseId} · {item.priceKrw.toLocaleString("ko-KR")}원 · {item.processingStatus} · {item.hidden ? "숨김" : "노출 설정"}</small>
          <div>
            <button disabled={busy} onClick={() => toggle(item)}>{item.hidden ? "숨김 해제" : "숨기기"}</button>
            <button disabled={busy} onClick={() => remove(item)}>영상 삭제</button>
          </div>
        </article>
      ))}
    </section>
  );
}
