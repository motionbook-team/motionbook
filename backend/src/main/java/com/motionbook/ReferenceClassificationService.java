package com.motionbook;

import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Stores the administrator's exercise taxonomy assignment, independent of YOLO publication. */
@Service
public class ReferenceClassificationService {
    public record Classification(
        UUID referenceId, String rawExerciseName, String familyCode, String displayName,
        String classificationStatus, String classificationNote, UUID classifiedBy,
        int version, String aiStatus, String aiFamilyCode, String aiNewFamilyName,
        String aiExerciseName, String aiEquipment, Double aiConfidence,
        String aiVisualEvidence, String aiMovementSummary, String aiModel, String aiError
    ) {}

    public record Suggestion(
        String familyCode, String newFamilyName, String displayName, String source,
        Double confidence, String equipment, String visualEvidence, String movementSummary
    ) {}

    public record Item(
        VideoCatalog.ReferenceVideo video, Classification classification, Suggestion suggestion
    ) {}

    public record Decision(
        String familyCode, String newFamilyName, String displayName, Integer expectedVersion
    ) {}

    private final JdbcTemplate db;
    private final VideoCatalog catalog;

    public ReferenceClassificationService(JdbcTemplate db, VideoCatalog catalog) {
        this.db = db;
        this.catalog = catalog;
    }

