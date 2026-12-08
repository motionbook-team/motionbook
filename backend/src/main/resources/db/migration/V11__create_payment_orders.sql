-- MotionBook consolidated schema: payment_orders

CREATE TABLE payment_orders (
    order_id uuid NOT NULL,
    member_id uuid NOT NULL,
    product_id uuid NOT NULL,
    product_type character varying(8) NOT NULL,
    seller_id uuid NOT NULL,
    amount_krw integer NOT NULL,
    tax_free_amount integer DEFAULT 0 NOT NULL,
    snapshot text NOT NULL,
    item_name character varying(100) NOT NULL,
    callback_state uuid NOT NULL,
    tid character varying(100),
    redirect_url text,
    status character varying(24) NOT NULL,
    purchase_id uuid,
    refund_reason character varying(32),
    refund_detail character varying(500),
    lease_until timestamp with time zone,
    revision bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    approval_send_state character varying(16) DEFAULT 'POSSIBLE'::character varying NOT NULL,
    approval_attempt_count integer DEFAULT 0 NOT NULL,
    approval_token_digest character varying(64),
    ready_started_at timestamp with time zone,
    ready_received_at timestamp with time zone,
    CONSTRAINT payment_orders_amount_krw_check CHECK ((amount_krw > 0)),
    CONSTRAINT payment_orders_approval_attempt_count_check CHECK (((approval_attempt_count >= 0) AND (approval_attempt_count <= 2))),
    CONSTRAINT payment_orders_approval_send_state_check CHECK (((approval_send_state)::text = ANY (ARRAY[('NEVER'::character varying)::text, ('NOT_SENT'::character varying)::text, ('POSSIBLE'::character varying)::text]))),
    CONSTRAINT payment_orders_product_type_check CHECK (((product_type)::text = ANY (ARRAY[('SINGLE'::character varying)::text, ('PACKAGE'::character varying)::text]))),
    CONSTRAINT payment_orders_status_check CHECK (((status)::text = ANY (ARRAY[('CREATED'::character varying)::text, ('READY'::character varying)::text, ('APPROVING'::character varying)::text, ('APPROVED'::character varying)::text, ('COMPLETED'::character varying)::text, ('CANCELING'::character varying)::text, ('CANCELED'::character varying)::text, ('FAILED'::character varying)::text, ('RECOVERY_REQUIRED'::character varying)::text]))),
    CONSTRAINT payment_orders_tax_free_amount_check CHECK ((tax_free_amount = 0))
);

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_pkey PRIMARY KEY (order_id);

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_purchase_id_key UNIQUE (purchase_id);

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_tid_key UNIQUE (tid);

CREATE INDEX idx_payment_orders_member ON payment_orders USING btree (member_id, created_at DESC);

CREATE UNIQUE INDEX uq_payment_orders_live ON payment_orders USING btree (member_id, product_id) WHERE ((status)::text <> ALL (ARRAY[('FAILED'::character varying)::text, ('CANCELED'::character varying)::text]));

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(member_id);

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id);

ALTER TABLE ONLY payment_orders
    ADD CONSTRAINT payment_orders_seller_id_fkey FOREIGN KEY (seller_id) REFERENCES members(member_id);
