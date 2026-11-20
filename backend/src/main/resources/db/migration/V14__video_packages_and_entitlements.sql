-- Package publication and membership extend the canonical main V13 products/purchases schema.
-- Package ID is also product ID; purchases and entitlements remain owned by main.
ALTER TABLE reference_videos ADD COLUMN publication_status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED'
  CHECK (publication_status IN ('DRAFT','PUBLISHED','ARCHIVED'));
ALTER TABLE reference_videos ADD COLUMN access_mode VARCHAR(16) NOT NULL DEFAULT 'FREE'
  CHECK (access_mode IN ('FREE','INDIVIDUAL','PACKAGE_ONLY','BOTH'));
ALTER TABLE reference_videos ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
UPDATE reference_videos SET access_mode = 'INDIVIDUAL' WHERE price_krw > 0;

CREATE TABLE video_packages (
  package_id UUID PRIMARY KEY REFERENCES products(product_id),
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
