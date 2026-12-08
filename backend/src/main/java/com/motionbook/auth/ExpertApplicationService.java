package com.motionbook.auth;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExpertApplicationService {
    record Application(
        UUID applicationId,
        UUID memberId,
        String status,
        OffsetDateTime submittedAt,
        UUID reviewedBy,
        OffsetDateTime reviewedAt,
        UUID previousApplicationId,
        UUID reopenedBy,
        String reapplicationSource
    ) {
        OwnApplication forApplicant() {
            return new OwnApplication(
                applicationId, status, submittedAt, reviewedAt,
                previousApplicationId, reapplicationSource
            );
        }
    }

    record OwnApplication(
        UUID applicationId,
        String status,
        OffsetDateTime submittedAt,
        OffsetDateTime reviewedAt,
        UUID previousApplicationId,
        String reapplicationSource
    ) {}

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

    private static final String APPLICATION_COLUMNS = """
        application_id, member_id, status, submitted_at, reviewed_by, reviewed_at,
        previous_application_id, reopened_by, reapplication_source
        """;

    private static final RowMapper<Application> APPLICATION = (row, index) -> new Application(
        row.getObject("application_id", UUID.class),
        row.getObject("member_id", UUID.class),
        row.getString("status"),
        row.getObject("submitted_at", OffsetDateTime.class),
        row.getObject("reviewed_by", UUID.class),
        row.getObject("reviewed_at", OffsetDateTime.class),
        row.getObject("previous_application_id", UUID.class),
        row.getObject("reopened_by", UUID.class),
        row.getString("reapplication_source")
    );

    private final JdbcTemplate db;

    public ExpertApplicationService(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional
    public OwnApplication submit(UUID memberId) {
        return createPending(memberId, null, memberId, "MEMBER").forApplicant();
    }

    @Transactional
    public Application reapply(UUID rejectedApplicationId, UUID actorMemberId) {
        Application rejected = detail(rejectedApplicationId);
        if (!"REJECTED".equals(rejected.status())) {
            throw new Conflict("APPLICATION_NOT_REJECTED", "거절된 신청만 재심사할 수 있습니다.");
        }
        return createPending(rejected.memberId(), rejectedApplicationId, actorMemberId, "ADMIN");
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Summary summary(MemberAuthService.MemberView member) {
        String qualification = qualification(member.memberId());
        if (qualification == null) {
            qualification = "NONE";
        }
        var latest = ownHistory(member.memberId(), 0, 1).items().stream().findFirst().orElse(null);
        return new Summary(member.role(), qualification, latest);
    }

    public Page<OwnApplication> ownHistory(UUID memberId, int page, int size) {
        var rows = db.query(
            "SELECT " + APPLICATION_COLUMNS + """
                FROM expert_applications
                WHERE member_id = ?
                ORDER BY submitted_at DESC, application_id DESC
                LIMIT ? OFFSET ?
                """,
            APPLICATION, memberId, size + 1, (long) page * size
        );
        return Page.from(rows.stream().map(Application::forApplicant).toList(), page, size);
    }

    public Page<Application> list(String status, int page, int size) {
        if (!Set.of("PENDING", "REJECTED").contains(status)) {
            throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "신청 상태를 확인해 주세요.");
        }
        var rows = db.query(
            "SELECT " + APPLICATION_COLUMNS + """
                FROM expert_applications
                WHERE status = ?
                ORDER BY
                    CASE WHEN status = 'PENDING' THEN submitted_at END ASC,
                    CASE WHEN status = 'REJECTED' THEN submitted_at END DESC,
                    application_id
                LIMIT ? OFFSET ?
                """,
            APPLICATION, status, size + 1, (long) page * size
        );
        return Page.from(rows, page, size);
    }

    public Application detail(UUID id) {
        return db.query(
            "SELECT " + APPLICATION_COLUMNS + """
                FROM expert_applications
                WHERE application_id = ?
                """,
            APPLICATION, id
        ).stream().findFirst().orElseThrow(() ->
            new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "전문가 신청을 찾을 수 없습니다.")
        );
    }

    @Transactional
    public Application review(UUID id, UUID reviewer, Decision decision) {
        UUID applicant = detail(id).memberId();
        lockMember(applicant);
        var reviewed = db.query("""
            UPDATE expert_applications
            SET status = ?, reviewed_by = ?, reviewed_at = GREATEST(clock_timestamp(), submitted_at)
            WHERE application_id = ? AND status = 'PENDING'
            RETURNING application_id, member_id, status, submitted_at, reviewed_by, reviewed_at,
                previous_application_id, reopened_by, reapplication_source
            """, APPLICATION, decision.name(), reviewer, id).stream().findFirst().orElseThrow(() ->
                new Conflict("APPLICATION_ALREADY_REVIEWED", "이미 심사된 신청입니다."));

        if (decision == Decision.APPROVED) {
            int inserted = db.update("""
                WITH v AS (SELECT CAST(? AS uuid) AS member_id, CAST(? AS uuid) AS application_id,
                    CAST(? AS timestamptz) AS granted_at, CAST(? AS timestamptz) AS updated_at)
                UPDATE members m SET qualification_status='ACTIVE', qualification_source='ADMIN_APPROVAL',
                    qualification_application_id=v.application_id, qualification_application_status='APPROVED',
                    qualification_granted_at=v.granted_at, qualification_updated_at=v.updated_at
                FROM v WHERE m.member_id=v.member_id AND m.qualification_status IS NULL
                """, applicant, id, reviewed.reviewedAt(), reviewed.reviewedAt());
            if (inserted != 1) {
                throw new Conflict("QUALIFICATION_EXISTS", "기존 자격 기록이 있어 승인할 수 없습니다.");
            }
        }
        return reviewed;
    }

    private Application createPending(
        UUID memberId,
        UUID requestedPreviousApplicationId,
        UUID actorMemberId,
        String source
    ) {
        lockMember(memberId);
        String qualification = qualification(memberId);
        if ("ACTIVE".equals(qualification)) {
            throw new Conflict("QUALIFICATION_ACTIVE", "이미 전문가 활동 자격이 있습니다.");
        }
        if ("REVOKED".equals(qualification)) {
            throw new Conflict(
                "QUALIFICATION_REVOKED",
                "기존 전문가 자격이 취소된 계정은 일반 재신청으로 복구할 수 없습니다."
            );
        }

        var history = db.query(
            "SELECT status FROM expert_applications WHERE member_id = ?",
            (row, index) -> row.getString("status"),
            memberId
        );
        if (history.contains("PENDING")) {
            throw pendingConflict();
        }
        if (history.contains("APPROVED")) {
            throw new Conflict("APPLICATION_ALREADY_APPROVED", "이미 승인된 신청 이력이 있습니다.");
        }

        UUID latestRejected = db.query("""
            SELECT application_id
            FROM expert_applications
            WHERE member_id = ? AND status = 'REJECTED'
            ORDER BY submitted_at DESC, application_id DESC
            LIMIT 1
            """, (row, index) -> row.getObject("application_id", UUID.class), memberId)
            .stream().findFirst().orElse(null);

        if (requestedPreviousApplicationId != null
            && !requestedPreviousApplicationId.equals(latestRejected)) {
            throw new Conflict(
                "APPLICATION_NOT_LATEST_REJECTED",
                "가장 최근에 거절된 신청만 재심사할 수 있습니다."
            );
        }
        if ("ADMIN".equals(source) && requestedPreviousApplicationId == null) {
            throw new Conflict("APPLICATION_NOT_REJECTED", "거절된 신청만 재심사할 수 있습니다.");
        }

        UUID previousApplicationId = requestedPreviousApplicationId != null
            ? requestedPreviousApplicationId
            : latestRejected;
        UUID reopenedBy = previousApplicationId == null ? null : actorMemberId;
        String reapplicationSource = previousApplicationId == null ? null : source;

        var created = db.query("""
            INSERT INTO expert_applications(
                application_id, member_id, previous_application_id, reopened_by, reapplication_source
            )
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (member_id) WHERE status = 'PENDING' DO NOTHING
            RETURNING application_id, member_id, status, submitted_at, reviewed_by, reviewed_at,
                previous_application_id, reopened_by, reapplication_source
            """, APPLICATION, UUID.randomUUID(), memberId, previousApplicationId, reopenedBy, reapplicationSource);
        return created.stream().findFirst().orElseThrow(this::pendingConflict);
    }

    private String qualification(UUID memberId) {
        return db.query("""
            SELECT COALESCE(qualification_status, 'NONE') AS status FROM members WHERE member_id = ?
            """, (row, index) -> row.getString("status"), memberId).stream().findFirst().orElse(null);
    }

    private void lockMember(UUID memberId) {
        // Submission and review take this lock before inspecting or changing application state.
        boolean exists = Boolean.TRUE.equals(db.query(
            "SELECT member_id FROM members WHERE member_id = ? FOR NO KEY UPDATE",
            row -> { return row.next(); },
            memberId
        ));
        if (!exists) {
            throw new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "회원을 찾을 수 없습니다.");
        }
    }

    private Conflict pendingConflict() {
        return new Conflict("APPLICATION_PENDING", "이미 심사 중인 신청이 있습니다.");
    }
}
