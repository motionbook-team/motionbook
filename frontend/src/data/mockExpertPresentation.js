const experts = {
  "e107566f-77ce-43c2-8a72-2d807a252441": {
    profileImage: "/mock-expert-1.jpg",
    heroImage: "/expert-content-squat.jpg",
    intro: "기본 동작부터 안정적으로 쌓아가는 하체 근력 트레이닝을 소개합니다.",
    about:
      "기본 동작부터 안정적으로 쌓아가는 근력 트레이닝을 소개합니다. 무게를 올리기 전에 자세와 움직임의 기준을 익히는 데 집중합니다.",
    specialtyDescription: "스쿼트 · 하체 근력 · 웨이트 트레이닝",
  },
  "a1000000-0000-4000-8000-000000000002": {
    profileImage: "/mock-expert-2.jpg",
    heroImage: "/expert-hero-pilates.jpg",
    intro: "호흡과 정렬을 바탕으로 몸의 중심을 사용하는 방법을 안내합니다.",
    about:
      "호흡과 정렬을 바탕으로 코어를 안정적으로 사용하는 방법을 안내합니다. 작은 움직임도 정확하게 인지하고 반복하는 과정을 중요하게 생각합니다.",
    specialtyDescription: "매트 필라테스 · 코어 컨디셔닝 · 자세 정렬",
  },
  "a1000000-0000-4000-8000-000000000003": {
    profileImage: "/mock-expert-3.jpg",
    heroImage: "/expert-hero-running.jpg",
    intro: "달리기의 리듬과 착지 패턴을 관찰해 효율적인 움직임을 연습합니다.",
    about:
      "달리기의 리듬과 착지 패턴을 관찰해 효율적인 움직임을 연습합니다. 기록을 높이기 전에 내 몸에 맞는 페이스와 리듬을 찾는 데 집중합니다.",
    specialtyDescription: "러닝 폼 · 페이스 조절 · 기초 체력",
  },
  "a1000000-0000-4000-8000-000000000004": {
    profileImage: "/mock-expert-4.jpg",
    heroImage: "/expert-hero-yoga.jpg",
    intro: "관절 가동 범위와 균형 감각을 천천히 확장하는 수련을 소개합니다.",
    about:
      "관절 가동 범위와 균형 감각을 천천히 확장하는 수련을 진행합니다. 무리하게 범위를 넓히기보다 호흡과 조절을 통해 움직임을 개선합니다.",
    specialtyDescription: "요가 · 모빌리티 · 유연성",
  },
  "a1000000-0000-4000-8000-000000000005": {
    profileImage: "/mock-expert-5.jpg",
    heroImage: "/expert-hero-strength.jpg",
    intro: "전신 힘의 기반을 만드는 바벨 트레이닝을 소개합니다.",
    about:
      "전신 협응과 힘 전달에 집중한 바벨 트레이닝을 다룹니다. 기본에 충실한 훈련으로 지속 가능한 퍼포먼스 향상을 돕습니다.",
    specialtyDescription:
      "스트렝스 트레이닝 · 데드리프트 기술 향상 · 바벨 프로그램 설계",
  },
  "a1000000-0000-4000-8000-000000000006": {
    profileImage: "/mock-expert-6.jpg",
    heroImage: "/expert-hero-dance.jpg",
    intro: "리듬에 맞춰 체중 이동과 상체·하체의 연결을 연습합니다.",
    about:
      "리듬에 맞춰 체중 이동과 상체·하체의 연결을 연습합니다. 동작을 크게 만드는 것보다 흐름을 자연스럽게 연결하는 데 집중합니다.",
    specialtyDescription: "댄스 · 리듬 트레이닝 · 바디 컨트롤",
  },
};

