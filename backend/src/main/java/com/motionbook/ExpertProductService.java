package com.motionbook;

import java.util.UUID;
import com.motionbook.auth.ExpertActivityAccess;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ExpertProductService {
    enum SaleStatus { UNREGISTERED, ACTIVE, STOPPED }

    record SaleState(UUID referenceId, UUID productId, SaleStatus status) {}
    record SaleChange(SaleState state, boolean created) {}

    private final PurchaseRepository products;
    private final VideoCatalog videos;
    private final ExpertActivityAccess expertActivity;

    ExpertProductService(PurchaseRepository products, VideoCatalog videos, ExpertActivityAccess expertActivity) {
        this.products = products;
        this.videos = videos;
        this.expertActivity = expertActivity;
    }

    public SaleState status(UUID memberId, UUID referenceId) {
        requireOwned(memberId, referenceId);
        return state(referenceId, singleProduct(referenceId));
    }

    @Transactional
    public SaleChange changeSale(UUID memberId, UUID referenceId, boolean saleActive) {
        // Serialize first-time registrations even before a product row exists.
        if (!products.lockReference(referenceId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "영상을 찾을 수 없습니다.");
        }
        var video = requireOwned(memberId, referenceId);
        if (products.isPackageMember(referenceId) || products.isPackageOnly(referenceId)) {
            throw new ApiException(HttpStatus.CONFLICT,
                "\ud328\ud0a4\uc9c0 \uad6c\uc131 \uc601\uc0c1\uc740 \ub2e8\uc77c \uc601\uc0c1 \uc0c1\ud488\uc73c\ub85c \ud310\ub9e4\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4.");
        }
        var product = singleProduct(referenceId);
        if (product != null) {
            boolean active = products.lockProduct(product.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "상품을 찾을 수 없습니다."));
            product = new PurchaseRepository.SingleProduct(product.id(), active);
        }
        // Initial registration has no existing product row; the reference lock serializes it.
        // Never acquire an existing product lock after taking the qualification lock.
        if (!products.lockSellerQualification(memberId) || !expertActivity.hasActiveQualification(memberId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "접근 권한이 없습니다.");
        }
        if (saleActive && !PurchaseService.isPurchasable(video)) {
            throw new ApiException(HttpStatus.CONFLICT, "공개·분석 완료·유료 영상만 판매할 수 있습니다.");
        }
        if (product == null) {
            if (!saleActive) {
                throw new ApiException(HttpStatus.NOT_FOUND, "등록된 상품이 없습니다.");
            }
            var created = new PurchaseRepository.SingleProduct(UUID.randomUUID(), true);
            products.registerProduct(created.id(), referenceId);
            return new SaleChange(state(referenceId, created), true);
        }
        if (product.active() != saleActive) {
            products.setSaleActive(product.id(), saleActive);
        }
        return new SaleChange(state(referenceId,
            new PurchaseRepository.SingleProduct(product.id(), saleActive)), false);
    }

    private VideoCatalog.ReferenceVideo requireOwned(UUID memberId, UUID referenceId) {
        var video = videos.require(referenceId);
        if (!memberId.equals(video.expertId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "본인 영상의 상품만 관리할 수 있습니다.");
        }
        return video;
    }

    private PurchaseRepository.SingleProduct singleProduct(UUID referenceId) {
        var matches = products.singleVideoProducts(referenceId, false);
        if (matches.size() > 1) {
            throw new ApiException(HttpStatus.CONFLICT, "기준 영상에 단품이 여러 개 연결돼 있습니다.");
        }
        return matches.isEmpty() ? null : matches.get(0);
    }

    private SaleState state(UUID referenceId, PurchaseRepository.SingleProduct product) {
        if (product == null) return new SaleState(referenceId, null, SaleStatus.UNREGISTERED);
        return new SaleState(referenceId, product.id(), product.active() ? SaleStatus.ACTIVE : SaleStatus.STOPPED);
    }
}
