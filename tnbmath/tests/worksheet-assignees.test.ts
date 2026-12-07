import { describe, expect, it } from "vitest";
import { assigneeLabel, currentAssignees, planAssignees } from "@/lib/worksheet-assignees";

const enrolled = new Map([
  ["A", ["a1", "a2", "a3"]],
  ["B", ["b1", "b2"]],
]);
const studentClasses = new Map([
  ["a1", ["A"]],
  ["a2", ["A"]],
  ["a3", ["A"]],
  ["b1", ["B"]],
  ["b2", ["B", "A"]],
]);

describe("학습지 출제 대상", () => {
  it("반 전체 숙제는 지금 그 반 학생 모두가 받은 것으로 본다", () => {
    const cur = currentAssignees([{ id: "x", classId: "A", studentIds: null }], enrolled);
    expect([...cur.keys()]).toEqual(["a1", "a2", "a3"]);
  });
  it("처음 내기: 반마다 새 숙제, 반이 없는 학생은 따로", () => {
    const p = planAssignees([], enrolled, studentClasses, ["a1", "b1", "zz"]);
    expect(p.create).toEqual([
      { classId: "A", studentIds: ["a1"] },
      { classId: "B", studentIds: ["b1"] },
    ]);
    expect(p.update).toEqual([]);
    expect(p.unplaceable).toEqual(["zz"]);
  });
  it("다시 누르기: 빠진 학생은 빼고, 새 학생은 그 반 숙제에 더한다", () => {
    const p = planAssignees([{ id: "x", classId: "A", studentIds: JSON.stringify(["a1", "a2"]) }], enrolled, studentClasses, ["a1", "a3"]);
    expect(p.removed).toEqual([{ assignmentId: "x", studentId: "a2" }]);
    expect(p.update).toEqual([{ assignmentId: "x", studentIds: ["a1", "a3"] }]);
    expect(p.create).toEqual([]);
  });
  it("두 반에 다니는 학생은 이미 숙제가 있는 반으로", () => {
    const p = planAssignees([{ id: "x", classId: "A", studentIds: JSON.stringify(["a1"]) }], enrolled, studentClasses, ["a1", "b2"]);
    expect(p.update).toEqual([{ assignmentId: "x", studentIds: ["a1", "b2"] }]);
  });
  it("반 전체 숙제에 더할 때 기존 학생이 빠지지 않는다", () => {
    const p = planAssignees([{ id: "x", classId: "A", studentIds: null }], enrolled, new Map([...studentClasses, ["b2", ["A"]]]), ["a1", "a2", "a3", "b2"]);
    expect(p.update).toEqual([{ assignmentId: "x", studentIds: ["a1", "a2", "a3", "b2"] }]);
  });
  it("모두 빼면 숙제를 지울 수 있게 빈 목록, 그대로면 할 일 없음", () => {
    const asg = [{ id: "x", classId: "B", studentIds: null }];
    expect(planAssignees(asg, enrolled, studentClasses, []).update).toEqual([{ assignmentId: "x", studentIds: [] }]);
    const same = planAssignees(asg, enrolled, studentClasses, ["b1", "b2"]);
    expect([same.update, same.removed, same.create]).toEqual([[], [], []]);
  });
  it("버튼 글자", () => {
    expect(assigneeLabel([])).toBe("출제하기");
    expect(assigneeLabel(["서은령"])).toBe("서은령");
    expect(assigneeLabel(["김단아", "박혜율", "안민주"])).toBe("김단아 외 2명");
  });
});