    public static String normalize(String input) {
        if (input == null || input.isBlank() || input.strip().length() > 80) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "운동명은 1~80자로 입력해 주세요.");
        }
        return input.strip().replaceAll("\\s+", " ");
    }

    @Transactional
    public void register(UUID referenceId, String rawName) {
        db.update("""
            UPDATE reference_videos
            SET classification_raw_exercise_name = ?, classification_review_status = 'PENDING',
                classification_version = COALESCE(classification_version, 0),
                classification_created_at = COALESCE(classification_created_at, now()),
                classification_updated_at = now(),
                classification_ai_status = COALESCE(classification_ai_status, 'NOT_STARTED')
            WHERE reference_id = ? AND classification_raw_exercise_name IS NULL
            """, normalize(rawName), referenceId);
    }

    @Transactional
    public void reset(UUID referenceId, String rawName, UUID expertId) {
        Classification before = classification(referenceId);
        String name = rawName == null ? before.rawExerciseName() : normalize(rawName);

        db.update("""
            UPDATE reference_videos
            SET classification_raw_exercise_name = ?, classification_family_code = NULL,
                classification_display_name = NULL, classification_review_status = 'PENDING',
                classification_review_note = NULL, classification_reviewed_by = NULL,
                classification_reviewed_at = NULL, classification_version = classification_version + 1,
                classification_ai_status = 'NOT_STARTED', classification_ai_family_code = NULL,
                classification_ai_new_family_name = NULL, classification_ai_exercise_name = NULL,
                classification_ai_equipment = NULL, classification_ai_confidence = NULL,
                classification_ai_visual_evidence = NULL, classification_ai_movement_summary = NULL,
                classification_ai_model = NULL, classification_ai_error = NULL,
                classification_ai_analyzed_at = NULL, classification_updated_at = now()
            WHERE reference_id = ?
            """, name, referenceId);
        db.update(
            "UPDATE reference_videos SET exercise_id = NULL WHERE reference_id = ?",
            referenceId
        );
        db.update("""
            INSERT INTO reference_classification_history
                (event_id, reference_id, actor_id, old_status, new_status,
                 old_raw_name, new_raw_name, old_family_code, new_family_code,
                 old_display_name, new_display_name, reason)
            VALUES (?, ?, ?, ?, 'PENDING', ?, ?, ?, NULL, ?, NULL, 'EXPERT_UPDATED')
            """, UUID.randomUUID(), referenceId, expertId, before.classificationStatus(),
            before.rawExerciseName(), name, before.familyCode(), before.displayName());
    }

    public boolean classified(UUID referenceId) {
        Integer count = db.queryForObject("""
            SELECT COUNT(*) FROM reference_videos
            WHERE reference_id = ? AND classification_review_status = 'CLASSIFIED'
            """, Integer.class, referenceId);
        return count != null && count > 0;
    }

    private List<Classification> findClassifications(UUID referenceId) {
        return db.query("""
            SELECT reference_id, classification_raw_exercise_name AS raw_exercise_name,
                   classification_family_code AS family_code,
                   classification_display_name AS display_name,
                   classification_review_status AS review_status,
                   classification_review_note AS review_note,
                   classification_reviewed_by AS reviewed_by,
                   classification_version AS version,
                   classification_ai_status AS ai_status,
                   classification_ai_family_code AS ai_family_code,
                   classification_ai_new_family_name AS ai_new_family_name,
                   classification_ai_exercise_name AS ai_exercise_name,
                   classification_ai_equipment AS ai_equipment,
                   classification_ai_confidence AS ai_confidence,
                   classification_ai_visual_evidence AS ai_visual_evidence,
                   classification_ai_movement_summary AS ai_movement_summary,
                   classification_ai_model AS ai_model,
                   classification_ai_error AS ai_error
            FROM reference_videos
            WHERE reference_id = ? AND classification_raw_exercise_name IS NOT NULL
            """, (rs, row) -> {
                var confidence = rs.getBigDecimal("ai_confidence");
                return new Classification(
                    rs.getObject("reference_id", UUID.class),
                    rs.getString("raw_exercise_name"),
                    rs.getString("family_code"),
                    rs.getString("display_name"),
                    rs.getString("review_status"),
                    rs.getString("review_note"),
                    rs.getObject("reviewed_by", UUID.class),
                    rs.getInt("version"),
                    rs.getString("ai_status"),
                    rs.getString("ai_family_code"),
                    rs.getString("ai_new_family_name"),
                    rs.getString("ai_exercise_name"),
                    rs.getString("ai_equipment"),
                    confidence == null ? null : confidence.doubleValue(),
                    rs.getString("ai_visual_evidence"),
                    rs.getString("ai_movement_summary"),
                    rs.getString("ai_model"),
                    rs.getString("ai_error")
                );
            }, referenceId);
    }

    public Classification classification(UUID referenceId) {
        List<Classification> rows = findClassifications(referenceId);
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "운동 분류 정보를 찾을 수 없습니다.");
        }
        return rows.get(0);
    }

    /**
     * List views must remain available while older video rows are being repaired.
     * This is a response-only fallback; it does not persist or infer an approved category.
     */
    public Classification classificationOrPending(VideoCatalog.ReferenceVideo video) {
        List<Classification> rows = findClassifications(video.referenceId());
        if (!rows.isEmpty()) return rows.get(0);

        String rawName = video.exerciseId();
        if (rawName == null || rawName.isBlank()) rawName = video.title();
        if (rawName == null || rawName.isBlank()) rawName = "미분류";
        rawName = rawName.strip().replaceAll("\\s+", " ");
        if (rawName.length() > 80) rawName = rawName.substring(0, 80);

        return new Classification(
            video.referenceId(), rawName, null, null, "PENDING", null, null, 0,
            "NOT_STARTED", null, null, null, null, null, null, null, null, null
        );
    }

    public List<Item> list() {
        return catalog.all().stream()
            .map(video -> {
                Classification classification = classificationOrPending(video);
                return new Item(video, classification, suggestion(classification));
            })
            .toList();
    }

    /** AI and historical matches are suggestions; only classify() changes the database label. */
    public Suggestion suggestion(Classification classification) {
        if ("CLASSIFIED".equals(classification.classificationStatus())) {
            return new Suggestion(
                classification.familyCode(), null, classification.displayName(),
                "CLASSIFIED", null, null, null, null
            );
        }
        if ("COMPLETED".equals(classification.aiStatus())
            && classification.aiExerciseName() != null) {
            return new Suggestion(
                classification.aiFamilyCode() == null
                    && classification.aiNewFamilyName() != null
                    ? "NEW" : classification.aiFamilyCode(),
                classification.aiNewFamilyName(),
                classification.aiExerciseName(),
                "GEMINI",
                classification.aiConfidence(),
                classification.aiEquipment(),
                classification.aiVisualEvidence(),
                classification.aiMovementSummary()
            );
        }

        List<Suggestion> previous = db.query("""
            SELECT classification_family_code AS family_code,
                   classification_display_name AS display_name
            FROM reference_videos
            WHERE classification_review_status = 'CLASSIFIED'
              AND lower(classification_raw_exercise_name) = lower(?)
              AND reference_id <> ?
              AND classification_family_code IS NOT NULL
            ORDER BY classification_reviewed_at DESC
            LIMIT 1
            """, (rs, row) -> new Suggestion(
                rs.getString("family_code"), null, rs.getString("display_name"),
                "PREVIOUS_CLASSIFICATION", null, null, null, null
            ), classification.rawExerciseName(), classification.referenceId());
        if (!previous.isEmpty()) return previous.get(0);

        List<Suggestion> known = db.query("""
            SELECT e.exercise_id, e.name
            FROM reference_exercises e
            WHERE e.active = TRUE AND lower(e.name) = lower(?)
            UNION
            SELECT e.exercise_id, e.name
            FROM reference_exercise_aliases a
            JOIN reference_exercises e ON e.exercise_id = a.exercise_id
            WHERE e.active = TRUE AND lower(a.alias) = lower(?)
            LIMIT 1
            """, (rs, row) -> new Suggestion(
                rs.getString("exercise_id"), null, rs.getString("name"),
                "KNOWN_NAME", null, null, null, null
            ), classification.rawExerciseName(), classification.rawExerciseName());

        return known.isEmpty()
            ? new Suggestion(null, null, classification.rawExerciseName(),
                "EXPERT_INPUT", null, null, null, null)
            : known.get(0);
    }

    @Transactional
    public Classification classify(UUID referenceId, UUID adminId, Decision decision) {
        if (decision == null || decision.expectedVersion() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "분류 정보와 버전을 확인해 주세요.");
        }

        Classification before = classification(referenceId);
        if (before.version() != decision.expectedVersion()) {
            throw new ApiException(HttpStatus.CONFLICT, "분류 정보가 변경됐습니다. 목록을 새로고침해 주세요.");
        }

        VideoCatalog.ReferenceVideo video = catalog.require(referenceId);
        if (!"READY".equals(video.processingStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "YOLO 검토가 완료된 영상만 분류할 수 있습니다.");
        }

        String displayName = normalize(decision.displayName());
        String familyCode = resolveFamily(decision.familyCode(), decision.newFamilyName());

        int changed = db.update("""
            UPDATE reference_videos
            SET classification_review_status = 'CLASSIFIED',
                classification_family_code = ?, classification_display_name = ?,
                classification_review_note = NULL, classification_reviewed_by = ?,
                classification_reviewed_at = now(), classification_updated_at = now(),
                classification_version = classification_version + 1
            WHERE reference_id = ? AND classification_version = ?
            """, familyCode, displayName, adminId, referenceId, decision.expectedVersion());
        if (changed != 1) {
            throw new ApiException(HttpStatus.CONFLICT, "분류 정보가 변경됐습니다. 목록을 새로고침해 주세요.");
        }

        db.update(
            "UPDATE reference_videos SET exercise_id = ? WHERE reference_id = ?",
            familyCode, referenceId
        );
        db.update("""
            INSERT INTO reference_classification_history
                (event_id, reference_id, actor_id, old_status, new_status,
                 old_raw_name, new_raw_name, old_family_code, new_family_code,
                 old_display_name, new_display_name, reason)
            VALUES (?, ?, ?, ?, 'CLASSIFIED', ?, ?, ?, ?, ?, ?, 'ADMIN_CLASSIFIED')
            """, UUID.randomUUID(), referenceId, adminId,
            before.classificationStatus(), before.rawExerciseName(),
            before.rawExerciseName(), before.familyCode(), familyCode,
            before.displayName(), displayName);

        return classification(referenceId);
    }

    private String resolveFamily(String candidate, String newFamilyName) {
        if (newFamilyName != null && !newFamilyName.isBlank()) {
            String name = normalize(newFamilyName);
            List<String> existing = db.queryForList(
                "SELECT exercise_id FROM reference_exercises WHERE lower(name) = lower(?)",
                String.class, name
            );
            if (!existing.isEmpty()) return existing.get(0);

            String generated = UUID.randomUUID().toString()
                .replace("-", "").substring(0, 16).toUpperCase(Locale.ROOT);
            try {
                db.update(
                    "INSERT INTO reference_exercises(exercise_id, name) VALUES (?, ?)",
                    generated, name
                );
                return generated;
            } catch (DuplicateKeyException duplicate) {
                return db.queryForObject(
                    "SELECT exercise_id FROM reference_exercises WHERE lower(name) = lower(?)",
                    String.class, name
                );
            }
        }

        if (candidate == null || candidate.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "운동군을 선택하거나 새 운동군을 입력해 주세요.");
        }
        String family = candidate.strip().toUpperCase(Locale.ROOT);
        Integer count = db.queryForObject("""
            SELECT COUNT(*) FROM reference_exercises
            WHERE exercise_id = ? AND active = TRUE
            """, Integer.class, family);
        if (count == null || count == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "운동군을 찾을 수 없습니다.");
        }
        return family;
    }
}
