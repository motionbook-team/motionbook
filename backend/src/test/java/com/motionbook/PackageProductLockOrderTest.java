package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertActivityAccess;
import com.motionbook.auth.MemberAuthService;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.mock.web.MockHttpServletRequest;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class PackageProductLockOrderTest {
    @Test void createLocksAllExistingSinglesInOrderBeforeQualification() {
        verifyOrder(false);
    }

    @Test void updateOrdersPackageAndSinglesTogetherBeforeQualification() {
        verifyOrder(true);
    }

    @SuppressWarnings("unchecked")
    private void verifyOrder(boolean update) {
        UUID member=UUID.randomUUID(), ref=UUID.randomUUID(), oldRef=UUID.randomUUID();
        UUID low=UUID.fromString("00000000-0000-4000-8000-000000000001");
        UUID middle=UUID.fromString("00000000-0000-4000-8000-000000000002");
        UUID high=UUID.fromString("00000000-0000-4000-8000-000000000003");
        var db=mock(JdbcTemplate.class);
        var current=mock(CurrentMember.class);
        var access=mock(ExpertActivityAccess.class);
        var products=mock(PurchaseRepository.class);
        var request=new MockHttpServletRequest();
        var actor=new MemberAuthService.MemberView(member,"lock-order@example.invalid","USER");
        when(current.require(request)).thenReturn(actor);
        when(access.require(request)).thenReturn(actor);
        when(access.hasActiveQualification(member)).thenReturn(true);
        when(products.lockReferences(anyList())).thenReturn(true);
        when(products.existingSingleProductIds(List.of(ref))).thenReturn(List.of(high,low,high));
        when(products.lockProduct(any(UUID.class))).thenReturn(Optional.of(true));
        when(products.lockSellerQualification(member)).thenReturn(true);
        when(products.referenceIds(middle)).thenReturn(List.of(oldRef));
        when(db.queryForObject(contains("SELECT count(*) FROM reference_videos"),eq(Integer.class),eq(ref),eq(member))).thenReturn(1);
        when(db.queryForObject(contains("SELECT count(*) FROM video_packages"),eq(Integer.class),eq(middle),eq(member))).thenReturn(1);
        when(db.queryForObject(contains("SELECT count(*) FROM purchases"),eq(Integer.class),eq(middle))).thenReturn(0);
        doReturn(List.of(new CommerceService.PackageView(middle,member,"Package","",1000,"DRAFT",List.of(),false)))
            .when(db).query(contains("FROM video_packages WHERE package_id"),any(RowMapper.class),any(UUID.class));
        var service=new CommerceService(db,current,access,products);
        var body=new CommerceService.PackageRequest("Package","",1000,List.of(ref));
        if(update) service.update(middle,body,request); else service.create(body,request);
        var order=inOrder(products,access);
        order.verify(products).lockReferences(anyList());
        order.verify(products).existingSingleProductIds(List.of(ref));
        order.verify(products).lockProduct(low);
        if(update) order.verify(products).lockProduct(middle);
        order.verify(products).lockProduct(high);
        order.verify(products).lockSellerQualification(member);
        order.verify(access).hasActiveQualification(member);
        verify(products,times(update?3:2)).lockProduct(any(UUID.class));
        verify(products,times(1)).lockSellerQualification(member);
    }
}
