package com.motionbook;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Selection policy for new virtual purchases only; paid settlement bypasses this API gate. */
@Component
class PurchasePaymentPolicy {
    private final KakaoPayGateway gateway;
    private final boolean demoEnabled;
    PurchasePaymentPolicy(KakaoPayGateway gateway, @Value("${motionbook.purchases.demo-enabled:false}") boolean demoEnabled) {
        this.gateway=gateway; this.demoEnabled=demoEnabled;
    }
    boolean kakaoEnabled() { return gateway!=null && gateway.enabled(); }
    boolean virtualPurchaseEnabled() { return !kakaoEnabled() && demoEnabled; }
    void requireVirtualPurchase() {
        if(!virtualPurchaseEnabled()) throw new ApiException(HttpStatus.FORBIDDEN,"현재 가상 구매를 사용할 수 없습니다. 결제 설정을 확인해 주세요.");
    }
}
