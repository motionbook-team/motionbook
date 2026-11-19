package com.motionbook;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestController
@RequestMapping("/api/products")
public class ProductController {
    private final PurchaseService purchases;

    ProductController(PurchaseService purchases) {
        this.purchases = purchases;
    }

    @GetMapping("/by-reference/{referenceId}")
    public ProductLookupResponse byReference(@PathVariable UUID referenceId) {
        return purchases.lookupByReference(referenceId);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<Map<String, String>> invalidReferenceId() {
        return ResponseEntity.badRequest().body(Map.of("message", "기준 영상 ID를 확인해 주세요."));
    }
}
