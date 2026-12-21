import { useEffect, useState } from "react";
import {
  getAssignments,
  getAchievement,
  getTrend,
  getNotifications,
  getVideos,
  getWrongNotes,
  type Student,
  type AssignmentRow,
  type AreaStat,
  type TrendPoint,
} from "../lib/api";
import { buildToday, type TodayItem } from "../lib/today";

interface Props {
  student: Student;
  onLogout: () => void;
  onSolve: (assignmentId: string, title: string, done: boolean) => void;
  onWrongNotes: () => void;
  onVideos: () => void;
  onBooks: () => void;
  onNotifications: () => void;
}

interface Achievement {
  overall: { correct: number; total: number; rate: number };
  weak: AreaStat[];
  strong: AreaStat[];
  areas: AreaStat[];
  submissionCount: number;
}

function dueBadge(dueAt: string | null): { label: string; cls: string } | null {
  if (!dueAt) return null;
  const days = Math.ceil(
    (new Date(dueAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );
  if (days < 0) return { label: "마감됨", cls: "bg-red-50 text-red-500" };
  if (days === 0) return { label: "오늘 마감", cls: "bg-red-50 text-red-500" };
  if (days <= 3) return { label: `D-${days}`, cls: "bg-amber-50 text-amber-600" };
  return { label: `D-${days}`, cls: "bg-gray-100 text-gray-500" };
}

export default function Home({
  student,
  onLogout,
  onSolve,
  onWrongNotes,
  onVideos,
  onBooks,
  onNotifications,
}: Props) {
  const enrolled = student.status === "enrolled";
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [ach, setAch] = useState<Achievement | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [unread, setUnread] = useState(0);
  const [today, setToday] = useState<TodayItem[] | null>(null);
  const [showAllToday, setShowAllToday] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (enrolled) {
      import("../lib/push").then((m) => m.registerPush()).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      // 성취도·알림이 실패해도 과제 목록은 보여 준다
      getAchievement().then(setAch).catch(() => {});
      getTrend().then((tr) => setTrend(tr.points)).catch(() => {});
      getNotifications().then((nt) => setUnread(nt.unread)).catch(() => {});
      try {
        const a = await getAssignments();
        setAssignments(a.assignments);
        setLoadFailed(false);
        // 오늘 할 일: 영상·오답은 실패해도 과제만으로 보여 준다
        const [vd, wn] = await Promise.all([
          getVideos().catch(() => ({ videos: [] })),
          getWrongNotes().catch(() => ({ notes: [] })),
        ]);
        setToday(buildToday(a.assignments, vd.videos, wn.notes.filter((n) => n.question).length));
      } catch {
        // 불러오기 실패를 "과제 없음"으로 보이지 않게 한다
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [reloadKey]);

  return (
    <div className="min-h-screen bg-[#f4f6f5] pb-10">
      <header className="bg-[#245B3E] text-white px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-white/15 font-serif text-sm font-bold flex items-center justify-center">
            T&amp;B
          </div>
          <span className="font-semibold">TNBMath</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={onNotifications} className="relative" aria-label="알림">
            <span className="text-lg">🔔</span>
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] leading-none rounded-full min-w-4 h-4 px-1 flex items-center justify-center">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
          <button onClick={onLogout} className="text-sm text-white/80 underline">
            로그아웃
          </button>
        </div>
      </header>

      <main className="p-5 max-w-md mx-auto space-y-4">
        <div className="bg-white rounded-2xl p-5 shadow-sm">
          <p className="text-xl font-bold text-gray-900">{student.name} 님</p>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs text-gray-500">{student.grade}</span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                enrolled ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"
              }`}
            >
              {enrolled ? "재원생" : "체험(비재원생)"}
            </span>
          </div>
        </div>

        {enrolled && today && (
          <div className="bg-white rounded-2xl p-5 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold text-gray-800">오늘 할 일</h3>
              {today.length > 0 && <span className="text-xs text-gray-400">{today.length}개</span>}
            </div>
            {today.length === 0 ? (
              <p className="text-sm text-gray-500 mt-2">오늘 할 일을 모두 마쳤어요. 잘했어요!</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {(showAllToday ? today : today.slice(0, 5)).map((t) => {
                  const due = t.kind === "assignment" ? dueBadge(t.due) : null;
                  const icon = t.kind === "assignment" ? "📝" : t.kind === "video" ? "🎬" : "🔁";
                  const action = () =>
                    t.kind === "assignment" ? onSolve(t.id, t.title, false) : t.kind === "video" ? onVideos() : onWrongNotes();
                  return (
                    <li key={t.kind + t.id}>
                      <button
                        onClick={action}
                        className="w-full flex items-center gap-3 rounded-xl border border-gray-100 px-3 py-2.5 text-left active:bg-gray-50"
                      >
                        <span className="text-lg">{icon}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium text-gray-800 truncate">{t.title}</span>
                          <span className="block text-xs text-gray-400 truncate">{t.sub}</span>
                        </span>
                        {due && <span className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${due.cls}`}>{due.label}</span>}
                        <span className="text-gray-300">›</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {today.length > 5 && (
              <button onClick={() => setShowAllToday((v) => !v)} className="mt-2 text-xs text-[#245B3E] underline">
                {showAllToday ? "접기" : `${today.length - 5}개 더 보기`}
              </button>
            )}
          </div>
        )}

        {!enrolled && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-800">
            반 코드로 가입하면 반 과제·성취도 분석을 이용할 수 있어요.
          </div>
        )}

        {/* 성취도 요약 */}
        {ach && ach.submissionCount > 0 && (
          <div className="bg-white rounded-2xl p-5 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold text-gray-800">나의 성취도</h3>
              <span className="text-2xl font-bold text-[#245B3E]">
                {ach.overall.rate}%
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              전체 {ach.overall.correct}/{ach.overall.total}문항 · 응시 {ach.submissionCount}회
            </p>
            {ach.weak.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-gray-500 mb-1">보완이 필요한 영역</p>
                <div className="flex flex-wrap gap-1.5">
                  {ach.weak.map((a) => (
                    <span
                      key={a.name}
                      className="text-xs bg-red-50 text-red-600 px-2 py-0.5 rounded-full"
                    >
                      {a.name} {a.rate}%
                    </span>
                  ))}
                </div>
              </div>
            )}
            {ach.strong.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-gray-500 mb-1">강점 영역</p>
                <div className="flex flex-wrap gap-1.5">
                  {ach.strong.map((a) => (
                    <span
                      key={a.name}
                      className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full"
                    >
                      {a.name} {a.rate}%
                    </span>
                  ))}
                </div>
              </div>
            )}

            {trend.length >= 2 && (
              <div className="mt-4">
                <p className="text-xs text-gray-500 mb-2">성적 추이</p>
                <div className="flex items-end gap-1 h-16">
                  {trend.map((p, i) => (
                    <div
                      key={i}
                      className="flex-1 bg-[#245B3E]/80 rounded-t"
                      style={{ height: `${Math.max(4, p.rate)}%` }}
                      title={`${p.rate}%`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-gray-400 mt-1 text-right">
                  최근 {trend.length}회 · 최신 {trend[trend.length - 1].rate}%
                </p>
              </div>
            )}
          </div>
        )}

        {enrolled && (
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={onBooks}
              className="col-span-2 bg-white rounded-2xl p-4 shadow-sm text-left flex items-center gap-3"
            >
              <span className="text-2xl">📘</span>
              <span className="flex-1">
                <span className="block font-medium text-gray-800">교재</span>
                <span className="block text-xs text-gray-500">종이 교재 쪽마다 답 내고 바로 채점</span>
              </span>
              <span className="text-sm text-[#245B3E]">열기 ›</span>
            </button>
            <button
              onClick={onWrongNotes}
              className="bg-white rounded-2xl p-4 shadow-sm text-left"
            >
              <span className="block font-medium text-gray-800">오답노트</span>
              <span className="text-sm text-[#245B3E]">복습하기 ›</span>
            </button>
            <button
              onClick={onVideos}
              className="bg-white rounded-2xl p-4 shadow-sm text-left"
            >
              <span className="block font-medium text-gray-800">영상 강의</span>
              <span className="text-sm text-[#245B3E]">시청하기 ›</span>
            </button>
          </div>
        )}

        {/* 과제 목록 */}
        <div>
          <h3 className="font-semibold text-gray-800 mb-2 px-1">과제</h3>
          {loading ? (
            <div className="bg-white rounded-2xl p-6 text-center text-gray-400 text-sm shadow-sm">
              불러오는 중...
            </div>
          ) : loadFailed ? (
            <div className="bg-white rounded-2xl p-6 text-center text-sm shadow-sm">
              <p className="text-red-600">과제를 불러오지 못했어요.</p>
              <button
                onClick={() => {
                  setLoading(true);
                  setReloadKey((k) => k + 1);
                }}
                className="mt-2 text-[#245B3E] underline"
              >
                다시 불러오기
              </button>
            </div>
          ) : assignments.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-center text-gray-400 text-sm shadow-sm">
              배정된 과제가 없습니다.
            </div>
          ) : (
            <ul className="space-y-2">
              {assignments.map((a) => {
                const done = a.submission?.status === "graded";
                const due = dueBadge(a.dueAt);
                return (
                  <li
                    key={a.id}
                    className="bg-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-gray-800 truncate">{a.title}</p>
                        {due && (
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded-full shrink-0 ${due.cls}`}
                          >
                            {due.label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {a.className}
                        {done &&
                          ` · 점수 ${a.submission!.score}/${a.submission!.totalPoints}`}
                      </p>
                    </div>
                    <button
                      onClick={() => onSolve(a.id, a.title, done)}
                      className={`shrink-0 text-sm px-4 py-2 rounded-xl font-medium ${
                        done
                          ? "bg-gray-100 text-gray-600"
                          : "bg-[#245B3E] text-white"
                      }`}
                    >
                      {done ? "결과 보기" : "풀기"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>
    </div>
  );
}
