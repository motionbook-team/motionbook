DO $$
BEGIN
    IF EXISTS (
        SELECT package_id,reference_id FROM video_package_items
        EXCEPT
        SELECT pv.product_id,pv.reference_id FROM product_videos pv
        JOIN video_packages p ON p.package_id=pv.product_id
    ) OR EXISTS (
        SELECT pv.product_id,pv.reference_id FROM product_videos pv
        JOIN video_packages p ON p.package_id=pv.product_id
        EXCEPT
        SELECT package_id,reference_id FROM video_package_items
    ) THEN
        RAISE EXCEPTION 'Package membership mismatch; refusing consolidation';
    END IF;
END
$$;

ALTER TABLE product_videos ADD COLUMN sort_order integer;
ALTER TABLE product_videos ADD CONSTRAINT product_videos_sort_nonnegative
    CHECK (sort_order >= 0);
ALTER TABLE product_videos ADD CONSTRAINT product_videos_unique_order
    UNIQUE (product_id,sort_order);

UPDATE product_videos pv SET sort_order=i.sort_order
FROM video_package_items i
WHERE pv.product_id=i.package_id AND pv.reference_id=i.reference_id;

DO $$
BEGIN
    IF EXISTS (
        SELECT package_id,reference_id,sort_order FROM video_package_items
        EXCEPT SELECT product_id,reference_id,sort_order FROM product_videos WHERE sort_order IS NOT NULL
    ) OR EXISTS (
        SELECT product_id,reference_id,sort_order FROM product_videos WHERE sort_order IS NOT NULL
        EXCEPT SELECT package_id,reference_id,sort_order FROM video_package_items
    ) THEN
        RAISE EXCEPTION 'Package ordering mismatch; refusing consolidation';
    END IF;
END
$$;

DROP TABLE video_package_items;
CREATE VIEW video_package_items AS
SELECT pv.product_id AS package_id,pv.reference_id,pv.sort_order
FROM product_videos pv JOIN video_packages p ON p.package_id=pv.product_id
WHERE pv.sort_order IS NOT NULL;
