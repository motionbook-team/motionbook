-- MotionBook consolidated schema: products

CREATE TABLE products (
    product_id uuid NOT NULL,
    sale_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expert_id uuid,
    title character varying(120),
    description character varying(2000),
    price_krw integer,
    publication_status character varying(16),
    package_created_at timestamp with time zone,
    package_updated_at timestamp with time zone,
    CONSTRAINT products_package_metadata_check CHECK ((((expert_id IS NULL) AND (title IS NULL) AND (description IS NULL) AND (price_krw IS NULL) AND (publication_status IS NULL) AND (package_created_at IS NULL) AND (package_updated_at IS NULL)) OR ((expert_id IS NOT NULL) AND (title IS NOT NULL) AND (length(TRIM(BOTH FROM title)) > 0) AND (description IS NOT NULL) AND (price_krw IS NOT NULL) AND (price_krw >= 0) AND (publication_status IS NOT NULL) AND ((publication_status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('PUBLISHED'::character varying)::text, ('ARCHIVED'::character varying)::text])) AND (package_created_at IS NOT NULL) AND (package_updated_at IS NOT NULL))))
);

ALTER TABLE ONLY products
    ADD CONSTRAINT products_pkey PRIMARY KEY (product_id);

CREATE INDEX idx_products_package_expert ON products USING btree (expert_id) WHERE (expert_id IS NOT NULL);

CREATE INDEX idx_products_package_publication ON products USING btree (publication_status, package_created_at DESC) WHERE (expert_id IS NOT NULL);

ALTER TABLE ONLY products
    ADD CONSTRAINT products_expert_id_fkey FOREIGN KEY (expert_id) REFERENCES members(member_id);
