package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.MemberAuthService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CommercePackageContentUnitTest {
    private final UUID expert = UUID.randomUUID();
    private final UUID buyer = UUID.randomUUID();
    private final UUID reference = UUID.randomUUID();
    private final UUID singleProduct = UUID.randomUUID();

    @TempDir Path uploadRoot;
    private JdbcTemplate db;
    private CommerceService commerce;
    private PurchaseRepository products;
    private PurchaseService purchases;
    private ExpertProductService expertProducts;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        db = new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:h2:mem:package_content_" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
            "sa", ""
        ));
        db.execute("""
            CREATE TABLE reference_videos (
                reference_id UUID PRIMARY KEY,
                expert_id UUID NOT NULL,
                exercise_id VARCHAR(80),
                title VARCHAR(120) NOT NULL,
                price_krw INTEGER NOT NULL,
                processing_status VARCHAR(20) NOT NULL,
                hidden BOOLEAN NOT NULL DEFAULT FALSE,
                original_file_name VARCHAR(255),
                duration_seconds DOUBLE PRECISION,
                pose_error VARCHAR(255),
                description VARCHAR(2000),
                key_points VARCHAR(1000),
                filming_guide VARCHAR(1000),
                difficulty VARCHAR(40),
                filming_direction VARCHAR(20),
                access_mode VARCHAR(20) NOT NULL,
                publication_status VARCHAR(20) NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """);
        db.execute("""
            CREATE TABLE products (
                product_id UUID PRIMARY KEY,
                sale_active BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """);
        db.execute("""
            CREATE TABLE product_videos (
                product_id UUID NOT NULL,
                reference_id UUID NOT NULL,
                PRIMARY KEY(product_id, reference_id)
            )
            """);
        db.execute("""
            CREATE TABLE video_packages (
                package_id UUID PRIMARY KEY,
                expert_id UUID NOT NULL,
                title VARCHAR(120) NOT NULL,
                description VARCHAR(2000) NOT NULL,
                price_krw INTEGER NOT NULL,
                publication_status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """);
        db.execute("""
            CREATE TABLE video_package_items (
                package_id UUID NOT NULL,
                reference_id UUID NOT NULL,
                sort_order INTEGER NOT NULL,
                PRIMARY KEY(package_id, reference_id),
                UNIQUE(package_id, sort_order)
            )
            """);
        db.execute("""
            CREATE TABLE purchases (
                purchase_id UUID PRIMARY KEY,
                member_id UUID NOT NULL,
                product_id UUID NOT NULL,
                amount_krw INTEGER NOT NULL,
                status VARCHAR(16) NOT NULL
            )
            """);

        db.update("""
            INSERT INTO reference_videos(
                reference_id, expert_id, exercise_id, title, price_krw,
                processing_status, hidden, original_file_name, duration_seconds,
                filming_direction, access_mode, publication_status
            ) VALUES (?, ?, 'SQUAT', 'Package component', 4900,
                      'READY', false, 'lesson.mp4', 12, 'SIDE', 'INDIVIDUAL', 'PUBLISHED')
            """, reference, expert);
        db.update("INSERT INTO products(product_id,sale_active) VALUES(?,true)", singleProduct);
        db.update("INSERT INTO product_videos(product_id,reference_id) VALUES(?,?)",
            singleProduct, reference);

        request = new MockHttpServletRequest();
        var current = mock(CurrentMember.class);
        var expertAccess = mock(ExpertActivityAccess.class);
        when(current.require(request)).thenReturn(
            new MemberAuthService.MemberView(buyer, "buyer@example.test", "USER")
        );
        when(expertAccess.require(request)).thenReturn(
            new MemberAuthService.MemberView(expert, "expert@example.test", "EXPERT")
        );

        // H2 checks content policy; PostgreSQL exercises the actual qualification row locks.
        products = spy(new PurchaseRepository(db));
        doReturn(true).when(products).lockSellerQualification(any(UUID.class));
        when(expertAccess.hasActiveQualification(any(UUID.class))).thenReturn(true);
        commerce = new CommerceService(db, current, expertAccess, products);
        var catalog = new VideoCatalog(db, "unused-package-content-test-dir");
        purchases = new PurchaseService(products, catalog, expertAccess);
        expertProducts = new ExpertProductService(products, catalog, expertAccess);
    }

    @Test
    void accessReportsTheSameSquatProfileEligibilityUsedBySubmission() throws Exception {
        ReflectionTestUtils.setField(commerce, "uploadDir", uploadRoot.toString());
        Path directory = Files.createDirectories(uploadRoot.resolve("precision-squat-profiles"));
        Path profile = directory.resolve(reference + ".json");
        Files.writeString(profile, """
            {"exercise":"squat","selected_side":"left","completed_repetitions":2,
             "measurement_definitions":{"coordinate_system":"image_pixels_x_right_y_down","normalization_steps_per_phase":20},
             "repetitions":[{"rep":1},{"rep":2}]}
            """);

        assertTrue(commerce.access(reference, request).squatPrecisionProfileReady());

        Files.writeString(profile, "{");
        assertFalse(commerce.access(reference, request).squatPrecisionProfileReady());
    }

    @Test
    void packageComponentsAreNotStandaloneContentOrProducts() {
        var draft = commerce.create(
            new CommerceService.PackageRequest("Workout package", "Three lessons", 0,
                java.util.List.of(reference)),
            request
        );

        assertEquals("PACKAGE_ONLY", db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id=?",
            String.class, reference));
        assertEquals(0, db.queryForObject(
            "SELECT price_krw FROM reference_videos WHERE reference_id=?",
            Integer.class, reference));
        assertFalse(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?",
            Boolean.class, singleProduct));

        var published = commerce.publish(draft.packageId(), request);
        assertEquals("PUBLISHED", published.publicationStatus());
        assertEquals("PACKAGE_ONLY", db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id=?",
            String.class, reference));

        assertTrue(commerce.isPackageMember(reference));
        assertFalse(commerce.canViewReference(reference, request));
        assertFalse(commerce.access(reference, request).accessible());
        assertFalse(commerce.access(reference, request).free());
        assertDoesNotThrow(() -> commerce.requirePackageVideoAccess(
            draft.packageId(), reference, request));
        assertFalse(commerce.access(reference, request).individuallyPurchasable());
        assertTrue(commerce.catalogAccess(request).isEmpty());
        assertTrue(products.singleVideoProducts(reference, false).isEmpty());

        assertThrows(ApiException.class, () -> commerce.setIndividualSale(reference, 5000, request));
        assertThrows(ApiException.class, () -> commerce.publishVideo(reference, request));
        assertThrows(ApiException.class, () -> commerce.setVideoPublication(reference, true, request));
        assertThrows(ApiException.class, () -> expertProducts.changeSale(expert, reference, true));

        db.update("UPDATE products SET sale_active=true WHERE product_id=?", singleProduct);
        assertThrows(ApiException.class, () -> purchases.buy(buyer, singleProduct));
        assertThrows(ApiException.class, () -> purchases.buy(buyer, draft.packageId()));

        assertDoesNotThrow(() -> commerce.requirePackageVideoAccess(
            draft.packageId(), reference, request
        ));
    }

    @Test
    void paidPackageComponentsRequirePackageEntitlement() {
        var draft = commerce.create(
            new CommerceService.PackageRequest("Paid package", "Members only", 12000,
                java.util.List.of(reference)),
            request
        );
        commerce.publish(draft.packageId(), request);

        assertFalse(commerce.canViewReference(reference, request));
        assertFalse(commerce.access(reference, request).accessible());
        assertFalse(commerce.access(reference, request).free());
        assertThrows(ApiException.class,
            () -> commerce.requirePackageVideoAccess(draft.packageId(), reference, request));
        assertTrue(commerce.catalogAccess(request).isEmpty());
    }

    @Test
    void existingStandalonePurchaseStillPreventsVideoFromBeingMadePrivate() {
        UUID purchaseId = UUID.randomUUID();
        db.update("""
            INSERT INTO purchases(purchase_id,member_id,product_id,amount_krw,status)
            VALUES(?,?,?,?, 'COMPLETED')
            """, purchaseId, buyer, singleProduct, 4900);

        assertThrows(ApiException.class,
            () -> commerce.setVideoPublication(reference, false, request));
        assertEquals("PUBLISHED", db.queryForObject(
            "SELECT publication_status FROM reference_videos WHERE reference_id=?",
            String.class, reference));
    }

    @Test
    void removedPackageComponentRemainsAnInternalAssetUntilExplicitReupload() {
        var draft = commerce.create(
            new CommerceService.PackageRequest("Temporary package", "Component will be removed", 0,
                java.util.List.of(reference)),
            request
        );
        db.update("DELETE FROM video_package_items WHERE package_id=? AND reference_id=?",
            draft.packageId(), reference);

        assertFalse(commerce.isPackageMember(reference));
        assertEquals("PACKAGE_ONLY", db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id=?",
            String.class, reference));
        assertThrows(ApiException.class, () -> commerce.setIndividualSale(reference, 3000, request));
        assertThrows(ApiException.class, () -> expertProducts.changeSale(expert, reference, true));
        assertTrue(products.singleVideoProducts(reference, false).isEmpty());
    }

    @Test
    void movingPreviouslySoldVideoIntoPackagePreservesExistingPurchaseRights() {
        UUID priorPurchase = UUID.randomUUID();
        db.update("""
            INSERT INTO purchases(purchase_id,member_id,product_id,amount_krw,status)
            VALUES(?,?,?,?, 'COMPLETED')
            """, priorPurchase, buyer, singleProduct, 4900);

        var draft = commerce.create(
            new CommerceService.PackageRequest("Paid package", "Includes a legacy single", 12000,
                java.util.List.of(reference)),
            request
        );

        assertFalse(db.queryForObject(
            "SELECT sale_active FROM products WHERE product_id=?",
            Boolean.class, singleProduct));
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM purchases WHERE purchase_id=?",
            Integer.class, priorPurchase));
        assertTrue(purchases.entitled(buyer, reference));
        assertTrue(commerce.canViewReference(reference, request));
        assertTrue(commerce.access(reference, request).accessible());
        assertFalse(commerce.access(reference, request).individuallyPurchasable());
        assertThrows(ApiException.class, () -> purchases.lookupByReference(reference));
        assertEquals(draft.packageId(), db.queryForObject(
            "SELECT package_id FROM video_package_items WHERE reference_id=?",
            UUID.class, reference));
    }
}
