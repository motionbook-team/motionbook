CREATE TABLE payment_orders (
    order_id UUID PRIMARY KEY,
    member_id UUID NOT NULL REFERENCES members(member_id),
    -- Keep the order snapshot even if an unpaid product is deleted during checkout.
    product_id UUID NOT NULL,
    product_type VARCHAR(8) NOT NULL CHECK (product_type IN ('SINGLE','PACKAGE')),
    seller_id UUID NOT NULL REFERENCES members(member_id),
    amount_krw INTEGER NOT NULL CHECK (amount_krw > 0),
    tax_free_amount INTEGER NOT NULL DEFAULT 0 CHECK (tax_free_amount = 0),
    snapshot TEXT NOT NULL,
    item_name VARCHAR(100) NOT NULL,
    callback_state UUID NOT NULL,
    tid VARCHAR(100) UNIQUE,
    redirect_url TEXT,
    status VARCHAR(24) NOT NULL CHECK (status IN
      ('CREATED','READY','APPROVING','APPROVED','COMPLETED','CANCELING','CANCELED','FAILED','RECOVERY_REQUIRED')),
    purchase_id UUID UNIQUE REFERENCES purchases(purchase_id),
    refund_reason VARCHAR(32),
    refund_detail VARCHAR(500),
    lease_until TIMESTAMPTZ,
    revision BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One live payment attempt per member/product, including completed purchases.
CREATE UNIQUE INDEX uq_payment_orders_live ON payment_orders(member_id,product_id)
  WHERE status NOT IN ('FAILED','CANCELED');
CREATE INDEX idx_payment_orders_member ON payment_orders(member_id,created_at DESC);
