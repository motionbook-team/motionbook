package com.motionbook;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * 전문가 영상의 제목·가격·상태 정보를 PostgreSQL에 저장하는 간단한 클래스입니다.
 *
 * 영상 원본은 기존 uploads/ 폴더에 남기고, 여기서는 정보만 SQL로 관리합니다.
 * 테이블 생성·수정은 Flyway의 V*.sql 파일이 담당합니다.
 * Spring Data JPA를 도입하지 않아 SQL을 바로 읽고 이해할 수 있습니다.
 */
@Component
public class VideoCatalog {
    public record ReferenceVideo(
        UUID referenceId, UUID expertId, String exerciseId, String title, int priceKrw,
        String processingStatus, boolean hidden, String originalFileName, double durationSeconds, String poseError,
        String description, String keyPoints, String filmingGuide, String difficulty, String filmingDirection,
        String accessMode, String publicationStatus
    ) {
        // Preserve compatibility with legacy test data and imported reference fixtures.
        public ReferenceVideo(UUID referenceId, UUID expertId, String exerciseId, String title, int priceKrw,
            String processingStatus, boolean hidden, String originalFileName, double durationSeconds, String poseError,
            String description, String keyPoints, String filmingGuide, String difficulty, String filmingDirection) {
            this(referenceId, expertId, exerciseId, title, priceKrw, processingStatus, hidden,
                originalFileName, durationSeconds, poseError, description, keyPoints, filmingGuide,
                difficulty, filmingDirection, priceKrw == 0 ? "FREE" : "INDIVIDUAL", "PUBLISHED");
        }
    }

    private final JdbcTemplate db;
    private final Path legacyFolder;

    public VideoCatalog(JdbcTemplate db, @Value("${motionbook.data-dir:data}") String dataDir) {
        this.db = db;
        this.legacyFolder = Paths.get(dataDir).toAbsolutePath().normalize().resolve("references");
    }

    // DB의 컬럼을 화면/API에서 사용하는 필드명으로 한 번만 변환합니다.
    private final org.springframework.jdbc.core.RowMapper<ReferenceVideo> mapper = (rs, row) ->
        new ReferenceVideo(
            rs.getObject("reference_id", UUID.class),
            rs.getObject("expert_id", UUID.class),
            rs.getString("exercise_id"),
            rs.getString("title"),
            rs.getInt("price_krw"),
            rs.getString("processing_status"),
            rs.getBoolean("hidden"),
            rs.getString("original_file_name"),
            rs.getDouble("duration_seconds"),
            rs.getString("pose_error"),
            rs.getString("description"), rs.getString("key_points"), rs.getString("filming_guide"),
            rs.getString("difficulty"), rs.getString("filming_direction"),
            rs.getString("access_mode"), rs.getString("publication_status")
        );

    /** 영상 조회는 서버 메모리가 아닌 PostgreSQL 데이터를 읽습니다. */
    public List<ReferenceVideo> all() {
        return db.query("SELECT * FROM reference_videos ORDER BY created_at DESC, reference_id DESC", mapper);
    }

