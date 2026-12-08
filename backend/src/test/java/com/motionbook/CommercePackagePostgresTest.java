package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberRepository;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_PACKAGE_PG_TEST", matches = "true")
class CommercePackagePostgresTest {
    private JdbcTemplate db;
    private CommerceService commerce;
    private PurchaseService purchases;
    private UUID expert, buyer, other;
    private List<UUID> references;
    private UUID packageId;

    @BeforeEach
    void prepare() {
        String url = System.getenv("MOTIONBOOK_PACKAGE_PG_TEST_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_merge_check(?:\\?.*)?"));
        var source = new DriverManagerDataSource(url,
            System.getenv("MOTIONBOOK_DB_USER"), System.getenv("MOTIONBOOK_DB_PASSWORD"));
        org.flywaydb.core.Flyway.configure().dataSource(source)
            .locations("classpath:db/migration").load().migrate();
        db = new JdbcTemplate(source);
        assertEquals("motionbook_merge_check",
            db.queryForObject("SELECT current_database()", String.class));
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version='14' AND success",
            Integer.class), "V16 expert qualification migration must be applied");
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version='14' AND success",
            Integer.class), "V17 member profile migration must be applied first");
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM flyway_schema_history WHERE version='14' AND success",
            Integer.class), "V18 package content migration must be applied after V17");

        expert = UUID.randomUUID();
        buyer = UUID.randomUUID();
        other = UUID.randomUUID();
        for (UUID id : List.of(expert, buyer, other)) {
            db.update("INSERT INTO members(member_id,email,password_hash,role) VALUES(?,?,?,?)",
                id, id + "@example.invalid", "integration-only",
                id.equals(expert) ? "EXPERT" : "USER");
        }
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, expert);
        references = List.of(UUID.randomUUID(), UUID.randomUUID());
        for (UUID id : references) {
            db.update("""
                INSERT INTO reference_videos(
                    reference_id,expert_id,exercise_id,title,price_krw,
                    processing_status,original_file_name,duration_seconds,
                    publication_status,access_mode)
                VALUES (?,?,'SQUAT','Test package lesson',0,'READY',
                        'fixture.mp4',10,'DRAFT','PACKAGE_ONLY')
                """, id, expert);
        }
        var members = new CurrentMember(new MemberAuthService(new MemberRepository(db)));
        commerce = new CommerceService(db, members, new ExpertActivityAccess(members, db), new PurchaseRepository(db));
        purchases = new PurchaseService(new PurchaseRepository(db),
            new VideoCatalog(db, "unused-package-test-dir"), new ExpertActivityAccess(members, db));
    }

    private MockHttpServletRequest request(UUID member) {
        var request = new MockHttpServletRequest();
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, member);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        request.setSession(session);
        request.addHeader("X-MotionBook-Auth", "1");
        return request;
    }

    @Test
    void packageLifecycleUsesMainProductsPurchasesAndEntitlements() {
        var expertRequest = request(expert);
        var buyerRequest = request(buyer);
        var otherRequest = request(other);
        var packageView = commerce.create(
            new CommerceService.PackageRequest("Paid test package", "Two lessons",
                15000, references), expertRequest);
        packageId = packageView.packageId();
        assertEquals(packageId, db.queryForObject(
            "SELECT product_id FROM products WHERE product_id=?", UUID.class, packageId));
        assertFalse(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?", Boolean.class, packageId));
        assertThrows(ApiException.class, () -> commerce.publicPackage(packageId, otherRequest));

        assertEquals("PUBLISHED", commerce.publish(packageId, expertRequest).publicationStatus());
        for (UUID id : references) {
            assertEquals("PACKAGE_ONLY", db.queryForObject(
                "SELECT access_mode FROM reference_videos WHERE reference_id=?", String.class, id));
            assertEquals(0, db.queryForObject(
                "SELECT price_krw FROM reference_videos WHERE reference_id=?", Integer.class, id));
        }
        assertTrue(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?", Boolean.class, packageId));
        assertEquals(2, db.queryForObject(
            "SELECT count(*) FROM product_videos WHERE product_id=?", Integer.class, packageId));
        var purchase = purchases.buyPackage(buyer, packageId);
        assertTrue(purchase.created());
        assertEquals(15000, purchase.purchase().amountKrw());
        assertEquals("Paid test package", purchase.purchase().productName());
        assertEquals("COMPLETED", purchase.purchase().status());
        assertFalse(purchases.buyPackage(buyer, packageId).created());
        assertEquals(1, commerce.myLearning(buyerRequest).size());
        assertEquals("PACKAGE", commerce.myLearning(buyerRequest).get(0).productType());
        assertEquals(2, commerce.myLearning(buyerRequest).get(0).referenceIds().size());
        assertEquals("COMPLETED", commerce.mySales(expertRequest).get(0).status());
        for (UUID id : references) {
            assertTrue(purchases.entitled(buyer, id));
            assertTrue(commerce.access(id, buyerRequest).accessible());
        }

        assertEquals("ARCHIVED", commerce.archive(packageId, expertRequest).publicationStatus());
        assertFalse(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?", Boolean.class, packageId));
        assertThrows(ApiException.class, () -> purchases.buyPackage(other, packageId));
        assertEquals(packageId, commerce.publicPackage(packageId, buyerRequest).packageId());
        commerce.requirePackageVideoAccess(packageId, references.get(0), buyerRequest);
        assertThrows(ApiException.class, () -> commerce.publicPackage(packageId, otherRequest));
        assertEquals("PUBLISHED", commerce.publish(packageId, expertRequest).publicationStatus());

        assertThrows(ApiException.class, () -> commerce.deletePackage(packageId, expertRequest));
        assertThrows(ApiException.class, () -> commerce.update(packageId,
            new CommerceService.PackageRequest("Renamed", "", 12000, references),
            expertRequest));
        purchases.refund(buyer, purchase.purchase().purchaseId(), "ACCIDENTAL_PURCHASE", null);
        for (UUID id : references) assertFalse(purchases.entitled(buyer, id));
        assertThrows(ApiException.class, () -> commerce.deletePackage(packageId, expertRequest));
    }

    @Test
    void freeOneVideoPackageCanBeDeletedWithoutDeletingVideo() {
        var expertRequest = request(expert);
        var packageView = commerce.create(
            new CommerceService.PackageRequest("Free", "", 0,
                List.of(references.get(0))), expertRequest);
        packageId = packageView.packageId();
        commerce.publish(packageId, expertRequest);
        assertFalse(commerce.access(references.get(0), request(other)).accessible());
        assertDoesNotThrow(() -> commerce.requirePackageVideoAccess(
            packageId, references.get(0), request(other)));
        assertFalse(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?", Boolean.class, packageId));
        commerce.deletePackage(packageId, expertRequest);
        packageId = null;
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM reference_videos WHERE reference_id=?",
            Integer.class, references.get(0)));
    }

    @AfterEach
    void clean() {
        if (db == null) return;
        if (packageId != null) {
            db.update("DELETE FROM purchases WHERE product_id=?", packageId);
            db.update("DELETE FROM product_videos WHERE product_id=?", packageId);
            db.update("DELETE FROM products WHERE product_id=?", packageId);
        }
        if (references != null)
            for (UUID id : references) db.update("DELETE FROM reference_videos WHERE reference_id=?", id);
db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL
            WHERE member_id=?
            """, expert);
        for (UUID id : List.of(expert, buyer, other))
            if (id != null) db.update("DELETE FROM members WHERE member_id=?", id);
    }
}
