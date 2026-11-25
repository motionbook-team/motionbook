const phrases = new Map([
  [
    "영상에서 목표로 설정한 평행 깊이에 도달했어요.",
    "목표한 스쿼트 깊이까지 잘 앉았어요.",
  ],
  [
    "영상에서 설정한 평행 깊이 또는 무릎 굽힘 조건에 미치지 않았어요.",
    "앉는 깊이나 무릎을 굽히는 정도가 기준에 조금 못 미쳤어요.",
  ],
  [
    "가장 낮은 구간에서도 허벅지가 목표 수평 범위보다 위에 있었어요.",
    "가장 낮게 앉았을 때도 엉덩이가 목표 높이보다 위에 있었어요.",
  ],
  [
    "허벅지 높이는 목표 범위였지만, 무릎 굽힘은 설정한 보조 기준에 미치지 않았어요.",
    "엉덩이는 목표 깊이까지 내려갔지만, 무릎 굽힘 정도는 기준과 차이가 있었어요.",
  ],
  [
    "측면 영상에서 가장 낮은 구간의 허벅지 기울기를 확인해 보세요.",
    "무리가 가지 않는 선에서 의자에 앉듯 엉덩이를 뒤·아래로 조금만 더 내려 보세요. 옆에서 찍은 영상으로 가장 낮게 앉은 자세를 함께 확인하면 좋아요.",
  ],
  [
    "상체 기울기가 동작 중 비교적 일정한 흐름으로 변했어요.",
    "앉고 일어서는 동안 상체 움직임이 전반적으로 부드러웠어요.",
  ],
  [
    "상체 기울기가 갑자기 바뀌는 구간이 관찰됐어요.",
    "앉거나 일어서는 중간에 상체 각도가 갑자기 변하는 구간이 있었어요.",
  ],
  [
    "상체의 기울기가 갑자기 바뀌지 않도록 내려가고 올라오는 흐름을 이어 보세요.",
    "내려가기 전에 배에 살짝 힘을 주고 시선을 정면에 두면, 동작 중 상체가 갑자기 쏠리는 걸 줄일 수 있어요.",
  ],
  [
    "서 있는 자세로 시작해 내려갔다가 다시 서는 동작이 확인됐어요.",
    "시작부터 앉았다가 완전히 일어서는 동작까지 깔끔하게 마쳤어요.",
  ],
  [
    "무릎 각도가 내려갈 때와 올라올 때 비교적 연속적으로 변했어요.",
    "내려가고 일어설 때 무릎이 끊기지 않고 부드럽게 움직였어요.",
  ],
  [
    "하강 또는 상승 중 무릎 각도 변화가 불규칙한 구간이 관찰됐어요.",
    "내려가거나 일어설 때 무릎 움직임이 고르지 않게 변하는 구간이 있었어요.",
  ],
  [
    "내려갈 때와 올라올 때 무릎 움직임이 갑자기 바뀌지 않도록 해 보세요.",
    "내려갈 때 속도를 조금 늦추고 발바닥 전체로 바닥을 밀며 일어나면, 무릎 움직임을 일정하게 유지하는 데 도움이 돼요.",
  ],
]);

const comparisonLabels = {
  "무릎 각도": "무릎 움직임",
  "상체 기울기": "상체 자세",
  깊이: "스쿼트 깊이",
  타이밍: "동작 속도",
};

function parsePhaseDifferences(measurement, unit) {
  const descent = measurement.match(
    new RegExp(`하강\\s*(\\d+(?:\\.\\d+)?)${unit}`),
  );
  const ascent = measurement.match(
    new RegExp(`상승\\s*(\\d+(?:\\.\\d+)?)${unit}`),
  );
  if (!descent || !ascent) return null;
  return {
    descentText: descent[1],
    ascentText: ascent[1],
    descent: Number(descent[1]),
    ascent: Number(ascent[1]),
  };
}

