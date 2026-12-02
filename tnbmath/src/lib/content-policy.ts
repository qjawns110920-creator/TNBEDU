// 학생에게 문제 내용을 보여 줘도 되는지 정하는 규칙(로드맵 제안 7)
// 시판 교재 문제는 스캔본을 학생 앱으로 배포하면 저작권 문제가 생길 수 있어, 학생 앱에는 번호만 보낸다.
// 학생은 선생님이 나눠 준 종이로 풀고 답만 입력한다. 인쇄·관리자 화면에는 그대로 보인다.
export const SOURCE_TYPES = ["기출", "교재", "자작"] as const;

export function hiddenFromStudents(sourceType: string | null | undefined): boolean {
  return sourceType === "교재";
}
