"""기존 스쿼트 실행기를 공통 분석기 호출 규격에 연결합니다."""

from squat.load_squat_result import SquatResultFormatError, load_squat_details, load_squat_result
from squat.run_squat_analysis import FACINGS, AnalysisError, run_analysis


def _failure(status, code, message):
    # 공통 앱이 분석기를 등록할 때 순환 import를 피하도록 호출 시 가져옵니다.
    from server.app import Failure

    return Failure(status, code, message)


def run(request):
    """공통 요청에서 분석 입력을 읽고 점수와 피드백을 반환합니다."""
    profile = request.referenceProfilePath
    if profile is None:
        raise _failure(422, "INVALID_INPUT", "스쿼트 비교용 기준 프로필이 필요합니다.")
    if not profile.is_file():
        raise _failure(404, "FILE_NOT_FOUND", "스쿼트 비교용 기준 프로필을 찾을 수 없습니다.")

    # 생략한 방향만 실행기에서 자동으로 결정합니다.
    options = request.options
    expert_facing = options.get("expertFacing")
    user_facing = options.get("userFacing")
    if any(key in options and options[key] not in FACINGS for key in ("expertFacing", "userFacing")):
        raise _failure(422, "INVALID_INPUT", "기준 영상과 사용자 영상의 측면 방향을 확인해 주세요.")

    try:
        # 공통 서버가 workDir를 생성하므로 실행기에는 새 하위 경로를 넘깁니다.
        final_path = run_analysis(
            video=request.userVideoPath,
            expert_profile=profile,
            expert_facing=expert_facing,
            user_facing=user_facing,
            output_dir=request.workDir / "squat",
        )
        result = load_squat_result(final_path)
    except AnalysisError as error:
        raise _failure(500, "ANALYSIS_ERROR", "스쿼트 분석을 완료하지 못했습니다.") from error
    except (OSError, SquatResultFormatError) as error:
        raise _failure(500, "ANALYSIS_ERROR", "스쿼트 분석 결과를 읽을 수 없습니다.") from error

    if result["status"] == "withheld":
        raise _failure(422, "NOT_COMPARABLE", "스쿼트 비교 점수를 산출할 수 없습니다.")

    feedback = [
        message
        for category in ("good", "improve", "tip")
        for message in result["feedback"][category]
        if message.strip()
    ]
    if not feedback:
        raise _failure(500, "ANALYSIS_ERROR", "스쿼트 분석 피드백이 비어 있습니다.")

    try:
        details = load_squat_details(final_path)
    except (OSError, SquatResultFormatError) as error:
        raise _failure(500, "ANALYSIS_ERROR", "스쿼트 상세 결과를 읽을 수 없습니다.") from error

    feedback.extend(details["feedback"]["expertComparison"])
    return {"score": result["final_score"], "feedback": feedback, "squatDetails": details}
