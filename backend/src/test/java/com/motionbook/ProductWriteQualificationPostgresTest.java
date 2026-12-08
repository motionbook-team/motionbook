package com.motionbook;

import org.flywaydb.core.Flyway;

import com.motionbook.auth.*;
import java.sql.Connection;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.context.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.mock.web.*;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;

/** Real PostgreSQL writes and the administrator revocation API. */
@EnabledIfEnvironmentVariable(named="MOTIONBOOK_PRODUCT_WRITE_PG_TEST", matches="true")
@Timeout(30)
class ProductWriteQualificationPostgresTest {
    enum Operation { SINGLE_REGISTER, SINGLE_RESUME, SINGLE_STOP, PACKAGE_CREATE,
        PACKAGE_UPDATE, PACKAGE_PRICE, PACKAGE_PUBLISH, PACKAGE_ARCHIVE, PACKAGE_DELETE }
    @Configuration @EnableTransactionManagement static class Transactions {}
    static class PausingAccess extends ExpertActivityAccess {
        final AtomicInteger calls = new AtomicInteger();
        volatile int pauseAt;
        CountDownLatch checked = new CountDownLatch(1), proceed = new CountDownLatch(1);
        PausingAccess(CurrentMember current, JdbcTemplate db) { super(current, db); }
        @Override public boolean hasActiveQualification(UUID member) {
            boolean active=super.hasActiveQualification(member);
            if (pauseAt>0 && calls.incrementAndGet()==pauseAt) {
                checked.countDown(); await(proceed);
            }
            return active;
        }
    }
    DriverManagerDataSource source; JdbcTemplate db; AnnotationConfigApplicationContext context;
    CommerceService commerce; ExpertProductService singles; PurchaseService purchases;
    PausingAccess gate; TransactionTemplate tx; ExecutorService pool;
    RevocationApiFixture revocation;
    UUID actor, other, buyer, reference, second, third, single, bundle;

