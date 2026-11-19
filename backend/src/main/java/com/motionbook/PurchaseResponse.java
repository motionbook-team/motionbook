package com.motionbook;

import java.time.OffsetDateTime;
import java.util.UUID;

public record PurchaseResponse(
    UUID purchaseId, UUID productId, String productName, int amountKrw, String status,
    OffsetDateTime purchasedAt, OffsetDateTime refundedAt, String refundReason, String refundDetail
) {}