    public ReferenceVideo require(UUID id) {
        List<ReferenceVideo> rows = db.query(
            "SELECT * FROM reference_videos WHERE reference_id = ?", mapper, id
        );
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "영상을 찾을 수 없습니다.");
        }
        return rows.get(0);
    }

    /**
     * 같은 영상번호가 있으면 수정, 없으면 새로 등록합니다.
     * 업로드·수정 컨트롤러가 기존과 똑같이 save()만 호출하면 됩니다.
     */
    public synchronized void save(ReferenceVideo video) throws IOException {
        db.update("""
            INSERT INTO reference_videos
                (reference_id, expert_id, exercise_id, title, price_krw,
                 processing_status, hidden, original_file_name, duration_seconds,
                 description, key_points, filming_guide, difficulty, filming_direction, access_mode)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (reference_id) DO UPDATE SET
                exercise_id = EXCLUDED.exercise_id,
                title = EXCLUDED.title,
                price_krw = EXCLUDED.price_krw,
                processing_status = EXCLUDED.processing_status,
                hidden = EXCLUDED.hidden,
                description = EXCLUDED.description,
                key_points = EXCLUDED.key_points,
                filming_guide = EXCLUDED.filming_guide,
                difficulty = EXCLUDED.difficulty,
                filming_direction = EXCLUDED.filming_direction
            """,
            video.referenceId(), video.expertId(), video.exerciseId(), video.title(),
            video.priceKrw(), video.processingStatus(), video.hidden(),
            video.originalFileName(), video.durationSeconds(), video.description(),
            video.keyPoints(), video.filmingGuide(), video.difficulty(), video.filmingDirection(), video.accessMode()
        );
    }

    /** 삭제 요청 시 DB 기록도 함께 지웁니다. */
    public synchronized void delete(UUID id) throws IOException {
        db.update("DELETE FROM reference_videos WHERE reference_id = ?", id);
    }

    /**
     * 기존 개발용 .properties 영상 등록 정보가 있으면 DB에 1회 옮깁니다.
     * 복사가 성공한 파일은 삭제하지 않고 data/references-imported/에 보관합니다.
     * DB에 이미 있는 영상번호는 덮어쓰지 않으므로 재실행해도 안전합니다.
     */
    @PostConstruct
    public void importLegacyData() throws IOException {
        if (Files.isDirectory(legacyFolder)) {
            Path archive = legacyFolder.resolveSibling("references-imported");
            try (DirectoryStream<Path> files = Files.newDirectoryStream(legacyFolder, "*.properties")) {
                for (Path path : files) {
                    Properties values = new Properties();
                    try (Reader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
                        values.load(reader);
                    }
                    ReferenceVideo video;
                    try {
                        video = new ReferenceVideo(
                            UUID.fromString(values.getProperty("referenceId")),
                            UUID.fromString(values.getProperty("expertId")),
                            values.getProperty("exerciseId"),
                            values.getProperty("title"),
                            Integer.parseInt(values.getProperty("priceKrw")),
                            values.getProperty("processingStatus", "PROCESSING"),
                            Boolean.parseBoolean(values.getProperty("hidden", "false")),
                            values.getProperty("originalFileName", "video"),
                            Double.parseDouble(values.getProperty("durationSeconds")),
                            null, null, null, null, null, null
                        );
                    } catch (RuntimeException ex) {
                        throw new IOException("기존 영상 등록 정보를 읽을 수 없습니다: " + path, ex);
                    }

                    // Keep existing video metadata unchanged when the legacy ID is already present.
                    try {
                        db.update("""
                            INSERT INTO reference_videos
                                (reference_id, expert_id, exercise_id, title, price_krw,
                                 processing_status, hidden, original_file_name, duration_seconds, access_mode)
                            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                            WHERE NOT EXISTS (
                                SELECT 1 FROM reference_videos WHERE reference_id = ?
                            )
                            """,
                            video.referenceId(), video.expertId(), video.exerciseId(), video.title(),
                            video.priceKrw(), video.processingStatus(), video.hidden(),
                            video.originalFileName(), video.durationSeconds(), video.accessMode(),
                            video.referenceId()
                        );
                    } catch (DuplicateKeyException concurrentImport) {
                        // Another importer inserted the same legacy video concurrently.
                    }

                    // Create only a missing classification row, based on the persisted video record.
                    ensureClassification(video.referenceId());
                    Files.createDirectories(archive);
                    Files.move(path, archive.resolve(path.getFileName()),
                        StandardCopyOption.REPLACE_EXISTING);
                }
            }
        }

        // Also repair old database rows when there are no legacy property files.
        backfillMissingClassifications();
    }

    private void ensureClassification(UUID referenceId) {
        try {
            db.update("""
                INSERT INTO reference_classifications
                    (reference_id, raw_exercise_name, review_status, ai_status)
                SELECT v.reference_id,
                       LEFT(COALESCE(e.name, NULLIF(TRIM(v.exercise_id), ''),
                                     NULLIF(TRIM(v.title), ''), '미분류'), 80),
                       'PENDING', 'NOT_STARTED'
                FROM reference_videos v
                LEFT JOIN reference_exercises e ON e.exercise_id = v.exercise_id
                WHERE v.reference_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM reference_classifications c
                      WHERE c.reference_id = v.reference_id
                  )
                """, referenceId);
        } catch (DuplicateKeyException concurrentInsert) {
            // Another importer created the classification row concurrently.
        }
    }

    private void backfillMissingClassifications() {
        String sql = """
            INSERT INTO reference_classifications
                (reference_id, raw_exercise_name, review_status, ai_status)
            SELECT v.reference_id,
                   LEFT(COALESCE(e.name, NULLIF(TRIM(v.exercise_id), ''),
                                 NULLIF(TRIM(v.title), ''), '미분류'), 80),
                   'PENDING', 'NOT_STARTED'
            FROM reference_videos v
            LEFT JOIN reference_exercises e ON e.exercise_id = v.exercise_id
            WHERE NOT EXISTS (
                SELECT 1
                FROM reference_classifications c
                WHERE c.reference_id = v.reference_id
            )
            """;
        try {
            db.update(sql);
        } catch (DuplicateKeyException concurrentInsert) {
            // Retry after a concurrent importer has committed its row.
            db.update(sql);
        }
    }
}
