/** Presentation only: remove numeric scores without changing saved feedback or measurements. */
export function withoutDisplayScore(message) {
  if (typeof message !== "string") return "";
  return message
    .replace(
      /(?:종합\s*)?(?:점수|유사도)\s*(?:는|가|[:：])?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*점(?:입니다|이에요|예요|이었어요|였어요)?\.?/g,
      "",
    )
    .replace(
      /\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*점(?:입니다|이에요|예요|이었어요|였어요)?\.?/g,
      "",
    )
    .replace(/(?:점수|유사도)\s*[:：]?\s*$/g, "")
    .replace(/(?:등급\s*[:：]?\s*[A-F][+-]?|[A-F][+-]?\s*등급)/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[·\s.,]+|[·\s,]+$/g, "")
    .trim();
}
