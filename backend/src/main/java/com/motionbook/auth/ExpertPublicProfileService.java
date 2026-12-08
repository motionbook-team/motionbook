package com.motionbook.auth;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
class ExpertPublicProfileService {
    record Credential(String name, String issuer) {}
    record Profile(List<String> specialties, String experienceSummary, String bio,
                   String coachingPhilosophy, List<Credential> credentials, boolean published) {}
    record ProfileChange(List<String> specialties, String experienceSummary, String bio,
                         String coachingPhilosophy, List<Credential> credentials, Boolean published) {}
    record OwnProfile(UUID expertId, String displayName, boolean hasProfileImage, boolean canEdit, Profile profile) {}
    record Card(UUID expertId, String displayName, List<String> specialties, String bio, String profileImageUrl) {}
    record Detail(UUID expertId, String displayName, List<String> specialties, String experienceSummary, String bio,
                  String coachingPhilosophy, List<Credential> credentials, String profileImageUrl) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<Credential>> CREDENTIALS = new TypeReference<>() {};

    // Reapproval must not restore an old publication, even if the qualification row is reused.
    private static final String VISIBLE = """
        p.qualification_status = 'ACTIVE'
        AND p.nickname IS NOT NULL
        AND p.profile_published_at >= p.qualification_granted_at
        AND NOT EXISTS (
            SELECT 1 FROM expert_qualification_events e
            WHERE e.member_id = p.member_id AND e.event_type = 'REVOKED'
              AND e.occurred_at >= p.profile_published_at
        )
        """;
    private static final String FROM_PUBLIC_PROFILE = """
        FROM members p
        WHERE p.profile_created_at IS NOT NULL AND
        """;

    private final JdbcTemplate db;
    private final MemberRepository members;
    private final MemberProfileImageStore images;

    ExpertPublicProfileService(JdbcTemplate db, MemberRepository members, MemberProfileImageStore images) {
        this.db = db;
        this.members = members;
        this.images = images;
    }

    ExpertApplicationService.Page<Card> list(String query, int page, int size, String sort) {
        if (page < 0 || size < 1 || size > 100) throw MemberProfileFailure.invalid("페이지 값을 확인해 주세요.");
        String search = text(query, 100);
        String order = "latest".equals(sort) ? "p.profile_created_at DESC, p.member_id" : "lower(p.nickname), p.member_id";
        var rows = db.query("""
            SELECT p.member_id, p.nickname, p.profile_specialties AS specialties,
                   p.profile_bio AS bio, p.profile_image_key IS NOT NULL AS has_photo
            """ + FROM_PUBLIC_PROFILE + VISIBLE + """
            AND strpos(lower(p.nickname), lower(?)) > 0
            ORDER BY %s
            LIMIT ? OFFSET ?
            """.formatted(order), (row, index) -> {
                UUID id = row.getObject("member_id", UUID.class);
                return new Card(id, row.getString("nickname"), specialties(row), row.getString("bio"), photoUrl(row, id));
            }, search, size + 1, (long) page * size);
        return ExpertApplicationService.Page.from(rows, page, size);
    }

    Detail detail(UUID id) {
        return db.query("""
            SELECT p.nickname, p.profile_specialties AS specialties,
                   p.profile_experience_summary AS experience_summary, p.profile_bio AS bio,
                   p.profile_coaching_philosophy AS coaching_philosophy,
                   p.profile_credentials AS credentials,
                   p.profile_image_key IS NOT NULL AS has_photo
            """ + FROM_PUBLIC_PROFILE + VISIBLE + " AND p.member_id = ?", (row, index) ->
            new Detail(id, row.getString("nickname"), specialties(row), row.getString("experience_summary"),
                row.getString("bio"), row.getString("coaching_philosophy"), credentials(row), photoUrl(row, id)), id)
            .stream().findFirst().orElseThrow(ExpertPublicProfileService::notFound);
    }

    @Transactional
    public byte[] photo(UUID id) {
        // Match the photo store's member lock so a replacement cannot delete the file mid-read.
        var member = members.findForImageRead(id).orElseThrow(ExpertPublicProfileService::notFound);
        if (member.profileImageKey() == null || db.query("""
            SELECT p.member_id
            """ + FROM_PUBLIC_PROFILE + VISIBLE + " AND p.member_id = ?",
            (row, index) -> row.getObject(1, UUID.class), id).isEmpty()) {
            throw notFound();
        }
        return images.read(member.profileImageKey());
    }

    OwnProfile own(UUID id) {
        return db.queryForObject("""
            SELECT m.nickname, m.profile_image_key IS NOT NULL AS has_photo,
                   COALESCE(m.qualification_status = 'ACTIVE', FALSE) AS can_edit,
                   CASE WHEN m.profile_created_at IS NULL THEN NULL ELSE m.member_id END AS profile_id,
                   m.profile_specialties AS specialties,
                   m.profile_experience_summary AS experience_summary,
                   m.profile_bio AS bio,
                   m.profile_coaching_philosophy AS coaching_philosophy,
                   m.profile_credentials AS credentials,
                   COALESCE((
                       m.qualification_status = 'ACTIVE'
                       AND m.nickname IS NOT NULL
                       AND m.profile_published_at IS NOT NULL
                       AND m.profile_published_at >= m.qualification_granted_at
                       AND NOT EXISTS (
                           SELECT 1 FROM expert_qualification_events e
                           WHERE e.member_id = m.member_id AND e.event_type = 'REVOKED'
                             AND e.occurred_at >= m.profile_published_at
                       )
                   ), FALSE) AS published
            FROM members m
            WHERE m.member_id = ?
            """, (row, index) -> {
                Profile profile = row.getObject("profile_id") == null ? null
                    : new Profile(specialties(row), row.getString("experience_summary"), row.getString("bio"),
                        row.getString("coaching_philosophy"), credentials(row), row.getBoolean("published"));
                return new OwnProfile(id, row.getString("nickname"), row.getBoolean("has_photo"),
                    row.getBoolean("can_edit"), profile);
            }, id);
    }

