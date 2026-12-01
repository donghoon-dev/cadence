export interface ChangelogRelease {
  version: string;
  date: string;
  title: string;
  items: readonly string[];
}

export const CHANGELOG_RELEASES: readonly ChangelogRelease[] = [
  {
    version: "v0.3.0",
    date: "2026-12-01",
    title: "간결한 화면 개편 · 전체 기록 수정 · 오프라인 지원",
    items: [
      "최고 기록(10km·5km·턱걸이·팔굽혀펴기) 직접 수정 및 비우기 지원",
      "저장된 러닝 기록 수정·삭제 및 근력 모든 세트 횟수·시간 개별 조절 지원",
      "월간 달력 날짜 선택 시 요약 확인 및 해당 날짜 루틴 바로 열기 연결",
      "자세 팁·선택 입력·동작 사다리·8주 주차를 접어 두고 필요할 때만 펼치는 간결한 UI 적용",
      "통신이 불안정한 곳에서도 앱 셸을 여는 오프라인 지원 및 업데이트 내역 화면 추가",
    ],
  },
  {
    version: "v0.2.0",
    date: "2026-12-01",
    title: "개인 맞춤 시간표 · 목표 · 입문 단계 확장",
    items: [
      "첫 시작 맞춤 설정 및 주간 요일 시간표·당일 일정 맞바꾸기 지원",
      "네거티브·밴드 보조·인클라인·무릎 푸시업 등 입문 단계 추가",
      "10km·5km 목표 기록 기반 훈련 페이스 자동 계산 및 종목별 세트·휴식 조절",
      "한국어 문구 전반 다듬기 및 러닝 용어 통일",
    ],
  },
  {
    version: "v0.1.1",
    date: "2026-11-30",
    title: "로그인 후 이동 경로 안정화",
    items: [
      "알 수 없는 이전 경로로 로그인했을 때 오늘 화면으로 안전하게 이동하도록 개선",
      "한국어 404 안내 화면 추가",
    ],
  },
  {
    version: "v0.1.0",
    date: "2026-11-30",
    title: "Cadence 첫 출시",
    items: [
      "오늘·단계·기록 3탭 모바일 PWA 및 세트 휴식·사이드 플랭크 타이머",
      "난이도 사다리 기반 근력 진행 엔진과 8주 러닝 사이클",
      "Google 계정 동기화, CSV·Markdown 내보내기 및 즉시 데이터 삭제",
    ],
  },
] as const;