    @BeforeEach void setup() {
        String url=System.getenv("MOTIONBOOK_PRODUCT_WRITE_TEST_URL");
        assertNotNull(url);assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_seller_active_test")
            || url.equals("jdbc:postgresql://127.0.0.1:55663/pr13_e2e"));
        source=new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_DB_USER"),System.getenv("MOTIONBOOK_DB_PASSWORD"));
        org.flywaydb.core.Flyway.configure().dataSource(source)
            .locations("classpath:db/migration").load().migrate();
        db=new JdbcTemplate(source);assertEquals(url.substring(url.lastIndexOf('/')+1),db.queryForObject("SELECT current_database()",String.class));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version = '19' AND success",Integer.class));
        actor=UUID.randomUUID();other=UUID.randomUUID();buyer=UUID.randomUUID();reference=UUID.randomUUID();second=UUID.randomUUID();third=UUID.randomUUID();single=UUID.randomUUID();bundle=UUID.randomUUID();
        for(UUID id:List.of(actor,other,buyer))db.update("INSERT INTO members(member_id,email,password_hash,role) VALUES (?,?,?,'USER')",id,id+"@product-write.invalid","fixture-only");
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, actor);
        for(UUID id:List.of(reference,second,third))db.update("""
            INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,original_file_name,duration_seconds,publication_status,access_mode)
            VALUES (?,?,'SQUAT','Product write fixture',1000,'READY','fixture.mp4',5,'PUBLISHED','INDIVIDUAL')
            """,id,actor);
        for(UUID id:List.of(single,bundle))db.update("INSERT INTO products(product_id,sale_active) VALUES (?,true)",id);
        db.update("INSERT INTO product_videos(product_id,reference_id) VALUES (?,?)",single,reference);
        db.update("UPDATE products SET expert_id=?,title='Package fixture',price_krw=3000,description='',publication_status='PUBLISHED',package_created_at=now(),package_updated_at=now() WHERE product_id=?",actor, bundle);
        for(int n=0;n<2;n++) {UUID id=List.of(second,third).get(n);db.update("INSERT INTO product_videos(product_id,reference_id,sort_order) VALUES (?,?,?)",bundle,id,n);}
        db.update("UPDATE reference_videos SET price_krw=0,access_mode='PACKAGE_ONLY' WHERE reference_id IN (?,?)",second,third);
        var current=new CurrentMember(new MemberAuthService(new MemberRepository(db)));gate=new PausingAccess(current,db);
        var repository=new PurchaseRepository(db);var videos=new VideoCatalog(db,"unused-product-write-test");
        context=new AnnotationConfigApplicationContext();context.register(Transactions.class);
        var manager=new DataSourceTransactionManager(source);manager.setDefaultTimeout(15);
        context.registerBean(DataSourceTransactionManager.class,()->manager);
        context.registerBean(ExpertProductService.class,()->new ExpertProductService(repository,videos,gate));
        context.registerBean(CommerceService.class,()->new CommerceService(db,current,gate,repository));
        context.registerBean(PurchaseService.class,()->new PurchaseService(repository,videos,gate));
        context.registerBean(ExpertQualificationService.class, () -> new ExpertQualificationService(db));
        context.refresh();
        revocation = new RevocationApiFixture(db, current, context.getBean(ExpertQualificationService.class));
        singles=context.getBean(ExpertProductService.class);commerce=context.getBean(CommerceService.class);purchases=context.getBean(PurchaseService.class);
        tx=new TransactionTemplate(manager);pool=Executors.newFixedThreadPool(4);
    }
    MockHttpServletRequest request(UUID id) {var r=new MockHttpServletRequest();var s=new MockHttpSession();s.setAttribute(CurrentMember.SESSION_MEMBER_ID,id);s.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION,0L);r.setSession(s);return r;}
    @ParameterizedTest @EnumSource(value=Operation.class, names={"SINGLE_REGISTER","SINGLE_RESUME"})
    void freeVideoWithPositivePriceCannotStartSale(Operation op) {
        configure(op);
        db.update("UPDATE reference_videos SET access_mode='FREE' WHERE reference_id=?",reference);
        var before=snapshot();
        var failure=assertThrows(ApiException.class,()->write(op));
        assertEquals(HttpStatus.CONFLICT,failure.status);
        assertEquals(before,snapshot());
        // Inconsistent metadata must not prevent stopping an existing sale.
        if(op==Operation.SINGLE_RESUME) {
            db.update("UPDATE products SET sale_active=true WHERE product_id=?",single);
            assertDoesNotThrow(()->write(Operation.SINGLE_STOP));
            assertFalse(db.queryForObject("SELECT sale_active FROM products WHERE product_id=?",Boolean.class,single));
        }
    }

    CommerceService.PackageRequest body() {return new CommerceService.PackageRequest("Changed package","fixture",4000,List.of(second,reference));}
    Object write(Operation op) {
        var r=request(actor);
        return switch(op) {
            case SINGLE_REGISTER,SINGLE_RESUME,SINGLE_STOP -> {gate.require(r);yield singles.changeSale(actor,reference,op!=Operation.SINGLE_STOP);}
            case PACKAGE_CREATE -> commerce.create(body(),r);
            case PACKAGE_UPDATE -> commerce.update(bundle,body(),r);
            case PACKAGE_PRICE -> commerce.changePrice(bundle,4000,r);
            case PACKAGE_PUBLISH -> commerce.publish(bundle,r);
            case PACKAGE_ARCHIVE -> commerce.archive(bundle,r);
            case PACKAGE_DELETE -> {commerce.deletePackage(bundle,r);yield null;}
        };
    }
    void configure(Operation op) {
        if(op==Operation.SINGLE_REGISTER){db.update("DELETE FROM product_videos WHERE product_id=?",single);db.update("DELETE FROM products WHERE product_id=?",single);}
        if(op==Operation.SINGLE_RESUME)db.update("UPDATE products SET sale_active=false WHERE product_id=?",single);
        if(op==Operation.PACKAGE_PUBLISH){db.update("UPDATE products SET publication_status='DRAFT' WHERE product_id=? AND expert_id IS NOT NULL",bundle);db.update("UPDATE products SET sale_active=false WHERE product_id=?",bundle);}
    }
    List<String> snapshot() {
        return List.of("products","product_videos","reference_videos").stream().map(table->db.queryForObject("SELECT coalesce(jsonb_agg(value ORDER BY value::text),'[]')::text FROM (SELECT to_jsonb(t) value FROM "+table+" t) rows",String.class)).toList();
    }
    static void await(CountDownLatch latch) {try{assertTrue(latch.await(8,TimeUnit.SECONDS));}catch(InterruptedException e){Thread.currentThread().interrupt();throw new AssertionError(e);}}
    void revoke() { revocation.revoke(actor); }
    void forbidden(Future<?> future) throws Exception {
        var error=assertThrows(ExecutionException.class,()->future.get(10,TimeUnit.SECONDS));
        assertInstanceOf(ApiException.class,error.getCause());
        assertEquals(HttpStatus.FORBIDDEN,((ApiException)error.getCause()).status);
    }
    void blockedBy(int pid) throws Exception {
        long end=System.nanoTime()+TimeUnit.SECONDS.toNanos(5);
        while(System.nanoTime()<end){if(Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND ?=ANY(pg_blocking_pids(pid)))",Boolean.class,pid)))return;Thread.sleep(20);}
        fail("Expected actual PostgreSQL lock wait");
    }
    @ParameterizedTest @EnumSource(Operation.class)
    void revocationBetweenCheckAndWriteMustRejectWithoutMutation(Operation op) throws Exception {
        configure(op);var before=snapshot();gate.pauseAt=op==Operation.PACKAGE_UPDATE?2:1;
        Future<?> write=pool.submit(()->write(op));
        try {await(gate.checked);revoke();gate.proceed.countDown();forbidden(write);assertEquals(before,snapshot());}
        finally{gate.proceed.countDown();}
    }
    @ParameterizedTest @EnumSource(Operation.class)
    void revocationHoldingRowFirstBlocksAndRejectsWriter(Operation op) throws Exception {
        configure(op);var before=snapshot();
        var ready=new CompletableFuture<Integer>();
        var commit=new CountDownLatch(1);
        var revoker=pool.submit(() -> tx.executeWithoutResult(transaction -> {
            revoke();
            ready.complete(db.queryForObject("SELECT pg_backend_pid()", Integer.class));
            await(commit);
        }));
        try {
            int pid=ready.get(8,TimeUnit.SECONDS);
            Future<?> writer=pool.submit(()->write(op));
            blockedBy(pid);assertFalse(writer.isDone());
            commit.countDown();revoker.get(10,TimeUnit.SECONDS);forbidden(writer);assertEquals(before,snapshot());
        } finally {commit.countDown();}
    }
    @ParameterizedTest @EnumSource(Operation.class)
    void writerHoldingQualificationFirstMakesRevocationWait(Operation op) throws Exception {
        configure(op);CountDownLatch written=new CountDownLatch(1),commit=new CountDownLatch(1);int[] pid={0};
        Future<?> writer=pool.submit(()->tx.execute(status->{pid[0]=db.queryForObject("SELECT pg_backend_pid()",Integer.class);Object result=write(op);written.countDown();await(commit);return result;}));
        try{await(written);Future<?> revoker=pool.submit(this::revoke);blockedBy(pid[0]);assertFalse(revoker.isDone());commit.countDown();writer.get(10,TimeUnit.SECONDS);revoker.get(10,TimeUnit.SECONDS);}
        finally{commit.countDown();}
    }
    @ParameterizedTest @EnumSource(value=Operation.class, names={"SINGLE_REGISTER","PACKAGE_CREATE"}, mode=EnumSource.Mode.EXCLUDE)
    void productIsLockedBeforeQualification(Operation op) throws Exception {
        configure(op);
        try(Connection connection=source.getConnection()) {
            connection.setAutoCommit(false); int pid;
            try(var st=connection.createStatement();var rs=st.executeQuery("SELECT pg_backend_pid()")){rs.next();pid=rs.getInt(1);}
            try(var st=connection.prepareStatement("SELECT product_id FROM products WHERE product_id=? FOR UPDATE")) {
                st.setObject(1,op.name().startsWith("SINGLE")?single:bundle);st.executeQuery().close();
            }
            Future<?> writer=pool.submit(()->write(op));
            try {
                blockedBy(pid);
                // Revocation must complete while the writer is still waiting for the product.
                pool.submit(this::revoke).get(5,TimeUnit.SECONDS);
                connection.commit(); forbidden(writer);
            } finally {connection.rollback();}
        }
    }
    @Test void concurrentFirstRegistrationsReuseOneProduct() throws Exception {
        configure(Operation.SINGLE_REGISTER);var start=new CountDownLatch(1);
        Callable<ExpertProductService.SaleChange> action=()->{await(start);return singles.changeSale(actor,reference,true);};
        var first=pool.submit(action);var next=pool.submit(action);start.countDown();
        assertEquals(first.get(10,TimeUnit.SECONDS).state().productId(),next.get(10,TimeUnit.SECONDS).state().productId());
        assertEquals(1,new PurchaseRepository(db).singleVideoProducts(reference,false).size());
    }
    @Test void overlappingPackagesWithReversedItemsDoNotDeadlock() throws Exception {
        var another=commerce.create(body(),request(actor));var start=new CountDownLatch(1);
        var first=pool.submit(()->{await(start);return commerce.publish(bundle,request(actor));});
        var next=pool.submit(()->{await(start);return commerce.publish(another.packageId(),request(actor));});
        start.countDown();assertNotNull(first.get(10,TimeUnit.SECONDS));assertNotNull(next.get(10,TimeUnit.SECONDS));
    }
    @Test void changedMembershipWhileWaitingRollsBackInsteadOfLockingNewRows() throws Exception {
        try(Connection connection=source.getConnection()) {
            connection.setAutoCommit(false); int pid;
            try(var st=connection.createStatement();var rs=st.executeQuery("SELECT pg_backend_pid()")){rs.next();pid=rs.getInt(1);}
            try(var st=connection.prepareStatement("SELECT product_id FROM products WHERE product_id=? FOR UPDATE")) {
                st.setObject(1,bundle);st.executeQuery().close();
            }
            try(var st=connection.prepareStatement("DELETE FROM product_videos WHERE product_id=? AND reference_id=?")) {
                st.setObject(1,bundle);st.setObject(2,second);st.executeUpdate();
            }
            var writer=pool.submit(()->commerce.changePrice(bundle,4000,request(actor)));
            try {
                blockedBy(pid);connection.commit();
                var failure=assertThrows(ExecutionException.class,()->writer.get(10,TimeUnit.SECONDS));
                assertEquals(HttpStatus.CONFLICT,assertInstanceOf(ApiException.class,failure.getCause()).status);
                assertEquals(3000,db.queryForObject("SELECT price_krw FROM products WHERE product_id=? AND expert_id IS NOT NULL",Integer.class,bundle));
            } finally {connection.rollback();}
        }
    }
    @Test void activeAdminCanManageOtherSellerWithoutRequiringSellerQualification() {
        db.update("UPDATE members SET role='ADMIN' WHERE member_id=?",actor);
        db.update("UPDATE products SET expert_id=? WHERE product_id=? AND expert_id IS NOT NULL",other,bundle);
        assertNotNull(commerce.changePrice(bundle,4500,request(actor)));
        assertEquals(4500,db.queryForObject("SELECT price_krw FROM products WHERE product_id=? AND expert_id IS NOT NULL",Integer.class,bundle));
        revoke();
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ApiException.class,()->commerce.changePrice(bundle,5000,request(actor))).status);
        assertEquals(4500,db.queryForObject("SELECT price_krw FROM products WHERE product_id=? AND expert_id IS NOT NULL",Integer.class,bundle));
    }
    @AfterEach void cleanup() throws Exception {
        if(gate!=null)gate.proceed.countDown();if(pool!=null){pool.shutdownNow();assertTrue(pool.awaitTermination(15,TimeUnit.SECONDS));}if(context!=null)context.close();
        if(db==null||actor==null)return;
        var ids=new HashSet<UUID>(List.of(single,bundle));ids.addAll(db.query("SELECT product_id FROM products WHERE expert_id IN (?,?)",(rs,n)->rs.getObject(1,UUID.class),actor,other));
        ids.addAll(db.query("SELECT p.product_id FROM product_videos p JOIN reference_videos v USING(reference_id) WHERE v.expert_id IN (?,?)",(rs,n)->rs.getObject(1,UUID.class),actor,other));
        for(UUID id:ids){db.update("DELETE FROM purchases WHERE product_id=?",id);db.update("DELETE FROM product_videos WHERE product_id=?",id);db.update("DELETE FROM products WHERE product_id=? AND expert_id IS NOT NULL",id);db.update("DELETE FROM products WHERE product_id=?",id);}
        if (revocation != null) revocation.cleanup();
        db.update("DELETE FROM reference_videos WHERE reference_id IN (?,?,?)",reference,second,third);db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL
            WHERE member_id IN (?,?)
            """,actor,other);db.update("DELETE FROM members WHERE member_id IN (?,?,?)",actor,other,buyer);
    }
}
