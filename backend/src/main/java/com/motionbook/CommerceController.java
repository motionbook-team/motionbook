package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class CommerceController {
    private final CommerceService commerce;
    private void requireMutationHeader(HttpServletRequest request) {
        if (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "허용되지 않은 변경 요청입니다.");
        }
    }
    public CommerceController(CommerceService commerce) { this.commerce=commerce; }

    @GetMapping("/packages")
    public List<CommerceService.PackageView> list(@RequestParam(required=false) UUID expertId) {
        return commerce.publicPackages(expertId);
    }
    @GetMapping("/packages/{id}")
    public CommerceService.PackageView detail(@PathVariable UUID id,HttpServletRequest request) {
        return commerce.publicPackage(id,request);
    }
    @GetMapping("/experts/me/video-status")
    public List<java.util.Map<String,Object>> myVideos(HttpServletRequest request) {
        return commerce.myVideoStatus(request);
    }
    @GetMapping("/experts/me/packages")
    public List<CommerceService.PackageView> mine(HttpServletRequest request) {
        return commerce.myPackages(request);
    }
    @PostMapping("/experts/me/packages")
    @ResponseStatus(HttpStatus.CREATED)
    public CommerceService.PackageView create(@RequestBody CommerceService.PackageRequest body,
        HttpServletRequest request) {
        requireMutationHeader(request);
        return commerce.create(body,request);
    }

    @PutMapping("/experts/me/packages/{id}")
    public CommerceService.PackageView update(@PathVariable UUID id,
        @RequestBody CommerceService.PackageRequest body,HttpServletRequest request) {
        requireMutationHeader(request);
        return commerce.update(id,body,request);
    }
    @PatchMapping("/experts/me/packages/{id}/price")
    public CommerceService.PackageView packagePrice(
        @PathVariable UUID id,@RequestBody PriceRequest body,HttpServletRequest request) {
        requireMutationHeader(request);
        if(body==null || body.priceKrw()==null)
            throw new ApiException(HttpStatus.BAD_REQUEST,"판매 가격을 입력해 주세요.");
        return commerce.changePrice(id,body.priceKrw(),request);
    }

    @PostMapping("/experts/me/packages/{id}/publish")
    public CommerceService.PackageView publish(@PathVariable UUID id,HttpServletRequest request) {
        requireMutationHeader(request);
        return commerce.publish(id,request);
    }
    @DeleteMapping("/experts/me/packages/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePackage(@PathVariable UUID id,HttpServletRequest request) {
        requireMutationHeader(request);
        commerce.deletePackage(id,request);
    }

    @PostMapping("/experts/me/packages/{id}/archive")
    public CommerceService.PackageView archive(@PathVariable UUID id,HttpServletRequest request) {
        requireMutationHeader(request);
        return commerce.archive(id,request);
    }
    @PostMapping("/experts/me/references/{id}/publish")
    public void publishVideo(@PathVariable UUID id,HttpServletRequest request) {
        requireMutationHeader(request);
        commerce.publishVideo(id,request);
    }
    public record PublicationRequest(Boolean published) {}
    @PutMapping("/experts/me/references/{id}/publication")
    public void publication(@PathVariable UUID id, @RequestBody PublicationRequest body,
                            HttpServletRequest request) {
        requireMutationHeader(request);
        if (body == null || body.published() == null)
            throw new ApiException(HttpStatus.BAD_REQUEST, "공개 상태를 선택해 주세요.");
        commerce.setVideoPublication(id, body.published(), request);
    }
    public record PriceRequest(Integer priceKrw) {}
    @PutMapping("/experts/me/references/{id}/sale")
    public void sale(@PathVariable UUID id,@RequestBody PriceRequest body,HttpServletRequest request) {
        if(body==null || body.priceKrw()==null)
            throw new ApiException(HttpStatus.BAD_REQUEST,"판매 가격을 입력해 주세요.");
        requireMutationHeader(request);
        commerce.setIndividualSale(id,body.priceKrw(),request);
    }
    @GetMapping("/references/catalog-access")
    public List<CommerceService.CatalogAccess> catalogAccess(HttpServletRequest request) {
        return commerce.catalogAccess(request);
    }
    @GetMapping("/references/{id}/access")
    public CommerceService.VideoAccess access(@PathVariable UUID id,HttpServletRequest request) {
        return commerce.access(id,request);
    }
    @PostMapping("/purchases/demo")
    @ResponseStatus(HttpStatus.CREATED)
    public CommerceService.PurchaseView demoBuy(
        @RequestBody CommerceService.DemoPurchaseRequest body,HttpServletRequest request) {
        requireMutationHeader(request);
        return commerce.demoBuy(body,request);
    }
    @GetMapping("/experts/me/sales")
    public List<CommerceService.SaleView> sales(HttpServletRequest request) {
        return commerce.mySales(request);
    }
    @GetMapping("/purchases/me")
    public List<CommerceService.PurchaseView> purchases(HttpServletRequest request) {
        return commerce.myPurchases(request);
    }
}
