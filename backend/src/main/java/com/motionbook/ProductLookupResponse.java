package com.motionbook;

import java.util.UUID;

public record ProductLookupResponse(
    UUID productId, UUID referenceId, String productName, int priceKrw, boolean saleActive
) {}
