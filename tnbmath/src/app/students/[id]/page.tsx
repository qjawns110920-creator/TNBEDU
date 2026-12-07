"use client";

import { useEffect, useState, use } from "react";
import ReportDownload from "@/components/reports/ReportDownload";
import MathText from "@/components/MathText";
import { answerDisplay } from "@/lib/math-preview";

interface AreaStat {
  name: string;
  correct: number;
  total: number;
  rate: number;
}
interface Comment {
  id: string;
  scope: string;
  body: string;
  updatedAt: string;
}
interface Data {
  student: {
    id: string;
    name: string;
    username: string;
    grade: string;
    status: string;
    center: string | null;
    classes: string[];
  };
  achievement: {
    overall: { correct: number; total: number; rate: number };
    areas: AreaStat[];
    weak: AreaStat[];
    strong: AreaStat[];
    submissionCount: number;
  };
  submissions: {
    id: string;
    title: string;
    score: number;
    totalPoints: number;
    rate: number;
    submittedAt: string | null;
  }[];
  comments: Comment[];
  assignments: {
    id: string;
    title: string;
    className: string;
    dueAt: string | null;
    active: boolean;
    targetCount: number | null; // null = 반 전체
    submitted: boolean;
    score: string | null;
  }[];
  videoProgress: {
    videoId: string;
    title: string;
    subject: string;
    percent: number;
    completed: boolean;
    updatedAt: string;
  }[];
}

const SUBJECT_LABEL: Record<string, string> = {
  english: "영어",
  math: "수학",
  etc: "기타",
};

interface GradeItem {
  answerId: string;
  label: string;
  order: number;
  selected: string;
  correct: string;
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  writing: boolean;
  feedback: string | null;
  question: string;
}

function barColor(rate: number) {
  if (rate < 60) return "bg-red-400";
  if (rate < 80) return "bg-yellow-400";
  return "bg-green-500";
}

