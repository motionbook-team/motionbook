package com.motionbook;

import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReferenceRegistrationService {
    private final JdbcTemplate db;
    private final VideoCatalog catalog;
    private final ReferenceClassificationService classifications;
    private final CommerceService commerce;

    public ReferenceRegistrationService(JdbcTemplate db, VideoCatalog catalog,
        ReferenceClassificationService classifications, CommerceService commerce) {
        this.db = db;
        this.catalog = catalog;
        this.classifications = classifications;
        this.commerce = commerce;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED, rollbackFor = Exception.class)
    public void register(VideoCatalog.ReferenceVideo video, String rawName, boolean packageUpload)
        throws IOException {
        List<String> statuses = db.query("""
            SELECT qualification_status AS status FROM members WHERE member_id = ? FOR SHARE
            """, (row, index) -> row.getString("status"), video.expertId());
        if (statuses.size() != 1 || !"ACTIVE".equals(statuses.get(0))) {
            throw new ApiException(HttpStatus.CONFLICT, "전문가 자격이 취소되었거나 유효하지 않습니다.");
        }

        catalog.save(video);
        classifications.register(video.referenceId(), rawName);
        if (packageUpload) commerce.draftAfterUpload(video.referenceId());
    }
}
