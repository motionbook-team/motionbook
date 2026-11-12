package com.motionbook.auth;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MemberRepository {
    public record Member(UUID memberId, String email, String passwordHash, String role) {}

    private final JdbcTemplate jdbc;

    public MemberRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Member create(String email, String passwordHash) {
        Member member = new Member(UUID.randomUUID(), email, passwordHash, "USER");
        jdbc.update(
            "INSERT INTO members (member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            member.memberId(), member.email(), member.passwordHash(), member.role()
        );
        return member;
    }

    public Optional<Member> findByEmail(String email) {
        return find("email", email);
    }

    public Optional<Member> findById(UUID memberId) {
        return find("member_id", memberId);
    }

    private Optional<Member> find(String column, Object value) {
        // column is selected only by the two methods above. Values are bound parameters.
        return jdbc.query(
            "SELECT member_id, email, password_hash, role FROM members WHERE " + column + " = ?",
            (row, index) -> new Member(
                row.getObject("member_id", UUID.class),
                row.getString("email"),
                row.getString("password_hash"),
                row.getString("role")
            ),
            value
        ).stream().findFirst();
    }
}
