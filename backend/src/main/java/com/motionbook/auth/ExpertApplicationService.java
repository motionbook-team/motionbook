package com.motionbook.auth;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExpertApplicationService {
    record Application(UUID applicationId, UUID memberId, String status, OffsetDateTime submittedAt,
                       UUID reviewedBy, OffsetDateTime reviewedAt) {
        OwnApplication forApplicant() {
            return new OwnApplication(applicationId, status, submittedAt, reviewedAt);
        }
    }

    record OwnApplication(UUID applicationId, String status, OffsetDateTime submittedAt,
                          OffsetDateTime reviewedAt) {}
    record Summary(String role, String qualificationStatus, OwnApplication latestApplication) {}
    record Page<T>(List<T> items, int page, int size, boolean hasMore) {
        static <T> Page<T> from(List<T> rows, int page, int size) {
            boolean hasMore = rows.size() > size;
            return new Page<>(List.copyOf(rows.subList(0, Math.min(size, rows.size()))), page, size, hasMore);
        }
    }

    enum Decision { APPROVED, REJECTED }

    static class Conflict extends MemberAuthService.AuthFailure {
        final String code;

        Conflict(String code, String message) {
            super(HttpStatus.CONFLICT, message);
            this.code = code;
        }
    }

    private static final RowMapper<Application> APPLICATION = (row, index) -> new Application(
        row.getObject("application_id", UUID.class), row.getObject("member_id", UUID.class),
        row.getString("status"), row.getObject("submitted_at", OffsetDateTime.class),
        row.getObject("reviewed_by", UUID.class), row.getObject("reviewed_at", OffsetDateTime.class)
    );

    private final JdbcTemplate db;

    public ExpertApplicationService(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional
    public OwnApplication submit(UUID memberId) {
        lockMember(memberId);
        String qualification = qualification(memberId);
        if ("ACTIVE".equals(qualification)) {
            throw new Conflict("QUALIFICATION_ACTIVE", "이미 전문가 활동 자격이 있습니다.");
        }
        var history = db.query("""
            SELECT status FROM expert_applications WHERE member_id = ?
            """, (row, index) -> row.getString("status"), memberId);
        if (history.contains("PENDING")) {
            throw pendingConflict();
        }
        if (history.contains("REJECTED") || "REVOKED".equals(qualification)) {
            throw new Conflict("REAPPLICATION_POLICY_PENDING", "전문가 재신청 기준을 준비 중입니다.");
        }
        if (history.contains("APPROVED")) {
            throw new Conflict("APPLICATION_ALREADY_APPROVED", "이미 승인된 신청 이력이 있습니다.");
        }

        var created = db.query("""
            INSERT INTO expert_applications(application_id, member_id)
            VALUES (?, ?)
            ON CONFLICT (member_id) WHERE status = 'PENDING' DO NOTHING
            RETURNING application_id, member_id, status, submitted_at, reviewed_by, reviewed_at
            """, APPLICATION, UUID.randomUUID(), memberId);
        return created.stream().findFirst().orElseThrow(this::pendingConflict).forApplicant();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Summary summary(MemberAuthService.MemberView member) {
        String qualification = qualification(member.memberId());
        if (qualification == null) {
            qualification = "EXPERT".equals(member.role()) ? "UNKNOWN" : "NONE";
        }
        var latest = ownHistory(member.memberId(), 0, 1).items().stream().findFirst().orElse(null);
        return new Summary(member.role(), qualification, latest);
    }

    public Page<OwnApplication> ownHistory(UUID memberId, int page, int size) {
        var rows = db.query("""
            SELECT application_id, member_id, status, submitted_at, reviewed_by, reviewed_at
            FROM expert_applications WHERE member_id = ?
            ORDER BY submitted_at DESC, application_id DESC LIMIT ? OFFSET ?
            """, APPLICATION, memberId, size + 1, (long) page * size);
        return Page.from(rows.stream().map(Application::forApplicant).toList(), page, size);
    }

    public Page<Application> pending(int page, int size) {
        var rows = db.query("""
            SELECT application_id, member_id, status, submitted_at, reviewed_by, reviewed_at
            FROM expert_applications WHERE status = 'PENDING'
            ORDER BY submitted_at, application_id LIMIT ? OFFSET ?
            """, APPLICATION, size + 1, (long) page * size);
        return Page.from(rows, page, size);
    }

    public Application detail(UUID id) {
        return db.query("""
            SELECT application_id, member_id, status, submitted_at, reviewed_by, reviewed_at
            FROM expert_applications WHERE application_id = ?
            """, APPLICATION, id).stream().findFirst().orElseThrow(() ->
                new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "전문가 신청을 찾을 수 없습니다."));
    }

    @Transactional
    public Application review(UUID id, UUID reviewer, Decision decision) {
        UUID applicant = detail(id).memberId();
        lockMember(applicant);
        var reviewed = db.query("""
            UPDATE expert_applications
            SET status = ?, reviewed_by = ?, reviewed_at = GREATEST(clock_timestamp(), submitted_at)
            WHERE application_id = ? AND status = 'PENDING'
            RETURNING application_id, member_id, status, submitted_at, reviewed_by, reviewed_at
            """, APPLICATION, decision.name(), reviewer, id).stream().findFirst().orElseThrow(() ->
                new Conflict("APPLICATION_ALREADY_REVIEWED", "이미 심사된 신청입니다."));

        if (decision == Decision.APPROVED) {
            int inserted = db.update("""
                INSERT INTO expert_qualifications(member_id, status, source, application_id, granted_at, updated_at)
                VALUES (?, 'ACTIVE', 'ADMIN_APPROVAL', ?, ?, ?)
                ON CONFLICT (member_id) DO NOTHING
                """, applicant, id, reviewed.reviewedAt(), reviewed.reviewedAt());
            if (inserted != 1) {
                throw new Conflict("QUALIFICATION_EXISTS", "기존 자격 기록이 있어 승인할 수 없습니다.");
            }
        }
        return reviewed;
    }

    private String qualification(UUID memberId) {
        return db.query("""
            SELECT status FROM expert_qualifications WHERE member_id = ?
            """, (row, index) -> row.getString("status"), memberId).stream().findFirst().orElse(null);
    }

    private void lockMember(UUID memberId) {
        // Submission and review take this lock before inspecting or changing application state.
        boolean exists = Boolean.TRUE.equals(db.query(
            "SELECT member_id FROM members WHERE member_id = ? FOR NO KEY UPDATE", row -> { return row.next(); }, memberId));
        if (!exists) {
            throw new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "회원을 찾을 수 없습니다.");
        }
    }

    private Conflict pendingConflict() {
        return new Conflict("APPLICATION_PENDING", "이미 심사 중인 신청이 있습니다.");
    }
}
