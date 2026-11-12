// 화면 시연용 데이터입니다. 분석 서버의 응답 계약과 별도로 관리합니다.
export const squatScoreCriteria = [
  { key: "depth", label: "스쿼트 깊이", max: 30 },
  { key: "stability", label: "상체 안정성", max: 25 },
  { key: "completion", label: "동작 완성도", max: 25 },
  { key: "control", label: "움직임 제어", max: 20 },
];

export const squatRecords = [
  {
    id: "sample-01",
    exercise: "스쿼트",
    analyzedAt: "2026-11-10T14:30:00+09:00",
    status: "completed",
    repetitions: 3,
    scores: { depth: 26, stability: 20, completion: 21, control: 15 },
    feedback: {
      // Good 009 테스트 결과를 이 시연 기록에만 표시합니다.
      expertComparison: [
        "전문가 비교 · 무릎 각도 유사도 80.6점. 평균 각도 차이는 하강 7.6°, 상승 9.9°였어요.",
        "전문가 비교 · 상체 기울기 유사도 70.9점. 평균 각도 차이는 하강 13.1°, 상승 7.3°였어요.",
        "전문가 비교 · 깊이 유사도 76.8점. 최저점에서 엉덩이와 무릎의 상대 높이는 기준 영상과 평균 13.9%(허벅지 길이 기준) 차이가 났어요.",
        "전문가 비교 · 타이밍 유사도 77.7점. 평균 시간 차이는 하강 22.7%, 상승 10.8%였어요. 상승에는 다시 선 자세를 확인하는 시간이 포함돼요.",
      ],
      strengths: ["내려가는 동안 상체 기울기가 일정했어요."],
      improvements: ["2번째 반복에서 기준 동작보다 얕게 내려갔어요."],
      tips: [
        "다음에는 내려갈 때 속도를 조금 늦추고, 가장 낮은 지점에서 잠깐 멈춰 보세요.",
      ],
    },
  },
  {
    id: "sample-02",
    exercise: "스쿼트",
    analyzedAt: "2026-11-08T11:20:00+09:00",
    status: "completed",
    repetitions: 3,
    scores: { depth: 22, stability: 19, completion: 20, control: 15 },
    feedback: {
      strengths: ["세 번 모두 다시 일어서며 동작을 끝까지 마쳤어요."],
      improvements: [
        "마지막 반복에서 일어서는 속도가 앞의 두 번보다 빨랐어요.",
      ],
      tips: [
        "속도를 일정하게 맞추려면 내려갈 때와 올라올 때 각각 속으로 두 박자를 세어 보세요.",
      ],
    },
  },
  {
    id: "sample-03",
    exercise: "스쿼트",
    analyzedAt: "2026-11-06T17:10:00+09:00",
    status: "completed",
    repetitions: 3,
    scores: { depth: 21, stability: 17, completion: 19, control: 14 },
    feedback: {
      strengths: ["세 번 모두 발 위치를 유지했어요."],
      improvements: ["1번째와 3번째 반복에서 상체 기울기 차이가 컸어요."],
      tips: [
        "편한 깊이에서 한 번씩 천천히 반복하고, 옆에서 찍은 영상으로 상체 움직임을 확인해 보세요.",
      ],
    },
  },
];

export const failedSquatRecord = {
  id: "sample-failed",
  exercise: "스쿼트",
  analyzedAt: "2026-11-10T15:00:00+09:00",
  status: "failed",
  reason:
    "영상에서 무릎과 발목이 충분히 보이지 않았어요. 옆에서 전신이 보이도록 촬영해 다시 시도해 주세요.",
};

export const legacyReportSample = {
  score: 78,
  feedback: [
    "동작을 일정한 속도로 수행했어요.",
    "자세가 가장 낮아지는 구간에서 기준 동작과 차이가 있었어요.",
  ],
};
