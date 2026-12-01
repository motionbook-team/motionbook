const mockExperts = [
  {
    expertId: "e107566f-77ce-43c2-8a72-2d807a252441",
    displayName: "김도윤",
    profileImageUrl: "/mock-expert-1.jpg",
    specialties: ["웨이트 트레이닝", "스쿼트"],
    bio: "기본 동작부터 안정적으로 쌓아가는 근력 트레이닝을 소개합니다.",
    experienceSummary: "데모 경력: 근력 트레이닝 및 기초 동작 지도",
    coachingPhilosophy:
      "무게보다 먼저 움직임의 기준을 익히는 것을 중요하게 생각합니다.",
    credentials: [],
    isMock: true,
  },
  {
    expertId: "a1000000-0000-4000-8000-000000000002",
    displayName: "이서연",
    profileImageUrl: "/mock-expert-2.jpg",
    specialties: ["필라테스", "코어 컨디셔닝"],
    bio: "호흡과 정렬을 바탕으로 몸의 중심을 사용하는 방법을 안내합니다.",
    experienceSummary: "데모 경력: 매트 필라테스 및 코어 컨디셔닝 지도",
    coachingPhilosophy:
      "작은 움직임도 정확하게 인지하고 반복하는 과정이 중요합니다.",
    credentials: [],
    isMock: true,
  },
  {
    expertId: "a1000000-0000-4000-8000-000000000003",
    displayName: "박준호",
    profileImageUrl: "/mock-expert-3.jpg",
    specialties: ["러닝", "러닝 폼"],
    bio: "달리기의 리듬과 착지 패턴을 관찰해 효율적인 움직임을 연습합니다.",
    experienceSummary: "데모 경력: 러닝 자세 및 기초 체력 훈련 지도",
    coachingPhilosophy:
      "기록을 높이기 전에 내 몸에 맞는 페이스와 리듬을 찾습니다.",
    credentials: [],
    isMock: true,
  },
  {
    expertId: "a1000000-0000-4000-8000-000000000004",
    displayName: "최민지",
    profileImageUrl: "/mock-expert-4.jpg",
    specialties: ["요가", "모빌리티"],
    bio: "관절 가동 범위와 균형 감각을 천천히 확장하는 수련을 진행합니다.",
    experienceSummary: "데모 경력: 요가 및 전신 모빌리티 지도",
    coachingPhilosophy:
      "유연성은 무리해서 만드는 것이 아니라 호흡과 조절로 넓혀갑니다.",
    credentials: [],
    isMock: true,
  },
  {
    expertId: "a1000000-0000-4000-8000-000000000005",
    displayName: "정우진",
    profileImageUrl: "/mock-expert-5.jpg",
    specialties: ["스트렝스", "데드리프트", "바벨 트레이닝"],
    bio: "전신 협응과 힘 전달에 집중한 바벨 트레이닝을 다룹니다.",
    experienceSummary: "데모 경력: 스트렝스 및 바벨 기본기 지도",
    coachingPhilosophy:
      "반복 횟수보다 매 반복의 자세와 힘의 전달을 확인합니다.",
    credentials: [],
    isMock: true,
  },
  {
    expertId: "a1000000-0000-4000-8000-000000000006",
    displayName: "한유나",
    profileImageUrl: "/mock-expert-6.jpg",
    specialties: ["댄스", "바디 컨트롤"],
    bio: "리듬에 맞춰 체중 이동과 상체·하체의 연결을 연습합니다.",
    experienceSummary: "데모 경력: 기초 댄스 및 바디 컨트롤 지도",
    coachingPhilosophy:
      "동작을 크게 만드는 것보다 흐름을 자연스럽게 연결하는 데 집중합니다.",
    credentials: [],
    isMock: true,
  },
];

export function searchMockExperts(query = "") {
  const normalizedQuery = String(query).trim().toLocaleLowerCase("ko-KR");
  if (!normalizedQuery) return mockExperts;

  return mockExperts.filter((expert) =>
    [expert.displayName, ...expert.specialties, expert.bio]
      .join(" ")
      .toLocaleLowerCase("ko-KR")
      .includes(normalizedQuery),
  );
}

export default mockExperts;
