import { describe, expect, it } from "vitest";
import { bookPages, bookSections, itemLabel, pageLabel, pageProgress, planBook, progressText, wrongSheetTitle, parseBookEdit, trashBlockedReason, lecturesPerPage, cancelBookMessage } from "@/lib/textbook";

const it_ = (id: string, number: number, page: number | null, section: string | null, label: string | null = null) => ({ id, number, page, section, label });

describe("교재 쪽 묶기", () => {
  it("쪽 순서대로, 쪽 안은 교재 순서로, 단원으로 묶는다", () => {
    const s = bookSections([it_("c", 3, 4, "다항식의 연산"), it_("a", 1, 3, "다항식의 연산"), it_("b", 2, 3, "다항식의 연산"), it_("d", 4, 10, "항등식과 나머지정리")]);
    expect(s.map((x) => x.title)).toEqual(["다항식의 연산", "항등식과 나머지정리"]);
    expect(s[0].pages.map((p) => [p.page, p.items.map((i) => i.id)])).toEqual([
      [3, ["a", "b"]],
      [4, ["c"]],
    ]);
  });

  it("쪽이 없는 문항은 맨 뒤 '쪽 없음', 단원이 없으면 '기타'", () => {
    const pages = bookPages([it_("x", 1, null, null), it_("y", 2, 5, "A")]);
    expect(pages.map((p) => [p.page, p.section])).toEqual([
      [5, "A"],
      [0, "기타"],
    ]);
    expect(pageLabel(0)).toBe("쪽 없음");
    expect(pageLabel(12)).toBe("12P");
  });

  it("문항 이름은 교재 이름이 있으면 그것, 없으면 n번", () => {
    expect(itemLabel({ label: "유형 003 유제", number: 7 })).toBe("유형 003 유제");
    expect(itemLabel({ label: " ", number: 7 })).toBe("7번");
  });
});

describe("쪽 진도", () => {
  it("모두 O·X면 완료됨", () => {
    const p = pageProgress(["O", "X", "O"]);
    expect(p).toMatchObject({ total: 3, marked: 3, wrong: 1, complete: true });
    expect(progressText(p)).toBe("완료됨");
  });
  it("확인 대기는 채점한 것으로 세지 않는다", () => {
    const p = pageProgress(["O", "review", "none"]);
    expect(p).toMatchObject({ marked: 1, review: 1, complete: false });
    expect(progressText(p)).toBe("1/3");
  });
  it("아무것도 안 했으면 빈 글자", () => expect(progressText(pageProgress(["none", "none"]))).toBe(""));
});

describe("문제은행 → 교재", () => {
  it("쪽·번호 순서로 놓고, 쪽이나 정답이 없는 문제는 뺀다", () => {
    const plan = planBook([
      { id: "p2", sourcePage: 8, number: 2, unit: "제곱근", answer: "③" },
      { id: "p1", sourcePage: 8, number: 1, unit: "제곱근", answer: " 4 " },
      { id: "p0", sourcePage: 7, number: 5, unit: null, answer: "②" },
      { id: "np", sourcePage: null, number: 1, unit: null, answer: "①" },
      { id: "na", sourcePage: 9, number: 1, unit: null, answer: "" },
    ]);
    expect(plan.items.map((i) => i.mathProblemId)).toEqual(["p0", "p1", "p2"]);
    expect(plan.items[1]).toEqual({ mathProblemId: "p1", page: 8, section: "제곱근", label: "1번", answer: "4" });
    expect(plan.items[0].section).toBeNull();
    expect(plan).toMatchObject({ noPage: 1, noAnswer: 1 });
  });
});

describe("오답학습지 제목", () => {
  it("쪽 범위를 붙인다", () => {
    expect(wrongSheetTitle("LOGIN 3-1", [15, 12, 12])).toBe("LOGIN 3-1 오답 (12~15P)");
    expect(wrongSheetTitle("LOGIN 3-1", [9])).toBe("LOGIN 3-1 오답 (9P)");
  });
});

describe("planBook 교재 번호", () => {
  it("문제에 교재 번호(label)가 있으면 그 이름을 쓴다", () => {
    const plan = planBook([
      { id: "a", sourcePage: 10, number: 2, label: "001-1 (2)", unit: "제곱근", answer: "±3" },
      { id: "b", sourcePage: 10, number: 1, label: null, unit: "제곱근", answer: "4" },
    ]);
    expect(plan.items.map((i) => i.label)).toEqual(["1번", "001-1 (2)"]);
  });
});

describe("수업 준비 → 교재", () => {
  it("이름·학년 고치기: 보낸 것만, 빈 이름은 거절, 빈 학년은 지우기", () => {
    expect(parseBookEdit({ title: "  LOGIN 3-1  " })).toEqual({ title: "LOGIN 3-1" });
    expect(parseBookEdit({ grade: "" })).toEqual({ grade: null });
    expect(parseBookEdit({ title: "가", grade: " 중3 " })).toEqual({ title: "가", grade: "중3" });
    expect(parseBookEdit({ title: "   " })).toEqual({ error: "교재 이름을 적어 주세요" });
    expect(parseBookEdit({ grade: 3 })).toEqual({ error: "학년이 올바르지 않아요" });
    expect(parseBookEdit({})).toEqual({ error: "고칠 내용이 없어요" });
    expect(parseBookEdit(null)).toEqual({ error: "고칠 내용이 없어요" });
    expect((parseBookEdit({ title: "x".repeat(200) }) as { title: string }).title).toHaveLength(120);
  });
  it("학생에게 나간 교재는 지우지 않는다", () => {
    expect(trashBlockedReason(0)).toBeNull();
    expect(trashBlockedReason(3)).toContain("3명에게 나간 교재");
  });
  it("쪽마다 해설강의 수", () => {
    const pages = [
      { page: 7, items: [{ problemId: "a" }, { problemId: "b" }, { problemId: null }] },
      { page: 8, items: [{ problemId: "c" }] },
    ];
    expect(lecturesPerPage(pages, (id) => id !== "b")).toEqual({ 7: 1, 8: 1 });
    expect(lecturesPerPage(pages, () => false)).toEqual({ 7: 0, 8: 0 });
  });
});

describe("교재 주기 취소 확인 문장", () => {
  it("채점 기록이 없으면 그렇다고만", () => {
    expect(cancelBookMessage("LOGIN 3-1", "김수학", 0, 0)).toBe("'LOGIN 3-1'을(를) 김수학 학생에게서 빼요.\n아직 채점한 문제가 없어요.");
  });
  it("지워질 채점 문항·오답노트 개수와 되돌릴 수 없음을 알린다", () => {
    const m = cancelBookMessage("LOGIN 3-1", "김수학", 23, 5);
    expect(m).toContain("채점한 23문항과 낸 답, 이 교재의 오답노트 5개");
    expect(m).toContain("되돌릴 수 없어요");
  });
  it("오답이 없으면 오답노트는 말하지 않는다", () => {
    expect(cancelBookMessage("B", "이", 4, 0)).not.toContain("오답노트");
  });
});
