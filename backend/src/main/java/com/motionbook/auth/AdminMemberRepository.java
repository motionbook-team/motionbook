package com.motionbook.auth;

import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** Read-only projections. Password hashes are never selected. */
@Repository
public class AdminMemberRepository {
    public record MemberSummary(UUID memberId, String email, String role, Instant createdAt) {}
    public record MemberDetail(UUID memberId, String email, String role, Instant createdAt,
                               String qualificationStatus) {}
    public record MemberPage(List<MemberSummary> items, long total, int page, int size) {}
    private final JdbcTemplate db;
    private final RowMapper<MemberSummary> mapper = (row, index) -> new MemberSummary(
        row.getObject("member_id", UUID.class), row.getString("email"),
        row.getString("role"), row.getTimestamp("created_at").toInstant());

    public AdminMemberRepository(JdbcTemplate db) { this.db = db; }

    public MemberPage list(String query, String role, int page, int size) {
        String pattern = "%" + query.replace("!", "!!").replace("%", "!%")
            .replace("_", "!_") + "%";
        String where = " WHERE lower(email) LIKE ? ESCAPE '!'";
        Object[] filters;
        if (role.isEmpty()) { filters = new Object[] {pattern}; }
        else { where += " AND role = ?"; filters = new Object[] {pattern, role}; }
        Long total = db.queryForObject("SELECT count(*) FROM members" + where, Long.class, filters);
        Object[] parameters = Arrays.copyOf(filters, filters.length + 2);
        parameters[filters.length] = size;
        parameters[filters.length + 1] = (long) page * size;
        List<MemberSummary> items = db.query(
            "SELECT member_id, email, role, created_at FROM members" + where
                + " ORDER BY created_at DESC, member_id LIMIT ? OFFSET ?", mapper, parameters);
        return new MemberPage(items, total == null ? 0 : total, page, size);
    }

    public Optional<MemberDetail> find(UUID id) {
        return db.query("""
            SELECT m.member_id, m.email, m.role, m.created_at,
                   COALESCE(q.status, 'NONE') AS qualification_status
            FROM members m LEFT JOIN expert_qualifications q ON q.member_id = m.member_id
            WHERE m.member_id = ?
            """, (row, index) -> new MemberDetail(
                row.getObject("member_id", UUID.class), row.getString("email"),
                row.getString("role"), row.getTimestamp("created_at").toInstant(),
                row.getString("qualification_status")), id).stream().findFirst();
    }
}
