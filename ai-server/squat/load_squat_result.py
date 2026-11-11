"""스쿼트 분석 파일에서 서비스 연동에 필요한 내부 데이터를 읽습니다."""

import json
from pathlib import Path


class SquatResultFormatError(ValueError):
    """분석 파일의 JSON 문법이나 필수 필드 형식이 잘못된 경우입니다."""


def _read_object(path):
    # 파일 누락은 경로가 포함된 FileNotFoundError로 호출자에게 전달합니다.
    try:
        result = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise SquatResultFormatError(f"{path}: JSON을 읽을 수 없습니다. {error}") from error
    if not isinstance(result, dict):
        raise SquatResultFormatError(f"{path}: 최상위 값은 JSON 객체여야 합니다.")
    return result


def _string_list(data, key, path, field):
    value = data.get(key)
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise SquatResultFormatError(f"{path}: {field}는 문자열 배열이어야 합니다.")
    return value


def load_squat_result(final_score_path):
    """run_analysis()가 반환한 경로와 같은 작업 폴더의 기본 채점 결과를 읽습니다."""
    final_path = Path(final_score_path)
    final = _read_object(final_path)
    status = final.get("status")
    if status not in ("calculated", "withheld"):
        raise SquatResultFormatError(f"{final_path}: status는 calculated 또는 withheld여야 합니다.")
    if "final_score" not in final:
        raise SquatResultFormatError(f"{final_path}: final_score 필드가 필요합니다.")

    score = final["final_score"]
    # 보류 상태의 null을 유지하고, 계산된 0점은 유효한 점수로 처리합니다.
    if status == "withheld":
        if score is not None:
            raise SquatResultFormatError(f"{final_path}: withheld의 final_score는 null이어야 합니다.")
    elif type(score) not in (int, float) or not 0 <= score <= 100:
        raise SquatResultFormatError(f"{final_path}: final_score는 0~100 사이의 숫자여야 합니다.")
    reasons = _string_list(final, "reasons", final_path, "reasons")

    basic_path = final_path.with_name("basic-score.json")
    basic = _read_object(basic_path)
    feedback = basic.get("feedback")
    if not isinstance(feedback, dict):
        raise SquatResultFormatError(f"{basic_path}: feedback은 JSON 객체여야 합니다.")

    return {
        "status": status,
        "final_score": score,
        "reasons": reasons,
        "feedback": {
            key: _string_list(feedback, key, basic_path, f"feedback.{key}")
            for key in ("good", "improve", "tip")
        },
    }
