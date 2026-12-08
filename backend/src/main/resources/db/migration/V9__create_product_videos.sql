-- MotionBook consolidated schema: product_videos

CREATE TABLE product_videos (
    product_id uuid NOT NULL,
    reference_id uuid NOT NULL,
    sort_order integer,
    CONSTRAINT product_videos_sort_nonnegative CHECK ((sort_order >= 0))
);

ALTER TABLE ONLY product_videos
    ADD CONSTRAINT product_videos_pkey PRIMARY KEY (product_id, reference_id);

ALTER TABLE ONLY product_videos
    ADD CONSTRAINT product_videos_unique_order UNIQUE (product_id, sort_order);

CREATE INDEX idx_product_videos_reference ON product_videos USING btree (reference_id, product_id);

ALTER TABLE ONLY product_videos
    ADD CONSTRAINT product_videos_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT;

ALTER TABLE ONLY product_videos
    ADD CONSTRAINT product_videos_reference_id_fkey FOREIGN KEY (reference_id) REFERENCES reference_videos(reference_id) ON DELETE RESTRICT;
