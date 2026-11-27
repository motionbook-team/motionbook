package com.motionbook;

import com.motionbook.auth.CurrentMember;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/payments/kakaopay")
class KakaoPaymentController {
    record ReadyRequest(UUID productId, String productType) {}
    record ApprovalRequest(UUID state, String pgToken, Boolean initialOnly) {}
    record ReturnRequest(UUID state) {}
    private final CurrentMember members;
    private final KakaoPaymentService payments;
    private final PurchasePaymentPolicy policy;
    KakaoPaymentController(CurrentMember members, KakaoPaymentService payments) {
        this(members,payments,null);
    }
    @org.springframework.beans.factory.annotation.Autowired
    KakaoPaymentController(CurrentMember members, KakaoPaymentService payments, PurchasePaymentPolicy policy) {
        this.members=members; this.payments=payments; this.policy=policy;
    }
    @GetMapping("/config")
    Map<String,Boolean> config() { return Map.of("enabled",policy==null?payments.enabled():policy.kakaoEnabled(),"virtualPurchaseEnabled",policy!=null && policy.virtualPurchaseEnabled()); }
    @PostMapping("/orders")
    ResponseEntity<KakaoPaymentService.View> ready(@RequestBody ReadyRequest body, HttpServletRequest request) {
        UUID member=mutation(request);
        return response(payments.ready(member,body.productId(),body.productType()));
    }
    @GetMapping("/orders/{id}")
    ResponseEntity<KakaoPaymentService.View> get(@PathVariable UUID id,HttpServletRequest request) {
        return response(payments.get(members.require(request).memberId(),id));
    }
    @PostMapping("/orders/{id}/approve")
    ResponseEntity<KakaoPaymentService.View> approve(@PathVariable UUID id,@RequestBody ApprovalRequest body,HttpServletRequest request) {
        return response(payments.approve(mutation(request),id,body.state(),body.pgToken(),Boolean.TRUE.equals(body.initialOnly())));
    }
    @PostMapping("/orders/{id}/reconcile")
    ResponseEntity<KakaoPaymentService.View> reconcile(@PathVariable UUID id,HttpServletRequest request) {
        return response(payments.reconcile(mutation(request),id));
    }
    @PostMapping("/orders/{id}/abandon")
    ResponseEntity<KakaoPaymentService.View> abandon(@PathVariable UUID id,@RequestBody ReturnRequest body,HttpServletRequest request) {
        return response(payments.abandon(mutation(request),id,body.state()));
    }
    @PostMapping("/orders/{id}/cancel")
    ResponseEntity<KakaoPaymentService.View> cancel(@PathVariable UUID id,@RequestBody PurchaseController.RefundRequest body,HttpServletRequest request) {
        return response(payments.cancel(mutation(request),id,body.refundReason(),body.refundDetail()));
    }
    @GetMapping("/purchases/{id}")
    ResponseEntity<KakaoPaymentService.View> purchase(@PathVariable UUID id,HttpServletRequest request) {
        return response(payments.forPurchase(members.require(request).memberId(),id));
    }
    private UUID mutation(HttpServletRequest request) {
        UUID member=members.require(request).memberId();
        if (!"1".equals(request.getHeader("X-MotionBook-Auth")) || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))
            throw new ApiException(HttpStatus.FORBIDDEN,"허용되지 않은 변경 요청입니다.");
        return member;
    }
    private ResponseEntity<KakaoPaymentService.View> response(KakaoPaymentService.View view) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view);
    }
    @ExceptionHandler(com.motionbook.auth.MemberAuthService.AuthFailure.class)
    ResponseEntity<Map<String,String>> authentication(com.motionbook.auth.MemberAuthService.AuthFailure failure) {
        return ResponseEntity.status(failure.getStatusCode()).cacheControl(CacheControl.noStore())
            .body(Map.of("message",failure.getMessage()));
    }
    @ExceptionHandler({org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
                       org.springframework.http.converter.HttpMessageNotReadableException.class})
    ResponseEntity<Map<String,String>> invalid() {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore()).body(Map.of("message","결제 요청 정보를 확인해 주세요."));
    }
    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    ResponseEntity<Map<String,String>> storage() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore())
            .body(Map.of("message","주문 저장 결과를 확인하지 못했습니다. 잠시 후 주문 상태 확인·복구를 이용해 주세요."));
    }
}
