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
                   String coachingPhilosophy, List<Credential> credentials,
                   boolean published, boolean showProfileImage) {}
    record ProfileChange(List<String> specialties, String experienceSummary, String bio,
                         String coachingPhilosophy, List<Credential> credentials,
                         Boolean published, Boolean showProfileImage) {}
    record OwnProfile(UUID expertId, String displayName, boolean hasProfileImage, boolean canEdit, Profile profile) {}
    record Card(UUID expertId, String displayName, List<String> specialties, String bio, String profileImageUrl) {}
    record Detail(UUID expertId, String displayName, List<String> specialties, String experienceSummary, String bio,
                  String coachingPhilosophy, List<Credential> credentials, String profileImageUrl) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<Credential>> CREDENTIALS = new TypeReference<>() {};

    // Reapproval must not restore an old publication, even if the qualification row is reused.
    private static final String VISIBLE = """
        q.status = 'ACTIVE'
        AND m.nickname IS NOT NULL
        AND p.published_at >= q.granted_at
        AND NOT EXISTS (
            SELECT 1 FROM expert_qualification_events e
            WHERE e.member_id = p.member_id AND e.event_type = 'REVOKED' AND e.occurred_at >= p.published_at
        )
        """;
    private static final String FROM_PUBLIC_PROFILE = """
        FROM expert_public_profiles p
        JOIN members m ON m.member_id = p.member_id
        JOIN expert_qualifications q ON q.member_id = p.member_id
        WHERE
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
        String order = "latest".equals(sort) ? "p.created_at DESC, p.member_id" : "lower(m.nickname), p.member_id";
        var rows = db.query("""
            SELECT p.member_id, m.nickname, p.specialties, p.bio,
                   p.show_profile_image AND m.profile_image_key IS NOT NULL AS has_photo
            """ + FROM_PUBLIC_PROFILE + VISIBLE + """
            AND strpos(lower(m.nickname), lower(?)) > 0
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
            SELECT m.nickname, p.specialties, p.experience_summary, p.bio, p.coaching_philosophy, p.credentials,
                   p.show_profile_image AND m.profile_image_key IS NOT NULL AS has_photo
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
            """ + FROM_PUBLIC_PROFILE + VISIBLE + " AND p.member_id = ? AND p.show_profile_image",
            (row, index) -> row.getObject(1, UUID.class), id).isEmpty()) {
            throw notFound();
        }
        return images.read(member.profileImageKey());
    }

    OwnProfile own(UUID id) {
        return db.queryForObject("""
            SELECT m.nickname, m.profile_image_key IS NOT NULL AS has_photo,
                   COALESCE(q.status = 'ACTIVE', FALSE) AS can_edit, p.member_id AS profile_id,
                   p.specialties, p.experience_summary, p.bio, p.coaching_philosophy, p.credentials,
                   p.show_profile_image, COALESCE((
            """ + VISIBLE + """
                   ), FALSE) AS published
            FROM members m
            LEFT JOIN expert_qualifications q ON q.member_id = m.member_id
            LEFT JOIN expert_public_profiles p ON p.member_id = m.member_id
            WHERE m.member_id = ?
            """, (row, index) -> {
                Profile profile = row.getObject("profile_id") == null ? null
                    : new Profile(specialties(row), row.getString("experience_summary"), row.getString("bio"),
                        row.getString("coaching_philosophy"), credentials(row), row.getBoolean("published"),
                        row.getBoolean("show_profile_image"));
                return new OwnProfile(id, row.getString("nickname"), row.getBoolean("has_photo"),
                    row.getBoolean("can_edit"), profile);
            }, id);
    }

    @Transactional
    public OwnProfile save(UUID id, ProfileChange input) {
        // Same qualification-row lock as seller writes. Revocation updates this row and waits for the lock.
        String status = db.query("""
            SELECT status FROM expert_qualifications WHERE member_id = ? FOR SHARE
            """, (row, index) -> row.getString(1), id).stream().findFirst().orElse(null);
        if (!"ACTIVE".equals(status)) {
            throw new MemberProfileFailure(HttpStatus.FORBIDDEN, "EXPERT_ACTIVE_REQUIRED",
                "활성 전문가 자격이 있어야 공개 프로필을 수정할 수 있습니다.");
        }

        Profile profile = normalize(input);
        if (profile.published() && !Boolean.TRUE.equals(db.queryForObject("""
            SELECT nickname IS NOT NULL FROM members WHERE member_id = ?
            """, Boolean.class, id))) {
            throw new MemberProfileFailure(HttpStatus.CONFLICT, "NICKNAME_REQUIRED", "공개하기 전에 닉네임을 등록해 주세요.");
        }

        db.update("""
            INSERT INTO expert_public_profiles (
                member_id, specialties, experience_summary, bio, coaching_philosophy, credentials,
                show_profile_image, published_at
            ) VALUES (?, ARRAY(SELECT jsonb_array_elements_text(?::jsonb)), ?, ?, ?, ?::jsonb, ?,
                CASE WHEN ? THEN clock_timestamp() END)
            ON CONFLICT (member_id) DO UPDATE SET
                specialties = EXCLUDED.specialties, experience_summary = EXCLUDED.experience_summary,
                bio = EXCLUDED.bio, coaching_philosophy = EXCLUDED.coaching_philosophy,
                credentials = EXCLUDED.credentials, show_profile_image = EXCLUDED.show_profile_image,
                published_at = CASE WHEN EXCLUDED.published_at IS NOT NULL THEN clock_timestamp() END,
                updated_at = clock_timestamp()
            """, id, JSON.writeValueAsString(profile.specialties()), profile.experienceSummary(), profile.bio(),
            profile.coachingPhilosophy(), JSON.writeValueAsString(profile.credentials()), profile.showProfileImage(),
            profile.published());
        return own(id);
    }

    private static Profile normalize(ProfileChange profile) {
        var zones = profile.specialties() == null ? List.<String>of() : profile.specialties();
        var claims = profile.credentials() == null ? List.<Credential>of() : profile.credentials();
        if (zones.size() > 10 || claims.size() > 10) {
            throw MemberProfileFailure.invalid("전문 분야와 자격증은 각각 10개까지 입력할 수 있습니다.");
        }
        List<String> specialties = zones.stream().map(value -> text(value, 60))
            .filter(value -> !value.isEmpty()).distinct().toList();
        var credentials = claims.stream().map(credential -> {
            if (credential == null) throw MemberProfileFailure.invalid("자격증 정보를 확인해 주세요.");
            String name = text(credential.name(), 100);
            String issuer = text(credential.issuer(), 100);
            if (name.isEmpty() || issuer.isEmpty()) throw MemberProfileFailure.invalid("자격명과 발급기관을 입력해 주세요.");
            return new Credential(name, issuer);
        }).toList();
        return new Profile(specialties, text(profile.experienceSummary(), 1000), text(profile.bio(), 2000),
            text(profile.coachingPhilosophy(), 2000), credentials, Boolean.TRUE.equals(profile.published()),
            Boolean.TRUE.equals(profile.showProfileImage()));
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
