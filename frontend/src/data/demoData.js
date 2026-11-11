/**
 * 임시 데이터: Spring Boot API가 연결되기 전 화면 개발에만 사용합니다.
 * 서버가 연결되면 이 파일의 배열 대신 services/의 조회 함수를 사용하세요.
 *
 * 종목: 팀 합의안 푸시업 / 스쿼트 / 플랭크.
 * 이미지는 임시 사진이며 실제 동작의 기준 영상으로 사용하면 안 됩니다.
 */
export const photos = [
  "https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=850&q=80",
  "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=850&q=80",
  "https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=850&q=80",
  "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=850&q=80",
  "https://images.unsplash.com/photo-1599058917212-d750089bc07e?w=850&q=80",
];

// 숫자 ID는 현재 프론트 시연용입니다. 팀 공통 exerciseId 규격 확정 후 교체하세요.
export const exercises = [
  {
    id: 0,
    code: "PUSHUP",
    name: "푸시업",
    en: "Push-up",
    cat: "상체",
    kind: "근력",
    view: "측면",
    desc: "팔꿈치 굽힘과 몸통 정렬을 확인합니다.",
    img: photos[2],
  },
  {
    id: 1,
    code: "SQUAT",
    name: "스쿼트",
    en: "Squat",
    cat: "하체",
    kind: "근력",
    view: "측면",
    desc: "무릎·고관절 굽힘과 상체 기울기를 확인합니다.",
    img: photos[0],
  },
  {
    id: 2,
    code: "PLANK",
    name: "플랭크",
    en: "Plank",
    cat: "코어",
    kind: "안정성",
    view: "측면",
    desc: "어깨·골반·발목 정렬과 몸통 유지 자세를 확인합니다.",
    img: photos[1],
  },
];

// 전문가·상품·가격은 백엔드에 저장되지 않는 시연용 예시입니다.
export const initialExperts = [
  {
    id: 1,
    name: "전문가 예시 A",
    field: "운동 자세 교정",
    bio: "전문가 프로필과 기준 영상을 소개하는 예시입니다.",
    exerciseId: 0,
    price: "가격 미정",
    videoName: "기준 영상 등록 예정",
  },
  {
    id: 2,
    name: "전문가 예시 B",
    field: "근력 트레이닝",
    bio: "전문가가 직접 등록한 콘텐츠가 표시될 영역입니다.",
    exerciseId: 1,
    price: "가격 미정",
    videoName: "기준 영상 등록 예정",
  },
  {
    id: 3,
    name: "전문가 예시 C",
    field: "필라테스 · 움직임 지도",
    bio: "자세와 움직임을 세심하게 지도하는 전문가 프로필 예시입니다.",
    exerciseId: 2,
    price: "가격 미정",
    videoName: "영상 등록 예정",
  },];

/** 시연용 가격을 숫자/문자열 구분 없이 한 번만 "원"을 붙여 표시합니다. */
export function formatPrice(price) {
  if (price === undefined || price === null || price === "") return "가격 미정";
  if (typeof price === "number") return price.toLocaleString("ko-KR") + "원";
  const value = String(price);
  if (value === "가격 미정" || value.endsWith("원")) return value;
  return /^\d+$/.test(value)
    ? Number(value).toLocaleString("ko-KR") + "원"
    : value;
}
