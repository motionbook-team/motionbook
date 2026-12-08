package com.motionbook;

import com.motionbook.auth.ExpertActivityAccess;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** All gateway calls are outside transactions; durable claims serialize external operations. */
@Service
class KakaoPaymentService {
    record View(UUID orderId, String status, int amountKrw, UUID productId, String productType,
                UUID purchaseId, String redirectUrl, boolean approvalRetryable, String recoveryReason) {}
    record Quote(UUID seller, int amount, String snapshot, String name) {}
    record Order(UUID id, UUID member, UUID product, String type, UUID seller, int amount,
                 String snapshot, String name, UUID state, String tid, String redirect, String status,
                 UUID purchase, String reason, String detail, boolean leaseExpired, long revision) {
        View view() { return new View(id,status,amount,product,type,purchase,"READY".equals(status)?redirect:null,false,null); }
        Order versioned(long version) { return new Order(id,member,product,type,seller,amount,snapshot,name,state,tid,redirect,status,purchase,reason,detail,leaseExpired,version); }
    }

    private final JdbcTemplate db;
    private final PurchaseRepository products;
    private final VideoCatalog videos;
    private final ExpertActivityAccess expert;
    private final PurchaseService purchases;
    private final KakaoPayGateway gateway;
    private final TransactionTemplate transactions;

