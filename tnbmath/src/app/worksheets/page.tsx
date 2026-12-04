"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Tag {
  id: string;
  name: string;
  kind: string;
  subject: string;
}
interface WorksheetRow {
  id: string;
  title: string;
  grade: string | null;
  fileUrl: string | null;
  isPlacement: boolean;
  _count: { items: number };
}
interface ClassRow {
  id: string;
  name: string;
  center: { name: string };
}
interface ItemDraft {
  answer: string;
  points: number;
  objective: boolean; // 객관식이면 choicesCount=5
}

export default function WorksheetsPage() {
  const [worksheets, setWorksheets] = useState<WorksheetRow[]>([]);
  const [mathTags, setMathTags] = useState<Tag[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);

  // 반 배정 모달 (반 + 개인 복수 선택)
  const [assignTarget, setAssignTarget] = useState<WorksheetRow | null>(null);
  const [assignClassId, setAssignClassId] = useState("");
  const [assignDue, setAssignDue] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignStudents, setAssignStudents] = useState<{ id: string; name: string }[]>([]);
  const [assignStudentIds, setAssignStudentIds] = useState<Set<string>>(new Set());
  const [studentsLoading, setStudentsLoading] = useState(false);

  // 생성 폼
  const [title, setTitle] = useState("");
  const [grade, setGrade] = useState("고1");
  const [source, setSource] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [unitTagId, setUnitTagId] = useState("");
  const [count, setCount] = useState(5);
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [equalPoints, setEqualPoints] = useState(true); // 100점 만점 균등분배
  const [recognizing, setRecognizing] = useState(false);

  // 100점 만점을 문항 수만큼 균등 분배(합계 100, 정수). 앞 문항부터 나머지 +1.
  function distributePoints(n: number): number[] {
    if (n <= 0) return [];
    const base = Math.floor(100 / n);
    const rem = 100 - base * n;
    return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
  }

  function pointsForIndex(i: number): number {
    if (equalPoints) return distributePoints(items.length)[i] ?? 0;
    return items[i]?.points ?? 0;
  }

  async function load() {
    const [wRes, tRes, cRes] = await Promise.all([
      fetch("/api/worksheets"),
      fetch("/api/tags?subject=math"),
      fetch("/api/classes"),
    ]);
    const wsList: WorksheetRow[] = (await wRes.json()).worksheets || [];
    const classList: ClassRow[] = (await cRes.json()).classes || [];
    setWorksheets(wsList);
    setMathTags((await tRes.json()).tags || []);
    setClasses(classList);
    setLoading(false);
    // 학습지 만들기 화면의 "반에 숙제로 내기"로 오면(?assign=학습지id) 바로 숙제 내기 창을 연다
    const assignId = new URLSearchParams(window.location.search).get("assign");
    const target = assignId ? wsList.find((w) => w.id === assignId) : undefined;
    if (target) {
      openAssign(target, classList);
      window.history.replaceState(null, "", "/worksheets");
    }
  }
  useEffect(() => {
    load();
    // 처음 한 번만 불러온다(load는 매번 새로 만들어지는 함수라 의존성에 넣지 않는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function genRows() {
    setItems(
      Array.from({ length: Math.max(1, count) }, () => ({
        answer: "",
        points: 1,
        objective: true,
      }))
    );
  }

  function updateItem(i: number, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }

  // 정답지 이미지/PDF 업로드 → AI 자동 인식 → 문항/정답 채우기
  async function onAnswerKeyFile(file: File) {
    setRecognizing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const s = reader.result as string;
          resolve(s.split(",")[1] || "");
        };
        reader.onerror = () => reject(new Error("파일을 읽을 수 없습니다."));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/worksheets/recognize-answers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64,
          mediaType: file.type,
          count: items.length || undefined,
        }),
      });
      if (!res.ok) {
        alert((await res.json()).error || "정답 인식 실패");
        return;
      }
      const data = (await res.json()) as {
        items: { number: number; answer: string; objective: boolean }[];
      };
      if (!data.items?.length) {
        alert("정답을 인식하지 못했습니다. 더 선명한 이미지로 다시 시도해 주세요.");
        return;
      }
      const sorted = [...data.items].sort((a, b) => a.number - b.number);
      setCount(sorted.length);
      setItems(
        sorted.map((it) => ({
          answer: it.answer,
          points: 1,
          objective: it.objective,
        }))
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : "정답 인식 중 오류가 발생했습니다.");
    } finally {
      setRecognizing(false);
    }
  }

  async function save() {
    if (!title.trim() || items.length === 0) {
      alert("제목과 문항을 입력하세요.");
      return;
    }
    if (items.some((it) => !it.answer.trim())) {
      alert("모든 문항의 정답을 입력하세요.");
      return;
    }
    setSaving(true);
    const payload = {
      title,
      grade,
      source,
      fileUrl,
      items: items.map((it, idx) => ({
        number: idx + 1,
        answer: it.answer.trim(),
        points: equalPoints ? distributePoints(items.length)[idx] : it.points,
        choicesCount: it.objective ? 5 : null,
        tagIds: unitTagId ? [unitTagId] : [],
      })),
    };
    const res = await fetch("/api/worksheets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setSaving(false);
    if (!res.ok) {
      alert((await res.json()).error || "저장 실패");
      return;
    }
    setTitle("");
    setFileUrl("");
    setSource("");
    setItems([]);
    await load();
  }

  function openAssign(ws: WorksheetRow, classList: ClassRow[] = classes) {
    if (classList.length === 0) {
      alert("먼저 반을 만들어 주세요.");
      return;
    }
    setAssignTarget(ws);
    const first = classList[0]?.id ?? "";
    setAssignClassId(first);
    setAssignDue("");
    loadClassStudents(first);
  }

  async function loadClassStudents(classId: string) {
    if (!classId) {
      setAssignStudents([]);
      setAssignStudentIds(new Set());
      return;
    }
    setStudentsLoading(true);
    try {
      const d = await (await fetch(`/api/classes/${classId}`)).json();
      const list = (d.class?.enrollments || []).map(
        (e: { student: { id: string; name: string } }) => ({
          id: e.student.id,
          name: e.student.name,
        })
      );
      setAssignStudents(list);
      setAssignStudentIds(new Set(list.map((s: { id: string }) => s.id)));
    } catch {
      setAssignStudents([]);
      setAssignStudentIds(new Set());
    } finally {
      setStudentsLoading(false);
    }
  }

  function toggleAssignStudent(id: string) {
    setAssignStudentIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function submitAssign() {
    if (!assignTarget || !assignClassId) {
      alert("배정할 반을 선택하세요.");
      return;
    }
    if (
      assignStudents.length === 0 &&
      !confirm("이 반에는 학생이 없어서 지금은 아무에게도 보이지 않아요. 그래도 배정할까요?")
    ) {
      return;
    }
    if (assignStudents.length > 0 && assignStudentIds.size === 0) {
      alert("대상 학생을 1명 이상 선택하세요.");
      return;
    }
    setAssigning(true);
    try {
      const allSelected =
        assignStudents.length > 0 && assignStudentIds.size === assignStudents.length;
      const res = await fetch("/api/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: assignClassId,
          worksheetId: assignTarget.id,
          dueAt: assignDue ? new Date(assignDue).toISOString() : undefined,
          studentIds: allSelected ? undefined : [...assignStudentIds],
        }),
      });
      if (!res.ok) {
        alert((await res.json()).error || "배정 실패");
        return;
      }
      const cls = classes.find((c) => c.id === assignClassId);
      alert(`'${cls?.name ?? "반"}' 학생 ${assignStudentIds.size}명에게 '${assignTarget.title}' 문제지를 배정했습니다.`);
      setAssignTarget(null);
    } catch {
      alert("배정 중 오류가 발생했습니다.");
    } finally {
      setAssigning(false);
    }
  }

  async function remove(ws: WorksheetRow) {
    if (!confirm("이 문제지를 삭제할까요?")) return;
    const res = await fetch(`/api/worksheets/${ws.id}`, { method: "DELETE" });
    if (res.ok) await load();
    else alert((await res.json().catch(() => ({}))).error || "삭제 실패");
  }

  // 입학테스트용 표시: 켜면 입학테스트 화면에서 이 학습지로 응시를 시작할 수 있다
  async function togglePlacement(ws: WorksheetRow) {
    const res = await fetch(`/api/worksheets/${ws.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPlacement: !ws.isPlacement }),
    });
    if (res.ok) await load();
    else alert((await res.json().catch(() => ({}))).error || "바꾸지 못했어요");
  }

  const unitTags = mathTags.filter((t) => t.kind === "단원" || t.kind === "영역");

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h2 className="text-2xl font-bold text-gray-900">학습지</h2>
          <p className="text-sm text-gray-500 mt-1">
            문제은행에서 문제를 골라 학습지를 만들고, 인쇄하거나 반에 숙제로 냅니다.
          </p>
        </div>
        <Link
          href="/worksheets/new"
          className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
        >
          + 학습지 만들기
        </Link>
      </div>

      {/* 목록 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-4 border-b border-gray-100 font-semibold text-gray-800">
          만든 학습지 {loading ? "" : `(${worksheets.length})`}
        </div>
        {loading ? (
          <div className="p-8 text-center text-gray-400">불러오는 중...</div>
        ) : worksheets.length === 0 ? (
          <div className="p-8 text-center text-gray-400">아직 학습지가 없어요. &quot;+ 학습지 만들기&quot;로 시작하세요.</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {worksheets.map((ws) => (
              <li key={ws.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-gray-800 truncate">
                    {ws.isPlacement && (
                      <span className="mr-1.5 text-xs px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 align-middle">입학테스트용</span>
                    )}
                    {ws.title}
                  </p>
                  <p className="text-xs text-gray-400">
                    {ws.grade} · {ws._count.items}문항
                    {ws.fileUrl ? " · 파일 링크 있음" : " · 파일 없음"}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={`/worksheets/${ws.id}/print`}
                    className="text-sm px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-gray-50"
                  >
                    인쇄
                  </Link>
                  <button
                    onClick={() => openAssign(ws)}
                    className="text-sm px-3 py-1.5 bg-[#245B3E] text-white rounded-lg"
                  >
                    숙제로 내기
                  </button>
                  <button
                    onClick={() => togglePlacement(ws)}
                    className="text-xs text-indigo-600 hover:text-indigo-800"
                    title="입학테스트 화면에서 이 학습지로 응시를 시작할 수 있게 합니다"
                  >
                    {ws.isPlacement ? "입학테스트 해제" : "입학테스트용으로"}
                  </button>
                  <button
                    onClick={() => remove(ws)}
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

      {/* 생성 폼 */}
      <details className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
        <summary className="font-semibold text-gray-800 cursor-pointer">
          외부 문제지 등록 (문제지 파일 링크 + 정답키)
        </summary>
        <p className="text-sm text-gray-500">
          문제은행에 없는 문제지도 정답키만 넣으면 학생 앱에서 답을 고르고 자동 채점돼요. 정답지 사진을 올리면 AI가 정답을 읽어요.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="제목 (예: 수1 3단원 미니테스트)"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <input
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="출처 (선택)"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <input
            value={fileUrl}
            onChange={(e) => setFileUrl(e.target.value)}
            placeholder="문제지 이미지/PDF URL"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm md:col-span-2"
          />
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            {["중1", "중2", "중3", "고1", "고2", "고3"].map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <select
            value={unitTagId}
            onChange={(e) => setUnitTagId(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="">단원 태그 없음</option>
            {unitTags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-sm text-gray-600">문항 수</label>
          <input
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="w-20 border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
          <button
            onClick={genRows}
            className="px-3 py-2 bg-gray-200 text-gray-700 text-sm rounded-lg"
          >
            문항 생성
          </button>

          {/* 정답지 업로드 → 자동 인식 */}
          <label
            className={`px-3 py-2 text-sm rounded-lg cursor-pointer ${
              recognizing
                ? "bg-emerald-200 text-emerald-600"
                : "bg-emerald-700 text-white hover:bg-emerald-800"
            }`}
          >
            {recognizing ? "정답 인식 중..." : "📄 정답지 업로드(자동 인식)"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
              className="hidden"
              disabled={recognizing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onAnswerKeyFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {/* 배점 방식 */}
        <div className="flex items-center gap-4 flex-wrap bg-gray-50 rounded-lg px-3 py-2">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={equalPoints}
              onChange={(e) => setEqualPoints(e.target.checked)}
            />
            배점 균등분배 (100점 만점을 문항 수로 나눔)
          </label>
          {equalPoints && items.length > 0 && (
            <span className="text-xs text-gray-500">
              문항당 {distributePoints(items.length)[0]}점
              {distributePoints(items.length)[0] !==
                distributePoints(items.length)[items.length - 1] &&
                ` (앞 문항은 +1점, 합계 100점)`}
            </span>
          )}
          {!equalPoints && (
            <span className="text-xs text-gray-500">배점 직접 입력</span>
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 text-xs text-gray-400 px-1">
              <span className="col-span-1">번호</span>
              <span className="col-span-5">정답</span>
              <span className="col-span-3">배점</span>
              <span className="col-span-3">유형</span>
            </div>
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1 text-sm text-gray-600 text-center">
                  {i + 1}
                </span>
                <input
                  value={it.answer}
                  onChange={(e) => updateItem(i, { answer: e.target.value })}
                  placeholder={it.objective ? "①~⑤" : "정답(주관식)"}
                  className="col-span-5 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                />
                {equalPoints ? (
                  <div className="col-span-3 px-2 py-1.5 text-sm text-gray-500 bg-gray-50 rounded-lg text-center">
                    {pointsForIndex(i)}점
                  </div>
                ) : (
                  <input
                    type="number"
                    min={1}
                    value={it.points}
                    onChange={(e) => updateItem(i, { points: Number(e.target.value) })}
                    className="col-span-3 border border-gray-300 rounded-lg px-2 py-1.5 text-sm"
                  />
                )}
                <label className="col-span-3 flex items-center gap-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={it.objective}
                    onChange={(e) => updateItem(i, { objective: e.target.checked })}
                  />
                  객관식
                </label>
              </div>
            ))}
            <button
              onClick={save}
              disabled={saving}
              className="mt-2 px-5 py-2.5 bg-emerald-700 text-white text-sm font-medium rounded-lg disabled:opacity-50"
            >
              {saving ? "저장 중..." : "문제지 저장"}
            </button>
          </div>
        )}
      </details>

      {/* 반 배정(과제 할당) 모달 — 반 + 개인 복수 선택 */}
      {assignTarget && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onClick={() => !assigning && setAssignTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[85vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-lg font-bold text-gray-800">반 배정 (과제 할당)</h3>
              <p className="text-sm text-gray-500 mt-1 truncate">
                문제지: <span className="font-medium">{assignTarget.title}</span>
              </p>
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">배정할 반</label>
              <select
                value={assignClassId}
                onChange={(e) => {
                  setAssignClassId(e.target.value);
                  loadClassStudents(e.target.value);
                }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.center.name} · {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-sm text-gray-600">
                  대상 학생 ({assignStudentIds.size}/{assignStudents.length})
                </label>
                {assignStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAssignStudentIds((prev) =>
                        prev.size === assignStudents.length
                          ? new Set()
                          : new Set(assignStudents.map((s) => s.id))
                      )
                    }
                    className="text-xs text-[#245B3E] hover:underline"
                  >
                    전체 선택/해제
                  </button>
                )}
              </div>
              {studentsLoading ? (
                <p className="text-xs text-gray-400 py-2">불러오는 중...</p>
              ) : assignStudents.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">이 반에 학생이 없습니다.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-2 space-y-1">
                  {assignStudents.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-gray-50 cursor-pointer text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={assignStudentIds.has(s.id)}
                        onChange={() => toggleAssignStudent(s.id)}
                      />
                      <span className="text-gray-700">{s.name}</span>
                    </label>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-gray-400 mt-1">
                전원 선택 시 반 전체(이후 가입 학생도 자동 포함), 일부만 선택하면 그 학생만 배정됩니다.
              </p>
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">마감일 (선택)</label>
              <input
                type="datetime-local"
                value={assignDue}
                onChange={(e) => setAssignDue(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setAssignTarget(null)}
                disabled={assigning}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm"
              >
                취소
              </button>
              <button
                onClick={submitAssign}
                disabled={assigning || classes.length === 0}
                className="px-4 py-2 bg-[#245B3E] text-white rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {assigning ? "배정 중..." : "배정하기"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
