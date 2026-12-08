-- MotionBook consolidated schema: purchases

CREATE TABLE purchases (
    purchase_id uuid NOT NULL,
    member_id uuid NOT NULL,
    product_id uuid NOT NULL,
    amount_krw integer NOT NULL,
    status character varying(16) NOT NULL,
    purchased_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    refunded_at timestamp with time zone,
    refund_reason character varying(32),
    refund_detail character varying(500),
    CONSTRAINT purchases_amount_krw_check CHECK ((amount_krw > 0)),
    CONSTRAINT purchases_refund_reason_check CHECK (((refund_reason IS NULL) OR ((refund_reason)::text = ANY (ARRAY[('CONTENT_NOT_AS_EXPECTED'::character varying)::text, ('WRONG_EXERCISE_VIDEO'::character varying)::text, ('PLAYBACK_OR_ANALYSIS_ERROR'::character varying)::text, ('ACCIDENTAL_PURCHASE'::character varying)::text, ('OTHER'::character varying)::text])))),
    CONSTRAINT purchases_refund_state_check CHECK (((((status)::text = 'COMPLETED'::text) AND (refunded_at IS NULL) AND (refund_reason IS NULL) AND (refund_detail IS NULL)) OR (((status)::text = 'REFUNDED'::text) AND (refunded_at IS NOT NULL) AND (refunded_at >= purchased_at) AND (refund_reason IS NOT NULL) AND ((((refund_reason)::text = 'OTHER'::text) AND (refund_detail IS NOT NULL) AND ((refund_detail)::text ~ '[^[:space:]]'::text)) OR (((refund_reason)::text <> 'OTHER'::text) AND (refund_detail IS NULL)))))),
    CONSTRAINT purchases_status_check CHECK (((status)::text = ANY (ARRAY[('COMPLETED'::character varying)::text, ('REFUNDED'::character varying)::text])))
);

ALTER TABLE ONLY purchases
    ADD CONSTRAINT purchases_pkey PRIMARY KEY (purchase_id);

CREATE INDEX idx_purchases_member_purchased_at ON purchases USING btree (member_id, purchased_at DESC);

CREATE INDEX idx_purchases_product ON purchases USING btree (product_id);

CREATE UNIQUE INDEX uq_active_purchase ON purchases USING btree (member_id, product_id) WHERE ((status)::text = 'COMPLETED'::text);

ALTER TABLE ONLY purchases
    ADD CONSTRAINT purchases_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(member_id) ON DELETE RESTRICT;

ALTER TABLE ONLY purchases
    ADD CONSTRAINT purchases_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT;
