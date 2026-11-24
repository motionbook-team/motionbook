-- Package components are media assets owned by a package content unit, not standalone products.
-- Keep reference_videos, product_videos and purchase rows so analysis and historical entitlements remain intact.
UPDATE reference_videos video
SET price_krw = 0,
    access_mode = 'PACKAGE_ONLY',
    updated_at = now()
WHERE EXISTS (
    SELECT 1
    FROM video_package_items item
    WHERE item.reference_id = video.reference_id
);

-- Stop future standalone sales for any single-video product whose video is already in a package.
-- Existing purchase rows remain unchanged and continue to grant their historical access.
UPDATE products product
SET sale_active = false
WHERE NOT EXISTS (
    SELECT 1
    FROM video_packages package
    WHERE package.package_id = product.product_id
)
AND EXISTS (
    SELECT 1
    FROM product_videos product_item
    JOIN video_package_items package_item
      ON package_item.reference_id = product_item.reference_id
    WHERE product_item.product_id = product.product_id
)
AND (
    SELECT count(*)
    FROM product_videos product_item
    WHERE product_item.product_id = product.product_id
) = 1;
