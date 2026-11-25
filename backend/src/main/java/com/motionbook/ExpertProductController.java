package com.motionbook;

import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.MemberAuthService.AuthFailure;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestController
@RequestMapping("/api/experts/me/products/by-reference/{referenceId}")
public class ExpertProductController {
    public record SaleRequest(Boolean saleActive) {}

    private final ExpertActivityAccess expertActivity;
    private final ExpertProductService products;

    ExpertProductController(ExpertActivityAccess expertActivity, ExpertProductService products) {
        this.expertActivity = expertActivity;
        this.products = products;
    }

    @GetMapping
    public ResponseEntity<ExpertProductService.SaleState> status(@PathVariable UUID referenceId,
                                                                HttpServletRequest request) {
        var member = expertActivity.require(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(products.status(member.memberId(), referenceId));
    }

    @PutMapping
    public ResponseEntity<ExpertProductService.SaleState> changeSale(@PathVariable UUID referenceId,
        @RequestBody SaleRequest body, HttpServletRequest request) {
        var member = expertActivity.require(request);
        if (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
        if (body.saleActive() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "판매 상태를 지정해 주세요.");
        }
        var result = products.changeSale(member.memberId(), referenceId, body.saleActive());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
            .cacheControl(CacheControl.noStore()).body(result.state());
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
