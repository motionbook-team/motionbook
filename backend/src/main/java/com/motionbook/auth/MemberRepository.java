package com.motionbook.auth;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MemberRepository {
    public record Member(UUID memberId, String email, String passwordHash, String role,
                         String nickname, UUID profileImageKey, long credentialVersion) {}

    private final JdbcTemplate jdbc;

    public MemberRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Member create(String email, String passwordHash) {
        Member member = new Member(UUID.randomUUID(), email, passwordHash, "USER", null, null, 0);
        jdbc.update(
            "INSERT INTO members (member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            member.memberId(), member.email(), member.passwordHash(), member.role()
        );
        return member;
    }

    public Optional<Member> findByEmail(String email) {
        return find("email = ?", email);
    }

    public Optional<Member> findById(UUID memberId) {
        return find("member_id = ?", memberId);
    }

    Optional<Member> findForImageRead(UUID memberId) {
        return find("member_id = ? FOR SHARE", memberId);
    }

    Optional<Member> findForUpdate(UUID memberId) {
        return find("member_id = ? FOR UPDATE", memberId);
    }

    void updateNickname(UUID memberId, String nickname) {
        jdbc.update("UPDATE members SET nickname = ? WHERE member_id = ?", nickname, memberId);
    }

    void updateProfileImage(UUID memberId, UUID key) {
        jdbc.update("UPDATE members SET profile_image_key = ? WHERE member_id = ?",
            key == null ? null : key.toString(), memberId);
    }

    boolean changePassword(UUID memberId, long expectedVersion, String passwordHash) {
        return jdbc.update("""
            UPDATE members
            SET password_hash = ?, credential_version = credential_version + 1
            WHERE member_id = ? AND credential_version = ?
            """, passwordHash, memberId, expectedVersion) == 1;
    }

    private Optional<Member> find(String condition, Object value) {
        return jdbc.query("""
            SELECT member_id, email, password_hash, role, nickname, profile_image_key, credential_version
            FROM members WHERE
            """ + condition,
            (row, index) -> {
                String key = row.getString("profile_image_key");
                return new Member(row.getObject("member_id", UUID.class), row.getString("email"),
                    row.getString("password_hash"), row.getString("role"), row.getString("nickname"),
                    key == null ? null : UUID.fromString(key), row.getLong("credential_version"));
            }, value
        ).stream().findFirst();
    }
}
