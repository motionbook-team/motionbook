package com.motionbook;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

@Repository
class PurchaseRepository {
    private static final String PURCHASES = """
        SELECT p.*, COALESCE((
            SELECT package.title FROM products package
            WHERE package.product_id = p.product_id AND package.expert_id IS NOT NULL
        ), (
            SELECT r.title
            FROM product_videos pv JOIN reference_videos r USING (reference_id)
            WHERE pv.product_id = p.product_id
            ORDER BY pv.reference_id LIMIT 1
        )) AS product_name
        FROM purchases p
        """;
    private static final RowMapper<PurchaseResponse> RESPONSE = (row, index) -> new PurchaseResponse(
        row.getObject("purchase_id", UUID.class), row.getObject("product_id", UUID.class),
        row.getString("product_name"), row.getInt("amount_krw"), row.getString("status"),
        row.getObject("purchased_at", OffsetDateTime.class), row.getObject("refunded_at", OffsetDateTime.class),
        row.getString("refund_reason"), row.getString("refund_detail")
    );

    private final JdbcTemplate db;

    PurchaseRepository(JdbcTemplate db) {
        this.db = db;
    }

    Optional<Boolean> lockProduct(UUID productId) {
        return db.query("SELECT sale_active FROM products WHERE product_id = ? FOR UPDATE",
            (row, index) -> row.getBoolean("sale_active"), productId).stream().findFirst();
    }

    boolean lockSellerQualification(UUID sellerId) {
        return Boolean.TRUE.equals(db.query(
            "SELECT member_id FROM members WHERE member_id = ? AND qualification_status = 'ACTIVE' FOR SHARE",
            rows -> { return rows.next(); }, sellerId));
    }

    record SingleProduct(UUID id, boolean active) {}

    List<UUID> activeSingleVideoProducts(UUID referenceId) {
        return singleVideoProducts(referenceId, true).stream().map(SingleProduct::id).toList();
    }

    List<SingleProduct> singleVideoProducts(UUID referenceId, boolean activeOnly) {
        return db.query("""
            SELECT p.product_id, p.sale_active
            FROM product_videos pv JOIN products p USING (product_id)
            WHERE pv.reference_id = ? AND (NOT ? OR p.sale_active)
              AND NOT EXISTS (
                  SELECT 1 FROM product_videos other
                  WHERE other.product_id = p.product_id AND other.reference_id <> pv.reference_id
              )
              AND NOT EXISTS (
                  SELECT 1 FROM products bundle WHERE bundle.product_id=p.product_id AND bundle.expert_id IS NOT NULL
              )
              AND NOT EXISTS (
                  SELECT 1 FROM product_videos package_item JOIN products package ON package.product_id=package_item.product_id
                  WHERE package_item.reference_id=pv.reference_id AND package_item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL
              )
              AND EXISTS (
                  SELECT 1 FROM reference_videos video
                  WHERE video.reference_id=pv.reference_id AND video.access_mode <> 'PACKAGE_ONLY'
              )
            LIMIT 2
            """, (row, index) -> new SingleProduct(
                row.getObject("product_id", UUID.class), row.getBoolean("sale_active")),
            referenceId, activeOnly);
    }

    boolean lockReference(UUID referenceId) {
        return Boolean.TRUE.equals(db.query(
            "SELECT reference_id FROM reference_videos WHERE reference_id = ? FOR UPDATE",
            rs -> { return rs.next(); }, referenceId));
    }

    // Product management takes all reference locks in one canonical order, before product/qualification locks.
    boolean lockReferences(List<UUID> referenceIds) {
        for (UUID id : referenceIds.stream().distinct()
                .sorted(java.util.Comparator.comparing(UUID::toString)).toList()) {
            if (!lockReference(id)) return false;
        }
        return true;
    }

    List<UUID> existingSingleProductIds(List<UUID> referenceIds) {
        var ids = new java.util.HashSet<UUID>();
        for (UUID referenceId : referenceIds.stream().distinct().toList()) {
            ids.addAll(db.query("""
                SELECT p.product_id FROM products p
                JOIN product_videos item USING (product_id)
                WHERE item.reference_id=?
                  AND NOT EXISTS (SELECT 1 FROM products package WHERE package.product_id=p.product_id AND package.expert_id IS NOT NULL)
                  AND (SELECT count(*) FROM product_videos member WHERE member.product_id=p.product_id)=1
                """, (row, index) -> row.getObject("product_id", UUID.class), referenceId));
        }
        return ids.stream().sorted(java.util.Comparator.comparing(UUID::toString)).toList();
    }

