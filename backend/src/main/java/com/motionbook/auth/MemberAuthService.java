package com.motionbook.auth;

import com.fasterxml.jackson.annotation.JsonIgnore;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class MemberAuthService {
    public record MemberView(UUID memberId, String email, String role, String nickname,
                             String profileImageUrl, @JsonIgnore long credentialVersion) {
        public MemberView(UUID memberId, String email, String role) {
            this(memberId, email, role, null, null, 0);
        }
    }

    private record PasswordWindow(long startedAt, int attempts) {}

    private static final long PASSWORD_WINDOW_NANOS = Duration.ofMinutes(5).toNanos();
    private static final int MAX_PASSWORD_ATTEMPTS = 5;
    private static final int MAX_TRACKED_MEMBERS = 10_000;

    public static class AuthFailure extends org.springframework.web.server.ResponseStatusException {
        final HttpStatus status;

        AuthFailure(HttpStatus status, String message) {
            super(status, message);
            this.status = status;
        }

        @Override
        public String getMessage() {
            return getReason();
        }
    }

    private final MemberRepository members;
    private final Map<UUID, PasswordWindow> passwordAttempts = new HashMap<>();
    private final PasswordEncoder passwords = new DelegatingPasswordEncoder(
        "pbkdf2", Map.of("pbkdf2", Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8())
    );
    private final String dummyHash = passwords.encode(UUID.randomUUID().toString());

    public MemberAuthService(MemberRepository members) {
        this.members = members;
    }

    public MemberView register(String email, String password) {
        String normalized = normalizeEmail(email);
        if (!validNewPassword(password)) {
            throw new AuthFailure(HttpStatus.BAD_REQUEST, "비밀번호는 8~128자로 입력해 주세요.");
        }
        String hash = passwords.encode(password);
        try {
            return view(members.create(normalized, hash));
        } catch (DuplicateKeyException error) {
            throw new AuthFailure(HttpStatus.CONFLICT, "이미 가입된 이메일입니다.");
        }
    }

    public MemberView login(String email, String password) {
        String normalized = normalizeEmail(email);
        if (password == null || password.isEmpty() || password.length() > 128) {
            throw invalidCredentials();
        }
        var member = members.findByEmail(normalized);
        String hash = member.map(MemberRepository.Member::passwordHash).orElse(dummyHash);
        boolean matches = passwords.matches(password, hash);
        if (member.isEmpty() || !matches) {
            throw invalidCredentials();
        }
        return view(member.get());
    }

    public MemberView current(UUID memberId) {
        return members.findById(memberId).map(this::view)
            .orElseThrow(() -> new AuthFailure(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다."));
    }

    public void changePassword(MemberView sessionMember, String currentPassword, String newPassword) {
        if (currentPassword == null || currentPassword.isEmpty() || currentPassword.length() > 128
            || !validNewPassword(newPassword)) {
            throw MemberProfileFailure.invalid("현재 비밀번호와 8~128자의 새 비밀번호를 입력해 주세요.");
        }

        UUID memberId = sessionMember.memberId();
        var snapshot = members.findById(memberId).orElseThrow(MemberProfileFailure::unauthenticated);
        if (snapshot.credentialVersion() != sessionMember.credentialVersion()) throw passwordConflict();

        reservePasswordAttempt(memberId);
        if (!passwords.matches(currentPassword, snapshot.passwordHash())) {
            throw new MemberProfileFailure(HttpStatus.FORBIDDEN, "CURRENT_PASSWORD_MISMATCH",
                "현재 비밀번호가 일치하지 않습니다.");
        }

        if (!members.changePassword(memberId, snapshot.credentialVersion(), passwords.encode(newPassword))) {
            throw passwordConflict();
        }
        synchronized (passwordAttempts) {
            passwordAttempts.remove(memberId);
        }
    }

    private void reservePasswordAttempt(UUID memberId) {
        long now = System.nanoTime();
        synchronized (passwordAttempts) {
            passwordAttempts.values().removeIf(window -> now - window.startedAt() >= PASSWORD_WINDOW_NANOS);
            var existing = passwordAttempts.get(memberId);
            if ((existing == null && passwordAttempts.size() >= MAX_TRACKED_MEMBERS)
                || (existing != null && existing.attempts() >= MAX_PASSWORD_ATTEMPTS)) {
                throw new MemberProfileFailure(HttpStatus.TOO_MANY_REQUESTS, "PASSWORD_CHANGE_RATE_LIMITED",
                    "비밀번호 확인 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.");
            }
            passwordAttempts.put(memberId, existing == null
                ? new PasswordWindow(now, 1)
                : new PasswordWindow(existing.startedAt(), existing.attempts() + 1));
        }
    }

    private static boolean validNewPassword(String password) {
        return password != null && password.length() >= 8 && password.length() <= 128;
    }

    private static MemberProfileFailure passwordConflict() {
        return new MemberProfileFailure(HttpStatus.CONFLICT, "PASSWORD_CHANGE_CONFLICT",
            "비밀번호가 이미 변경되었습니다. 다시 로그인해 주세요.");
    }

    MemberView view(MemberRepository.Member member) {
        UUID key = member.profileImageKey();
        String imageUrl = key == null ? null : "/api/auth/me/profile-image?v="
            + UUID.nameUUIDFromBytes(key.toString().getBytes(StandardCharsets.UTF_8));
        return new MemberView(member.memberId(), member.email(), member.role(), member.nickname(),
            imageUrl, member.credentialVersion());
    }

    private String normalizeEmail(String email) {
        String normalized = email == null ? "" : email.strip().toLowerCase(Locale.ROOT);
        if (normalized.length() > 254 || !normalized.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
            throw new AuthFailure(HttpStatus.BAD_REQUEST, "이메일 형식을 확인해 주세요.");
        }
        return normalized;
    }

    private AuthFailure invalidCredentials() {
        return new AuthFailure(HttpStatus.UNAUTHORIZED, "이메일 또는 비밀번호를 확인해 주세요.");
    }
}