function buildExpertExplanation(metric, score, measurement) {
  const roundedScore = Math.round(score);

  if (metric === "무릎 각도") {
    const phases = parsePhaseDifferences(measurement, "°");
    if (phases) {
      if (roundedScore >= 85) {
        return `전문가와 무릎 움직임이 전반적으로 잘 맞아요(하강 차이 ${phases.descentText}°, 상승 차이 ${phases.ascentText}°). 지금의 안정적인 리듬을 이어가 보세요.`;
      }
      if (Math.abs(phases.descent - phases.ascent) >= 3) {
        const descentLarger = phases.descent > phases.ascent;
        const largerLabel = descentLarger ? "내려갈 때" : "일어설 때";
        const smallerLabel = descentLarger ? "일어설 때" : "내려갈 때";
        const largerText = descentLarger
          ? phases.descentText
          : phases.ascentText;
        const smallerText = descentLarger
          ? phases.ascentText
          : phases.descentText;
        return `${largerLabel} 무릎 각도 차이(${largerText}°)가 ${smallerLabel}(${smallerText}°)보다 조금 더 컸어요. 차이가 큰 구간에서 무릎이 흔들리지 않도록 천천히 움직여 보세요.`;
      }
      return `내려갈 때(${phases.descentText}°)와 일어설 때(${phases.ascentText}°) 모두 전문가와 무릎 각도 차이가 조금 있었어요. 편안한 범위에서 일정한 궤적으로 움직여 보세요.`;
    }
    if (roundedScore >= 85) {
      return "전문가와 무릎 움직임이 전반적으로 잘 맞아요. 지금의 안정적인 흐름을 유지해 보세요.";
    }
    if (roundedScore >= 70) {
      return "전문가와 무릎 움직임이 대체로 비슷하지만 일부 구간에서 차이가 있어요. 옆에서 찍은 영상으로 무릎의 흐름을 확인해 보세요.";
    }
    return "전문가와 무릎 움직임에 차이가 있었어요. 옆에서 찍은 두 영상을 보며 내려가고 일어설 때 무릎의 흐름을 비교해 보세요.";
  }

  if (metric === "상체 기울기") {
    const phases = parsePhaseDifferences(measurement, "°");
    if (phases) {
      if (roundedScore >= 85) {
        return `스쿼트 중 상체 각도 변화가 전문가와 비슷하게 안정적이에요(하강 차이 ${phases.descentText}°, 상승 차이 ${phases.ascentText}°).`;
      }
      if (Math.abs(phases.descent - phases.ascent) >= 3) {
        const descentLarger = phases.descent > phases.ascent;
        const largerLabel = descentLarger ? "내려갈 때" : "일어설 때";
        const smallerLabel = descentLarger ? "일어설 때" : "내려갈 때";
        const largerText = descentLarger
          ? phases.descentText
          : phases.ascentText;
        const smallerText = descentLarger
          ? phases.ascentText
          : phases.descentText;
        return `${largerLabel} 상체 각도 차이(${largerText}°)가 ${smallerLabel}(${smallerText}°)보다 컸어요. 스쿼트 중 상체는 자연스럽게 기울어질 수 있으니, 복부에 힘을 주며 흐름을 일정하게 유지해 보세요.`;
      }
      return `하강(${phases.descentText}°)과 상승(${phases.ascentText}°) 구간에서 전문가와 상체 각도 차이가 있었어요. 체형에 따라 상체 각도는 다를 수 있으므로, 허리가 꺾이지 않는 선에서 편안하게 지지해 보세요.`;
    }
    if (roundedScore >= 85) {
      return "스쿼트 중 상체 움직임이 전문가와 비슷하게 안정적이에요.";
    }
    if (roundedScore >= 70) {
      return "전반적인 상체 흐름은 무난하지만 일부 구간에서 각도 차이가 있었어요. 몸통에 가볍게 힘을 주며 동작을 이어가 보세요.";
    }
    return "전문가와 상체 각도 흐름에 차이가 있었어요. 상체는 체형에 따라 자연스럽게 기울어질 수 있으니, 두 영상을 보며 몸통을 안정적으로 지지하는 연습을 해 보세요.";
  }

  if (metric === "깊이") {
    const depthMatch = measurement.match(/(\d+(?:\.\d+)?)%/);
    if (depthMatch) {
      const depthText = depthMatch[1];
      if (roundedScore >= 85) {
        return `가장 낮게 앉은 지점의 깊이가 전문가 기준과 거의 비슷해요(차이 ${depthText}%). 지금의 가동 범위를 유지해 보세요.`;
      }
      if (roundedScore >= 70) {
        return `가장 낮게 앉았을 때 전문가 기준과 약 ${depthText}% 차이가 났어요. 불편하지 않은 범위에서 앉는 깊이를 조금씩 맞춰 보세요.`;
      }
      return `가장 낮게 앉은 지점이 전문가 기준과 약 ${depthText}% 차이가 났어요. 무리하게 깊이를 따라 하기보다 통증이 없는 범위에서 점진적으로 가동 범위를 넓혀 보세요.`;
    }
    return roundedScore >= 85
      ? "가장 낮게 앉은 지점의 깊이가 전문가 기준과 잘 맞아요."
      : "가장 낮게 앉았을 때의 자세를 비교해 보세요. 깊이를 무리하게 따라 하기보다 편안하게 움직일 수 있는 범위를 확인해 보세요.";
  }

  const phases = parsePhaseDifferences(measurement, "%");
  if (phases) {
    if (roundedScore >= 85) {
      return `내려가고 일어서는 동작 박자가 전문가와 잘 맞아요(하강 차이 ${phases.descentText}%, 상승 차이 ${phases.ascentText}%).`;
    }
    if (Math.abs(phases.descent - phases.ascent) >= 5) {
      const descentLarger = phases.descent > phases.ascent;
      const largerLabel = descentLarger ? "내려가는 구간" : "일어서는 구간";
      const smallerLabel = descentLarger ? "일어서는 구간" : "내려가는 구간";
      const largerText = descentLarger ? phases.descentText : phases.ascentText;
      const smallerText = descentLarger
        ? phases.ascentText
        : phases.descentText;
      return `${largerLabel}의 시간 차이(${largerText}%)가 ${smallerLabel}(${smallerText}%)보다 컸어요. 두 구간의 박자를 일정하게 맞추는 연습을 해 보세요.`;
    }
    return `하강(${phases.descentText}%)과 상승(${phases.ascentText}%) 구간의 시간 차이가 있었어요. 편안하고 일정한 박자로 동작을 부드럽게 이어 보세요.`;
  }
  return roundedScore >= 85
    ? "내려가고 일어서는 동작 박자가 전문가와 잘 맞아요."
    : "내려가고 일어서는 동작 속도를 비교해 보세요. 편안하고 일정한 박자로 동작을 부드럽게 이어 보세요.";
}

// 기존 판정 문구의 표시만 바꿉니다. 새로운 평가 기준은 만들지 않습니다.
export function coachSquatFeedback(message) {
  const source = message.trim().replace(/^\d+\s*회차\s*·\s*/, "");
  const match = source.match(
    /^전문가 비교 · (무릎 각도|상체 기울기|깊이|타이밍)(?: 유사도)? (\d+(?:\.\d+)?)점(?:\.\s*(.*))?$/s,
  );
  if (match && Number(match[2]) <= 100) {
    const metric = match[1];
    const score = Number(match[2]);
    const measurement = match[3] ?? "";
    const label = comparisonLabels[metric];
    const tip = buildExpertExplanation(metric, score, measurement);
    return {
      text: `전문가 비교 · ${label} ${Math.round(score)}점. ${tip}`,
      measurement,
      label,
      score,
      explanation: tip,
    };
  }
  // 알 수 없는 문구나 측정 불가 안내는 자세 오류로 바꾸지 않습니다.
  return { text: phrases.get(source) ?? source };
}
