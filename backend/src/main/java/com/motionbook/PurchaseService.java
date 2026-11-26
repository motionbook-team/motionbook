package com.motionbook;

import com.motionbook.auth.ExpertActivityAccess;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class PurchaseService {
    private static final Set<String> REFUND_REASONS = Set.of(
        "CONTENT_NOT_AS_EXPECTED", "WRONG_EXERCISE_VIDEO", "PLAYBACK_OR_ANALYSIS_ERROR",
        "ACCIDENTAL_PURCHASE", "OTHER"
    );

    record PurchaseResult(PurchaseResponse purchase, boolean created) {}

    private final PurchaseRepository purchases;
    private final VideoCatalog videos;
    private final ExpertActivityAccess expertActivity;

    PurchaseService(PurchaseRepository purchases, VideoCatalog videos, ExpertActivityAccess expertActivity) {
        this.purchases = purchases;
        this.videos = videos;
        this.expertActivity = expertActivity;
    }

    @Transactional
    public PurchaseResult buy(UUID memberId, UUID productId) {
        if (productId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "상품 ID가 필요합니다.");
        }
        if (purchases.isPackageProduct(productId)) {
            throw new ApiException(HttpStatus.CONFLICT, "\ud328\ud0a4\uc9c0 \uc0c1\ud488\uc740 \ud328\ud0a4\uc9c0 \uad6c\ub9e4 \uacbd\ub85c\ub97c \uc774\uc6a9\ud574 \uc8fc\uc138\uc694.");
        }
        boolean saleActive = purchases.lockProduct(productId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "상품을 찾을 수 없습니다."));
        var existing = purchases.active(memberId, productId);
        if (existing.isPresent()) return new PurchaseResult(existing.get(), false);

        if (!saleActive) {
            throw new ApiException(HttpStatus.CONFLICT, "판매 중인 상품이 아닙니다.");
        }
        var references = purchases.referenceIds(productId);
        if (references.size() != 1) {
            throw new ApiException(HttpStatus.CONFLICT, "기준 영상이 한 개 연결된 상품만 구매할 수 있습니다.");
        }
        if (purchases.isPackageMember(references.get(0)) || purchases.isPackageOnly(references.get(0))) {
            throw new ApiException(HttpStatus.CONFLICT, "\ud328\ud0a4\uc9c0 \uad6c\uc131 \uc601\uc0c1\uc740 \ub2e8\ub3c5\uc73c\ub85c \uad6c\ub9e4\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4.");
        }
        var video = videos.require(references.get(0));
        if (!isPurchasable(video)) {
            throw new ApiException(HttpStatus.CONFLICT, "현재 구매할 수 없는 기준 영상입니다.");
        }

        requireActiveSeller(video.expertId());
        UUID purchaseId = UUID.randomUUID();
        if (purchases.insert(purchaseId, memberId, productId, video.priceKrw())) {
            return new PurchaseResult(requireOwned(memberId, purchaseId), true);
        }
        return new PurchaseResult(purchases.active(memberId, productId)
            .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "구매 상태가 변경되었습니다. 다시 시도해 주세요.")), false);
    }

    @Transactional
    public PurchaseResult buyPackage(UUID memberId, UUID packageId) {
        if (packageId == null)
            throw new ApiException(HttpStatus.BAD_REQUEST,"A package ID is required.");
        boolean active=purchases.lockProduct(packageId)
            .orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"Package product not found."));
        var existing=purchases.active(memberId,packageId);
        if (existing.isPresent()) return new PurchaseResult(existing.get(),false);
        if (!active)
            throw new ApiException(HttpStatus.CONFLICT,"Package is not available for purchase.");
        var packageOffer=purchases.publishedPackage(packageId)
            .orElseThrow(()->new ApiException(HttpStatus.CONFLICT,"Package is not currently on sale."));
        var references=purchases.referenceIds(packageId);
        if (references.isEmpty())
            throw new ApiException(HttpStatus.CONFLICT,"Package has no videos.");
        for (UUID reference:references) {
            var video=videos.require(reference);
            if (video.hidden() || !"READY".equals(video.processingStatus())
                    || !"PUBLISHED".equals(video.publicationStatus())) {
                throw new ApiException(HttpStatus.CONFLICT,"Package contains unavailable videos.");
            }
        }
        requireActiveSeller(packageOffer.expertId());
        UUID purchaseId=UUID.randomUUID();
        if (purchases.insert(purchaseId,memberId,packageId,packageOffer.priceKrw()))
            return new PurchaseResult(requireOwned(memberId,purchaseId),true);
        return new PurchaseResult(purchases.active(memberId,packageId)
            .orElseThrow(()->new ApiException(HttpStatus.CONFLICT,"Purchase state changed.")),false);
    }

    private void requireActiveSeller(UUID sellerId) {
        // Hold a shared lock until purchase commit. PostgreSQL qualification UPDATE/DELETE
        // must wait; if revocation already holds the row, wait and check its committed state.
        // Product lock is acquired first on every purchase path. Do not add this check to
        // existing entitlements, history, refunds, or the completed-purchase retry path.
        if (!purchases.lockSellerQualification(sellerId)
                || !expertActivity.hasActiveQualification(sellerId)) {
            throw new ApiException(HttpStatus.CONFLICT,
                "판매자의 ACTIVE 전문가 자격이 없어 새로 구매할 수 없습니다.");
        }
    }

    public ProductLookupResponse lookupByReference(UUID referenceId) {
        var video = videos.require(referenceId);
        if (!isPurchasable(video) || !expertActivity.hasActiveQualification(video.expertId())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "구매 가능한 상품을 찾을 수 없습니다.");
        }
        var candidates = purchases.activeSingleVideoProducts(referenceId);
        if (candidates.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "구매 가능한 상품을 찾을 수 없습니다.");
        }
        if (candidates.size() > 1) {
            throw new ApiException(HttpStatus.CONFLICT, "기준 영상에 판매 중인 단품이 여러 개 연결돼 있습니다.");
        }
        return new ProductLookupResponse(candidates.get(0), referenceId, video.title(), video.priceKrw(), true);
    }

    static boolean isPurchasable(VideoCatalog.ReferenceVideo video) {
        return !video.hidden() && "READY".equals(video.processingStatus())
            && "PUBLISHED".equals(video.publicationStatus()) && video.priceKrw() > 0
            && ("INDIVIDUAL".equals(video.accessMode()) || "BOTH".equals(video.accessMode()));
    }

    public List<PurchaseResponse> history(UUID memberId) {
        return purchases.history(memberId);
    }

    @Transactional
    public PurchaseResponse refund(UUID memberId, UUID purchaseId, String reason, String detail) {
        String normalizedDetail = validateRefund(reason, detail);
        purchases.refund(memberId, purchaseId, reason, normalizedDetail);
        return requireOwned(memberId, purchaseId);
    }

    public boolean entitled(UUID memberId, UUID referenceId) {
        videos.require(referenceId);
        return purchases.entitled(memberId, referenceId);
    }

    private PurchaseResponse requireOwned(UUID memberId, UUID purchaseId) {
        return purchases.owned(memberId, purchaseId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "구매 내역을 찾을 수 없습니다."));
    }

    private static String validateRefund(String reason, String detail) {
        if (reason == null || !REFUND_REASONS.contains(reason)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "환불 사유를 확인해 주세요.");
        }
        if (!"OTHER".equals(reason)) {
            if (detail != null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "기타 사유에만 상세 사유를 입력할 수 있습니다.");
            }
            return null;
        }
        String normalized = detail == null ? "" : detail.strip();
        if (normalized.isEmpty() || normalized.codePointCount(0, normalized.length()) > 500) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "상세 사유를 1~500자로 입력해 주세요.");
        }
        return normalized;
    }
}