    void registerProduct(UUID productId, UUID referenceId) {
        db.update("INSERT INTO products (product_id, sale_active) VALUES (?, true)", productId);
        db.update("INSERT INTO product_videos (product_id, reference_id) VALUES (?, ?)", productId, referenceId);
    }

    void setSaleActive(UUID productId, boolean saleActive) {
        db.update("UPDATE products SET sale_active = ? WHERE product_id = ?", saleActive, productId);
    }

    record PackageOffer(int priceKrw, UUID expertId) {}

    Optional<PackageOffer> publishedPackage(UUID productId) {
        return db.query("""
            SELECT price_krw, expert_id FROM products
            WHERE product_id=? AND expert_id IS NOT NULL AND publication_status='PUBLISHED' AND price_krw>0
            """,(row,index)->new PackageOffer(row.getInt("price_krw"), row.getObject("expert_id", UUID.class)),productId)
            .stream().findFirst();
    }

    // Display-only snapshot. Final purchase keeps its product/qualification locks.
    boolean packageOfferAvailable(UUID packageId) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM products product
                WHERE product.product_id=? AND product.expert_id IS NOT NULL AND product.sale_active
                    AND product.publication_status='PUBLISHED' AND product.price_krw>0
                    AND EXISTS (SELECT 1 FROM product_videos WHERE product_id=product.product_id AND sort_order IS NOT NULL)
                    AND NOT EXISTS (
                        SELECT 1 FROM product_videos item JOIN reference_videos video USING(reference_id)
                        WHERE item.product_id=product.product_id AND item.sort_order IS NOT NULL
                            AND (video.hidden OR video.processing_status<>'READY'
                                OR video.publication_status<>'PUBLISHED')
                    )
            )
            """, Boolean.class, packageId));
    }

    boolean isPackageMember(UUID referenceId) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM product_videos item JOIN products package ON package.product_id=item.product_id
                WHERE item.reference_id=? AND item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL
            )
            """, Boolean.class, referenceId));
    }

    boolean isPackageOnly(UUID referenceId) {
        return Boolean.TRUE.equals(db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM reference_videos WHERE reference_id=? AND access_mode='PACKAGE_ONLY')",
            Boolean.class, referenceId));
    }

    boolean isPackageProduct(UUID productId) {
        return Boolean.TRUE.equals(db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM products WHERE product_id=? AND expert_id IS NOT NULL)",
            Boolean.class, productId));
    }

    List<UUID> referenceIds(UUID productId) {
        return db.query("SELECT reference_id FROM product_videos WHERE product_id = ?",
            (row, index) -> row.getObject("reference_id", UUID.class), productId);
    }

    Optional<PurchaseResponse> active(UUID memberId, UUID productId) {
        return db.query(PURCHASES + """
            WHERE p.member_id = ? AND p.product_id = ? AND p.status = 'COMPLETED'
            """, RESPONSE, memberId, productId).stream().findFirst();
    }

    boolean insert(UUID purchaseId, UUID memberId, UUID productId, int amountKrw) {
        return db.update("""
            INSERT INTO purchases (purchase_id, member_id, product_id, amount_krw, status)
            VALUES (?, ?, ?, ?, 'COMPLETED')
            ON CONFLICT (member_id, product_id) WHERE status = 'COMPLETED' DO NOTHING
            """, purchaseId, memberId, productId, amountKrw) == 1;
    }

    List<PurchaseResponse> history(UUID memberId) {
        return db.query(PURCHASES + """
            WHERE p.member_id = ?
            ORDER BY p.purchased_at DESC, p.purchase_id DESC
            """, RESPONSE, memberId);
    }

    Optional<PurchaseResponse> owned(UUID memberId, UUID purchaseId) {
        return db.query(PURCHASES + "WHERE p.member_id = ? AND p.purchase_id = ?",
            RESPONSE, memberId, purchaseId).stream().findFirst();
    }

    void refund(UUID memberId, UUID purchaseId, String reason, String detail) {
        db.update("""
            UPDATE purchases
            SET status = 'REFUNDED', refunded_at = GREATEST(clock_timestamp(), purchased_at),
                refund_reason = ?, refund_detail = ?
            WHERE purchase_id = ? AND member_id = ? AND status = 'COMPLETED'
            """, reason, detail, purchaseId, memberId);
    }

    boolean entitled(UUID memberId, UUID referenceId) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM purchases p JOIN product_videos pv USING (product_id)
                WHERE p.member_id = ? AND pv.reference_id = ? AND p.status = 'COMPLETED'
            )
            """, Boolean.class, memberId, referenceId));
    }
}
