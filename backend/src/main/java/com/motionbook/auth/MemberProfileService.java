package com.motionbook.auth;

import com.motionbook.auth.MemberAuthService.MemberView;
import java.text.Normalizer;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
class MemberProfileService {
    private static final Pattern EDGE_WHITESPACE = Pattern.compile("^\\s+|\\s+$", Pattern.UNICODE_CHARACTER_CLASS);
    private final MemberRepository members;
    private final MemberAuthService auth;
    private final MemberProfileImageStore images;

    MemberProfileService(MemberRepository members, MemberAuthService auth, MemberProfileImageStore images) {
        this.members = members;
        this.auth = auth;
        this.images = images;
    }

    @Transactional
    public MemberView updateNickname(MemberView session, String value) {
        if (value == null) throw MemberProfileFailure.invalid("닉네임을 입력해 주세요.");
        String nickname = Normalizer.normalize(EDGE_WHITESPACE.matcher(value).replaceAll(""), Normalizer.Form.NFC);
        int length = nickname.codePointCount(0, nickname.length());
        if (length < 2 || length > 30 || nickname.codePoints().anyMatch(MemberProfileService::invisible)) {
            throw MemberProfileFailure.invalid("닉네임은 2~30자이며 제어 문자나 비표시 문자를 포함할 수 없습니다.");
        }
        var member = memberForUpdate(session);
        members.updateNickname(member.memberId(), nickname);
        return auth.current(member.memberId());
    }

    @Transactional
    public byte[] readImage(MemberView session) {
        var member = checkedVersion(members.findForImageRead(session.memberId())
            .orElseThrow(MemberProfileFailure::unauthenticated), session);
        if (member.profileImageKey() == null) {
            throw new MemberProfileFailure(HttpStatus.NOT_FOUND, "PROFILE_IMAGE_NOT_FOUND",
                "등록된 프로필 이미지가 없습니다.");
        }
        return images.read(member.profileImageKey());
    }

    @Transactional
    public MemberView replaceImage(MemberView session, byte[] image) {
        var member = memberForUpdate(session);
        return updateImage(member, images.save(image));
    }

    @Transactional
    public MemberView deleteImage(MemberView session) {
        var member = memberForUpdate(session);
        if (member.profileImageKey() == null) return auth.view(member);
        return updateImage(member, null);
    }

    private MemberView updateImage(MemberRepository.Member member, UUID newKey) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == STATUS_COMMITTED) images.discard(member.profileImageKey());
                else if (status == STATUS_ROLLED_BACK) images.discard(newKey);
            }
        });
        members.updateProfileImage(member.memberId(), newKey);
        return auth.current(member.memberId());
    }

    private MemberRepository.Member memberForUpdate(MemberView session) {
        return checkedVersion(members.findForUpdate(session.memberId())
            .orElseThrow(MemberProfileFailure::unauthenticated), session);
    }

    private MemberRepository.Member checkedVersion(MemberRepository.Member member, MemberView session) {
        if (member.credentialVersion() != session.credentialVersion()) throw MemberProfileFailure.unauthenticated();
        return member;
    }

    private static boolean invisible(int codePoint) {
        int type = Character.getType(codePoint);
        return Character.isIdentifierIgnorable(codePoint) || type == Character.CONTROL
            || type == Character.FORMAT || type == Character.SURROGATE || type == Character.LINE_SEPARATOR
            || type == Character.PARAGRAPH_SEPARATOR || codePoint == 0x034F || codePoint == 0x3164
            || codePoint == 0xFFA0 || codePoint == 0x115F || codePoint == 0x1160
            || (codePoint >= 0xFDD0 && codePoint <= 0xFDEF) || (codePoint & 0xFFFE) == 0xFFFE;
    }
}
