package com.motionbook.auth;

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
    public record MemberView(UUID memberId, String email, String role) {}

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
    private final PasswordEncoder passwords = new DelegatingPasswordEncoder(
        "pbkdf2", Map.of("pbkdf2", Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8())
    );
    private final String dummyHash = passwords.encode(UUID.randomUUID().toString());

    public MemberAuthService(MemberRepository members) {
        this.members = members;
    }

    public MemberView register(String email, String password) {
        String normalized = normalizeEmail(email);
        if (password == null || password.length() < 8 || password.length() > 128) {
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

    private MemberView view(MemberRepository.Member member) {
        return new MemberView(member.memberId(), member.email(), member.role());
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
