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
        SELECT p.*, (
            SELECT r.title
            FROM product_videos pv JOIN reference_videos r USING (reference_id)
            WHERE pv.product_id = p.product_id
            ORDER BY pv.reference_id LIMIT 1
        ) AS product_name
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

    List<UUID> activeSingleVideoProducts(UUID referenceId) {
        return db.query("""
            SELECT p.product_id
            FROM product_videos pv JOIN products p USING (product_id)
            WHERE pv.reference_id = ? AND p.sale_active
              AND NOT EXISTS (
                  SELECT 1 FROM product_videos other
                  WHERE other.product_id = p.product_id AND other.reference_id <> pv.reference_id
              )
            LIMIT 2
            """, (row, index) -> row.getObject("product_id", UUID.class), referenceId);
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
