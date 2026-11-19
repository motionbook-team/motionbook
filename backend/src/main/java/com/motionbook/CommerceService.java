package com.motionbook;

import com.motionbook.auth.CurrentMember;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Commerce is a layer over immutable reference IDs; analysis data is not migrated. */
@Service
public class CommerceService {
    public record PackageRequest(String title, String description, Integer priceKrw, List<UUID> referenceIds) {}
    public record VideoItem(UUID referenceId, String title, String processingStatus,
                            String filmingDirection, int sortOrder) {}
    public record PackageView(UUID packageId, UUID expertId, String title, String description,
                              int priceKrw, String publicationStatus, List<VideoItem> videos) {}
    public record VideoAccess(boolean accessible, boolean free, boolean individuallyPurchasable,
                              List<UUID> packageIds) {}
    public record CatalogAccess(UUID referenceId, String accessMode, boolean accessible) {}
    public record DemoPurchaseRequest(String productType, UUID productId) {}
    public record PurchaseView(UUID purchaseId, String productType, UUID productId,
                               int amountKrw, String status, List<UUID> referenceIds) {}
    public record SaleView(UUID purchaseId, String productType, UUID productId,
        String title, int amountKrw, String status, java.time.OffsetDateTime createdAt) {}

    private final JdbcTemplate db;
    private final CurrentMember current;
    private final boolean demoEnabled;

    public CommerceService(JdbcTemplate db, CurrentMember current,
        @Value("${motionbook.purchases.demo-enabled:false}") boolean demoEnabled) {
        this.db = db;
        this.current = current;
        this.demoEnabled = demoEnabled;
    }

    private static ApiException error(HttpStatus status, String message) {
        return new ApiException(status, message);
    }

    public UUID expert(HttpServletRequest request) {
        return current.requireRole(request, "EXPERT").memberId();
    }

    private boolean isAdmin(HttpServletRequest request) {
        try { return "ADMIN".equals(current.require(request).role()); }
        catch (org.springframework.web.server.ResponseStatusException e) { return false; }
    }

    private UUID optionalMember(HttpServletRequest request) {
        try { return current.require(request).memberId(); }
        catch (org.springframework.web.server.ResponseStatusException exception) { return null; }
    }

    public void requireVideoOwner(UUID id, HttpServletRequest request) {
        UUID user = expert(request);
        Integer count = isAdmin(request)
            ? db.queryForObject("SELECT count(*) FROM reference_videos WHERE reference_id = ?",
                Integer.class, id)
            : db.queryForObject(
                "SELECT count(*) FROM reference_videos WHERE reference_id = ? AND expert_id = ?",
                Integer.class, id, user);
        if (count == null || count == 0) throw error(HttpStatus.FORBIDDEN, "본인 영상만 관리할 수 있습니다.");
    }

    public void draftAfterUpload(UUID id) {
        db.update("UPDATE reference_videos SET publication_status='DRAFT', updated_at=now() WHERE reference_id=?", id);
    }

    @Transactional
    public void publishVideo(UUID id, HttpServletRequest request) {
        requireVideoOwner(id, request);
        Map<String,Object> row = db.queryForMap(
            "SELECT processing_status,hidden,price_krw,access_mode FROM reference_videos WHERE reference_id=?", id);
        if (!"READY".equals(row.get("processing_status")) || Boolean.TRUE.equals(row.get("hidden")))
            throw error(HttpStatus.CONFLICT, "YOLO 처리가 완료된 영상만 공개할 수 있습니다.");
        String mode = (String)row.get("access_mode");
        if ("FREE".equals(mode) && ((Number)row.get("price_krw")).intValue() > 0) mode = "INDIVIDUAL";
        db.update("UPDATE reference_videos SET publication_status='PUBLISHED',access_mode=?,updated_at=now() WHERE reference_id=?",
            mode, id);
    }

    @Transactional
    public void setVideoPublication(UUID id, boolean published, HttpServletRequest request) {
        requireVideoOwner(id, request);
        Integer usedInPackage = db.queryForObject(
            "SELECT count(*) FROM video_package_items WHERE reference_id=?", Integer.class, id);
        if (usedInPackage != null && usedInPackage > 0)
            throw error(HttpStatus.CONFLICT, "패키지에 포함된 영상은 패키지에서 관리해 주세요.");
        if (!published && hasPurchaseGrants(id))
            throw error(HttpStatus.CONFLICT, "구매 이력이 있는 영상은 비공개로 변경할 수 없습니다.");
        db.update("UPDATE reference_videos SET publication_status=?,updated_at=now() WHERE reference_id=?",
            published ? "PUBLISHED" : "DRAFT", id);
    }

