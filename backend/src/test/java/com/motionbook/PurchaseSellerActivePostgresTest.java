package com.motionbook;

import org.flywaydb.core.Flyway;

import static org.junit.jupiter.api.Assertions.*;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.ExpertQualificationService;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberRepository;
import java.sql.Connection;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_SELLER_PG_TEST", matches = "true")
@Timeout(35)
class PurchaseSellerActivePostgresTest {
    @Configuration @EnableTransactionManagement
    static class Transactions {}

    private DriverManagerDataSource source;
    private JdbcTemplate db;
    private AnnotationConfigApplicationContext context;
    private PurchaseService purchases;
    private CommerceService commerce;
    private TransactionTemplate tx;
    private ExecutorService pool;
    private RevocationApiFixture revocation;
    private UUID seller, buyer, other, reference, packageReference, single, bundle;

    @BeforeEach
    void prepare() {
        String url = System.getenv("MOTIONBOOK_SELLER_PG_TEST_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_seller_active_test")
            || url.equals("jdbc:postgresql://127.0.0.1:55664/pr13_e2e"));
        assertFalse(url.contains(":55433/"));
        source = new DriverManagerDataSource(url, System.getenv("MOTIONBOOK_DB_USER"),
            System.getenv("MOTIONBOOK_DB_PASSWORD"));
        org.flywaydb.core.Flyway.configure().dataSource(source)
            .locations("classpath:db/migration").load().migrate();
        db = new JdbcTemplate(source);
        assertEquals(url.substring(url.lastIndexOf('/')+1), db.queryForObject("SELECT current_database()", String.class));
        assertEquals("read committed", db.queryForObject("SHOW default_transaction_isolation", String.class));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version = '14' AND success", Integer.class));
        seller = UUID.randomUUID(); buyer = UUID.randomUUID(); other = UUID.randomUUID();
        reference = UUID.randomUUID(); packageReference = UUID.randomUUID(); single = UUID.randomUUID(); bundle = UUID.randomUUID();
        for (UUID id : List.of(seller, buyer, other)) {
            db.update("INSERT INTO members(member_id,email,password_hash,role) VALUES (?,?,?,'USER')",
                id, id + "@seller-test.invalid", "fixture-only");
        }
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, seller);
        db.update("""
            INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,
                processing_status,original_file_name,duration_seconds,publication_status,access_mode)
            VALUES (?,?,'SQUAT','Seller active fixture',5000,'READY','fixture.mp4',10,'PUBLISHED','INDIVIDUAL')
            """, reference, seller);
        db.update("""
            INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,
                processing_status,original_file_name,duration_seconds,publication_status,access_mode)
            VALUES (?,?,'SQUAT','Package-only fixture',0,'READY','fixture.mp4',10,'PUBLISHED','PACKAGE_ONLY')
            """, packageReference, seller);
        for (UUID id : List.of(single, bundle)) {
            db.update("INSERT INTO products(product_id,sale_active) VALUES (?,true)", id);
            db.update("INSERT INTO product_videos(product_id,reference_id) VALUES (?,?)", id, id.equals(single) ? reference : packageReference);
        }
        db.update("""
            UPDATE products SET expert_id=?,title='Seller active package',price_krw=15000,description='',publication_status='PUBLISHED',package_created_at=now(),package_updated_at=now() WHERE product_id=?
            """, seller, bundle);
        db.update("UPDATE product_videos SET sort_order=0 WHERE product_id=? AND reference_id=?", bundle, packageReference);
        var current = new CurrentMember(new MemberAuthService(new MemberRepository(db)));
        var expert = new ExpertActivityAccess(current, db);
        commerce = new CommerceService(db, current, expert, new PurchaseRepository(db));
        context = new AnnotationConfigApplicationContext();
        context.register(Transactions.class);
        var manager = new DataSourceTransactionManager(source);
        manager.setDefaultTimeout(20);
        context.registerBean(DataSourceTransactionManager.class, () -> manager);
        context.registerBean(PurchaseService.class, () -> new PurchaseService(
            new PurchaseRepository(db), new VideoCatalog(db, "unused-seller-test-dir"), expert));
        context.registerBean(ExpertQualificationService.class, () -> new ExpertQualificationService(db));
        context.refresh();
        revocation = new RevocationApiFixture(db, current, context.getBean(ExpertQualificationService.class));
        purchases = context.getBean(PurchaseService.class);
        tx = new TransactionTemplate(manager);
        pool = Executors.newFixedThreadPool(8);
    }

    private PurchaseService.PurchaseResult buy(boolean pack) {
        return pack ? purchases.buyPackage(buyer, bundle) : purchases.buy(buyer, single);
    }

    private void revoke() {
        revocation.revoke(seller);
    }

    private int count(UUID product) {
        return db.queryForObject("SELECT count(*) FROM purchases WHERE product_id=?", Integer.class, product);
    }

    private MockHttpServletRequest request(UUID member) {
        var r = new MockHttpServletRequest();
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, member);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        r.setSession(session);
        return r;
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"FREE,5000", "INDIVIDUAL,0", "BOTH,0"})
    void inconsistentStandaloneOfferCannotBePurchased(String mode, int price) {
        db.update("UPDATE reference_videos SET access_mode=?,price_krw=? WHERE reference_id=?",mode,price,reference);
        denied(false);
        assertFalse(commerce.access(reference,request(buyer)).individuallyPurchasable());
        assertEquals(HttpStatus.NOT_FOUND,assertThrows(ApiException.class,
            ()->purchases.lookupByReference(reference)).status);
    }

    @Test
    void existingPurchaseSurvivesInconsistentModeAndStillRefunds() {
        var original=buy(false).purchase();
        db.update("UPDATE reference_videos SET access_mode='FREE' WHERE reference_id=?",reference);
        var retry=buy(false);
        assertFalse(retry.created());
        assertEquals(original.purchaseId(),retry.purchase().purchaseId());
        assertEquals(1,count(single));
        assertTrue(purchases.entitled(buyer,reference));
        assertEquals(1,purchases.history(buyer).size());
        assertEquals("REFUNDED",purchases.refund(buyer,original.purchaseId(),"ACCIDENTAL_PURCHASE",null).status());
        assertFalse(purchases.entitled(buyer,reference));
        assertEquals(HttpStatus.CONFLICT,assertThrows(ApiException.class,()->buy(false)).status);
        assertEquals(1,count(single));
    }

    private void denied(boolean pack) {
        ApiException failure = assertThrows(ApiException.class, () -> buy(pack));
        assertEquals(HttpStatus.CONFLICT, failure.status);
        assertEquals(0, count(pack ? bundle : single));
    }

    @ParameterizedTest @ValueSource(strings = {"USER", "EXPERT", "ADMIN"})
    void activeSellerCanSellBothKindsRegardlessOfRole(String role) {
        db.update("UPDATE members SET role=? WHERE member_id=?", role, seller);
        var one = buy(false);
        var pack = buy(true);
        assertTrue(one.created()); assertTrue(pack.created());
        assertEquals(5000, one.purchase().amountKrw());
        assertEquals(15000, pack.purchase().amountKrw());
        assertEquals(1, count(single)); assertEquals(1, count(bundle));
    }

    @ParameterizedTest @ValueSource(strings = {"REVOKED", "NONE"})
    void inactiveSellerDeniedForBothKindsAndNoRoleBypass(String status) {
        if (status.equals("NONE")) db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL WHERE member_id=?
            """, seller);
        else revoke();
        for (String role : List.of("USER", "EXPERT", "ADMIN")) {
            db.update("UPDATE members SET role=? WHERE member_id IN (?,?)", role, seller, buyer);
            denied(false); denied(true);
        }
    }

    @Test
    void stoppedProductsRemainUnavailable() {
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", single, bundle);
        denied(false); denied(true);
    }

    @Test
    void existingCompletedRetriesSurviveRevocationAndSaleStop() {
        var one = buy(false); var pack = buy(true);
        revoke();
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", single, bundle);
        var againOne = buy(false); var againPack = buy(true);
        assertFalse(againOne.created()); assertFalse(againPack.created());
        assertEquals(one.purchase().purchaseId(), againOne.purchase().purchaseId());
        assertEquals(pack.purchase().purchaseId(), againPack.purchase().purchaseId());
        assertEquals(1, count(single)); assertEquals(1, count(bundle));
    }

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void revocationKeepsRightsAndRefundButBlocksRepurchase(boolean pack) {
        var purchase = buy(pack).purchase();
        revoke();
        assertTrue(purchases.entitled(buyer, pack ? packageReference : reference));
        assertTrue(commerce.access(pack ? packageReference : reference, request(buyer)).accessible());
        assertEquals(1, purchases.history(buyer).size());
        assertEquals(1, commerce.mySales(request(seller)).size());
        assertEquals("REFUNDED", purchases.refund(buyer, purchase.purchaseId(), "ACCIDENTAL_PURCHASE", null).status());
        assertFalse(purchases.entitled(buyer, pack ? packageReference : reference));
        assertFalse(commerce.access(pack ? packageReference : reference, request(buyer)).accessible());
        ApiException failure = assertThrows(ApiException.class, () -> buy(pack));
        assertEquals(HttpStatus.CONFLICT, failure.status);
        assertEquals(1, count(pack ? bundle : single));
        assertEquals("REFUNDED", purchases.history(buyer).get(0).status());
    }

    @Test
    void otherCompletedGrantSurvivesOneRefundAfterRevocation() {
        var one = buy(false).purchase();
        // Legacy standalone grants survive moving this video into a package under V18.
        commerce.update(bundle, new CommerceService.PackageRequest("Moved content", "", 15000, List.of(reference)), request(seller));
        commerce.publish(bundle, request(seller));
        var pack = buy(true).purchase();
        revoke();
        purchases.refund(buyer, one.purchaseId(), "ACCIDENTAL_PURCHASE", null);
        assertTrue(purchases.entitled(buyer, reference));
        assertTrue(commerce.access(reference, request(buyer)).accessible());
        purchases.refund(buyer, pack.purchaseId(), "ACCIDENTAL_PURCHASE", null);
        assertFalse(purchases.entitled(buyer, reference));
        assertEquals(2, purchases.history(buyer).size());
    }

    @Test
    void packageChecksPackageSellerNotIncludedVideoOwner() {
        // Existing CommerceService permits ACTIVE ADMIN packages containing others' videos.
        db.update("UPDATE members SET role='ADMIN' WHERE member_id=?", other);
        db.update("UPDATE products SET expert_id=? WHERE product_id=? AND expert_id IS NOT NULL", other, bundle);
        denied(true); // Video owner ACTIVE does not substitute for package seller qualification.
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, other);
        revoke();
        assertTrue(buy(true).created());
    }

    private void waitUntilBlockedBy(int blocker) throws Exception {
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(6);
        while (System.nanoTime() < end) {
            if (Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                    WHERE datname=current_database() AND ?=ANY(pg_blocking_pids(pid)))
                """, Boolean.class, blocker))) return;
            Thread.sleep(20);
        }
        fail("Expected a real PostgreSQL lock wait, not a timing-based guess");
    }

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void revocationCommitWinsAndWaitingPurchaseIsRejected(boolean pack) throws Exception {
        var prepared = new CompletableFuture<Integer>();
        var commit = new CountDownLatch(1);
        Future<?> revoking = pool.submit(() -> tx.executeWithoutResult(transaction -> {
            revoke();
            prepared.complete(db.queryForObject("SELECT pg_backend_pid()", Integer.class));
            await(commit);
        }));
        try {
            int blocker = prepared.get(8, TimeUnit.SECONDS);
            Future<?> buying = pool.submit(() -> buy(pack));
            waitUntilBlockedBy(blocker);
            assertFalse(buying.isDone());
            commit.countDown();
            revoking.get(10, TimeUnit.SECONDS);
            var error = assertThrows(ExecutionException.class, () -> buying.get(10, TimeUnit.SECONDS));
            assertEquals(HttpStatus.CONFLICT, assertInstanceOf(ApiException.class, error.getCause()).status);
            assertEquals(0, count(pack ? bundle : single));
            assertFalse(purchases.entitled(buyer, pack ? packageReference : reference));
        } finally { commit.countDown(); }
    }

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void purchaseCommitWinsAndRevocationWaitsWithoutRemovingRights(boolean pack) throws Exception {
        CountDownLatch prepared = new CountDownLatch(1), commit = new CountDownLatch(1);
        int[] blocker = {0};
        Future<PurchaseService.PurchaseResult> buying = pool.submit(() -> tx.execute(s -> {
            blocker[0] = db.queryForObject("SELECT pg_backend_pid()", Integer.class);
            var result = buy(pack);
            prepared.countDown();
            await(commit);
            return result;
        }));
        try {
            assertTrue(prepared.await(8, TimeUnit.SECONDS));
            Future<?> revoking = pool.submit(this::revoke);
            waitUntilBlockedBy(blocker[0]);
            assertFalse(revoking.isDone());
            commit.countDown();
            var result = buying.get(10, TimeUnit.SECONDS);
            revoking.get(10, TimeUnit.SECONDS);
            assertTrue(result.created());
            assertEquals(1, count(pack ? bundle : single));
            assertTrue(purchases.entitled(buyer, pack ? packageReference : reference));
            assertEquals("REVOKED", db.queryForObject("SELECT qualification_status FROM members WHERE member_id=?", String.class, seller));
        } finally { commit.countDown(); }
    }

    private void await(CountDownLatch latch) {
        try { assertTrue(latch.await(10, TimeUnit.SECONDS)); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new AssertionError(e); }
    }

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void simultaneousPurchaseAndRevocationHaveOnlyAllowedOutcomes(boolean pack) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        Future<Boolean> buying = pool.submit(() -> {
            await(start);
            try { return buy(pack).created(); }
            catch (ApiException e) { assertEquals(HttpStatus.CONFLICT, e.status); return false; }
        });
        Future<?> revoking = pool.submit(() -> { await(start); revoke(); });
        start.countDown();
        boolean purchased = buying.get(12, TimeUnit.SECONDS);
        revoking.get(12, TimeUnit.SECONDS);
        assertEquals(purchased ? 1 : 0, count(pack ? bundle : single));
        assertEquals(purchased, purchases.entitled(buyer, pack ? packageReference : reference));
    }

    @ParameterizedTest @ValueSource(booleans = {false, true})
    void concurrentDuplicatePurchasesStillCreateOneTransaction(boolean pack) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        List<Future<PurchaseService.PurchaseResult>> pending = new ArrayList<>();
        for (int i = 0; i < 8; i++) pending.add(pool.submit(() -> { await(start); return buy(pack); }));
        start.countDown();
        Set<UUID> ids = new HashSet<>(); int created = 0;
        for (var future : pending) {
            var result = future.get(15, TimeUnit.SECONDS);
            ids.add(result.purchase().purchaseId()); if (result.created()) created++;
        }
        assertEquals(1, ids.size()); assertEquals(1, created);
        assertEquals(1, count(pack ? bundle : single));
    }

    @Test
    void sharedQualificationLockAllowsDifferentProductsToProceedTogether() throws Exception {
        CountDownLatch both = new CountDownLatch(2), commit = new CountDownLatch(1);
        List<Future<?>> pending = new ArrayList<>();
        for (boolean pack : List.of(false, true)) pending.add(pool.submit(() -> tx.execute(s -> {
            buy(pack); both.countDown(); await(commit); return null;
        })));
        try { assertTrue(both.await(8, TimeUnit.SECONDS)); }
        finally { commit.countDown(); }
        for (var future : pending) future.get(10, TimeUnit.SECONDS);
        assertEquals(1, count(single)); assertEquals(1, count(bundle));
    }

    @ParameterizedTest @ValueSource(strings = {"ACTIVE", "REVOKED", "NONE"})
    void purchaseAvailabilityMatchesQualificationWithoutRoleBypass(String status) throws Exception {
        if (status.equals("NONE")) db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL WHERE member_id=?
            """, seller);
        else db.update("UPDATE members SET qualification_status=?, qualification_updated_at=GREATEST(clock_timestamp(),qualification_updated_at) WHERE member_id=?", status, seller);
        for (String role : List.of("USER", "EXPERT", "ADMIN")) {
            db.update("UPDATE members SET role=? WHERE member_id=?", role, seller);
            boolean expected = status.equals("ACTIVE");
            assertEquals(expected, commerce.access(reference, request(buyer)).individuallyPurchasable());
            var pack = commerce.publicPackage(bundle, request(buyer));
            assertEquals(expected, pack.purchasable());
            assertTrue(new tools.jackson.databind.json.JsonMapper().writeValueAsString(pack)
                .contains("\"purchasable\":" + expected));
            if (expected) assertTrue(purchases.lookupByReference(reference).saleActive());
            else assertEquals(HttpStatus.NOT_FOUND,
                assertThrows(ApiException.class, () -> purchases.lookupByReference(reference)).status);
        }
        assertEquals(0, count(single)); assertEquals(0, count(bundle));
    }

    @Test
    void purchaseAvailabilityHonorsSaleStopAndReferenceReadiness() {
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", single, bundle);
        assertFalse(commerce.access(reference, request(buyer)).individuallyPurchasable());
        assertFalse(commerce.publicPackage(bundle, request(buyer)).purchasable());
        assertEquals(HttpStatus.NOT_FOUND,
            assertThrows(ApiException.class, () -> purchases.lookupByReference(reference)).status);
        db.update("UPDATE products SET sale_active=true WHERE product_id IN (?,?)", single, bundle);
        db.update("UPDATE reference_videos SET hidden=true WHERE reference_id IN (?,?)", reference, packageReference);
        assertFalse(commerce.publicPackage(bundle, request(buyer)).purchasable());
        assertThrows(ApiException.class, () -> purchases.lookupByReference(reference));
        db.update("UPDATE reference_videos SET hidden=false,processing_status='PROCESSING' WHERE reference_id IN (?,?)", reference, packageReference);
        assertFalse(commerce.publicPackage(bundle, request(buyer)).purchasable());
        db.update("UPDATE reference_videos SET processing_status='READY',publication_status='DRAFT' WHERE reference_id IN (?,?)", reference, packageReference);
        assertFalse(commerce.publicPackage(bundle, request(buyer)).purchasable());
    }

    @Test
    void purchaseAvailabilityUsesOnlyPackageSellerQualification() {
        db.update("UPDATE reference_videos SET expert_id=? WHERE reference_id IN (?,?)", other, reference, packageReference);
        assertTrue(commerce.publicPackage(bundle, request(buyer)).purchasable());
        assertFalse(commerce.access(reference, request(buyer)).individuallyPurchasable());
        assertTrue(buy(true).created());
    }

    @Test
    void purchaseAvailabilityDoesNotRemoveExistingPlaybackAnalysisOrRefundRights() {
        var bought = buy(true).purchase();
        revoke();
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", single, bundle);
        assertFalse(commerce.publicPackage(bundle, request(buyer)).purchasable());
        assertFalse(commerce.access(packageReference, request(buyer)).individuallyPurchasable());
        assertTrue(commerce.access(packageReference, request(buyer)).accessible());
        assertDoesNotThrow(() -> commerce.requireVideoAccess(packageReference, request(buyer)));
        assertDoesNotThrow(() -> commerce.requirePackageVideoAccess(bundle, packageReference, request(buyer)));
        assertEquals(1, purchases.history(buyer).size());
        assertEquals(1, commerce.mySales(request(seller)).size());
        assertEquals("REFUNDED", purchases.refund(buyer, bought.purchaseId(), "ACCIDENTAL_PURCHASE", null).status());
        assertFalse(purchases.entitled(buyer, packageReference));
    }

    @AfterEach
    void clean() throws Exception {
        if (pool != null) { pool.shutdownNow(); assertTrue(pool.awaitTermination(15, TimeUnit.SECONDS)); }
        if (context != null) context.close();
        if (db == null || seller == null) return;
        db.update("DELETE FROM purchases WHERE product_id IN (?,?)", single, bundle);
        db.update("DELETE FROM product_videos WHERE product_id IN (?,?)", single, bundle);

        db.update("DELETE FROM products WHERE product_id=? AND expert_id IS NOT NULL", bundle);
        db.update("DELETE FROM products WHERE product_id IN (?,?)", single, bundle);
        db.update("DELETE FROM reference_videos WHERE reference_id IN (?,?)", reference, packageReference);
        if (revocation != null) revocation.cleanup();
        db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL
            WHERE member_id IN (?,?)
            """, seller, other);
        db.update("DELETE FROM members WHERE member_id IN (?,?,?)", seller, buyer, other);
    }
}
