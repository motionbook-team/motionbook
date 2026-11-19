-- Products identify sale units independently of the reference videos they contain.
CREATE TABLE products (
    product_id UUID PRIMARY KEY,
    sale_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE product_videos (
    product_id UUID NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
    reference_id UUID NOT NULL REFERENCES reference_videos(reference_id) ON DELETE RESTRICT,
    PRIMARY KEY (product_id, reference_id)
);

CREATE INDEX idx_product_videos_reference
    ON product_videos (reference_id, product_id);

-- The amount is captured at purchase time. Refunded rows retain that amount.
CREATE TABLE purchases (
    purchase_id UUID PRIMARY KEY,
    member_id UUID NOT NULL REFERENCES members(member_id) ON DELETE RESTRICT,
    product_id UUID NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
    amount_krw INTEGER NOT NULL CHECK (amount_krw > 0),
    status VARCHAR(16) NOT NULL CHECK (status IN ('COMPLETED', 'REFUNDED')),
    purchased_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    refunded_at TIMESTAMPTZ,
    refund_reason VARCHAR(32),
    refund_detail VARCHAR(500),

    CONSTRAINT purchases_refund_reason_check CHECK (
        refund_reason IS NULL OR refund_reason IN (
            'CONTENT_NOT_AS_EXPECTED',
            'WRONG_EXERCISE_VIDEO',
            'PLAYBACK_OR_ANALYSIS_ERROR',
            'ACCIDENTAL_PURCHASE',
            'OTHER'
        )
    ),
    CONSTRAINT purchases_refund_state_check CHECK (
        (
            status = 'COMPLETED'
            AND refunded_at IS NULL
            AND refund_reason IS NULL
            AND refund_detail IS NULL
        ) OR (
            status = 'REFUNDED'
            AND refunded_at IS NOT NULL
            AND refunded_at >= purchased_at
            AND refund_reason IS NOT NULL
            AND (
                (
                    refund_reason = 'OTHER'
                    AND refund_detail IS NOT NULL
                    AND refund_detail ~ '[^[:space:]]'
                ) OR (
                    refund_reason <> 'OTHER'
                    AND refund_detail IS NULL
                )
            )
        )
    )
);

CREATE UNIQUE INDEX uq_active_purchase
    ON purchases (member_id, product_id)
    WHERE status = 'COMPLETED';

CREATE INDEX idx_purchases_member_purchased_at
    ON purchases (member_id, purchased_at DESC);

CREATE INDEX idx_purchases_product
    ON purchases (product_id);