    @Transactional
    public void setIndividualSale(UUID id, int price, HttpServletRequest request) {
        requireVideoOwner(id, request);
        if (price < 0) throw error(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
        String mode = price == 0 ? "FREE" : "INDIVIDUAL";
        Integer inPackage = db.queryForObject("""
            SELECT count(*) FROM video_package_items i JOIN video_packages p ON p.package_id=i.package_id
            WHERE i.reference_id=? AND p.publication_status='PUBLISHED'
            """, Integer.class, id);
        if (inPackage != null && inPackage > 0) mode = price == 0 ? "PACKAGE_ONLY" : "BOTH";
        db.update("UPDATE reference_videos SET price_krw=?,access_mode=?,updated_at=now() WHERE reference_id=?",
            price, mode, id);
    }

    public boolean isPublished(UUID id) {
        Integer count = db.queryForObject("""
            SELECT count(*) FROM reference_videos
            WHERE reference_id=? AND publication_status='PUBLISHED'
              AND processing_status='READY' AND hidden=false
            """, Integer.class, id);
        return count != null && count > 0;
    }

    public boolean hasPurchaseGrants(UUID id) {
        Integer count = db.queryForObject(
            "SELECT count(*) FROM purchase_video_grants WHERE reference_id=?", Integer.class, id);
        return count != null && count > 0;
    }

    public void ensureVideoDeletable(UUID id) {
        Integer refs = db.queryForObject(
            "SELECT count(*) FROM video_package_items WHERE reference_id=?", Integer.class, id);
        if ((refs != null && refs > 0) || hasPurchaseGrants(id))
            throw error(HttpStatus.CONFLICT, "패키지에 포함되거나 구매된 영상은 삭제할 수 없습니다. 판매를 중단해 주세요.");
    }

    public List<Map<String,Object>> myVideoStatus(HttpServletRequest request) {
        UUID owner = expert(request);
        String query = """
            SELECT reference_id,title,processing_status,publication_status,access_mode,
                filming_direction,price_krw,hidden
            FROM reference_videos
            """;
        if (isAdmin(request))
            return db.queryForList(query + " ORDER BY created_at DESC");
        return db.queryForList(query + " WHERE expert_id=? ORDER BY created_at DESC", owner);
    }

    public List<PackageView> publicPackages(UUID expertId) {
        String sql = expertId == null
            ? "SELECT package_id FROM video_packages WHERE publication_status='PUBLISHED' ORDER BY created_at DESC"
            : "SELECT package_id FROM video_packages WHERE publication_status='PUBLISHED' AND expert_id=? ORDER BY created_at DESC";
        List<UUID> ids = expertId == null
            ? db.query(sql, (rs,n)->rs.getObject(1, UUID.class))
            : db.query(sql, (rs,n)->rs.getObject(1, UUID.class), expertId);
        return ids.stream().map(this::loadPackage).toList();
    }

    public List<PackageView> myPackages(HttpServletRequest request) {
        UUID owner = expert(request);
        List<UUID> ids = isAdmin(request)
            ? db.query("SELECT package_id FROM video_packages ORDER BY created_at DESC",
                (rs,n)->(UUID)rs.getObject(1))
            : db.query("SELECT package_id FROM video_packages WHERE expert_id=? ORDER BY created_at DESC",
                (rs,n)->(UUID)rs.getObject(1), owner);
        return ids.stream().map(this::loadPackage).toList();
    }

    public PackageView publicPackage(UUID id, HttpServletRequest request) {
        PackageView item = loadPackage(id);
        if ("PUBLISHED".equals(item.publicationStatus())) return item;
        UUID member = optionalMember(request);
        if (isAdmin(request) || (member != null &&
            (member.equals(item.expertId()) || hasPackagePurchase(member, id)))) return item;
        throw error(HttpStatus.NOT_FOUND, "패키지를 찾을 수 없습니다.");
    }

    private PackageView loadPackage(UUID id) {
        List<PackageView> results = db.query("""
            SELECT package_id,expert_id,title,description,price_krw,publication_status
            FROM video_packages WHERE package_id=?
            """, (rs,n)->new PackageView(
                rs.getObject("package_id",UUID.class), rs.getObject("expert_id",UUID.class),
                rs.getString("title"), rs.getString("description"),rs.getInt("price_krw"),
                rs.getString("publication_status"), List.of()), id);
        if (results.isEmpty()) throw error(HttpStatus.NOT_FOUND,"패키지를 찾을 수 없습니다.");
        PackageView p = results.get(0);
        List<VideoItem> videos = db.query("""
            SELECT v.reference_id,v.title,v.processing_status,v.filming_direction,i.sort_order
            FROM video_package_items i JOIN reference_videos v ON v.reference_id=i.reference_id
            WHERE i.package_id=? ORDER BY i.sort_order
            """,(rs,n)->new VideoItem(rs.getObject("reference_id",UUID.class),
                rs.getString("title"),rs.getString("processing_status"),
                rs.getString("filming_direction"),rs.getInt("sort_order")),id);
        return new PackageView(p.packageId(),p.expertId(),p.title(),p.description(),
            p.priceKrw(),p.publicationStatus(),videos);
    }

    private void validateRequest(PackageRequest body, UUID expertId, boolean admin) {
        if (body == null || body.title() == null || body.title().isBlank() || body.title().length() > 120)
            throw error(HttpStatus.BAD_REQUEST,"패키지 이름은 1~120자여야 합니다.");
        if (body.description() != null && body.description().length() > 2000)
            throw error(HttpStatus.BAD_REQUEST,"패키지 설명은 최대 2000자입니다.");
        if (body.priceKrw() == null || body.priceKrw() < 0)
            throw error(HttpStatus.BAD_REQUEST,"가격은 0원 이상이어야 합니다.");
        if (body.referenceIds() == null || body.referenceIds().isEmpty() || body.referenceIds().size() > 50
            || new HashSet<>(body.referenceIds()).size()!=body.referenceIds().size()
            || body.referenceIds().contains(null))
            throw error(HttpStatus.BAD_REQUEST,"중복 없이 1~50개 영상을 선택해야 합니다.");
        for (UUID id: body.referenceIds()) {
            Integer count=db.queryForObject("""
                SELECT count(*) FROM reference_videos WHERE reference_id=?
                """ + (admin ? "" : " AND expert_id=?"),Integer.class,
                admin ? new Object[]{id} : new Object[]{id,expertId});
            if (count==null || count==0)
                throw error(HttpStatus.FORBIDDEN,"본인이 등록한 영상만 패키지에 넣을 수 있습니다.");
        }
    }

    @Transactional
    public PackageView create(PackageRequest body,HttpServletRequest request) {
        UUID owner=expert(request);
        validateRequest(body,owner,isAdmin(request));
        UUID id=UUID.randomUUID();
        db.update("""
            INSERT INTO video_packages(package_id,expert_id,title,description,price_krw)
            VALUES(?,?,?,?,?)
            """,id,owner,body.title().trim(),body.description()==null?"":body.description().trim(),body.priceKrw());
        saveItems(id,body.referenceIds());
        return loadPackage(id);
    }

    @Transactional
    public PackageView update(UUID id,PackageRequest body,HttpServletRequest request) {
        requirePackageOwner(id,request);
        if (hasAnyPurchase("PACKAGE",id))
            throw error(HttpStatus.CONFLICT,"판매된 패키지의 구성은 변경할 수 없습니다. 새 패키지를 만들어 주세요.");
        validateRequest(body,expert(request),isAdmin(request));
        List<UUID> previousVideoIds = db.query("""
            SELECT reference_id FROM video_package_items
            WHERE package_id=? ORDER BY sort_order
            """, (rs,n)->rs.getObject(1,UUID.class), id);
        boolean sameVideoIds = previousVideoIds.equals(body.referenceIds());
        db.update("""
            UPDATE video_packages SET title=?,description=?,price_krw=?,
                publication_status=CASE WHEN ? THEN publication_status ELSE 'DRAFT' END,
                updated_at=now() WHERE package_id=?
            """,body.title().trim(),body.description()==null?"":body.description().trim(),
            body.priceKrw(),sameVideoIds,id);
        if (!sameVideoIds) {
            db.update("DELETE FROM video_package_items WHERE package_id=?",id);
            saveItems(id,body.referenceIds());
        }
        return loadPackage(id);
    }

    private void saveItems(UUID id,List<UUID> videos) {
        for (int i=0;i<videos.size();i++)
            db.update("INSERT INTO video_package_items(package_id,reference_id,sort_order) VALUES(?,?,?)",
                id,videos.get(i),i);
    }

    @Transactional
    public PackageView changePrice(UUID id, int priceKrw, HttpServletRequest request) {
        requirePackageOwner(id, request);
        if (priceKrw < 0) throw error(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
        db.update("UPDATE video_packages SET price_krw=?,updated_at=now() WHERE package_id=?",
            priceKrw, id);
        return loadPackage(id);
    }

    public void requireOwnedPackage(UUID id, HttpServletRequest request) {
        requirePackageOwner(id, request);
    }

    private void requirePackageOwner(UUID id,HttpServletRequest request) {
        UUID owner=expert(request);
        Integer count=isAdmin(request)
            ? db.queryForObject("SELECT count(*) FROM video_packages WHERE package_id=?",
                Integer.class,id)
            : db.queryForObject(
                "SELECT count(*) FROM video_packages WHERE package_id=? AND expert_id=?",
                Integer.class,id,owner);
        if(count==null || count==0) throw error(HttpStatus.FORBIDDEN,"본인 패키지만 관리할 수 있습니다.");
    }

    @Transactional
    public PackageView publish(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        PackageView p=loadPackage(id);
        if(p.videos().isEmpty()) throw error(HttpStatus.CONFLICT,"패키지에 영상을 추가해 주세요.");
        for(VideoItem video:p.videos()) {
            Map<String,Object> row=db.queryForMap(
                "SELECT processing_status,hidden,price_krw,access_mode FROM reference_videos WHERE reference_id=?",
                video.referenceId());
            if(!"READY".equals(row.get("processing_status")) || Boolean.TRUE.equals(row.get("hidden")))
                throw error(HttpStatus.CONFLICT,"영상 분석이 완료된 후 판매할 수 있습니다: "+video.title());
            String mode=(String)row.get("access_mode");
            if ("FREE".equals(mode)) {
                String status = db.queryForObject(
                    "SELECT publication_status FROM reference_videos WHERE reference_id=?",
                    String.class, video.referenceId());
                int individualPrice = ((Number) row.get("price_krw")).intValue();
                mode = "PUBLISHED".equals(status) ? "FREE"
                    : (individualPrice > 0 ? "BOTH" : "PACKAGE_ONLY");
            }
            else if("INDIVIDUAL".equals(mode)) mode="BOTH";
            db.update("""
                UPDATE reference_videos SET access_mode=?,publication_status='PUBLISHED',updated_at=now()
                WHERE reference_id=?
                """,mode,video.referenceId());
        }
        db.update("UPDATE video_packages SET publication_status='PUBLISHED',updated_at=now() WHERE package_id=?",id);
        return loadPackage(id);
    }

    @Transactional
    public PackageView archive(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        db.update("UPDATE video_packages SET publication_status='ARCHIVED',updated_at=now() WHERE package_id=?",id);
        return loadPackage(id);
    }

    @Transactional
    public void deletePackage(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        Integer purchaseCount=db.queryForObject(
            "SELECT count(*) FROM purchases WHERE product_type='PACKAGE' AND product_id=?",
            Integer.class,id);
        if (purchaseCount != null && purchaseCount > 0)
            throw error(HttpStatus.CONFLICT,"구매 이력이 있는 패키지는 삭제할 수 없습니다.");
        db.update("DELETE FROM video_packages WHERE package_id=?",id);
    }

    private boolean hasAnyPurchase(String type,UUID id) {
        Integer count=db.queryForObject("""
            SELECT count(*) FROM purchases WHERE product_type=? AND product_id=?
             AND status IN ('PAID','DEMO_GRANTED')
            """,Integer.class,type,id);
        return count!=null && count>0;
    }
    private boolean hasPackagePurchase(UUID member, UUID id) {
        Integer count=db.queryForObject("""
            SELECT count(*) FROM purchases WHERE buyer_id=? AND product_type='PACKAGE'
              AND product_id=? AND status IN ('PAID','DEMO_GRANTED')
            """,Integer.class,member,id);
        return count!=null && count>0;
    }

    public List<CatalogAccess> catalogAccess(HttpServletRequest request) {
        UUID member = optionalMember(request);
        return db.query("""
            SELECT reference_id, access_mode FROM reference_videos
            WHERE publication_status='PUBLISHED' AND processing_status='READY' AND hidden=false
            """, (rs,n)->{
                UUID id = rs.getObject("reference_id",UUID.class);
                String mode = rs.getString("access_mode");
                return new CatalogAccess(id, mode,
                    "FREE".equals(mode) || belongsToFreePackage(id) || isAdmin(request) ||
                    (member != null && hasGrant(id, member)));
            });
    }

    private boolean belongsToFreePackage(UUID id) {
        Integer count = db.queryForObject("""
            SELECT count(*) FROM video_package_items item
            JOIN video_packages p ON p.package_id=item.package_id
            WHERE item.reference_id=? AND p.publication_status='PUBLISHED' AND p.price_krw=0
            """, Integer.class, id);
        return count != null && count > 0;
    }

    public VideoAccess access(UUID id,HttpServletRequest request) {
        if(!isPublished(id)) throw error(HttpStatus.NOT_FOUND,"공개된 영상이 아닙니다.");
        Map<String,Object> row=db.queryForMap(
            "SELECT access_mode,price_krw FROM reference_videos WHERE reference_id=?",id);
        boolean free="FREE".equals(row.get("access_mode")) || belongsToFreePackage(id);
        UUID member=optionalMember(request);
        boolean allowed=free || isAdmin(request) || (member!=null && hasGrant(id,member));
        List<UUID> packages=db.query("""
            SELECT p.package_id FROM video_packages p
             JOIN video_package_items i ON i.package_id=p.package_id
            WHERE i.reference_id=? AND p.publication_status='PUBLISHED'
            ORDER BY p.created_at DESC
            """,(rs,n)->rs.getObject(1,UUID.class),id);
        return new VideoAccess(allowed,free,
            ("INDIVIDUAL".equals(row.get("access_mode")) || "BOTH".equals(row.get("access_mode")))
            && ((Number)row.get("price_krw")).intValue()>0, packages);
    }

    public void requirePackageVideoAccess(UUID packageId, UUID videoId, HttpServletRequest request) {
        Map<String,Object> row;
        try {
            row = db.queryForMap("""
                SELECT p.expert_id,p.price_krw,p.publication_status,v.processing_status,v.hidden
                FROM video_packages p
                JOIN video_package_items i ON i.package_id=p.package_id
                JOIN reference_videos v ON v.reference_id=i.reference_id
                WHERE p.package_id=? AND i.reference_id=?
                """, packageId, videoId);
        } catch (org.springframework.dao.EmptyResultDataAccessException missing) {
            throw error(HttpStatus.NOT_FOUND, "패키지에 포함된 영상이 아닙니다.");
        }
        if (!"READY".equals(row.get("processing_status")) || Boolean.TRUE.equals(row.get("hidden")))
            throw error(HttpStatus.NOT_FOUND, "재생할 수 없는 영상입니다.");
        UUID viewer = optionalMember(request);
        if (isAdmin(request) || (viewer != null && viewer.equals(row.get("expert_id")))) return;
        if (!"PUBLISHED".equals(row.get("publication_status")))
            throw error(HttpStatus.NOT_FOUND, "판매 중인 패키지가 아닙니다.");
        if (((Number) row.get("price_krw")).intValue() == 0) return;
        if (viewer == null || !hasGrant(videoId, viewer))
            throw error(HttpStatus.FORBIDDEN, "패키지 구매 후 영상을 시청할 수 있습니다.");
    }

    public void requireVideoAccess(UUID id,HttpServletRequest request) {
        if(!access(id,request).accessible())
            throw error(HttpStatus.FORBIDDEN,"영상 시청과 자세 비교를 위해 구매가 필요합니다.");
    }

    private boolean hasGrant(UUID referenceId, UUID member) {
        Integer count=db.queryForObject("""
            SELECT count(*) FROM purchase_video_grants g
            JOIN purchases p ON p.purchase_id=g.purchase_id
            WHERE g.reference_id=? AND p.buyer_id=?
              AND g.revoked_at IS NULL AND p.status IN ('PAID','DEMO_GRANTED')
            """,Integer.class,referenceId,member);
        return count!=null && count>0;
    }

    @Transactional
    public PurchaseView demoBuy(DemoPurchaseRequest body,HttpServletRequest request) {
        if(!demoEnabled) throw error(HttpStatus.FORBIDDEN,"테스트 구매는 개발 환경에서만 허용합니다.");
        if(!"1".equals(request.getHeader("X-MotionBook-Auth")))
            throw error(HttpStatus.FORBIDDEN,"유효하지 않은 요청입니다.");
        UUID buyer=current.require(request).memberId();
        if(body==null || body.productId()==null ||
           !List.of("VIDEO","PACKAGE").contains(body.productType()))
            throw error(HttpStatus.BAD_REQUEST,"구매 상품을 확인해 주세요.");
        int amount;
        List<UUID> videos;
        if("VIDEO".equals(body.productType())) {
            VideoAccess info=access(body.productId(),request);
            if(!info.individuallyPurchasable())
                throw error(HttpStatus.CONFLICT,"개별 구매 가능한 영상이 아닙니다.");
            amount=db.queryForObject("SELECT price_krw FROM reference_videos WHERE reference_id=?",
                Integer.class,body.productId());
            videos=List.of(body.productId());
        } else {
            PackageView p=loadPackage(body.productId());
            if(!"PUBLISHED".equals(p.publicationStatus()))
                throw error(HttpStatus.CONFLICT,"현재 판매 중인 패키지가 아닙니다.");
            amount=p.priceKrw();
            videos=p.videos().stream().map(VideoItem::referenceId).toList();
        }
        UUID purchaseId=UUID.randomUUID();
        db.update("""
            INSERT INTO purchases(purchase_id,buyer_id,product_type,product_id,amount_krw,status)
            VALUES(?,?,?,?,?,'DEMO_GRANTED')
            ON CONFLICT(buyer_id,product_type,product_id) DO NOTHING
            """,purchaseId,buyer,body.productType(),body.productId(),amount);
        UUID actual=db.queryForObject("""
            SELECT purchase_id FROM purchases WHERE buyer_id=? AND product_type=? AND product_id=?
            """,UUID.class,buyer,body.productType(),body.productId());
        for(UUID ref:videos) {
            db.update("""
                INSERT INTO purchase_video_grants(purchase_id,reference_id)
                VALUES(?,?) ON CONFLICT(purchase_id,reference_id) DO NOTHING
                """,actual,ref);
        }
        return loadPurchase(actual);
    }

    private PurchaseView loadPurchase(UUID id) {
        Map<String,Object> p=db.queryForMap("SELECT * FROM purchases WHERE purchase_id=?",id);
        List<UUID> vids=db.query("SELECT reference_id FROM purchase_video_grants WHERE purchase_id=?",
            (rs,n)->rs.getObject(1,UUID.class),id);
        return new PurchaseView((UUID)p.get("purchase_id"),(String)p.get("product_type"),
            (UUID)p.get("product_id"),((Number)p.get("amount_krw")).intValue(),
            (String)p.get("status"),vids);
    }

    public List<SaleView> mySales(HttpServletRequest request) {
        UUID seller = expert(request);
        String filter = isAdmin(request) ? "" :
            "WHERE (p.product_type='PACKAGE' AND pk.expert_id=?) " +
            "OR (p.product_type='VIDEO' AND v.expert_id=?) ";
        String sql = """
            SELECT p.purchase_id,p.product_type,p.product_id,p.amount_krw,p.status,
                   p.created_at, COALESCE(pk.title,v.title) AS product_title
            FROM purchases p
            LEFT JOIN video_packages pk ON p.product_type='PACKAGE' AND p.product_id=pk.package_id
            LEFT JOIN reference_videos v ON p.product_type='VIDEO' AND p.product_id=v.reference_id
            """ + filter + "ORDER BY p.created_at DESC";
        var mapper = (org.springframework.jdbc.core.RowMapper<SaleView>)(rs,n)->new SaleView(
                rs.getObject("purchase_id",UUID.class),rs.getString("product_type"),
                rs.getObject("product_id",UUID.class),rs.getString("product_title"),
                rs.getInt("amount_krw"),rs.getString("status"),
                rs.getObject("created_at",java.time.OffsetDateTime.class));
        return isAdmin(request) ? db.query(sql,mapper) : db.query(sql,mapper,seller,seller);
    }

    public List<PurchaseView> myPurchases(HttpServletRequest request) {
        UUID buyer=current.require(request).memberId();
        return db.query("SELECT purchase_id FROM purchases WHERE buyer_id=? ORDER BY created_at DESC",
            (rs,n)->rs.getObject(1,UUID.class),buyer).stream().map(this::loadPurchase).toList();
    }
}