const packages = {
  "3219cb06-dab9-5a46-b663-181de850ec57": {
    thumbnail: "/expert-content-squat.jpg",
    eyebrow: "LOWER BODY",
    headline: "하체 움직임의 기본",
    exerciseText: "스쿼트 · 런지 · 하체 기본기",
    description: "하체의 기본 패턴을 단계별로 익히는 기초 과정입니다.",
  },
  "947886f6-142b-509b-b268-f630a9cb0f9e": {
    thumbnail: "/expert-content-deadlift.jpg",
    eyebrow: "STRENGTH",
    headline: "하체 근력의 핵심, 기본부터 실전까지",
    exerciseText: "스쿼트 · 데드리프트 · 힙힌지 패턴",
    description:
      "하체의 힘을 효율적으로 쓰는 핵심 움직임을 단계별로 익히는 심화 과정입니다.",
  },
  "4e8d272b-b49c-5fe0-883c-153856172a0a": {
    thumbnail: "/expert-content-benchpress.jpg",
    eyebrow: "UPPER BODY",
    headline: "상체 기초 움직임",
    exerciseText: "벤치프레스 · 오버헤드프레스 · 로우",
    description:
      "상체 기본 움직임과 바벨 컨트롤을 안정적으로 배우는 입문 과정입니다.",
  },
  "6491daea-572c-5805-abe5-83393acbe127": {
    thumbnail: "/expert-content-pullup.jpg",
    eyebrow: "STRENGTH",
    headline: "상체 근력 집중 프로그램",
    exerciseText: "벤치프레스 · 풀업 · 로우 · 숄더프레스",
    description:
      "상체 근력을 집중적으로 향상시키는 핵심 운동을 실전 루틴으로 구성했습니다.",
  },
  "4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d": {
    thumbnail: "/expert-hero-pilates.jpg",
    eyebrow: "CORE",
    headline: "코어 안정화와 정렬",
    exerciseText: "호흡 · 정렬 · 코어 컨디셔닝",
    description:
      "호흡과 정렬을 바탕으로 몸의 중심을 사용하는 방법을 연습합니다.",
  },
  "0ddb487c-3879-54fd-87e4-448325185c03": {
    thumbnail: "/expert-hero-running.jpg",
    eyebrow: "RUNNING",
    headline: "러닝 컨디셔닝",
    exerciseText: "러닝 폼 · 페이스 · 기초 체력",
    description: "리듬과 착지 패턴을 관찰해 효율적인 러닝 움직임을 연습합니다.",
  },
  "af631e8e-9199-54a5-b393-aebfa22c9128": {
    thumbnail: "/expert-hero-yoga.jpg",
    eyebrow: "MOBILITY",
    headline: "유연성과 모빌리티",
    exerciseText: "호흡 · 균형 · 관절 가동 범위",
    description:
      "호흡과 조절을 통해 유연성과 움직임 범위를 넓혀가는 과정입니다.",
  },
  "5cedb62f-9fcf-56bb-a1e3-6123082f6602": {
    thumbnail: "/expert-hero-dance.jpg",
    eyebrow: "MOVEMENT",
    headline: "전신 리듬과 바디 컨트롤",
    exerciseText: "리듬 · 체중 이동 · 움직임 연결",
    description: "리듬에 맞춰 전신 움직임을 자연스럽게 연결하는 연습입니다.",
  },
  "4ae4ef80-b0e2-4241-a600-b9959ae0dc25": {
    thumbnail: "/expert-content-squat.jpg",
    eyebrow: "SQUAT",
    headline: "하체 근력 기본기",
    exerciseText: "스쿼트 · 힙힌지 · 하체 패턴",
    description: "하체 움직임의 기초와 힘 전달을 익히는 과정입니다.",
  },
};

const references = {
  "a4ebefef-c2e6-4edd-90eb-8ae54cd87257": {
    thumbnail: "/expert-content-squat.jpg",
    eyebrow: "SINGLE VIDEO",
    headline: "고블릿 스쿼트 동작",
    exerciseText: "스쿼트 · 하체 기본기",
    description:
      "고블릿 스쿼트의 기본 자세와 움직임을 확인하는 단일 영상입니다.",
  },
};

export const DEMO_EXPERT_IDS = Object.freeze([
  "e107566f-77ce-43c2-8a72-2d807a252441",
  "a1000000-0000-4000-8000-000000000002",
  "a1000000-0000-4000-8000-000000000003",
  "a1000000-0000-4000-8000-000000000004",
  "a1000000-0000-4000-8000-000000000005",
  "a1000000-0000-4000-8000-000000000006",
]);

const demoExpertIds = new Set(DEMO_EXPERT_IDS);

export function isDemoExpert(expertId) {
  return demoExpertIds.has(expertId);
}

export function getMockExpertPresentation(expert) {
  return expert ? experts[expert.expertId] || null : null;
}

export function getMockContentPresentation(item) {
  if (!item) return null;
  if (item.packageId) return packages[item.packageId] || null;
  return references[item.referenceId] || null;
}

export function getMockExpertPackagePresentation(packageId) {
  return packages[packageId] || null;
}
