-- Additive commerce schema. Existing video IDs, analysis results, and uploads remain intact.
ALTER TABLE reference_videos ADD COLUMN publication_status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED'
  CHECK (publication_status IN ('DRAFT','PUBLISHED','ARCHIVED'));
ALTER TABLE reference_videos ADD COLUMN access_mode VARCHAR(16) NOT NULL DEFAULT 'FREE'
  CHECK (access_mode IN ('FREE','INDIVIDUAL','PACKAGE_ONLY','BOTH'));
ALTER TABLE reference_videos ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE reference_videos SET access_mode = 'INDIVIDUAL' WHERE price_krw > 0;

CREATE TABLE video_packages (
  package_id UUID PRIMARY KEY,
  expert_id UUID NOT NULL REFERENCES members(member_id),
  title VARCHAR(120) NOT NULL CHECK (length(trim(title)) > 0),
  description VARCHAR(2000) NOT NULL DEFAULT '',
  price_krw INTEGER NOT NULL CHECK (price_krw >= 0),
  publication_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (publication_status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_video_packages_expert ON video_packages(expert_id);
CREATE INDEX idx_video_packages_published ON video_packages(publication_status, created_at DESC);
CREATE TABLE video_package_items (
  package_id UUID NOT NULL REFERENCES video_packages(package_id) ON DELETE CASCADE,
  reference_id UUID NOT NULL REFERENCES reference_videos(reference_id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL CHECK (sort_order >= 0),
  PRIMARY KEY(package_id, reference_id),
  UNIQUE(package_id, sort_order)
);
CREATE INDEX idx_package_items_video ON video_package_items(reference_id);

CREATE TABLE purchases (
  purchase_id UUID PRIMARY KEY,
  buyer_id UUID NOT NULL REFERENCES members(member_id),
  product_type VARCHAR(12) NOT NULL CHECK (product_type IN ('VIDEO','PACKAGE')),
  product_id UUID NOT NULL,
  amount_krw INTEGER NOT NULL CHECK (amount_krw >= 0),
  status VARCHAR(20) NOT NULL
    CHECK (status IN ('DEMO_GRANTED','PAID','REFUNDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(buyer_id,product_type,product_id)
);
CREATE INDEX idx_purchases_buyer ON purchases(buyer_id,created_at DESC);
CREATE TABLE purchase_video_grants (
  purchase_id UUID NOT NULL REFERENCES purchases(purchase_id) ON DELETE RESTRICT,
  reference_id UUID NOT NULL REFERENCES reference_videos(reference_id) ON DELETE RESTRICT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  PRIMARY KEY(purchase_id,reference_id)
);
CREATE INDEX idx_purchase_grants_reference ON purchase_video_grants(reference_id);
