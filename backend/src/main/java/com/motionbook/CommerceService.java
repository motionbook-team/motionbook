package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import java.nio.file.*;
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
                              int priceKrw, String publicationStatus, List<VideoItem> videos, boolean purchasable) {}
    public record VideoAccess(boolean accessible, boolean free, boolean individuallyPurchasable,
                              List<UUID> packageIds, boolean squatPrecisionProfileReady) {}
    public record CatalogAccess(UUID referenceId, String accessMode, boolean accessible) {}
    public record PurchaseView(UUID purchaseId, String productType, UUID productId,
                               int amountKrw, String status, List<UUID> referenceIds) {}
    public record SaleView(UUID purchaseId, String productType, UUID productId,
        String title, int amountKrw, String status, java.time.OffsetDateTime createdAt) {}

    private final JdbcTemplate db;
    private final CurrentMember current;
    private final ExpertActivityAccess expertActivity;
    private final PurchaseRepository products;
    @Value("${motionbook.upload-dir:uploads}")
    private String uploadDir = "uploads";

    public CommerceService(JdbcTemplate db, CurrentMember current, ExpertActivityAccess expertActivity, PurchaseRepository products) {
        this.db = db;
        this.current = current;
        this.expertActivity = expertActivity;
        this.products = products;
    }

    private static ApiException error(HttpStatus status, String message) {
        return new ApiException(status, message);
    }

    public UUID expert(HttpServletRequest request) {
        return expertActivity.require(request).memberId();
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
        requireStandaloneVideo(id);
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
        requireStandaloneVideo(id);
        if (!published && hasPurchaseGrants(id))
            throw error(HttpStatus.CONFLICT,
                "\uad6c\ub9e4 \uc774\ub825\uc774 \uc788\ub294 \uc601\uc0c1\uc740 \ube44\uacf5\uac1c\ub85c \ubcc0\uacbd\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4.");
        db.update("UPDATE reference_videos SET publication_status=?,updated_at=now() WHERE reference_id=?",
            published ? "PUBLISHED" : "DRAFT", id);
    }

    @Transactional
    public void setIndividualSale(UUID id, int price, HttpServletRequest request) {
        requireVideoOwner(id, request);
        requireStandaloneVideo(id);
        if (price < 0) throw error(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
        String mode = price == 0 ? "FREE" : "INDIVIDUAL";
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

    public boolean isPackageMember(UUID referenceId) {
        Integer count = db.queryForObject(
            "SELECT count(*) FROM product_videos item JOIN products package ON package.product_id=item.product_id WHERE item.reference_id=? AND item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL",
            Integer.class, referenceId);
        return count != null && count > 0;
    }

    public Set<UUID> packageReferenceIds() {
        return new HashSet<>(db.query(
            "SELECT DISTINCT item.reference_id FROM product_videos item JOIN products package ON package.product_id=item.product_id WHERE item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL",
            (rs, row) -> rs.getObject(1, UUID.class)));
    }

    public void requireStandaloneVideo(UUID referenceId) {
        String accessMode = db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id=?",
            String.class, referenceId);
        if (isPackageMember(referenceId) || "PACKAGE_ONLY".equals(accessMode)) {
            throw error(HttpStatus.CONFLICT,
                "\ud328\ud0a4\uc9c0 \uad6c\uc131 \uc601\uc0c1\uc740 \ub2e8\uc77c \ucf58\ud150\uce20\ub85c \ud310\ub9e4\ud558\uac70\ub098 \uacf5\uac1c\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4. \ud328\ud0a4\uc9c0\uc5d0\uc11c \uad00\ub9ac\ud574 \uc8fc\uc138\uc694.");
        }
    }

    public boolean canViewReference(UUID referenceId, HttpServletRequest request) {
        if (!isPublished(referenceId)) return false;
        String accessMode = db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id=?",
            String.class, referenceId);
        if (!isPackageMember(referenceId) && !"PACKAGE_ONLY".equals(accessMode)) return true;
        UUID viewer = optionalMember(request);
        return isAdmin(request) || (viewer != null && hasGrant(referenceId, viewer));
    }

    public boolean hasPurchaseGrants(UUID id) {
        Integer count = db.queryForObject("""
            SELECT count(*) FROM purchases p
            JOIN product_videos pv ON pv.product_id=p.product_id
            WHERE pv.reference_id=? AND p.status='COMPLETED'
            """, Integer.class, id);
        return count != null && count > 0;
    }

    public void ensureVideoDeletable(UUID id) {
        Integer refs = db.queryForObject(
            "SELECT count(*) FROM product_videos item JOIN products package ON package.product_id=item.product_id WHERE item.reference_id=? AND item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL", Integer.class, id);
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
            ? "SELECT product_id FROM products WHERE expert_id IS NOT NULL AND publication_status='PUBLISHED' ORDER BY package_created_at DESC"
            : "SELECT product_id FROM products WHERE expert_id IS NOT NULL AND publication_status='PUBLISHED' AND expert_id=? ORDER BY package_created_at DESC";
        List<UUID> ids = expertId == null
            ? db.query(sql, (rs,n)->rs.getObject(1, UUID.class))
            : db.query(sql, (rs,n)->rs.getObject(1, UUID.class), expertId);
        return ids.stream().map(this::loadPackage).toList();
    }

    public List<PackageView> myPackages(HttpServletRequest request) {
        UUID owner = expert(request);
        List<UUID> ids = isAdmin(request)
            ? db.query("SELECT product_id FROM products WHERE expert_id IS NOT NULL ORDER BY package_created_at DESC",
                (rs,n)->(UUID)rs.getObject(1))
            : db.query("SELECT product_id FROM products WHERE expert_id IS NOT NULL AND expert_id=? ORDER BY package_created_at DESC",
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
            SELECT product_id AS package_id,expert_id,title,description,price_krw,publication_status
            FROM products WHERE product_id=? AND expert_id IS NOT NULL
            """, (rs,n)->new PackageView(
                rs.getObject("package_id",UUID.class), rs.getObject("expert_id",UUID.class),
                rs.getString("title"), rs.getString("description"),rs.getInt("price_krw"),
                rs.getString("publication_status"), List.of(), false), id);
        if (results.isEmpty()) throw error(HttpStatus.NOT_FOUND,"패키지를 찾을 수 없습니다.");
        PackageView p = results.get(0);
        List<VideoItem> videos = db.query("""
            SELECT v.reference_id,v.title,v.processing_status,v.filming_direction,i.sort_order
            FROM product_videos i JOIN products p ON p.product_id=i.product_id AND p.expert_id IS NOT NULL
            JOIN reference_videos v ON v.reference_id=i.reference_id
            WHERE i.product_id=? AND i.sort_order IS NOT NULL ORDER BY i.sort_order
            """,(rs,n)->new VideoItem(rs.getObject("reference_id",UUID.class),
                rs.getString("title"),rs.getString("processing_status"),
                rs.getString("filming_direction"),rs.getInt("sort_order")),id);
        return new PackageView(p.packageId(),p.expertId(),p.title(),p.description(),
            p.priceKrw(),p.publicationStatus(),videos,
            !videos.isEmpty() && products.packageOfferAvailable(id)
                && expertActivity.hasActiveQualification(p.expertId()));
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
            || body.referenceIds().stream().anyMatch(Objects::isNull))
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
        if (!products.lockReferences(body.referenceIds()))
            throw error(HttpStatus.NOT_FOUND,"연결할 영상을 찾을 수 없습니다.");
        lockProductRows(products.existingSingleProductIds(body.referenceIds()));
        UUID id=UUID.randomUUID();

        // Check the writer before inserting the new product.
        requireActiveWriter(owner);
        db.update("""
            INSERT INTO products(product_id,expert_id,title,description,price_krw,sale_active,publication_status,package_created_at,package_updated_at)
            VALUES(?,?,?,?,?,false,'DRAFT',now(),now())
            """,id,owner,body.title().trim(),body.description()==null?"":body.description().trim(),body.priceKrw());
        saveItems(id,body.referenceIds());
        return loadPackage(id);
    }

    @Transactional
    public PackageView update(UUID id,PackageRequest body,HttpServletRequest request) {
        requirePackageOwner(id,request);
        if (hasActivePurchase(id))
            throw error(HttpStatus.CONFLICT,"판매된 패키지의 구성은 변경할 수 없습니다. 새 패키지를 만들어 주세요.");
        UUID writer=expert(request);
        validateRequest(body,writer,isAdmin(request));
        lockPackageWrite(id,writer,body.referenceIds());
        // A purchase may have committed while we waited for the product lock.
        if (hasActivePurchase(id))
            throw error(HttpStatus.CONFLICT,"판매된 패키지의 구성은 변경할 수 없습니다. 새 패키지를 만들어 주세요.");
        List<UUID> previousVideoIds = db.query("""
            SELECT reference_id FROM product_videos
            WHERE product_id=? AND sort_order IS NOT NULL ORDER BY sort_order
            """, (rs,n)->rs.getObject(1,UUID.class), id);
        boolean sameVideoIds = previousVideoIds.equals(body.referenceIds());
        db.update("""
            UPDATE products SET title=?,description=?,price_krw=?,
                publication_status=CASE WHEN ? THEN publication_status ELSE 'DRAFT' END,
                package_updated_at=now() WHERE product_id=? AND expert_id IS NOT NULL
            """,body.title().trim(),body.description()==null?"":body.description().trim(),
            body.priceKrw(),sameVideoIds,id);
        if (!sameVideoIds) {
            db.update("UPDATE products SET sale_active=false WHERE product_id=?",id);
            db.update("DELETE FROM product_videos WHERE product_id=?",id);
            saveItems(id,body.referenceIds());
        }
        syncPackageSale(id);
        return loadPackage(id);
    }

    private void saveItems(UUID id,List<UUID> videos) {
        for (int i=0;i<videos.size();i++) {
            UUID referenceId = videos.get(i);
            db.update("""
                UPDATE reference_videos
                SET price_krw=0, access_mode='PACKAGE_ONLY', updated_at=now()
                WHERE reference_id=?
                """, referenceId);
            db.update("""
                UPDATE products product SET sale_active=false
                WHERE EXISTS (
                    SELECT 1 FROM product_videos item
                    WHERE item.product_id=product.product_id AND item.reference_id=?
                )
                AND NOT EXISTS (
                    SELECT 1 FROM products package
                    WHERE package.product_id=product.product_id AND package.expert_id IS NOT NULL
                )
                AND (
                    SELECT count(*) FROM product_videos item
                    WHERE item.product_id=product.product_id
                )=1
                """, referenceId);
            db.update("INSERT INTO product_videos(product_id,reference_id,sort_order) VALUES(?,?,?)", id,referenceId,i);
        }
    }

    private void syncPackageSale(UUID id) {
        db.update("""
            UPDATE products SET sale_active=EXISTS(
                SELECT 1 FROM products
                WHERE product_id=? AND expert_id IS NOT NULL AND publication_status='PUBLISHED' AND price_krw>0
            ) WHERE product_id=?
            """,id,id);
    }

    @Transactional
    public PackageView changePrice(UUID id, int priceKrw, HttpServletRequest request) {
        requirePackageOwner(id, request);
        lockPackageWrite(id,current.require(request).memberId(),List.of());
        if (priceKrw < 0) throw error(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
        db.update("UPDATE products SET price_krw=?,package_updated_at=now() WHERE product_id=? AND expert_id IS NOT NULL",
            priceKrw, id);
        syncPackageSale(id);
        return loadPackage(id);
    }

    private void requireActiveWriter(UUID writer) {
        // Check the authenticated actor, not the package seller or included video owners.
        if (!products.lockSellerQualification(writer) || !expertActivity.hasActiveQualification(writer)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "접근 권한이 없습니다.");
        }
    }

    private void lockPackageWrite(UUID id, UUID writer, List<UUID> requestedReferences) {
        List<UUID> before=products.referenceIds(id);
        List<UUID> references=new ArrayList<>(before);
        references.addAll(requestedReferences);
        if (!products.lockReferences(references))
            throw error(HttpStatus.NOT_FOUND,"연결된 영상을 찾을 수 없습니다.");
        List<UUID> productIds=new ArrayList<>(products.existingSingleProductIds(requestedReferences));
        productIds.add(id);
        lockProductRows(productIds);
        // Do not discover and lock a new reference after the product lock: rollback and retry instead.
        if (!new HashSet<>(before).equals(new HashSet<>(products.referenceIds(id))))
            throw error(HttpStatus.CONFLICT,"패키지 구성이 변경되었습니다. 다시 조회해 주세요.");
        requireActiveWriter(writer);
    }

    private void lockProductRows(List<UUID> productIds) {
        for (UUID productId : productIds.stream().distinct()
                .sorted(java.util.Comparator.comparing(UUID::toString)).toList()) {
            if (products.lockProduct(productId).isEmpty())
                throw error(HttpStatus.NOT_FOUND,"상품을 찾을 수 없습니다.");
        }
    }

    public void requireOwnedPackage(UUID id, HttpServletRequest request) {
        requirePackageOwner(id, request);
    }

    private void requirePackageOwner(UUID id,HttpServletRequest request) {
        UUID owner=expert(request);
        Integer count=isAdmin(request)
            ? db.queryForObject("SELECT count(*) FROM products WHERE product_id=? AND expert_id IS NOT NULL",
                Integer.class,id)
            : db.queryForObject(
                "SELECT count(*) FROM products WHERE product_id=? AND expert_id IS NOT NULL AND expert_id=?",
                Integer.class,id,owner);
        if(count==null || count==0) throw error(HttpStatus.FORBIDDEN,"본인 패키지만 관리할 수 있습니다.");
    }

    @Transactional
    public PackageView publish(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        lockPackageWrite(id,current.require(request).memberId(),List.of());
        PackageView p=loadPackage(id);
        if(p.videos().isEmpty()) throw error(HttpStatus.CONFLICT,"패키지에 영상을 추가해 주세요.");
        for(VideoItem video:p.videos()) {
            Map<String,Object> row=db.queryForMap(
                "SELECT processing_status,hidden,price_krw,access_mode FROM reference_videos WHERE reference_id=?",
                video.referenceId());
            if(!"READY".equals(row.get("processing_status")) || Boolean.TRUE.equals(row.get("hidden")))
                throw error(HttpStatus.CONFLICT,"영상 분석이 완료된 후 판매할 수 있습니다: "+video.title());
            db.update("""
                UPDATE reference_videos
                SET price_krw=0, access_mode='PACKAGE_ONLY',
                    publication_status='PUBLISHED', updated_at=now()
                WHERE reference_id=?
                """, video.referenceId());
        }
        db.update("UPDATE products SET publication_status='PUBLISHED',package_updated_at=now() WHERE product_id=? AND expert_id IS NOT NULL",id);
        syncPackageSale(id);
        return loadPackage(id);
    }

    @Transactional
    public PackageView archive(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        lockPackageWrite(id,current.require(request).memberId(),List.of());
        db.update("UPDATE products SET publication_status='ARCHIVED',package_updated_at=now() WHERE product_id=? AND expert_id IS NOT NULL",id);
        syncPackageSale(id);
        return loadPackage(id);
    }

    @Transactional
    public void deletePackage(UUID id,HttpServletRequest request) {
        requirePackageOwner(id,request);
        lockPackageWrite(id,current.require(request).memberId(),List.of());
        Integer count=db.queryForObject("SELECT count(*) FROM purchases WHERE product_id=?",
            Integer.class,id);
        if (count != null && count > 0)
            throw error(HttpStatus.CONFLICT,"Package has purchase history and cannot be deleted.");
        db.update("DELETE FROM product_videos WHERE product_id=?",id);

        db.update("DELETE FROM products WHERE product_id=?",id);
    }

    private boolean hasActivePurchase(UUID id) {
        Integer count=db.queryForObject("""
            SELECT count(*) FROM purchases WHERE product_id=? AND status='COMPLETED'
            """,Integer.class,id);
        return count != null && count > 0;
    }

    private boolean hasPackagePurchase(UUID member, UUID id) {
        Integer count=db.queryForObject("""
            SELECT count(*) FROM purchases
            WHERE member_id=? AND product_id=? AND status='COMPLETED'
            """,Integer.class,member,id);
        return count != null && count > 0;
    }

    public List<CatalogAccess> catalogAccess(HttpServletRequest request) {
        UUID member = optionalMember(request);
        return db.query("""
            SELECT reference_id, access_mode FROM reference_videos
            WHERE publication_status='PUBLISHED' AND processing_status='READY' AND hidden=false
              AND access_mode <> 'PACKAGE_ONLY'
              AND NOT EXISTS (
                  SELECT 1 FROM product_videos item JOIN products package ON package.product_id=item.product_id
                  WHERE item.reference_id=reference_videos.reference_id AND item.sort_order IS NOT NULL AND package.expert_id IS NOT NULL
              )
            """, (rs,n)->{
                UUID id = rs.getObject("reference_id",UUID.class);
                String mode = rs.getString("access_mode");
                return new CatalogAccess(id, mode,
                    "FREE".equals(mode) || isAdmin(request) ||
                    (member != null && hasGrant(id, member)));
            });
    }

    public VideoAccess access(UUID id,HttpServletRequest request) {
        if(!isPublished(id)) throw error(HttpStatus.NOT_FOUND,"공개된 영상이 아닙니다.");
        Map<String,Object> row=db.queryForMap(
            "SELECT access_mode,price_krw,expert_id,exercise_id FROM reference_videos WHERE reference_id=?",id);
        boolean packageMember = isPackageMember(id) || "PACKAGE_ONLY".equals(row.get("access_mode"));
        boolean free = !packageMember && "FREE".equals(row.get("access_mode"));
        UUID member=optionalMember(request);
        boolean allowed=free || isAdmin(request) || (member!=null && hasGrant(id,member));
        List<UUID> packages=db.query("""
            SELECT p.product_id FROM products p
             JOIN product_videos i ON i.product_id=p.product_id AND i.sort_order IS NOT NULL
            WHERE i.reference_id=? AND p.expert_id IS NOT NULL AND p.publication_status='PUBLISHED'
            ORDER BY p.package_created_at DESC
            """,(rs,n)->rs.getObject(1,UUID.class),id);
        return new VideoAccess(allowed,free,
            !packageMember
                && ("INDIVIDUAL".equals(row.get("access_mode")) || "BOTH".equals(row.get("access_mode")))
                && ((Number)row.get("price_krw")).intValue()>0
                && products.activeSingleVideoProducts(id).size()==1
                && expertActivity.hasActiveQualification((UUID)row.get("expert_id")), packages, squatProfileReady(id, (String) row.get("exercise_id")));
    }

    private boolean squatProfileReady(UUID id, String exercise) {
        if (!"SQUAT".equals(exercise)) return false;
        Path path = Path.of(uploadDir).toAbsolutePath().normalize()
            .resolve("precision-squat-profiles").resolve(id + ".json");
        return SquatPrecisionProfileValidator.isReady(path);
    }

    public void requirePackageVideoAccess(UUID packageId, UUID videoId, HttpServletRequest request) {
        Map<String,Object> row;
        try {
            row = db.queryForMap("""
                SELECT p.expert_id,p.price_krw,p.publication_status,v.processing_status,v.hidden
                FROM products p
                JOIN product_videos i ON i.product_id=p.product_id AND i.sort_order IS NOT NULL
                JOIN reference_videos v ON v.reference_id=i.reference_id
                WHERE p.product_id=? AND p.expert_id IS NOT NULL AND i.reference_id=?
                """, packageId, videoId);
        } catch (org.springframework.dao.EmptyResultDataAccessException missing) {
            throw error(HttpStatus.NOT_FOUND, "패키지에 포함된 영상이 아닙니다.");
        }
        if (!"READY".equals(row.get("processing_status")) || Boolean.TRUE.equals(row.get("hidden")))
            throw error(HttpStatus.NOT_FOUND, "재생할 수 없는 영상입니다.");
        UUID viewer = optionalMember(request);
        if (isAdmin(request) || (viewer != null && viewer.equals(row.get("expert_id")))) return;
        if (viewer != null && hasPackagePurchase(viewer,packageId)) return;
        if (!"PUBLISHED".equals(row.get("publication_status")))
            throw error(HttpStatus.NOT_FOUND,"Package is not public.");
        if (((Number) row.get("price_krw")).intValue() == 0) return;
        throw error(HttpStatus.FORBIDDEN,"Package purchase is required.");
    }

    public void requireVideoAccess(UUID id,HttpServletRequest request) {
        if(!access(id,request).accessible())
            throw error(HttpStatus.FORBIDDEN,"영상 시청과 자세 비교를 위해 구매가 필요합니다.");
    }

    private boolean hasGrant(UUID referenceId, UUID member) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS(
                SELECT 1 FROM purchases p
                JOIN product_videos pv ON pv.product_id=p.product_id
                WHERE pv.reference_id=? AND p.member_id=? AND p.status='COMPLETED'
            )
            """,Boolean.class,referenceId,member));
    }

    public List<SaleView> mySales(HttpServletRequest request) {
        var member = current.require(request);
        boolean admin = "ADMIN".equals(member.role());
        UUID seller = member.memberId();
        String accessFilter=admin ? "" : """
            WHERE pk.expert_id=? OR EXISTS(
              SELECT 1 FROM product_videos member_pv
              JOIN reference_videos owned ON member_pv.reference_id=owned.reference_id
              WHERE member_pv.product_id=p.product_id AND owned.expert_id=?
            )
            """;
        String sql="""
            SELECT p.purchase_id,p.product_id,p.amount_krw,p.status,p.purchased_at,
                CASE WHEN pk.product_id IS NOT NULL THEN 'PACKAGE' ELSE 'VIDEO' END AS product_type,
                COALESCE(pk.title,(
                    SELECT video.title FROM product_videos pv
                    JOIN reference_videos video ON video.reference_id=pv.reference_id
                    WHERE pv.product_id=p.product_id LIMIT 1
                )) AS product_title
            FROM purchases p
            LEFT JOIN products pk ON pk.product_id=p.product_id AND pk.expert_id IS NOT NULL
            """+accessFilter+" ORDER BY p.purchased_at DESC";
        var mapper=(org.springframework.jdbc.core.RowMapper<SaleView>)(rs,n)->new SaleView(
            rs.getObject("purchase_id",UUID.class),rs.getString("product_type"),
            rs.getObject("product_id",UUID.class),rs.getString("product_title"),
            rs.getInt("amount_krw"),rs.getString("status"),
            rs.getObject("purchased_at",java.time.OffsetDateTime.class));
        return admin ? db.query(sql,mapper) : db.query(sql,mapper,seller,seller);
    }

    public List<PurchaseView> myLearning(HttpServletRequest request) {
        UUID buyer=current.require(request).memberId();
        return db.query("""
            SELECT p.purchase_id,p.product_id,p.amount_krw,p.status
            FROM purchases p WHERE p.member_id=?
            ORDER BY p.purchased_at DESC
            """,(rs,n)->{
                UUID productId=rs.getObject("product_id",UUID.class);
                boolean isPackage=Boolean.TRUE.equals(db.queryForObject(
                    "SELECT EXISTS(SELECT 1 FROM products WHERE product_id=? AND expert_id IS NOT NULL)",
                    Boolean.class,productId));
                List<UUID> references=db.query(
                    "SELECT reference_id FROM product_videos WHERE product_id=?",
                    (row,idx)->row.getObject(1,UUID.class),productId);
                return new PurchaseView(rs.getObject("purchase_id",UUID.class),
                    isPackage ? "PACKAGE" : "VIDEO",productId,rs.getInt("amount_krw"),
                    rs.getString("status"),references);
            },buyer);
    }

}
