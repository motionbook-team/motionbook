package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService.AuthFailure;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestController
@RequestMapping("/api")
public class PurchaseController {
    public record BuyRequest(UUID productId) {}
    public record RefundRequest(String refundReason, String refundDetail) {}
    public record EntitlementResponse(UUID referenceId, boolean entitled) {}

    private final CurrentMember members;
    private final PurchaseService purchases;
    private final KakaoPaymentService payments;
    private final PurchasePaymentPolicy paymentPolicy;

    PurchaseController(CurrentMember members, PurchaseService purchases) {
        this(members,purchases,null);
    }

    PurchaseController(CurrentMember members, PurchaseService purchases, KakaoPaymentService payments) {
        this(members,purchases,payments,new PurchasePaymentPolicy(null,false));
    }
    @org.springframework.beans.factory.annotation.Autowired
    PurchaseController(CurrentMember members, PurchaseService purchases, KakaoPaymentService payments, PurchasePaymentPolicy paymentPolicy) {
        this.members = members;
        this.purchases = purchases;
        this.payments = payments;
        this.paymentPolicy = paymentPolicy;
    }

    @PostMapping("/purchases")
    public ResponseEntity<PurchaseResponse> buy(@RequestBody BuyRequest body, HttpServletRequest request) {
        UUID member=members.require(request).memberId();
        paymentPolicy.requireVirtualPurchase();
        var result = purchases.buy(member, body.productId());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
            .body(result.purchase());
    }

    @PostMapping("/packages/{packageId}/purchase")
    public ResponseEntity<PurchaseResponse> buyPackage(@PathVariable UUID packageId,
                                                        HttpServletRequest request) {
        UUID member=members.require(request).memberId();
        paymentPolicy.requireVirtualPurchase();
        var result=purchases.buyPackage(member,packageId);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
            .body(result.purchase());
    }

    @GetMapping("/purchases/me")
    public ResponseEntity<List<PurchaseResponse>> history(HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(purchases.history(members.require(request).memberId()));
    }

    @PostMapping("/purchases/{purchaseId}/refund")
    public PurchaseResponse refund(@PathVariable UUID purchaseId, @RequestBody RefundRequest body,
                                   HttpServletRequest request) {
        UUID member=members.require(request).memberId();
        if (payments!=null && (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))))
            throw new ApiException(HttpStatus.FORBIDDEN,"허용되지 않은 변경 요청입니다.");
        return payments==null
            ? purchases.refund(member,purchaseId,body.refundReason(),body.refundDetail())
            : payments.refund(member,purchaseId,body.refundReason(),body.refundDetail());
    }

    @GetMapping("/references/{referenceId}/entitlement")
    public ResponseEntity<EntitlementResponse> entitlement(@PathVariable UUID referenceId,
                                                           HttpServletRequest request) {
        var memberId = members.require(request).memberId();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(new EntitlementResponse(referenceId, purchases.entitled(memberId, referenceId)));
    }

    @ExceptionHandler(AuthFailure.class)
    ResponseEntity<Map<String, String>> authenticationError(AuthFailure failure) {
        return ResponseEntity.status(failure.getStatusCode()).cacheControl(CacheControl.noStore())
            .body(Map.of("message", failure.getMessage()));
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, HttpMessageNotReadableException.class})
    ResponseEntity<Map<String, String>> invalidInput() {
        return ResponseEntity.badRequest().body(Map.of("message", "요청 값을 확인해 주세요."));
    }
}