export default function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState("");

  // 채점 수동 정정
  const [editSubId, setEditSubId] = useState<string | null>(null);
  const [editItems, setEditItems] = useState<GradeItem[]>([]);
  const [gradeLoading, setGradeLoading] = useState(false);
  const [savingGrade, setSavingGrade] = useState(false);
  const [wrongOnly, setWrongOnly] = useState(false);

  async function openGrade(subId: string) {
    if (editSubId === subId) {
      setEditSubId(null);
      return;
    }
    setEditSubId(subId);
    setGradeLoading(true);
    setEditItems([]);
    const res = await fetch(`/api/teacher/submissions/${subId}`);
    if (res.ok) setEditItems((await res.json()).items || []);
    setGradeLoading(false);
  }
  function patchItem(answerId: string, patch: Partial<GradeItem>) {
    setEditItems((prev) =>
      prev.map((it) => (it.answerId === answerId ? { ...it, ...patch } : it))
    );
  }
  async function deleteSubmission(subId: string, title: string) {
    if (
      !confirm(
        `'${title}' 제출 기록을 삭제할까요?\n삭제하면 이 학생은 해당 과제를 다시 풀 수 있습니다. (되돌릴 수 없음)`
      )
    )
      return;
    const res = await fetch(`/api/teacher/submissions/${subId}`, { method: "DELETE" });
    if (res.ok) {
      if (editSubId === subId) setEditSubId(null);
      await load();
    } else {
      alert((await res.json()).error || "삭제 실패");
    }
  }

  // 과제에서 이 학생만 빼기(이 학생에게만 낸 과제면 과제를 지움)
  async function removeFromAssignment(a: Data["assignments"][number]) {
    const only = a.targetCount === 1;
    const msg = only
      ? `'${a.title}'은(는) 이 학생에게만 낸 과제예요. 과제를 삭제할까요?`
      : a.targetCount === null
      ? `'${a.title}'에서 이 학생만 뺄까요?\n반의 다른 학생에게는 그대로 남아요. (이후 이 반에 새로 들어오는 학생에게는 자동으로 배정되지 않아요)`
      : `'${a.title}'에서 이 학생만 뺄까요? 다른 학생에게는 그대로 남아요.`;
    if (!confirm(msg + (a.submitted ? "\n이 학생의 제출 기록도 함께 지워져요. (되돌릴 수 없음)" : ""))) return;
    const res = await fetch(`/api/assignments/${a.id}/students/${id}`, { method: "DELETE" });
    if (res.ok) await load();
    else alert((await res.json()).error || "삭제 실패");
  }

  async function saveGrade() {
    if (!editSubId) return;
    setSavingGrade(true);
    const res = await fetch(`/api/teacher/submissions/${editSubId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: editItems.map((it) => ({
          answerId: it.answerId,
          isCorrect: it.isCorrect,
          points: it.points,
          feedback: it.feedback,
        })),
      }),
    });
    setSavingGrade(false);
    if (res.ok) {
      setEditSubId(null);
      await load();
    } else {
      alert((await res.json()).error || "저장 실패");
    }
  }

  async function load() {
    const res = await fetch(`/api/teacher/students/${id}`);
    if (res.ok) setData(await res.json());
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function addComment() {
    if (!newComment.trim()) return;
    const res = await fetch("/api/teacher/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId: id, scope: "overall", body: newComment }),
    });
    if (res.ok) {
      setNewComment("");
      await load();
    }
  }
  async function editComment(c: Comment) {
    const v = prompt("코멘트 수정", c.body);
    if (v === null || v.trim() === c.body) return;
    const res = await fetch(`/api/teacher/comments/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: v.trim() }),
    });
    if (res.ok) await load();
  }
  async function deleteComment(c: Comment) {
    if (!confirm("코멘트를 삭제할까요?")) return;
    const res = await fetch(`/api/teacher/comments/${c.id}`, { method: "DELETE" });
    if (res.ok) await load();
  }

  if (loading)
    return <div className="text-center text-gray-400 py-12">불러오는 중...</div>;
  if (!data)
    return <div className="text-center text-gray-400 py-12">학생을 찾을 수 없습니다.</div>;

  const { student, achievement, submissions, comments, videoProgress } = data;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* 프로필 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-bold text-gray-900">{student.name}</h2>
          <span
            className={`text-xs px-2 py-0.5 rounded-full ${
              student.status === "enrolled"
                ? "bg-green-50 text-green-700"
                : "bg-gray-100 text-gray-500"
            }`}
          >
            {student.status === "enrolled" ? "재원생" : "비재원생"}
          </span>
        </div>
        <p className="text-sm text-gray-500 mt-1">
          {student.username} · {student.grade}
          {student.center && ` · ${student.center}`}
          {student.classes.length > 0 && ` · ${student.classes.join(", ")}`}
        </p>
        <div className="mt-4 pt-4 border-t border-gray-100">
          <p className="text-xs font-medium text-gray-600 mb-2">학부모 리포트(주간·월간)</p>
          <ReportDownload studentId={id} fileLabel={student.name} />
        </div>
      </div>

      {/* 성취도 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-baseline justify-between mb-4">
          <h3 className="font-semibold text-gray-800">성취도</h3>
          <span className="text-2xl font-bold text-[#245B3E]">
            {achievement.overall.rate}%
          </span>
        </div>
        {achievement.overall.total === 0 ? (
          <p className="text-sm text-gray-400">아직 제출한 문제가 없습니다.</p>
        ) : (
          <>
            <p className="text-xs text-gray-400 mb-3">
              전체 {achievement.overall.correct}/{achievement.overall.total}문항 · 응시{" "}
              {achievement.submissionCount}회
            </p>
            <div className="space-y-2">
              {achievement.areas.map((a) => (
                <div key={a.name} className="flex items-center gap-3">
                  <span className="text-sm text-gray-600 w-24 shrink-0">{a.name}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2.5">
                    <div
                      className={`h-2.5 rounded-full ${barColor(a.rate)}`}
                      style={{ width: `${a.rate}%` }}
                    />
                  </div>
                  <span className="text-xs text-gray-500 w-16 text-right">
                    {a.rate}% ({a.correct}/{a.total})
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-4">
              {achievement.weak.map((a) => (
                <span
                  key={a.name}
                  className="text-xs bg-red-50 text-red-600 px-2 py-0.5 rounded-full"
                >
                  취약: {a.name}
                </span>
              ))}
              {achievement.strong.map((a) => (
                <span
                  key={a.name}
                  className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full"
                >
                  강점: {a.name}
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 교사 코멘트 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-semibold text-gray-800 mb-3">교사 코멘트</h3>
        <div className="flex gap-2 mb-4">
          <input
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addComment()}
            placeholder="학생에게 남길 코멘트 (취약점 보완 방향 등)"
            className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <button
            onClick={addComment}
            className="px-4 py-2 bg-[#245B3E] text-white text-sm rounded-lg"
          >
            추가
          </button>
        </div>
        {comments.length === 0 ? (
          <p className="text-sm text-gray-400">아직 코멘트가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {comments.map((c) => (
              <li
                key={c.id}
                className="flex items-start justify-between gap-3 bg-gray-50 rounded-lg px-3 py-2"
              >
                <div>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{c.body}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {new Date(c.updatedAt).toLocaleString("ko-KR")}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    onClick={() => editComment(c)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    수정
                  </button>
                  <button
                    onClick={() => deleteComment(c)}
                    className="text-xs text-red-400 hover:text-red-600"
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 받은 과제 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-semibold text-gray-800 mb-3">받은 과제</h3>
        {(data.assignments ?? []).length === 0 ? (
          <p className="text-sm text-gray-400">받은 과제가 없어요.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {data.assignments.map((a) => (
              <li key={a.id} className="py-2 flex items-center gap-3 text-sm flex-wrap">
                <span className="flex-1 min-w-0">
                  <span className="text-gray-800">{a.title}</span>
                  <span className="text-xs text-gray-400 ml-2">
                    {a.className} · {a.targetCount === null ? "반 전체" : a.targetCount === 1 ? "이 학생만" : `지정 ${a.targetCount}명`}
                    {!a.active && " · 비활성"}
                  </span>
                </span>
                <span className={`text-xs ${a.submitted ? "text-gray-600" : "text-gray-400"}`}>{a.submitted ? a.score : "미제출"}</span>
                <button onClick={() => removeFromAssignment(a)} className="text-xs text-red-500 hover:underline">
                  {a.targetCount === 1 ? "과제 삭제" : "이 학생에서 빼기"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 최근 제출 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-semibold text-gray-800 mb-3">최근 제출</h3>
        {submissions.length === 0 ? (
          <p className="text-sm text-gray-400">제출 내역이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {submissions.map((s) => (
              <li key={s.id} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-gray-700 truncate">{s.title}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm text-gray-500">
                      {s.score}/{s.totalPoints}점 ({s.rate}%)
                    </span>
                    <button
                      onClick={() => openGrade(s.id)}
                      className="text-xs px-2 py-1 bg-gray-100 hover:bg-gray-200 rounded"
                    >
                      {editSubId === s.id ? "닫기" : "채점 수정"}
                    </button>
                    <button
                      onClick={() => deleteSubmission(s.id, s.title)}
                      className="text-xs px-2 py-1 bg-red-50 text-red-600 hover:bg-red-100 rounded"
                    >
                      제출 삭제
                    </button>
                  </div>
                </div>

                {editSubId === s.id && (
                  <div className="mt-3 bg-gray-50 rounded-lg p-3 space-y-2">
                    {gradeLoading ? (
                      <p className="text-sm text-gray-400 text-center py-3">
                        불러오는 중...
                      </p>
                    ) : (
                      <>
                        <label className="flex items-center gap-1.5 text-xs text-gray-600 mb-1">
                          <input
                            type="checkbox"
                            checked={wrongOnly}
                            onChange={(e) => setWrongOnly(e.target.checked)}
                          />
                          틀린 것만 보기 ({editItems.filter((i) => !i.isCorrect).length}개)
                        </label>
                        {editItems
                          .filter((it) => !wrongOnly || !it.isCorrect)
                          .map((it) => (
                          <div
                            key={it.answerId}
                            className="bg-white rounded-lg border border-gray-200 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-gray-800">
                                {it.label}
                                {!it.writing && (
                                  <span className="text-xs text-gray-400 ml-2">
                                    내 답 {it.selected ? <MathText text={answerDisplay(it.selected)} /> : "미응답"}
                                    {it.correct && (
                                      <>
                                        {" · 정답 "}
                                        <MathText text={it.correct} />
                                      </>
                                    )}
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  onClick={() =>
                                    patchItem(it.answerId, {
                                      isCorrect: true,
                                      points: it.maxPoints,
                                    })
                                  }
                                  className={`text-xs px-2 py-1 rounded ${
                                    it.isCorrect
                                      ? "bg-green-500 text-white"
                                      : "bg-gray-100 text-gray-500"
                                  }`}
                                >
                                  정답
                                </button>
                                <button
                                  onClick={() =>
                                    patchItem(it.answerId, {
                                      isCorrect: false,
                                      points: 0,
                                    })
                                  }
                                  className={`text-xs px-2 py-1 rounded ${
                                    !it.isCorrect
                                      ? "bg-red-500 text-white"
                                      : "bg-gray-100 text-gray-500"
                                  }`}
                                >
                                  오답
                                </button>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={it.maxPoints}
                                    value={it.points}
                                    onChange={(e) =>
                                      patchItem(it.answerId, {
                                        points: Number(e.target.value),
                                      })
                                    }
                                    className="w-14 border border-gray-300 rounded px-2 py-1 text-xs"
                                  />
                                  <span className="text-xs text-gray-400">
                                    /{it.maxPoints}
                                  </span>
                                </div>
                              </div>
                            </div>
                            {it.writing && (
                              <div className="mt-2 space-y-1">
                                <p className="text-xs text-gray-500 whitespace-pre-wrap">
                                  답안: {it.selected || "미응답"}
                                </p>
                                <textarea
                                  value={it.feedback ?? ""}
                                  onChange={(e) =>
                                    patchItem(it.answerId, {
                                      feedback: e.target.value,
                                    })
                                  }
                                  rows={2}
                                  placeholder="피드백(선택)"
                                  className="w-full border border-gray-300 rounded px-2 py-1 text-xs"
                                />
                              </div>
                            )}
                          </div>
                        ))}
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            onClick={() => setEditSubId(null)}
                            className="text-xs px-3 py-1.5 bg-gray-200 rounded"
                          >
                            취소
                          </button>
                          <button
                            onClick={saveGrade}
                            disabled={savingGrade}
                            className="text-xs px-3 py-1.5 bg-[#245B3E] text-white rounded disabled:opacity-50"
                          >
                            {savingGrade ? "저장 중..." : "채점 저장"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 영상 시청 진도 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="font-semibold text-gray-800 mb-3">영상 시청 진도</h3>
        {videoProgress.length === 0 ? (
          <p className="text-sm text-gray-400">시청 기록이 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {videoProgress.map((v) => (
              <li key={v.videoId} className="flex items-center gap-3">
                <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                  {SUBJECT_LABEL[v.subject] || v.subject}
                </span>
                <span className="text-sm text-gray-700 truncate flex-1">{v.title}</span>
                <div className="w-28 bg-gray-100 rounded-full h-2 shrink-0">
                  <div
                    className={`h-2 rounded-full ${v.completed ? "bg-green-500" : "bg-[#245B3E]"}`}
                    style={{ width: `${v.percent}%` }}
                  />
                </div>
                <span className="text-xs text-gray-500 w-16 text-right shrink-0">
                  {v.completed ? "완료" : `${v.percent}%`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
