package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.motionbook.auth.*;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@EnabledIfEnvironmentVariable(named="MOTIONBOOK_KAKAOPAY_PG_TEST",matches="true")
@Timeout(30)
class KakaoPaymentPostgresTest {
    static DriverManagerDataSource source;
    JdbcTemplate db; PurchaseRepository repository; PurchaseService purchases; KakaoPaymentService service;
    UUID seller,buyer,other,ref,single,bundle,packageRef; FakeGateway gateway;
    RevocationApiFixture revocation;
    static class FakeGateway implements KakaoPayGateway {
        UUID order,member,state; int amount; String status="READY"; int canceled;
        final AtomicInteger approvals=new AtomicInteger(),cancels=new AtomicInteger();
        Runnable duringApproval=()->{},afterQuery=()->{}; boolean loseApproval,loseCancel,notDelivered,queryFailure,definitelyNotSent; int wrongAmount;
        CountDownLatch entered,release,cancelEntered,cancelRelease;
        boolean configured=true;
        public boolean enabled(){return configured;}
        void outside(){assertFalse(TransactionSynchronizationManager.isActualTransactionActive(),"External API inside transaction");}
        public Ready ready(UUID order,UUID member,String item,int amount,UUID state){outside();this.order=order;this.member=member;this.amount=amount;this.state=state;return new Ready(order.toString(),"https://online-pay.kakao.com/test");}
        Payment response(){return new Payment(order.toString(),order.toString(),member.toString(),amount+wrongAmount,0,status,canceled,canceled==amount?0:amount);}
        public Payment approve(String tid,UUID order,UUID member,String token){outside();approvals.incrementAndGet();if(definitelyNotSent)throw new KakaoPayGateway.NotSent();if(notDelivered)throw new IllegalStateException("fixture undelivered");if(entered!=null){entered.countDown();try{assertTrue(release.await(5,TimeUnit.SECONDS));}catch(InterruptedException e){throw new AssertionError(e);}}duringApproval.run();status="SUCCESS_PAYMENT";if(loseApproval)throw new ApiException(org.springframework.http.HttpStatus.BAD_GATEWAY,"fixture timeout");return response();}
        public Payment query(String tid){outside();if(queryFailure)throw new IllegalStateException("fixture query unavailable");var result=response();afterQuery.run();return result;}
        public Payment cancel(String tid,int amount){outside();cancels.incrementAndGet();if(cancelEntered!=null){cancelEntered.countDown();try{assertTrue(cancelRelease.await(5,TimeUnit.SECONDS));}catch(InterruptedException e){throw new AssertionError(e);}}status="CANCEL_PAYMENT";canceled=amount;if(loseCancel)throw new ApiException(org.springframework.http.HttpStatus.BAD_GATEWAY,"fixture timeout");return response();}
    }
    @BeforeAll static void migrateOnlyExistingClone() {
        String url=System.getenv("MOTIONBOOK_KAKAOPAY_TEST_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55663/pr13_e2e",url);
        source=new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_DB_USER"),System.getenv("MOTIONBOOK_DB_PASSWORD"));
        assertEquals("pr13_e2e",new JdbcTemplate(source).queryForObject("SELECT current_database()",String.class));
        Flyway.configure().dataSource(source).locations("filesystem:"+Path.of("src/main/resources/db/migration").toAbsolutePath()).load().migrate();
    }
    @BeforeEach void setup() {
        db=new JdbcTemplate(source);seller=UUID.randomUUID();buyer=UUID.randomUUID();other=UUID.randomUUID();ref=UUID.randomUUID();single=UUID.randomUUID();bundle=UUID.randomUUID();packageRef=UUID.randomUUID();
        for(UUID id:List.of(seller,buyer,other))db.update("INSERT INTO members(member_id,email,password_hash,role) VALUES (?,?,?,'USER')",id,id+"@kakaopay-fixture.invalid","fixture");
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, seller);
        for(UUID id:List.of(ref,packageRef))db.update("INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,original_file_name,duration_seconds,publication_status,access_mode) VALUES (?,?,'SQUAT','Payment fixture',9998,'READY','fixture.mp4',5,'PUBLISHED','INDIVIDUAL')",id,seller);
        db.update("UPDATE reference_videos SET price_krw=0,access_mode='PACKAGE_ONLY' WHERE reference_id=?",packageRef);
        for(UUID id:List.of(single,bundle))db.update("INSERT INTO products(product_id,sale_active) VALUES (?,true)",id);
        db.update("INSERT INTO product_videos(product_id,reference_id) VALUES (?,?),(?,?)",single,ref,bundle,packageRef);
        db.update("UPDATE products SET expert_id=?,title='Payment package',price_krw=15000,description='',publication_status='PUBLISHED',package_created_at=now(),package_updated_at=now() WHERE product_id=?",seller, bundle);
        db.update("UPDATE product_videos SET sort_order=0 WHERE product_id=? AND reference_id=?",bundle,packageRef);
        repository=spy(new PurchaseRepository(db));
        var expert=new ExpertActivityAccess(new CurrentMember(new MemberAuthService(new MemberRepository(db))),db);
        purchases=new PurchaseService(repository,new VideoCatalog(db,"unused-payment-fixture"),expert);gateway=new FakeGateway();
        service=new KakaoPaymentService(db,repository,new VideoCatalog(db,"unused-payment-fixture"),expert,purchases,gateway,new DataSourceTransactionManager(source));
    }
    KakaoPaymentService.View ready(boolean pack){return service.ready(buyer,pack?bundle:single,pack?"PACKAGE":"SINGLE");}
    KakaoPaymentService.View approve(UUID id){return service.approve(buyer,id,gateway.state,"fixture-token");}
    void expireLease(UUID id){db.update("UPDATE payment_orders SET lease_until=now()-interval '1 second' WHERE order_id=?",id);}
    void revokeSellerViaAdminApi() {
        if(revocation==null) {
            var current=new CurrentMember(new MemberAuthService(new MemberRepository(db)));
            var manager=new DataSourceTransactionManager(source);
            var apiService=new ExpertQualificationService(db) {
                @Override public Qualification revoke(UUID member, UUID actor, String reason) {
                    return new org.springframework.transaction.support.TransactionTemplate(manager)
                        .execute(status->super.revoke(member,actor,reason));
                }
            };
            revocation=new RevocationApiFixture(db,current,apiService);
        }
        revocation.revoke(seller);
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void revocationAfterReadyBlocksApprovalAndEntitlement(boolean pack) {
        var order=ready(pack);revokeSellerViaAdminApi();
        assertThrows(ApiException.class,()->approve(order.orderId()));
        assertEquals("FAILED",service.get(buyer,order.orderId()).status());
        assertEquals(0,gateway.approvals.get());assertEquals(0,gateway.cancels.get());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));
        assertTrue(purchases.history(buyer).isEmpty());
    }
    @ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"false,false","false,true","true,false","true,true"})
    void revocationDuringApprovalCompensatesAndRecoversLostCancellation(boolean pack,boolean loseCancel) {
        var order=ready(pack);gateway.duringApproval=this::revokeSellerViaAdminApi;gateway.loseCancel=loseCancel;
        var result=approve(order.orderId());
        assertEquals(loseCancel?"RECOVERY_REQUIRED":"CANCELED",result.status());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));assertTrue(purchases.history(buyer).isEmpty());
        if(loseCancel){expireLease(order.orderId());assertEquals("CANCELED",service.reconcile(buyer,order.orderId()).status());}
        assertEquals("CANCELED",approve(order.orderId()).status());
        assertEquals(1,gateway.approvals.get());assertEquals(1,gateway.cancels.get());
    }
    @ParameterizedTest @ValueSource(booleans={false,true}) void successDuplicateApprovalAndFullRefund(boolean pack) {
        var order=ready(pack);assertEquals(order.orderId(),ready(pack).orderId());
        var paid=approve(order.orderId());assertEquals("COMPLETED",paid.status());
        assertEquals(paid.purchaseId(),approve(order.orderId()).purchaseId());assertEquals(1,gateway.approvals.get());
        assertTrue(purchases.entitled(buyer,pack?packageRef:ref));
        revokeSellerViaAdminApi();
        assertTrue(purchases.entitled(buyer,pack?packageRef:ref));
        assertEquals("REFUNDED",service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null).status());
        service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null);assertEquals(1,gateway.cancels.get());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));assertEquals(1,purchases.history(buyer).size());
    }
    @Test void ownershipNonceAndAmountAreVerified() {
        var order=ready(false);
        assertThrows(ApiException.class,()->service.get(other,order.orderId()));
        assertThrows(ApiException.class,()->service.approve(buyer,order.orderId(),UUID.randomUUID(),"token"));
        assertEquals(0,gateway.approvals.get());
        gateway.wrongAmount=1;assertThrows(ApiException.class,()->approve(order.orderId()));
        assertFalse(purchases.entitled(buyer,ref));
        gateway.wrongAmount=0;expireLease(order.orderId());assertEquals("COMPLETED",service.reconcile(buyer,order.orderId()).status());
    }
    @Test void lostApprovalAndLostCancelAreRecoveredByQueryWithoutRepeatingCalls() {
        var order=ready(false);gateway.loseApproval=true;
        assertEquals("RECOVERY_REQUIRED",approve(order.orderId()).status());
        expireLease(order.orderId());
        var paid=service.reconcile(buyer,order.orderId());assertEquals("COMPLETED",paid.status());assertEquals(1,gateway.approvals.get());
        gateway.loseCancel=true;assertThrows(ApiException.class,()->service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null));
        assertTrue(purchases.entitled(buyer,ref));
        expireLease(order.orderId());assertEquals("CANCELED",service.reconcile(buyer,order.orderId()).status());assertEquals(1,gateway.cancels.get());
        assertFalse(purchases.entitled(buyer,ref));
    }
    @Test void externalSuccessThenInternalInsertFailureIsRecoverable() {
        var order=ready(false);
        doThrow(new org.springframework.dao.DataAccessResourceFailureException("fixture failure")).doCallRealMethod()
            .when(repository).insert(any(),any(),any(),anyInt());
        assertEquals("RECOVERY_REQUIRED",approve(order.orderId()).status());assertFalse(purchases.entitled(buyer,ref));
        expireLease(order.orderId());
        assertEquals("COMPLETED",service.reconcile(buyer,order.orderId()).status());assertEquals(1,gateway.approvals.get());
    }
    @ParameterizedTest @ValueSource(strings={"PRICE","SELLER","COMPOSITION","VIRTUAL","DELETED"})
    void changesDuringExternalApprovalAreCompensated(String change) {
        boolean pack=Set.of("COMPOSITION","DELETED").contains(change);var order=ready(pack);
        gateway.duringApproval=()-> {switch(change){
            case "PRICE" -> db.update("UPDATE reference_videos SET price_krw=12345 WHERE reference_id=?",ref);
            case "SELLER" -> db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=GREATEST(clock_timestamp(),qualification_updated_at) WHERE member_id=?",seller);
            case "COMPOSITION" -> {db.update("INSERT INTO product_videos(product_id,reference_id) VALUES (?,?)",bundle,ref);db.update("UPDATE product_videos SET sort_order=1 WHERE product_id=? AND reference_id=?",bundle,ref);}
            case "VIRTUAL" -> purchases.buy(buyer,single);
            case "DELETED" -> {db.update("DELETE FROM product_videos WHERE product_id=?",bundle);db.update("DELETE FROM products WHERE product_id=? AND expert_id IS NOT NULL",bundle);db.update("DELETE FROM products WHERE product_id=?",bundle);}
        }};
        assertEquals("CANCELED",approve(order.orderId()).status());assertEquals(1,gateway.cancels.get());
        assertEquals(change.equals("VIRTUAL"),purchases.entitled(buyer,ref));
    }
    @Test void changedPriceBeforeApprovalDoesNotSendApprovalAndCancelCallbackDoesNotCharge() {
        var order=ready(false);db.update("UPDATE reference_videos SET price_krw=11111 WHERE reference_id=?",ref);
        assertThrows(ApiException.class,()->approve(order.orderId()));assertEquals(0,gateway.approvals.get());
        assertEquals("FAILED",service.get(buyer,order.orderId()).status());
        var next=ready(false);gateway.status="QUIT_PAYMENT";assertEquals("FAILED",service.abandon(buyer,next.orderId(),gateway.state).status());
        assertEquals(0,gateway.cancels.get());
    }
    @Test void concurrentApprovalOnlyCallsProviderOnce() throws Exception {
        var order=ready(false);gateway.entered=new CountDownLatch(1);gateway.release=new CountDownLatch(1);
        var pool=Executors.newSingleThreadExecutor();
        try {
            var pending=pool.submit(()->approve(order.orderId()));assertTrue(gateway.entered.await(5,TimeUnit.SECONDS));
            assertEquals("APPROVING",approve(order.orderId()).status());
            assertEquals("APPROVING",service.reconcile(buyer,order.orderId()).status());
            gateway.release.countDown();assertEquals("COMPLETED",pending.get(10,TimeUnit.SECONDS).status());assertEquals(1,gateway.approvals.get());
        } finally {gateway.release.countDown();pool.shutdownNow();}
    }
    @Test void expiredApprovalLeaseRecoversAfterProcessInterruption() {
        var order=ready(false);gateway.status="SUCCESS_PAYMENT";
        db.update("UPDATE payment_orders SET status='APPROVING',lease_until=now()-interval '1 second' WHERE order_id=?",order.orderId());
        assertEquals("COMPLETED",service.reconcile(buyer,order.orderId()).status());
        assertEquals(0,gateway.approvals.get());assertTrue(purchases.entitled(buyer,ref));
    }
    @Test void canceledProviderPaymentSurvivesInternalRefundStorageFailure() {
        var paid=approve(ready(false).orderId());
        doThrow(new org.springframework.dao.DataAccessResourceFailureException("fixture failure")).doCallRealMethod()
            .when(repository).refund(any(),any(),any(),any());
        assertThrows(ApiException.class,()->service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null));
        assertTrue(purchases.entitled(buyer,ref));
        expireLease(paid.orderId());assertEquals("CANCELED",service.reconcile(buyer,paid.orderId()).status());
        assertEquals(1,gateway.cancels.get());assertFalse(purchases.entitled(buyer,ref));
    }
    @Test void concurrentCancellationOnlyCallsProviderOnce() throws Exception {
        var paid=approve(ready(false).orderId());gateway.cancelEntered=new CountDownLatch(1);gateway.cancelRelease=new CountDownLatch(1);
        var pool=Executors.newSingleThreadExecutor();
        try {
            var pending=pool.submit(()->service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null));
            assertTrue(gateway.cancelEntered.await(5,TimeUnit.SECONDS));
            assertThrows(ApiException.class,()->service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null));
            gateway.cancelRelease.countDown();assertEquals("REFUNDED",pending.get(10,TimeUnit.SECONDS).status());
            assertEquals(1,gateway.cancels.get());
        } finally {gateway.cancelRelease.countDown();pool.shutdownNow();}
    }
    @Test void lateApprovalResponseCannotOverwriteARecoveredCompletedOrder() {
        var order=ready(false);
        gateway.duringApproval=()-> {
            gateway.status="SUCCESS_PAYMENT";expireLease(order.orderId());
            assertEquals("COMPLETED",service.reconcile(buyer,order.orderId()).status());
        };
        assertEquals("COMPLETED",approve(order.orderId()).status());
        assertEquals(1,gateway.approvals.get());assertEquals(0,gateway.cancels.get());
        assertEquals(1,purchases.history(buyer).size());
    }
    @Test void virtualRefundAndStandaloneContradictionKeepExistingPolicies() {
        var virtual=purchases.buy(buyer,single);
        assertEquals("REFUNDED",service.refund(buyer,virtual.purchase().purchaseId(),"ACCIDENTAL_PURCHASE",null).status());
        db.update("UPDATE reference_videos SET access_mode='FREE' WHERE reference_id=?",ref);
        assertThrows(ApiException.class,()->ready(false));assertEquals(0,gateway.approvals.get());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void undeliveredApprovalAuthPasswordDoesNotRetryOrUnlockAndCanRequestStop(boolean pack) {
        var order=ready(pack);gateway.status="AUTH_PASSWORD";gateway.notDelivered=true;
        assertEquals("RECOVERY_REQUIRED",approve(order.orderId()).status());
        expireLease(order.orderId());assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
        assertThrows(ApiException.class,()->service.approve(other,order.orderId(),gateway.state,"fixture-token"));
        assertThrows(ApiException.class,()->service.abandon(buyer,order.orderId(),UUID.randomUUID()));
        for(String token:List.of("fixture-token","expired-fixture-token"))
            assertEquals("RECOVERY_REQUIRED",service.approve(buyer,order.orderId(),gateway.state,token).status());
        assertThrows(ApiException.class,()->service.approve(buyer,order.orderId(),gateway.state,null));
        assertEquals(order.orderId(),ready(pack).orderId());
        expireLease(order.orderId());assertEquals("RECOVERY_REQUIRED",service.abandon(buyer,order.orderId(),gateway.state).status());
        assertEquals(1,gateway.approvals.get());assertEquals(0,gateway.cancels.get());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));
        gateway.queryFailure=true;expireLease(order.orderId());
        assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
        assertEquals(order.orderId(),ready(pack).orderId());
        gateway.queryFailure=false;gateway.status="QUIT_PAYMENT";expireLease(order.orderId());
        assertEquals("FAILED",service.reconcile(buyer,order.orderId()).status());
        assertNotEquals(order.orderId(),ready(pack).orderId());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void lateApprovalAfterStopIsCanceledEvenWhenCancelResponseIsLost(boolean pack) {
        var order=ready(pack);gateway.notDelivered=true;gateway.status="AUTH_PASSWORD";
        approve(order.orderId());expireLease(order.orderId());service.abandon(buyer,order.orderId(),gateway.state);
        gateway.status="SUCCESS_PAYMENT";gateway.loseCancel=true;expireLease(order.orderId());
        assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));
        expireLease(order.orderId());assertEquals("CANCELED",service.reconcile(buyer,order.orderId()).status());
        assertEquals(1,gateway.cancels.get());assertEquals(1,gateway.approvals.get());
        assertNotEquals(order.orderId(),ready(pack).orderId());
    }
    @ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"false,false","false,true","true,false","true,true"})
    void delayedOriginalApprovalDuringRecoveryIsAppliedOnceOrCompensated(boolean pack,boolean revoke) throws Exception {
        var order=ready(pack);gateway.status="AUTH_PASSWORD";
        gateway.entered=new CountDownLatch(1);gateway.release=new CountDownLatch(1);
        var pool=Executors.newSingleThreadExecutor();
        try {
            var pending=pool.submit(()->approve(order.orderId()));assertTrue(gateway.entered.await(5,TimeUnit.SECONDS));
            expireLease(order.orderId());assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
            var retries=pool.submit(()->approve(order.orderId()));
            assertEquals("RECOVERY_REQUIRED",approve(order.orderId()).status());
            assertEquals(order.orderId(),ready(pack).orderId());
            if(revoke)revokeSellerViaAdminApi();
            gateway.release.countDown();pending.get(10,TimeUnit.SECONDS);retries.get(10,TimeUnit.SECONDS);
            expireLease(order.orderId());
            assertEquals(revoke?"CANCELED":"COMPLETED",service.reconcile(buyer,order.orderId()).status());
            assertEquals(!revoke,purchases.entitled(buyer,pack?packageRef:ref));
            assertEquals(1,gateway.approvals.get());assertEquals(revoke?1:0,gateway.cancels.get());
        } finally {gateway.release.countDown();pool.shutdownNow();}
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void approvalCompletedAfterAuthPasswordQueryNeverTriggersAnotherApproval(boolean pack) {
        var order=ready(pack);gateway.notDelivered=true;gateway.status="AUTH_PASSWORD";
        approve(order.orderId());gateway.afterQuery=()->gateway.status="SUCCESS_PAYMENT";
        expireLease(order.orderId());assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
        assertEquals("RECOVERY_REQUIRED",approve(order.orderId()).status());
        expireLease(order.orderId());assertEquals("COMPLETED",service.reconcile(buyer,order.orderId()).status());
        assertEquals(1,gateway.approvals.get());assertEquals(1,purchases.history(buyer).size());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void stopDuringInFlightApprovalInvalidatesLateResponse(boolean pack) throws Exception {
        var order=ready(pack);gateway.entered=new CountDownLatch(1);gateway.release=new CountDownLatch(1);
        var pool=Executors.newSingleThreadExecutor();
        try {
            var pending=pool.submit(()->approve(order.orderId()));assertTrue(gateway.entered.await(5,TimeUnit.SECONDS));
            assertEquals("RECOVERY_REQUIRED",service.abandon(buyer,order.orderId(),gateway.state).status());
            gateway.release.countDown();assertEquals("RECOVERY_REQUIRED",pending.get(10,TimeUnit.SECONDS).status());
            expireLease(order.orderId());assertEquals("CANCELED",service.reconcile(buyer,order.orderId()).status());
            assertEquals(1,gateway.approvals.get());assertEquals(1,gateway.cancels.get());
            assertFalse(purchases.entitled(buyer,pack?packageRef:ref));
        } finally {gateway.release.countDown();pool.shutdownNow();}
    }
    void restartService() {
        var expert=new ExpertActivityAccess(new CurrentMember(new MemberAuthService(new MemberRepository(db))),db);
        service=new KakaoPaymentService(db,repository,new VideoCatalog(db,"unused-payment-fixture"),expert,purchases,gateway,new DataSourceTransactionManager(source));
    }
    void expireReady(UUID id) {
        db.update("UPDATE payment_orders SET ready_started_at=now()-interval '18 minutes',ready_received_at=now()-interval '17 minutes',lease_until=NULL WHERE order_id=?",id);
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void provenNotSentRetrySurvivesRestartAndRequiresSameToken(boolean pack) {
        var order=ready(pack);gateway.definitelyNotSent=true;gateway.status="AUTH_PASSWORD";
        assertTrue(approve(order.orderId()).approvalRetryable());restartService();
        assertEquals("NOT_SENT",db.queryForObject("SELECT approval_send_state FROM payment_orders WHERE order_id=?",String.class,order.orderId()));
        assertThrows(ApiException.class,()->service.approve(buyer,order.orderId(),gateway.state,"different-token"));
        gateway.definitelyNotSent=false;assertEquals("COMPLETED",approve(order.orderId()).status());
        assertEquals(2,gateway.approvals.get());assertEquals(1,purchases.history(buyer).size());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void retryLimitAndUncertainRestartCannotBeBypassed(boolean pack) {
        var order=ready(pack);gateway.definitelyNotSent=true;gateway.status="AUTH_PASSWORD";
        approve(order.orderId());approve(order.orderId());restartService();
        assertFalse(approve(order.orderId()).approvalRetryable());assertEquals(2,gateway.approvals.get());
        expireReady(order.orderId());assertEquals("FAILED",service.reconcile(buyer,order.orderId()).status());
        var next=ready(pack);gateway.definitelyNotSent=false;gateway.notDelivered=true;
        approve(next.orderId());restartService();expireReady(next.orderId());
        assertEquals("RECOVERY_REQUIRED",approve(next.orderId()).status());
        assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,next.orderId()).status());
        assertEquals(next.orderId(),ready(pack).orderId());assertEquals(3,gateway.approvals.get());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void neverSentExpiryRequiresBothReadyBoundsAndSuccessfulQuery(boolean pack) {
        var order=ready(pack);gateway.status="AUTH_PASSWORD";
        db.update("UPDATE payment_orders SET ready_started_at=now()-interval '20 minutes' WHERE order_id=?",order.orderId());
        assertEquals("READY",service.reconcile(buyer,order.orderId()).status());
        assertEquals("READY",approve(order.orderId()).status());assertEquals(0,gateway.approvals.get());
        expireReady(order.orderId());gateway.queryFailure=true;
        assertEquals("RECOVERY_REQUIRED",service.reconcile(buyer,order.orderId()).status());
        assertEquals(order.orderId(),ready(pack).orderId());
        gateway.queryFailure=false;expireLease(order.orderId());
        assertEquals("FAILED",service.reconcile(buyer,order.orderId()).status());
        assertNotEquals(order.orderId(),ready(pack).orderId());assertEquals(0,gateway.approvals.get());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void concurrentRecoveryOfProvenNotSentOnlyDispatchesOneRetry(boolean pack) throws Exception {
        var order=ready(pack);gateway.definitelyNotSent=true;approve(order.orderId());
        gateway.definitelyNotSent=false;gateway.entered=new CountDownLatch(1);gateway.release=new CountDownLatch(1);
        var pool=Executors.newSingleThreadExecutor();
        try {
            var pending=pool.submit(()->approve(order.orderId()));assertTrue(gateway.entered.await(5,TimeUnit.SECONDS));
            assertEquals("APPROVING",approve(order.orderId()).status());
            assertEquals("APPROVING",service.reconcile(buyer,order.orderId()).status());
            restartService();expireLease(order.orderId());
            assertEquals("APPROVING",approve(order.orderId()).status());
            gateway.release.countDown();assertEquals("COMPLETED",pending.get(10,TimeUnit.SECONDS).status());
            assertEquals(2,gateway.approvals.get());
        } finally {gateway.release.countDown();pool.shutdownNow();}
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void staleInitialCallbackCannotConsumeExplicitRetry(boolean pack) {
        var order=ready(pack);gateway.definitelyNotSent=true;
        assertEquals("RETRY_AVAILABLE",service.approve(buyer,order.orderId(),gateway.state,"fixture-token",true).recoveryReason());
        assertEquals("RETRY_AVAILABLE",service.approve(buyer,order.orderId(),gateway.state,"fixture-token",true).recoveryReason());
        assertEquals(1,gateway.approvals.get());
        gateway.definitelyNotSent=false;
        assertEquals("COMPLETED",approve(order.orderId()).status());assertEquals(2,gateway.approvals.get());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void initialApprovalAndCancellationPurposesFollowPersistedFacts(boolean pack) {
        var order=ready(pack);assertEquals("INITIAL_APPROVAL_AVAILABLE",order.recoveryReason());
        gateway.definitelyNotSent=true;assertEquals("RETRY_AVAILABLE",approve(order.orderId()).recoveryReason());
        assertFalse("INITIAL_APPROVAL_AVAILABLE".equals(service.get(buyer,order.orderId()).recoveryReason()));
        gateway.status="QUIT_PAYMENT";assertEquals("STOPPED",service.abandon(buyer,order.orderId(),gateway.state).recoveryReason());
        gateway.definitelyNotSent=false;gateway.status="READY";
        var paid=approve(ready(pack).orderId());gateway.loseCancel=true;
        assertThrows(ApiException.class,()->service.refund(buyer,paid.purchaseId(),"ACCIDENTAL_PURCHASE",null));
        assertEquals("REFUND_PENDING",service.get(buyer,paid.orderId()).recoveryReason());
        assertTrue(purchases.entitled(buyer,pack?packageRef:ref));expireLease(paid.orderId());
        assertEquals("REFUNDED",service.reconcile(buyer,paid.orderId()).recoveryReason());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));
        gateway.loseCancel=false;gateway.status="READY";
        var changed=ready(pack);gateway.duringApproval=this::revokeSellerViaAdminApi;gateway.loseCancel=true;
        assertEquals("COMPENSATION_PENDING",approve(changed.orderId()).recoveryReason());
        assertFalse(purchases.entitled(buyer,pack?packageRef:ref));expireLease(changed.orderId());
        assertEquals("COMPENSATED",service.reconcile(buyer,changed.orderId()).recoveryReason());
    }
    @ParameterizedTest @ValueSource(booleans={false,true})
    void disabledApprovalPreservesEveryRecoveryField(boolean pack) {
        var order=ready(pack);gateway.definitelyNotSent=true;approve(order.orderId());gateway.configured=false;
        String before=db.queryForObject("SELECT row_to_json(p)::text FROM payment_orders p WHERE order_id=?",String.class,order.orderId());
        assertFalse(service.get(buyer,order.orderId()).approvalRetryable());
        assertEquals("RETRY_AVAILABLE",service.get(buyer,order.orderId()).recoveryReason());
        assertFalse(approve(order.orderId()).approvalRetryable());
        assertEquals(before,db.queryForObject("SELECT row_to_json(p)::text FROM payment_orders p WHERE order_id=?",String.class,order.orderId()));
        assertEquals(1,gateway.approvals.get());
        gateway.configured=true;
        db.update("UPDATE payment_orders SET approval_attempt_count=2 WHERE order_id=?",order.orderId());
        assertEquals("ATTEMPTS_EXHAUSTED",service.get(buyer,order.orderId()).recoveryReason());
        expireReady(order.orderId());assertEquals("EXPIRED",service.get(buyer,order.orderId()).recoveryReason());
        db.update("UPDATE payment_orders SET approval_send_state='POSSIBLE' WHERE order_id=?",order.orderId());
        assertEquals("UNCERTAIN_EXPIRED",service.get(buyer,order.orderId()).recoveryReason());
        service.abandon(buyer,order.orderId(),gateway.state);
        assertEquals("STOP_REQUESTED",service.get(buyer,order.orderId()).recoveryReason());
    }
    @Test void actualFlywayV20ToV21ToV22PreservesChecksumsAndData() {
        String schema="kakao_flyway_v22_"+UUID.randomUUID().toString().replace("-","");
        String url=source.getUrl()+"?currentSchema="+schema+",public";
        String user=System.getenv("MOTIONBOOK_DB_USER"),password=System.getenv("MOTIONBOOK_DB_PASSWORD");
        String location="filesystem:"+Path.of("src/main/resources/db/migration").toAbsolutePath();
        var v20=Flyway.configure().dataSource(url,user,password).defaultSchema(schema).schemas(schema).locations(location).target("20").load();
        v20.migrate();
        var isolated=new JdbcTemplate(new DriverManagerDataSource(url,user,password));
        UUID member=UUID.randomUUID(),order=UUID.randomUUID();
        isolated.update("INSERT INTO members(member_id,email,password_hash) VALUES (?,?,'fixture')",member,"flyway@fixture.invalid");
        var before20=isolated.queryForList("SELECT version,checksum FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank");
        Flyway.configure().dataSource(url,user,password).defaultSchema(schema).schemas(schema).locations(location).target("21").load().migrate();
        isolated.update("INSERT INTO payment_orders(order_id,member_id,product_id,product_type,seller_id,amount_krw,snapshot,item_name,callback_state,status) VALUES (?,?,?,'SINGLE',?,1000,'snapshot','fixture',?,'RECOVERY_REQUIRED')",order,member,UUID.randomUUID(),member,UUID.randomUUID());
        String before=isolated.queryForObject("SELECT row_to_json(p)::text FROM payment_orders p",String.class);
        var before21=isolated.queryForList("SELECT version,checksum FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank");
        var v22=Flyway.configure().dataSource(url,user,password).defaultSchema(schema).schemas(schema).locations(location).target("22").load();
        v22.migrate();v22.validate();
        assertEquals(before20,isolated.queryForList("SELECT version,checksum FROM flyway_schema_history WHERE version::int<=20 ORDER BY installed_rank"));
        assertEquals(before21,isolated.queryForList("SELECT version,checksum FROM flyway_schema_history WHERE version::int<=21 ORDER BY installed_rank"));
        assertEquals(before21,db.queryForList("SELECT version,checksum FROM flyway_schema_history WHERE version::int<=21 ORDER BY installed_rank"));
        assertTrue(Boolean.TRUE.equals(isolated.queryForObject("SELECT (to_jsonb(p)-'approval_send_state'-'approval_attempt_count'-'approval_token_digest'-'ready_started_at'-'ready_received_at') = ?::jsonb FROM payment_orders p",Boolean.class,before)));
        assertEquals(1000,isolated.queryForObject("SELECT amount_krw FROM payment_orders WHERE order_id=?",Integer.class,order));
        assertEquals("RECOVERY_REQUIRED",isolated.queryForObject("SELECT status FROM payment_orders",String.class));
        assertEquals("POSSIBLE",isolated.queryForObject("SELECT approval_send_state FROM payment_orders",String.class));
        assertEquals(1,isolated.queryForObject("SELECT count(*) FROM members WHERE member_id=?",Integer.class,member));
    }
    @Test void v20ThroughV21AndV22PreservesAnExistingOrder() throws Exception {
        String schema="kakao_v22_upgrade_"+UUID.randomUUID().toString().replace("-","");
        try(var connection=source.getConnection();var statement=connection.createStatement()) {
            statement.execute("CREATE SCHEMA "+schema);
            statement.execute("SET search_path TO "+schema+",public");
            var files=java.nio.file.Files.list(Path.of("src/main/resources/db/migration"));
            try(files) {
                for(Path path:files.sorted(Comparator.comparingInt(path->Integer.parseInt(path.getFileName().toString().split("__")[0].substring(1)))).toList()) {
                    int version=Integer.parseInt(path.getFileName().toString().split("__")[0].substring(1));
                    if(version<=20) statement.execute(java.nio.file.Files.readString(path));
                }
            }
            statement.execute(java.nio.file.Files.readString(Path.of("src/main/resources/db/migration/V21__create_payment_orders.sql")));
            UUID member=UUID.randomUUID(),order=UUID.randomUUID();
            statement.execute("INSERT INTO members(member_id,email,password_hash) VALUES ('"+member+"','upgrade@fixture.invalid','fixture')");
            statement.execute("INSERT INTO payment_orders(order_id,member_id,product_id,product_type,seller_id,amount_krw,snapshot,item_name,callback_state,status) VALUES ('"+order+"','"+member+"','"+UUID.randomUUID()+"','SINGLE','"+member+"',1000,'snapshot','fixture','"+UUID.randomUUID()+"','RECOVERY_REQUIRED')");
            statement.execute(java.nio.file.Files.readString(Path.of("src/main/resources/db/migration/V22__payment_approval_delivery_safety.sql")));
            try(var rows=statement.executeQuery("SELECT amount_krw,status,approval_send_state,approval_attempt_count,approval_token_digest,ready_started_at,ready_received_at FROM payment_orders")) {
                assertTrue(rows.next());assertEquals(1000,rows.getInt(1));assertEquals("RECOVERY_REQUIRED",rows.getString(2));
                assertEquals("POSSIBLE",rows.getString(3));assertEquals(0,rows.getInt(4));assertNull(rows.getString(5));assertNull(rows.getObject(6));assertNull(rows.getObject(7));assertFalse(rows.next());
            }
        } // Keep this isolated schema as migration evidence; never clean existing schemas.
    }
    @AfterEach void cleanup() {
        if(db==null||buyer==null)return;
        db.update("DELETE FROM payment_orders WHERE member_id=?",buyer);
        db.update("DELETE FROM purchases WHERE member_id=?",buyer);
        db.update("DELETE FROM product_videos WHERE product_id IN (?,?)",single,bundle);

        db.update("DELETE FROM products WHERE product_id=? AND expert_id IS NOT NULL",bundle);
        db.update("DELETE FROM products WHERE product_id IN (?,?)",single,bundle);
        db.update("DELETE FROM reference_videos WHERE reference_id IN (?,?)",ref,packageRef);
        if(revocation!=null)revocation.cleanup();
        db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL
            WHERE member_id=?
            """,seller);
        db.update("DELETE FROM members WHERE member_id IN (?,?,?)",seller,buyer,other);
    }
}
