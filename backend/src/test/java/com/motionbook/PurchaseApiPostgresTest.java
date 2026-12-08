package com.motionbook;

import org.flywaydb.core.Flyway;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberRepository;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_PURCHASE_PG_TEST", matches = "true")
class PurchaseApiPostgresTest {
    @Configuration(proxyBeanMethods = false)
    @EnableTransactionManagement
    static class Transactions {}

    private final UUID member = UUID.randomUUID(), other = UUID.randomUUID();
    private final UUID reference = UUID.randomUUID(), product = UUID.randomUUID(), secondProduct = UUID.randomUUID();
    private final UUID bundleReference = UUID.randomUUID();
    private final UUID managedReference = UUID.randomUUID();
    private ExpertProductService expertProducts;
    private JdbcTemplate db;
    private MockMvc mvc;
    private PurchaseService service;
    private AnnotationConfigApplicationContext context;

    @BeforeEach
    void setUp() {
        String url = System.getenv("MOTIONBOOK_DB_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_v13_test"));
        assertFalse(url.contains(":55432/") || url.contains(":55434/"));
        String user = System.getenv("MOTIONBOOK_DB_USER");
        String password = System.getenv("MOTIONBOOK_DB_PASSWORD");
        assertNotNull(user);
        assertNotNull(password);
        var source = new DriverManagerDataSource(url, user, password);
        org.flywaydb.core.Flyway.configure().dataSource(source)
            .locations("classpath:db/migration").load().migrate();
        var jdbc = new JdbcTemplate(source);
        assertEquals("motionbook_v13_test", jdbc.queryForObject("SELECT current_database()", String.class));
        assertEquals(1, jdbc.queryForObject("""
            SELECT count(*) FROM flyway_schema_history WHERE version='14' AND success
            """, Integer.class));
        db = jdbc;
        for (UUID id : new UUID[] {member, other}) {
            db.update("INSERT INTO members (member_id,email,password_hash) VALUES (?,?,?)",
                id, id + "@example.invalid", "test-only");
        }
        db.update("""
            INSERT INTO reference_videos (reference_id,expert_id,title,price_krw,processing_status,
                original_file_name,duration_seconds) VALUES (?,?,'스쿼트 기준 영상',5000,'READY','test.mp4',10)
            """, reference, member);
        for (UUID id : new UUID[] {product, secondProduct}) {
            db.update("INSERT INTO products (product_id,sale_active) VALUES (?,true)", id);
            db.update("INSERT INTO product_videos VALUES (?,?)", id, reference);
        }
        db.update("UPDATE members SET role='EXPERT' WHERE member_id=?", member);
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, member);
        db.update("""
            INSERT INTO reference_videos (reference_id,expert_id,title,price_krw,processing_status,
                original_file_name,duration_seconds) VALUES (?,?,'판매 관리 영상',5000,'READY','managed.mp4',10)
            """, managedReference, member);
        db.update("UPDATE reference_videos SET access_mode='INDIVIDUAL' WHERE reference_id IN (?,?)",
            reference, managedReference);
        context = new AnnotationConfigApplicationContext();
        context.register(Transactions.class);
        context.registerBean(DataSourceTransactionManager.class, () -> new DataSourceTransactionManager(source));
        context.registerBean(PurchaseService.class, () -> new PurchaseService(new PurchaseRepository(db),
            new VideoCatalog(db, "unused-test-dir"),
            new com.motionbook.auth.ExpertActivityAccess(null, db)));
        context.registerBean(ExpertProductService.class, () -> new ExpertProductService(new PurchaseRepository(db),
            new VideoCatalog(db, "unused-test-dir"), new ExpertActivityAccess(null, db)));
        context.refresh();
        expertProducts = context.getBean(ExpertProductService.class);
        service = context.getBean(PurchaseService.class);
        var auth = new CurrentMember(new MemberAuthService(new MemberRepository(db)));
        mvc = MockMvcBuilders.standaloneSetup(new PurchaseController(auth, service, null, new PurchasePaymentPolicy(null,true)), new ProductController(service),
            new ExpertProductController(new ExpertActivityAccess(auth, db), expertProducts))
            .setControllerAdvice(new ApiErrorHandler()).build();
    }

    @AfterEach
    void cleanUp() {
        try {
            if (db == null) return;
            var productIds = db.queryForList("SELECT product_id FROM product_videos WHERE reference_id=?",
                UUID.class, managedReference);
            for (UUID productId : productIds) {
                db.update("DELETE FROM purchases WHERE product_id=? AND member_id IN (?,?)", productId, member, other);
                db.update("DELETE FROM product_videos WHERE product_id=? AND reference_id=?", productId, managedReference);
                db.update("DELETE FROM products WHERE product_id=?", productId);
            }
            db.update("DELETE FROM reference_videos WHERE reference_id=?", managedReference);
            db.update("DELETE FROM purchases WHERE member_id IN (?,?) AND product_id IN (?,?)",
                member, other, product, secondProduct);
            db.update("DELETE FROM product_videos WHERE product_id IN (?,?)", product, secondProduct);
            db.update("DELETE FROM products WHERE product_id IN (?,?)", product, secondProduct);
            db.update("DELETE FROM reference_videos WHERE reference_id IN (?,?)", reference, bundleReference);
            db.update("""
                UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                    qualification_application_id=NULL, qualification_application_status=NULL,
                    qualification_granted_at=NULL, qualification_updated_at=NULL
                WHERE member_id=?
                """, member);
            db.update("DELETE FROM members WHERE member_id IN (?,?)", member, other);
        } finally {
            if (context != null) context.close();
        }
    }

    @Test
    void authenticatesPurchasesAndReturnsOnlyOwnHistory() throws Exception {
        mvc.perform(post("/api/purchases").contentType("application/json").content(buyBody(product)))
            .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").isString());
        mvc.perform(post("/api/purchases").session(session(member)).contentType("application/json")
            .content(buyBody(product))).andExpect(status().isCreated())
            .andExpect(jsonPath("$.productId").value(product.toString()))
            .andExpect(jsonPath("$.productName").value("스쿼트 기준 영상"))
            .andExpect(jsonPath("$.amountKrw").value(5000))
            .andExpect(jsonPath("$.status").value("COMPLETED"));
        UUID first = service.history(member).get(0).purchaseId();
        db.update("UPDATE reference_videos SET price_krw = 9999 WHERE reference_id = ?", reference);
        mvc.perform(post("/api/purchases").session(session(member)).contentType("application/json")
            .content(buyBody(product))).andExpect(status().isOk())
            .andExpect(jsonPath("$.purchaseId").value(first.toString())).andExpect(jsonPath("$.amountKrw").value(5000));
        mvc.perform(get("/api/purchases/me").session(session(other)))
            .andExpect(status().isOk()).andExpect(content().json("[]"));
        mvc.perform(get("/api/purchases/me").session(session(member)))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].purchaseId").value(first.toString()));
    }

    @Test
    void concurrentPurchaseRequestsCreateOnlyOneRow() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        try {
            var ready = new CountDownLatch(2);
            var start = new CountDownLatch(1);
            java.util.concurrent.Callable<PurchaseService.PurchaseResult> request = () -> {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return service.buy(member, product);
            };
            var a = executor.submit(request);
            var b = executor.submit(request);
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            var first = a.get(10, TimeUnit.SECONDS);
            var second = b.get(10, TimeUnit.SECONDS);
            assertNotEquals(first.created(), second.created());
            assertEquals(first.purchase().purchaseId(), second.purchase().purchaseId());
            assertEquals(1, service.history(member).size());
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void refundsOnlyOwnedPurchasePreservesFirstRefundAndAllowsRepurchase() throws Exception {
        var first = service.buy(member, product).purchase();
        var path = "/api/purchases/" + first.purchaseId() + "/refund";
        mvc.perform(post(path).session(session(other)).contentType("application/json")
            .content("{\"refundReason\":\"ACCIDENTAL_PURCHASE\"}")).andExpect(status().isNotFound());
        assertEquals("COMPLETED", service.history(member).get(0).status());
        mvc.perform(post(path).session(session(member)).contentType("application/json")
            .content("{\"refundReason\":\"OTHER\",\"refundDetail\":\"  이유  \"}")).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUNDED")).andExpect(jsonPath("$.refundDetail").value("이유"));
        var refunded = service.history(member).get(0);
        assertNotNull(refunded.refundedAt());
        assertEquals(refunded, service.refund(member, first.purchaseId(), "ACCIDENTAL_PURCHASE", null));
        assertEntitlement(false);
        var second = service.buy(member, product).purchase();
        assertNotEquals(first.purchaseId(), second.purchaseId());
        assertEquals(java.util.List.of(second, refunded), service.history(member));
        assertEntitlement(true);
    }

    @Test
    void validatesRefundInputAndPreservesOtherActiveEntitlements() throws Exception {
        var first = service.buy(member, product).purchase();
        var path = "/api/purchases/" + first.purchaseId() + "/refund";
        for (String body : new String[] {
            "{}", "{\"refundReason\":\"UNKNOWN\"}", "{\"refundReason\":\"OTHER\"}",
            "{\"refundReason\":\"OTHER\",\"refundDetail\":\"  \"}",
            "{\"refundReason\":\"OTHER\",\"refundDetail\":\"" + "a".repeat(501) + "\"}"
        }) {
            mvc.perform(post(path).session(session(member)).contentType("application/json").content(body))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
        }
        var second = service.buy(member, secondProduct).purchase();
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", product, secondProduct);
        service.refund(member, first.purchaseId(), "ACCIDENTAL_PURCHASE", null);
        assertEntitlement(true);
        service.refund(member, second.purchaseId(), "ACCIDENTAL_PURCHASE", null);
        assertEntitlement(false);
    }

    @Test
    void rejectsIneligibleProductsAndReturnsPurchaseBasedEntitlementOnly() throws Exception {
        var purchase = post("/api/purchases").session(session(member)).contentType("application/json");
        mvc.perform(purchase.content(buyBody(UUID.randomUUID()))).andExpect(status().isNotFound());
        db.update("UPDATE products SET sale_active=false WHERE product_id=?", product);
        mvc.perform(purchase.content(buyBody(product))).andExpect(status().isConflict());
        db.update("UPDATE reference_videos SET price_krw=0 WHERE reference_id=?", reference);
        mvc.perform(purchase.content(buyBody(secondProduct))).andExpect(status().isConflict());
        assertEntitlement(false);
        db.update("DELETE FROM product_videos WHERE product_id=?", secondProduct);
        mvc.perform(purchase.content(buyBody(secondProduct))).andExpect(status().isConflict());
        mvc.perform(purchase.content("{\"productId\":\"invalid\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
    }

    @Test
    void publicLookupProvidesTheProductIdUsedForPurchase() throws Exception {
        db.update("UPDATE products SET sale_active=false WHERE product_id=?", secondProduct);
        var response = mvc.perform(get("/api/products/by-reference/{referenceId}", reference))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productId").value(product.toString()))
            .andExpect(jsonPath("$.referenceId").value(reference.toString()))
            .andExpect(jsonPath("$.productName").value("스쿼트 기준 영상"))
            .andExpect(jsonPath("$.priceKrw").value(5000))
            .andExpect(jsonPath("$.saleActive").value(true))
            .andReturn().getResponse();
        var productId = tools.jackson.databind.json.JsonMapper.builder().build()
            .readTree(response.getContentAsByteArray()).get("productId").asString();
        mvc.perform(post("/api/purchases").session(session(member)).contentType("application/json")
            .content(buyBody(UUID.fromString(productId))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.productId").value(productId))
            .andExpect(jsonPath("$.amountKrw").value(5000));
    }

    @Test
    void lookupRejectsStoppedAndUnregisteredProducts() throws Exception {
        db.update("UPDATE products SET sale_active=false WHERE product_id IN (?,?)", product, secondProduct);
        assertLookupNotFound();
        db.update("DELETE FROM product_videos WHERE product_id IN (?,?)", product, secondProduct);
        assertLookupNotFound();
        mvc.perform(get("/api/products/by-reference/{referenceId}", UUID.randomUUID()))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/products/by-reference/not-a-uuid"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isString());
    }

    @Test
    void lookupFollowsPublicReadyAndPaidVideoPolicy() throws Exception {
        db.update("UPDATE products SET sale_active=false WHERE product_id=?", secondProduct);
        db.update("UPDATE reference_videos SET hidden=true WHERE reference_id=?", reference);
        assertLookupNotFound();
        db.update("UPDATE reference_videos SET hidden=false, processing_status='PROCESSING' WHERE reference_id=?",
            reference);
        assertLookupNotFound();
        db.update("UPDATE reference_videos SET processing_status='READY', price_krw=0 WHERE reference_id=?", reference);
        assertLookupNotFound();
    }

    @Test
    void lookupRejectsDuplicateActiveSinglesAndExcludesBundles() throws Exception {
        mvc.perform(get("/api/products/by-reference/{referenceId}", reference))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.message").isString());
        db.update("""
            INSERT INTO reference_videos (reference_id,expert_id,title,price_krw,processing_status,
                original_file_name,duration_seconds) VALUES (?,?,'묶음 영상',5000,'READY','bundle.mp4',10)
            """, bundleReference, member);
        db.update("INSERT INTO product_videos VALUES (?,?)", secondProduct, bundleReference);
        mvc.perform(get("/api/products/by-reference/{referenceId}", reference))
            .andExpect(status().isOk()).andExpect(jsonPath("$.productId").value(product.toString()));
        db.update("UPDATE products SET sale_active=false WHERE product_id=?", product);
        assertLookupNotFound();
    }

    private void assertLookupNotFound() throws Exception {
        mvc.perform(get("/api/products/by-reference/{referenceId}", reference))
            .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").isString());
    }

    @Test
    void expertProductRequiresSessionRoleAndOwnership() throws Exception {
        mvc.perform(get(expertProductPath())).andExpect(status().isUnauthorized());
        mvc.perform(put(expertProductPath()).header("X-MotionBook-Auth", "1")
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(saleRequest(other, true)).andExpect(status().isForbidden());
        db.update("UPDATE members SET role='EXPERT' WHERE member_id=?", other);
        mvc.perform(get(expertProductPath()).session(session(other))).andExpect(status().isForbidden());
        mvc.perform(saleRequest(other, true)).andExpect(status().isForbidden());
        mvc.perform(put(expertProductPath()).session(session(member))
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isForbidden());
        mvc.perform(saleRequest(member, true)).andExpect(status().isCreated());
        mvc.perform(saleRequest(other, false)).andExpect(status().isForbidden());
        mvc.perform(saleRequest(member, false)).andExpect(status().isOk());
        mvc.perform(saleRequest(other, true)).andExpect(status().isForbidden());
    }

    @Test
    void expertProductRejectsUnavailableVideoAndPreservesPurchaseAcrossSaleChanges() throws Exception {
        mvc.perform(get(expertProductPath()).session(session(member)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UNREGISTERED"));
        mvc.perform(saleRequest(member, false)).andExpect(status().isNotFound());
        db.update("UPDATE reference_videos SET price_krw=0 WHERE reference_id=?", managedReference);
        mvc.perform(saleRequest(member, true)).andExpect(status().isConflict());
        db.update("UPDATE reference_videos SET price_krw=5000, hidden=true WHERE reference_id=?", managedReference);
        mvc.perform(saleRequest(member, true)).andExpect(status().isConflict());
        db.update("UPDATE reference_videos SET hidden=false, processing_status='PROCESSING' WHERE reference_id=?",
            managedReference);
        mvc.perform(saleRequest(member, true)).andExpect(status().isConflict());
        db.update("UPDATE reference_videos SET processing_status='READY' WHERE reference_id=?", managedReference);
        mvc.perform(saleRequest(member, true)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("ACTIVE"));
        UUID saleId = expertProducts.status(member, managedReference).productId();
        mvc.perform(saleRequest(member, true)).andExpect(status().isOk())
            .andExpect(jsonPath("$.productId").value(saleId.toString()));
        var purchase = service.buy(other, saleId).purchase();
        db.update("UPDATE reference_videos SET hidden=true, processing_status='PROCESSING' WHERE reference_id=?",
            managedReference);
        mvc.perform(saleRequest(member, false)).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("STOPPED"));
        mvc.perform(get(expertProductPath()).session(session(member))).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("STOPPED"))
            .andExpect(jsonPath("$.productId").value(saleId.toString()));
        assertTrue(service.entitled(other, managedReference));
        mvc.perform(saleRequest(member, true)).andExpect(status().isConflict());
        db.update("UPDATE reference_videos SET hidden=false, processing_status='READY' WHERE reference_id=?",
            managedReference);
        mvc.perform(saleRequest(member, true)).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ACTIVE"))
            .andExpect(jsonPath("$.productId").value(saleId.toString()));
        assertEquals(java.util.List.of(purchase), service.history(other));
    }

    @Test
    void concurrentExpertRegistrationsKeepOneProduct() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        try {
            var ready = new CountDownLatch(2);
            var start = new CountDownLatch(1);
            java.util.concurrent.Callable<ExpertProductService.SaleChange> request = () -> {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return expertProducts.changeSale(member, managedReference, true);
            };
            var first = executor.submit(request);
            var second = executor.submit(request);
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            var a = first.get(10, TimeUnit.SECONDS);
            var b = second.get(10, TimeUnit.SECONDS);
            assertNotEquals(a.created(), b.created());
            assertEquals(a.state().productId(), b.state().productId());
            assertEquals(1, db.queryForObject("SELECT count(*) FROM product_videos WHERE reference_id=?",
                Integer.class, managedReference));
        } finally {
            executor.shutdownNow();
        }
    }

    private String expertProductPath() {
        return "/api/experts/me/products/by-reference/" + managedReference;
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder saleRequest(
        UUID memberId, boolean active
    ) {
        return put(expertProductPath()).session(session(memberId))
            .header("X-MotionBook-Auth", "1").contentType("application/json")
            .content("{\"saleActive\":" + active + "}");
    }

    private void assertEntitlement(boolean expected) throws Exception {
        mvc.perform(get("/api/references/{referenceId}/entitlement", reference).session(session(member)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.referenceId").value(reference.toString()))
            .andExpect(jsonPath("$.entitled").value(expected));
    }

    private static MockHttpSession session(UUID id) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }

    private static String buyBody(UUID id) {
        return "{\"productId\":\"" + id + "\"}";
    }
}
