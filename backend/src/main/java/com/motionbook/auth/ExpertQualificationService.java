package com.motionbook.auth;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExpertQualificationService {
    public record Qualification(UUID memberId, String status, OffsetDateTime updatedAt) {}

    private static final RowMapper<Qualification> QUALIFICATION = (row, index) -> new Qualification(
        row.getObject("member_id", UUID.class), row.getString("status"),
        row.getObject("updated_at", OffsetDateTime.class)
    );

    private final JdbcTemplate db;

    public ExpertQualificationService(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional
    public Qualification revoke(UUID memberId, UUID actorMemberId, String reason) {
        String normalizedReason = normalizeReason(reason);
        // Match application approval's member lock. This also serializes with an approval
        // that is creating the first qualification row. Purchases do not need this lock.
        boolean memberExists = Boolean.TRUE.equals(db.query(
            "SELECT member_id FROM members WHERE member_id = ? FOR NO KEY UPDATE",
            row -> { return row.next(); }, memberId
        ));
        if (!memberExists) {
            throw new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "회원을 찾을 수 없습니다.");
        }

        // The UPDATE waits for a purchase's FOR SHARE lock on this row before changing it.
        var changed = db.query("""
            UPDATE members
            SET qualification_status = 'REVOKED', qualification_updated_at = GREATEST(clock_timestamp(), qualification_updated_at)
            WHERE member_id = ? AND qualification_status = 'ACTIVE'
            RETURNING member_id, qualification_status AS status, qualification_updated_at AS updated_at
            """, QUALIFICATION, memberId);
        if (!changed.isEmpty()) {
            var qualification = changed.get(0);
            db.update("""
                INSERT INTO expert_qualification_events
                    (event_id, member_id, actor_member_id, event_type, from_status, to_status,
                     reason, change_source, occurred_at)
                VALUES (?, ?, ?, 'REVOKED', 'ACTIVE', 'REVOKED', ?, 'ADMIN_API', ?)
                """, UUID.randomUUID(), memberId, actorMemberId, normalizedReason, qualification.updatedAt());
            return qualification;
        }

        return db.query("""
            SELECT member_id, qualification_status AS status, qualification_updated_at AS updated_at FROM members
            WHERE member_id = ? AND qualification_status = 'REVOKED'
            """, QUALIFICATION, memberId).stream().findFirst().orElseThrow(() ->
                new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "전문가 자격을 찾을 수 없습니다."));
    }

    private static String normalizeReason(String reason) {
        if (reason == null || reason.isBlank()) {
            throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "자격 취소 사유를 입력해 주세요.");
        }
        String trimmed = reason.strip();
        if (trimmed.codePointCount(0, trimmed.length()) > 500) {
            throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "자격 취소 사유는 500자 이하로 입력해 주세요.");
        }
        return trimmed;
    }
}
