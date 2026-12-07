-- Package metadata belongs to the existing product identity. Standalone metadata
-- remains on its reference video; do not duplicate it into products.
DROP VIEW video_package_items;
ALTER TABLE products
    ADD COLUMN expert_id uuid REFERENCES members(member_id),
    ADD COLUMN title varchar(120),
    ADD COLUMN description varchar(2000),
    ADD COLUMN price_krw integer,
    ADD COLUMN publication_status varchar(16),
    ADD COLUMN package_created_at timestamptz,
    ADD COLUMN package_updated_at timestamptz;
UPDATE products p SET expert_id=v.expert_id,title=v.title,description=v.description,
    price_krw=v.price_krw,publication_status=v.publication_status,
    package_created_at=v.created_at,package_updated_at=v.updated_at
FROM video_packages v WHERE v.package_id=p.product_id;
ALTER TABLE products ADD CONSTRAINT products_package_metadata_check CHECK (
    (expert_id IS NULL AND title IS NULL AND description IS NULL AND price_krw IS NULL
      AND publication_status IS NULL AND package_created_at IS NULL AND package_updated_at IS NULL)
    OR
    (expert_id IS NOT NULL AND title IS NOT NULL AND length(trim(title))>0
      AND description IS NOT NULL AND price_krw IS NOT NULL AND price_krw>=0
      AND publication_status IS NOT NULL AND publication_status IN ('DRAFT','PUBLISHED','ARCHIVED')
      AND package_created_at IS NOT NULL AND package_updated_at IS NOT NULL)
);
DO $$
BEGIN
    IF EXISTS (
      SELECT package_id,expert_id,title,description,price_krw,publication_status,created_at,updated_at FROM video_packages
      EXCEPT SELECT product_id,expert_id,title,description,price_krw,publication_status,package_created_at,package_updated_at
      FROM products WHERE expert_id IS NOT NULL
    ) OR EXISTS (
      SELECT product_id,expert_id,title,description,price_krw,publication_status,package_created_at,package_updated_at
      FROM products WHERE expert_id IS NOT NULL
      EXCEPT SELECT package_id,expert_id,title,description,price_krw,publication_status,created_at,updated_at FROM video_packages
    ) THEN RAISE EXCEPTION 'Package metadata differs'; END IF;
END $$;
DROP TABLE video_packages;
CREATE VIEW video_packages AS
SELECT product_id AS package_id,expert_id,title,description,price_krw,publication_status,
       package_created_at AS created_at,package_updated_at AS updated_at
FROM products WHERE expert_id IS NOT NULL WITH LOCAL CHECK OPTION;
CREATE VIEW video_package_items AS
SELECT pv.product_id AS package_id,pv.reference_id,pv.sort_order
FROM product_videos pv JOIN products p ON p.product_id=pv.product_id
WHERE p.expert_id IS NOT NULL AND pv.sort_order IS NOT NULL;
CREATE INDEX idx_products_package_expert ON products(expert_id) WHERE expert_id IS NOT NULL;
CREATE INDEX idx_products_package_publication ON products(publication_status,package_created_at DESC) WHERE expert_id IS NOT NULL;
