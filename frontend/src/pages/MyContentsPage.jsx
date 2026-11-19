import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Icon } from "../components/videos/VideoManagePanel.jsx";
import { commerceApi, packageVisibilityAction } from "../services/commerce.js";
import { savePackageThumbnail } from "../services/thumbnails.js";
import ContentListCard from "../components/videos/ContentListCard.jsx";
import VideoManagePanel from "../components/videos/VideoManagePanel.jsx";
import styles from "../components/videos/VideoManagePanel.module.css";
import "./Commerce.css";

const statusNames = {
  PUBLISHED: "공개 · 판매 중",
  ARCHIVED: "비공개",
  DRAFT: "준비 중",
};

export default function MyContentsPage() {
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [editingPackage, setEditingPackage] = useState(null);
  const [sales, setSales] = useState(null);

  const refresh = useCallback(async () => {
    const [packageResult, salesResult] = await Promise.allSettled([
      commerceApi.mine(),
      commerceApi.sales(),
    ]);
    if (packageResult.status === "fulfilled") {
      setPackages(packageResult.value);
      setError("");
    } else {
      setError(
        packageResult.reason?.message || "패키지 목록을 불러오지 못했습니다.",
      );
    }
    setSales(salesResult.status === "fulfilled" ? salesResult.value : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    commerceApi
      .mine()
      .then((list) => {
        if (alive) {
          setPackages(list);
          setLoading(false);
        }
      })
      .catch((failure) => {
        if (alive) {
          setError(failure.message);
          setLoading(false);
        }
      });
    commerceApi
      .sales()
      .then((list) => {
        if (alive) setSales(list);
      })
      .catch(() => {
        if (alive) setSales(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function perform(id, action, success) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      setNotice(success);
      return true;
    } catch (failure) {
      setError(failure.message || "요청을 처리하지 못했습니다.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  function beginEdit(item) {
    setEditingPackage({
      packageId: item.packageId,
      title: item.title,
      description: item.description || "",
      priceKrw: String(item.priceKrw),
    });
  }

  async function savePackage(item) {
    if (!editingPackage || editingPackage.packageId !== item.packageId) return;
    const { title, description, priceKrw } = editingPackage;
    const amount = Number(priceKrw);
    if (
      !title.trim() ||
      title.trim().length > 120 ||
      description.length > 2000 ||
      priceKrw.trim() === "" ||
      !Number.isInteger(amount) ||
      amount < 0
    ) {
      setError(
        "제목·설명·판매 가격을 확인해주세요. 판매 가격은 0원 이상의 정수여야 합니다.",
      );
      return;
    }
    const saved = await perform(
      item.packageId,
      () =>
        commerceApi.update(item.packageId, {
          title: title.trim(),
          description: description.trim(),
          priceKrw: amount,
          referenceIds: item.videos.map((video) => video.referenceId),
        }),
      "패키지 정보가 저장되었습니다. 판매 상태를 확인해주세요.",
    );
    if (saved) setEditingPackage(null);
  }

  function renderPackage(item, index = 0, { renderVideo } = {}) {
    const open = Boolean(expanded[item.packageId]);
    const ready = item.videos.every(
      (video) => video.processingStatus === "READY",
    );
    const visibility = packageVisibilityAction(item.publicationStatus, ready);
    const isEditing = editingPackage?.packageId === item.packageId;
    const purchaseHistory = sales?.filter(
      (sale) =>
        sale.productType === "PACKAGE" && sale.productId === item.packageId,
    );
    const hasPurchases = purchaseHistory?.some((sale) =>
      ["PAID", "DEMO_GRANTED"].includes(sale.status),
    );
    const canEdit = purchaseHistory != null && !hasPurchases;
    const canDelete = purchaseHistory != null && purchaseHistory.length === 0;
    const purchaseCheckError =
      "판매 내역을 확인하지 못해 수정·삭제할 수 없습니다.";
    const editRestriction =
      purchaseHistory == null
        ? purchaseCheckError
        : hasPurchases
          ? "구매 이력이 있는 패키지는 정보를 수정할 수 없습니다."
          : undefined;
    const deleteRestriction =
      purchaseHistory == null
        ? purchaseCheckError
        : purchaseHistory.length > 0
          ? "구매 이력이 있는 패키지는 삭제할 수 없습니다."
          : undefined;

    return (
      <ContentListCard
        key={item.packageId}
        item={item}
        expertId={item.expertId}
        index={index}
        expanded={open}
        onToggle={() =>
          setExpanded((old) => ({
            ...old,
            [item.packageId]: !old[item.packageId],
          }))
        }
      >
        <div className={styles.videoTopLine}>
          <span
            className={`${styles.statusTag} ${item.publicationStatus === "PUBLISHED" ? styles.ready : styles.pending}`}
          >
            <span /> 패키지 ·{" "}
            {statusNames[item.publicationStatus] || item.publicationStatus}
          </span>
        </div>
        <h3 title={item.title}>{item.title}</h3>
        <div className={styles.videoMeta}>
          <span>{item.videos.length}개 영상</span>
          <i aria-hidden="true">·</i>
          <strong>
            {item.priceKrw === 0
              ? "무료"
              : item.priceKrw.toLocaleString("ko-KR") + "원"}
          </strong>
        </div>
        <div className={styles.videoActions}>
          <Link to={"/packages/" + item.packageId}>게시물 상세 보기</Link>
          {visibility?.action === "archive" && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void perform(
                  item.packageId,
                  () => commerceApi.archive(item.packageId),
                  "판매를 중지했습니다.",
                )
              }
            >
              비공개로 전환
            </button>
          )}
          {visibility?.action === "publish" && (
            <button
              type="button"
              disabled={busy !== null || visibility.disabled}
              onClick={() =>
                void perform(
                  item.packageId,
                  () => commerceApi.publish(item.packageId),
                  "패키지를 공개했습니다.",
                )
              }
            >
              {visibility.label}
            </button>
          )}
          {(editRestriction || deleteRestriction) && (
            <span
              className="commerce-muted"
              title={editRestriction || deleteRestriction}
            >
              {editRestriction || deleteRestriction}
            </span>
          )}
          <label className={styles.thumbnailUpload}>
            대표 이미지 변경
            <input
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  void perform(
                    item.packageId,
                    () => savePackageThumbnail(item.packageId, file),
                    "대표 이미지를 변경했습니다.",
                  );
                }
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy !== null || (!isEditing && !canEdit)}
            title={editRestriction}
            onClick={() =>
              isEditing ? setEditingPackage(null) : beginEdit(item)
            }
          >
            <Icon name="edit" size={16} />{" "}
            {isEditing ? "정보 수정 취소" : "패키지 정보 수정"}
          </button>
          <button
            type="button"
            disabled={busy !== null || !canDelete}
            className={styles.dangerAction}
            title={deleteRestriction}
            onClick={() => {
              if (
                !window.confirm(
                  "패키지를 삭제하시겠습니까? 포함된 영상은 삭제되지 않습니다. 구매 이력이 있는 패키지는 삭제할 수 없습니다.",
                )
              )
                return;
              void perform(
                item.packageId,
                () => commerceApi.remove(item.packageId),
                "패키지를 삭제했습니다.",
              );
            }}
          >
            <Icon name="trash" size={16} /> 패키지 삭제
          </button>
        </div>
        {isEditing && (
          <div className={styles.inlineEdit}>
            <label>
              패키지 제목
              <input
                autoFocus
                maxLength={120}
                value={editingPackage.title}
                onChange={(event) =>
                  setEditingPackage((old) => ({
                    ...old,
                    title: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              패키지 설명
              <textarea
                rows={3}
                maxLength={2000}
                value={editingPackage.description}
                onChange={(event) =>
                  setEditingPackage((old) => ({
                    ...old,
                    description: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              패키지 판매 가격 (원)
              <input
                type="number"
                min="0"
                step="1"
                value={editingPackage.priceKrw}
                onChange={(event) =>
                  setEditingPackage((old) => ({
                    ...old,
                    priceKrw: event.target.value,
                  }))
                }
              />
            </label>
            <div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void savePackage(item)}
              >
                정보 저장
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setEditingPackage(null)}
              >
                취소
              </button>
            </div>
          </div>
        )}
        {open && (
          <section
            className="commerce-inline-package"
            aria-label={item.title + " 포함 영상"}
          >
            <p className="commerce-inline-package-title">
              포함 영상 ({item.videos.length})
            </p>
            <div className="commerce-package-video-stack">
              {item.videos.map((video, videoIndex) => (
                <div
                  className="commerce-package-video-row"
                  key={video.referenceId}
                >
                  {renderVideo?.(video, videoIndex)}
                </div>
              ))}
            </div>
          </section>
        )}
      </ContentListCard>
    );
  }

  return (
    <div className="commerce-my-contents">
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="commerce-success">
          {notice}
        </p>
      )}
      <section
        aria-label="등록된 컨텐츠 목록"
        className="commerce-single-contents"
      >
        <VideoManagePanel
          activeView="library"
          listTitle="등록된 컨텐츠"
          packages={packages}
          packagesLoading={loading}
          renderPackage={renderPackage}
          onRefreshPackages={refresh}
          packageReferenceIds={packages.flatMap((item) =>
            item.videos.map((video) => video.referenceId),
          )}
        />
      </section>
    </div>
  );
}