    KakaoPaymentService(JdbcTemplate db, PurchaseRepository products, VideoCatalog videos,
                        ExpertActivityAccess expert, PurchaseService purchases,
                        KakaoPayGateway gateway, PlatformTransactionManager manager) {
        this.db=db; this.products=products; this.videos=videos; this.expert=expert;
        this.purchases=purchases; this.gateway=gateway;
        transactions=new TransactionTemplate(manager);
        transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        transactions.setTimeout(15);
    }
    boolean enabled() { return gateway.enabled(); }
    private <T> T tx(Supplier<T> work) { return transactions.execute(status -> work.get()); }
    private static ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT,message); }

    View ready(UUID member, UUID product, String type) {
        if (!enabled()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,"카카오페이 테스트 결제가 설정되지 않았습니다.");
        if (product==null || !Set.of("SINGLE","PACKAGE").contains(type==null?"":type))
            throw new ApiException(HttpStatus.BAD_REQUEST,"상품과 결제 유형을 확인해 주세요.");
        UUID id=UUID.randomUUID();
        Order order=tx(()-> {
            Quote quote=quote(member,product,type);
            int inserted=db.update("""
                INSERT INTO payment_orders(order_id,member_id,product_id,product_type,seller_id,
                  amount_krw,snapshot,item_name,callback_state,status,lease_until,approval_send_state,ready_started_at)
                VALUES (?,?,?,?,?,?,?,?,?,'CREATED',now()+interval '60 seconds','NEVER',clock_timestamp()) ON CONFLICT DO NOTHING
                """,id,member,product,type,quote.seller,quote.amount,quote.snapshot,quote.name,UUID.randomUUID());
            if (inserted==0) {
                UUID existing=db.queryForObject("SELECT order_id FROM payment_orders WHERE member_id=? AND product_id=? AND status NOT IN ('FAILED','CANCELED')",UUID.class,member,product);
                return owned(member,existing,false);
            }
            return owned(member,id,false);
        });
        if (!order.id.equals(id)) return order.view();
        try {
            var response=gateway.ready(id,member,order.name,order.amount,order.state);
            tx(()->db.update("UPDATE payment_orders SET tid=?,redirect_url=?,status='READY',ready_received_at=clock_timestamp(),lease_until=NULL,updated_at=now() WHERE order_id=? AND status='CREATED'",
                response.tid(),response.redirectUrl(),id));
        } catch (RuntimeException unavailable) {
            // Ready cannot charge the customer. A new attempt is safe if its TID was not retained.
            tx(()->db.update("UPDATE payment_orders SET status='FAILED',lease_until=NULL,updated_at=now() WHERE order_id=? AND status='CREATED'",id));
            throw new ApiException(HttpStatus.BAD_GATEWAY,"결제 준비에 실패했습니다. 다시 시도해 주세요.");
        }
        return get(member,id);
    }

    View get(UUID member, UUID id) {
        Order order=owned(member,id,false); Safety safety=safety(id);
        boolean retry=enabled() && "RECOVERY_REQUIRED".equals(order.status) && order.reason==null && order.leaseExpired
            && "NOT_SENT".equals(safety.send) && safety.attempts<2 && !safety.expired;
        View view=order.view();
        return new View(view.orderId,view.status,view.amountKrw,view.productId,view.productType,view.purchaseId,view.redirectUrl,retry,recoveryReason(order,safety));
    }

    private String recoveryReason(Order order, Safety safety) {
        if(order.reason!=null) {
            if(order.purchase!=null) {
                boolean refunded=products.owned(order.member,order.purchase).map(p->"REFUNDED".equals(p.status())).orElse(false);
                return refunded?"REFUNDED":"REFUND_PENDING";
            }
            if("결제 중 판매 조건 변경으로 자동 취소".equals(order.detail))
                return "CANCELED".equals(order.status)?"COMPENSATED":"COMPENSATION_PENDING";
            if("사용자 결제 중단 요청 후 승인 확인 시 자동 취소".equals(order.detail))
                return Set.of("CANCELED","FAILED").contains(order.status)?"STOPPED":"STOP_REQUESTED";
            return "CANCELED".equals(order.status)?"CANCELLATION_COMPLETE":"CANCELLATION_PENDING";
        }
        if(enabled() && "READY".equals(order.status) && "NEVER".equals(safety.send)
            && safety.attempts==0 && safety.digest==null && order.leaseExpired && !safety.expired)
            return "INITIAL_APPROVAL_AVAILABLE";
        if(Set.of("COMPLETED","CANCELED","FAILED").contains(order.status)) return null;
        if("POSSIBLE".equals(safety.send)) return safety.expired?"UNCERTAIN_EXPIRED":"UNCERTAIN";
        if(safety.expired) return "EXPIRED";
        if(safety.attempts>=2) return "ATTEMPTS_EXHAUSTED";
        if(!order.leaseExpired) return "IN_PROGRESS";
        return "NOT_SENT".equals(safety.send)?"RETRY_AVAILABLE":"READY";
    }

    View approve(UUID member, UUID id, UUID state, String token) { return approve(member,id,state,token,false); }
    View approve(UUID member, UUID id, UUID state, String token, boolean initialOnly) {
        if (token==null || token.isBlank() || token.length()>1000)
            throw new ApiException(HttpStatus.BAD_REQUEST,"승인 정보를 확인해 주세요.");
        Order before=owned(member,id,false);
        if (!before.state.equals(state)) throw new ApiException(HttpStatus.FORBIDDEN,"결제 복귀 정보를 확인해 주세요.");
        if (!enabled()) return get(member,id); // No claim, counter, digest or send-state mutation.
        Order claimed;
        try {
            claimed=tx(()-> {
                Order order=owned(member,id,true);
                Safety safety=safety(id);
                if(initialOnly && (!"READY".equals(order.status) || !"NEVER".equals(safety.send) || safety.attempts!=0)) return null;
                if (!Set.of("READY","RECOVERY_REQUIRED").contains(order.status) || !order.leaseExpired
                    || order.reason!=null || "POSSIBLE".equals(safety.send) || safety.attempts>=2 || safety.expired) return null;
                String digest=digest(token);
                if(safety.digest!=null && !safety.digest.equals(digest))
                    throw conflict("최초 승인과 동일한 복귀 정보가 필요합니다.");
                verifyQuote(order);
                db.update("UPDATE payment_orders SET status='APPROVING',approval_send_state='POSSIBLE',approval_attempt_count=approval_attempt_count+1,approval_token_digest=?,revision=revision+1,lease_until=now()+interval '60 seconds',updated_at=now() WHERE order_id=?",digest,id);
                return owned(member,id,false);
            });
        } catch (ApiException changed) {
            tx(()->db.update("UPDATE payment_orders SET status='FAILED',lease_until=NULL,updated_at=now() WHERE order_id=? AND status='READY' AND approval_send_state='NEVER' AND approval_token_digest IS NULL",id));
            throw changed;
        }
        if (claimed==null) return get(member,id);
        KakaoPayGateway.Payment response;
        try { response=gateway.approve(before.tid,id,member,token); }
        catch (KakaoPayGateway.NotSent notSent) {
            tx(()->db.update("UPDATE payment_orders SET status='RECOVERY_REQUIRED',approval_send_state='NOT_SENT',lease_until=NULL,updated_at=now() WHERE order_id=? AND revision=? AND status='APPROVING'",id,claimed.revision));
            return get(member,id);
        }
        catch (RuntimeException uncertain) { recovery(claimed); return get(member,id); }
        return apply(claimed,response);
    }

    View reconcile(UUID member, UUID id) {
        Order order=tx(()-> {
            Order current=owned(member,id,true);
            if (Set.of("COMPLETED","CANCELED","FAILED").contains(current.status)) return null;
            if (!current.leaseExpired) return null;
            if (current.tid==null) {
                db.update("UPDATE payment_orders SET status='FAILED',lease_until=NULL,updated_at=now() WHERE order_id=?",id);
                return null;
            }
            db.update("UPDATE payment_orders SET status='RECOVERY_REQUIRED',revision=revision+1,lease_until=now()+interval '60 seconds',updated_at=now() WHERE order_id=?",id);
            return current.versioned(current.revision+1);
        });
        if (order==null) return get(member,id);
        KakaoPayGateway.Payment response;
        try { response=gateway.query(order.tid); }
        catch (RuntimeException uncertain) { recovery(order); return get(member,id); }
        return apply(order,response);
    }

    View abandon(UUID member, UUID id, UUID state) {
        tx(()-> {
            Order order=owned(member,id,true);
            if (!order.state.equals(state)) throw new ApiException(HttpStatus.FORBIDDEN,"결제 복귀 정보를 확인해 주세요.");
            if (!Set.of("COMPLETED","CANCELED","FAILED").contains(order.status) && order.reason==null)
                // A callback is not proof of termination. Invalidate stale responses while
                // retaining the lease: any late charge must be canceled after provider query.
                db.update("UPDATE payment_orders SET status='RECOVERY_REQUIRED',revision=revision+1,refund_reason='OTHER',refund_detail=?,updated_at=now() WHERE order_id=?",
                    "사용자 결제 중단 요청 후 승인 확인 시 자동 취소",id);
            return null;
        });
        return reconcile(member,id);
    }

    /** Existing refund endpoint dispatches here; unlinked purchases keep their original behavior. */
    PurchaseResponse refund(UUID member, UUID purchase, String reason, String detail) {
        String normalized=PurchaseService.validateRefund(reason,detail);
        var orders=db.query("SELECT order_id FROM payment_orders WHERE purchase_id=? AND member_id=?",
            (row,n)->row.getObject(1,UUID.class),purchase,member);
        if (orders.isEmpty()) return purchases.refund(member,purchase,reason,normalized);
        Order order=owned(member,orders.get(0),false);
        if (!"CANCELED".equals(order.status)) {
            if ("RECOVERY_REQUIRED".equals(order.status)) reconcile(member,order.id);
            else beginCancel(order,reason,normalized);
        }
        if (!"CANCELED".equals(owned(member,order.id,false).status))
            throw conflict("환불 결과 확인 중입니다. 결제 주문 화면에서 상태 확인·복구를 진행해 주세요.");
        return products.owned(member,purchase).orElseThrow(()->conflict("구매 기록을 확인해 주세요."));
    }

    View forPurchase(UUID member, UUID purchase) {
        var ids=db.query("SELECT order_id FROM payment_orders WHERE purchase_id=? AND member_id=?",
            (row,n)->row.getObject(1,UUID.class),purchase,member);
        if (ids.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND,"카카오페이 결제 주문이 없습니다.");
        return get(member,ids.get(0));
    }

    View cancel(UUID member, UUID id, String reason, String detail) {
        Order order=owned(member,id,false);
        if (order.purchase==null) throw conflict("구매 완료 전 주문은 결제 중단 또는 상태 확인·복구를 이용해 주세요.");
        refund(member,order.purchase,reason,detail);
        return get(member,id);
    }

    private View apply(Order order, KakaoPayGateway.Payment payment) {
        if (!matches(order,payment)) { recovery(order); throw conflict("결제 주문·회원·금액이 일치하지 않아 이용권을 생성하지 않았습니다."); }
        if (Set.of("READY","SEND_TMS","OPEN_PAYMENT","SELECT_METHOD","ARS_WAITING","AUTH_PASSWORD").contains(payment.status())) {
            boolean closed=tx(()-> {
                Order current=owned(order.member,order.id,true);
                Safety safety=safety(order.id);
                if(current.revision!=order.revision || current.purchase!=null || !expiryConfirmed(order.id)
                    || "POSSIBLE".equals(safety.send)) return false;
                // The persisted NEVER/NOT_SENT proof excludes all in-flight approval requests.
                return db.update("UPDATE payment_orders SET status='FAILED',lease_until=NULL,updated_at=now() WHERE order_id=? AND revision=?",order.id,order.revision)==1;
            });
            if(closed) return get(order.member,order.id);
        }
        if ("CANCEL_PAYMENT".equals(payment.status()) && payment.canceledAmount()==order.amount && payment.remainingAmount()==0) {
            return tx(()-> {
                Order current=owned(order.member,order.id,true);
                if(current.revision!=order.revision || "CANCELED".equals(current.status)) return get(current.member,current.id);
                if (current.purchase!=null) purchases.refund(current.member,current.purchase,
                    current.reason==null?"OTHER":current.reason,current.reason==null?"카카오페이 전액 취소 확인":current.detail);
                db.update("UPDATE payment_orders SET status='CANCELED',lease_until=NULL,updated_at=now() WHERE order_id=?",order.id);
                return get(order.member,order.id);
            });
        }
        if ("SUCCESS_PAYMENT".equals(payment.status())) {
            if (order.reason!=null) return cancelClaimed(order);
            try {
                int updated=tx(()->db.update("UPDATE payment_orders SET status='APPROVED',updated_at=now() WHERE order_id=? AND revision=? AND status NOT IN ('COMPLETED','CANCELED','FAILED')",order.id,order.revision));
                if(updated==0) return get(order.member,order.id);
                return tx(()-> {
                    Order current=owned(order.member,order.id,true);
                    if (current.revision!=order.revision || Set.of("COMPLETED","CANCELED","FAILED").contains(current.status)) return get(current.member,current.id);
                    verifyQuote(current);
                    var result="SINGLE".equals(current.type)?purchases.buy(current.member,current.product):purchases.buyPackage(current.member,current.product);
                    if (!result.created()) throw conflict("이미 구매한 상품입니다.");
                    if (result.purchase().amountKrw()!=current.amount) throw conflict("결제 금액이 변경되었습니다.");
                    db.update("UPDATE payment_orders SET status='COMPLETED',purchase_id=?,lease_until=NULL,updated_at=now() WHERE order_id=?",
                        result.purchase().purchaseId(),current.id);
                    return get(current.member,current.id);
                });
            } catch (ApiException changed) {
                // An approved charge cannot be attached to a different price, seller or composition.
                return beginCancel(order,"OTHER","결제 중 판매 조건 변경으로 자동 취소");
            } catch (RuntimeException storageFailure) {
                recovery(order);
                return get(order.member,order.id);
            }
        }
        if (Set.of("FAIL_PAYMENT","QUIT_PAYMENT","FAIL_AUTH_PASSWORD").contains(payment.status()) && order.purchase==null) {
            tx(()->db.update("UPDATE payment_orders SET status='FAILED',lease_until=NULL,updated_at=now() WHERE order_id=? AND revision=? AND purchase_id IS NULL",order.id,order.revision));
        } else if ("READY".equals(order.status)) {
            tx(()->db.update("UPDATE payment_orders SET status='READY',lease_until=NULL WHERE order_id=? AND revision=?",order.id,order.revision));
        } else recovery(order); // Never blindly repeat an uncertain approval or cancellation.
        return get(order.member,order.id);
    }

    private View beginCancel(Order order, String reason, String detail) {
        Order claimed=tx(()-> {
            Order current=owned(order.member,order.id,true);
            if (current.revision!=order.revision || !Set.of("COMPLETED","APPROVED").contains(current.status)) return null;
            db.update("UPDATE payment_orders SET status='CANCELING',revision=revision+1,refund_reason=?,refund_detail=?,lease_until=now()+interval '60 seconds',updated_at=now() WHERE order_id=?",
                reason,detail,order.id);
            return owned(order.member,order.id,false);
        });
        return claimed!=null?cancelClaimed(claimed):get(order.member,order.id);
    }
    private View cancelClaimed(Order order) {
        KakaoPayGateway.Payment response;
        try { response=gateway.cancel(order.tid,order.amount); }
        catch (RuntimeException uncertain) { recovery(order); return get(order.member,order.id); }
        if (!"CANCEL_PAYMENT".equals(response.status()) || response.remainingAmount()!=0 || response.canceledAmount()!=order.amount) {
            recovery(order); return get(order.member,order.id);
        }
        try { return apply(order,response); }
        catch (RuntimeException storageFailure) { recovery(order); return get(order.member,order.id); }
    }
    private boolean matches(Order o, KakaoPayGateway.Payment p) {
        return Objects.equals(o.tid,p.tid()) && o.id.toString().equals(p.orderId())
            && o.member.toString().equals(p.memberId()) && o.amount==p.amount() && p.taxFree()==0;
    }
    private void recovery(Order order) {
        tx(()->db.update("UPDATE payment_orders SET status='RECOVERY_REQUIRED',lease_until=now()+interval '60 seconds',updated_at=now() WHERE order_id=? AND revision=? AND status NOT IN ('COMPLETED','CANCELED','FAILED')",order.id,order.revision));
    }
    private void verifyQuote(Order order) {
        Quote quote=quote(order.member,order.product,order.type);
        if (!order.snapshot.equals(quote.snapshot) || !order.seller.equals(quote.seller) || order.amount!=quote.amount)
            throw conflict("가격 또는 상품 구성이 변경되었습니다.");
    }
    private Quote quote(UUID member, UUID product, String type) {
        List<UUID> references=products.referenceIds(product).stream().sorted(Comparator.comparing(UUID::toString)).toList();
        if (references.isEmpty() || !products.lockReferences(references)) throw conflict("구매할 영상을 확인해 주세요.");
        if (!products.lockProduct(product).orElse(false)) throw conflict("판매 중인 상품이 아닙니다.");
        if (!references.equals(products.referenceIds(product).stream().sorted(Comparator.comparing(UUID::toString)).toList()))
            throw conflict("상품 구성이 변경되었습니다.");
        if (products.active(member,product).isPresent()) throw conflict("이미 구매한 상품입니다.");
        UUID seller; int amount; String name;
        if ("SINGLE".equals(type)) {
            if (products.isPackageProduct(product) || references.size()!=1 || products.isPackageMember(references.get(0)) || products.isPackageOnly(references.get(0)))
                throw conflict("단품 구매 대상이 아닙니다.");
            var video=videos.require(references.get(0));
            if (!PurchaseService.isPurchasable(video)) throw conflict("현재 구매할 수 없는 영상입니다.");
            seller=video.expertId(); amount=video.priceKrw(); name=video.title();
        } else {
            var offer=products.publishedPackage(product).orElseThrow(()->conflict("현재 구매할 수 없는 패키지입니다."));
            seller=offer.expertId(); amount=offer.priceKrw();
            name=db.queryForObject("SELECT title FROM products WHERE product_id=? AND expert_id IS NOT NULL",String.class,product);
            for (UUID reference:references) {
                var video=videos.require(reference);
                if (video.hidden() || !"READY".equals(video.processingStatus()) || !"PUBLISHED".equals(video.publicationStatus()))
                    throw conflict("패키지 영상을 이용할 수 없습니다.");
            }
        }
        if (!products.lockSellerQualification(seller) || !expert.hasActiveQualification(seller)) throw conflict("판매자의 ACTIVE 자격이 필요합니다.");
        String composition="PACKAGE".equals(type)?db.query("SELECT reference_id,sort_order FROM product_videos WHERE product_id=? AND sort_order IS NOT NULL ORDER BY sort_order,reference_id",
            (r,n)->r.getString("reference_id")+":"+r.getInt("sort_order"),product).toString():references.toString();
        String snapshot=type+":"+seller+":"+amount+":"+references+":"+composition;
        return new Quote(seller,amount,snapshot,name.substring(0,Math.min(name.length(),100)));
    }
    record Safety(String send,int attempts,String digest,boolean expired) {}
    private Safety safety(UUID id) {
        return db.queryForObject("SELECT approval_send_state,approval_attempt_count,approval_token_digest,(ready_started_at IS NULL OR clock_timestamp()>=ready_started_at+interval '14 minutes') AS expired FROM payment_orders WHERE order_id=?",
            (r,n)->new Safety(r.getString(1),r.getInt(2),r.getString(3),r.getBoolean(4)),id);
    }
    private boolean expiryConfirmed(UUID id) {
        return Boolean.TRUE.equals(db.queryForObject("SELECT ready_received_at IS NOT NULL AND clock_timestamp()>=ready_received_at+interval '16 minutes' FROM payment_orders WHERE order_id=?",Boolean.class,id));
    }
    private static String digest(String token) {
        try { return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(token.getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
        catch(java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException("SHA-256 unavailable"); }
    }
    private Order owned(UUID member, UUID id, boolean lock) {
        return db.query("SELECT *, (lease_until IS NULL OR lease_until<now()) AS lease_expired FROM payment_orders WHERE order_id=? AND member_id=?"+(lock?" FOR UPDATE":""),
            (r,n)->new Order(r.getObject("order_id",UUID.class),r.getObject("member_id",UUID.class),r.getObject("product_id",UUID.class),
                r.getString("product_type"),r.getObject("seller_id",UUID.class),r.getInt("amount_krw"),r.getString("snapshot"),r.getString("item_name"),
                r.getObject("callback_state",UUID.class),r.getString("tid"),r.getString("redirect_url"),r.getString("status"),r.getObject("purchase_id",UUID.class),
                r.getString("refund_reason"),r.getString("refund_detail"),r.getBoolean("lease_expired"),r.getLong("revision")),id,member)
            .stream().findFirst().orElseThrow(()->new ApiException(HttpStatus.NOT_FOUND,"본인의 결제 주문을 찾을 수 없습니다."));
    }
}
