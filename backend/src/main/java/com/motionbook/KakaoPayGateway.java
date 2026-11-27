package com.motionbook;

import java.util.UUID;

interface KakaoPayGateway {
    record Ready(String tid, String redirectUrl) {}
    record Payment(String tid, String orderId, String memberId, int amount, int taxFree,
                   String status, int canceledAmount, int remainingAmount) {}
    /** Only thrown before any HTTP approval request can have been sent. */
    class NotSent extends RuntimeException {
        NotSent() { super("Approval was not sent"); }
    }
    boolean enabled();
    Ready ready(UUID order, UUID member, String item, int amount, UUID state);
    Payment approve(String tid, UUID order, UUID member, String token);
    Payment query(String tid);
    Payment cancel(String tid, int amount);
}
