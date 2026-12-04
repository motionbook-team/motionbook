import { Link } from "react-router";
import { getRepeatAnalysisPath } from "../../services/repeatAnalysis.js";

export default function RepeatAnalysisLink({ analysis }) {
  const path = getRepeatAnalysisPath(analysis);
  if (!path) return null;
  return (
    <Link className="button light" to={path}>
      같은 기준 영상으로 다시 분석
    </Link>
  );
}