    @Transactional
    public OwnProfile save(UUID id, ProfileChange input) {
        // Same qualification-row lock as seller writes. Revocation updates this row and waits for the lock.
        String status = db.query("""
            SELECT COALESCE(qualification_status, '') FROM members WHERE member_id = ? FOR UPDATE
            """, (row, index) -> row.getString(1), id).stream().findFirst().orElse(null);
        if (!"ACTIVE".equals(status)) {
            throw new MemberProfileFailure(HttpStatus.FORBIDDEN, "EXPERT_ACTIVE_REQUIRED",
                "활성 전문가 자격이 있어야 공개 프로필을 수정할 수 있습니다.");
        }

        boolean updateCredentials = input.credentials() != null;
        Profile profile = normalize(input);
        if (profile.published() && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT nickname IS NOT NULL FROM members WHERE member_id = ?
            """, Boolean.class, id))) {
            throw new MemberProfileFailure(HttpStatus.CONFLICT, "NICKNAME_REQUIRED", "공개하기 전에 닉네임을 등록해 주세요.");
        }

        db.update("""
            WITH v AS (SELECT CAST(? AS uuid) AS member_id,
                ARRAY(SELECT jsonb_array_elements_text(?::jsonb)) AS specialties,
                CAST(? AS text) AS experience_summary, CAST(? AS text) AS bio,
                CAST(? AS text) AS coaching_philosophy, CAST(? AS jsonb) AS credentials,
                CAST(? AS boolean) AS published, CAST(? AS boolean) AS update_credentials)
            UPDATE members m SET profile_specialties=v.specialties, profile_experience_summary=v.experience_summary,
                profile_bio=v.bio, profile_coaching_philosophy=v.coaching_philosophy,
                profile_credentials=CASE WHEN v.update_credentials OR m.profile_created_at IS NULL
                    THEN v.credentials ELSE m.profile_credentials END,
                profile_published_at=CASE WHEN v.published THEN clock_timestamp() END,
                profile_created_at=COALESCE(m.profile_created_at, CURRENT_TIMESTAMP),
                profile_updated_at=CASE WHEN m.profile_created_at IS NULL THEN CURRENT_TIMESTAMP ELSE clock_timestamp() END
            FROM v WHERE m.member_id=v.member_id
            """, id, JSON.writeValueAsString(profile.specialties()), profile.experienceSummary(), profile.bio(),
            profile.coachingPhilosophy(), JSON.writeValueAsString(profile.credentials()), profile.published(), updateCredentials);
        return own(id);
    }

    private static Profile normalize(ProfileChange profile) {
        var zones = profile.specialties() == null ? List.<String>of() : profile.specialties();
        var claims = profile.credentials() == null ? List.<Credential>of() : profile.credentials();
        if (zones.size() > 3 || claims.size() > 10) {
            throw MemberProfileFailure.invalid("전문 분야는 3개, 자격증은 10개까지 입력할 수 있습니다.");
        }
        List<String> specialties = zones.stream().map(value -> text(value, 60))
            .filter(value -> !value.isEmpty()).distinct().toList();
        var credentials = claims.stream().map(credential -> {
            if (credential == null) throw MemberProfileFailure.invalid("자격증 정보를 확인해 주세요.");
            String name = text(credential.name(), 100);
            String issuer = text(credential.issuer(), 100);
            if (name.isEmpty()) throw MemberProfileFailure.invalid("자격증 이름을 입력해 주세요.");
            return new Credential(name, issuer);
        }).toList();
        return new Profile(specialties, text(profile.experienceSummary(), 1000), text(profile.bio(), 2000),
            text(profile.coachingPhilosophy(), 2000), credentials, Boolean.TRUE.equals(profile.published()));
    }

    private static String text(String raw, int limit) {
        String value = raw == null ? "" : Normalizer.normalize(raw.strip(), Normalizer.Form.NFC);
        if (value.codePointCount(0, value.length()) > limit
            || value.codePoints().anyMatch(ch -> Character.isISOControl(ch) && ch != '\n' && ch != '\r' && ch != '\t')) {
            throw MemberProfileFailure.invalid("입력 길이와 문자를 확인해 주세요.");
        }
        return value;
    }

    private static List<String> specialties(ResultSet row) throws SQLException {
        return List.of((String[]) row.getArray("specialties").getArray());
    }

    private static List<Credential> credentials(ResultSet row) throws SQLException {
        return JSON.readValue(row.getString("credentials"), CREDENTIALS);
    }

    private static String photoUrl(ResultSet row, UUID id) throws SQLException {
        return row.getBoolean("has_photo") ? "/api/experts/" + id + "/profile-image" : null;
    }

    private static MemberProfileFailure notFound() {
        return new MemberProfileFailure(HttpStatus.NOT_FOUND, "EXPERT_PROFILE_NOT_FOUND", "공개 전문가 프로필을 찾을 수 없습니다.");
    }
}
