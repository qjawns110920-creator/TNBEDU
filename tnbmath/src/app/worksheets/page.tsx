"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { plainAnswer } from "@/lib/math-answer";
import WorksheetTable from "@/components/worksheets/WorksheetTable";
import WorksheetTrash from "@/components/worksheets/WorksheetTrash";
import AssignDialog from "@/components/worksheets/AssignDialog";
import type { WorksheetListRow } from "@/lib/worksheet-list";

interface Tag {
  id: string;
  name: string;
  kind: string;
  subject: string;
}
type WorksheetRow = WorksheetListRow;
interface ItemDraft {
  answer: string;
  points: number;
  objective: boolean; // 객관식이면 choicesCount=5
}

export default function WorksheetsPage() {
  const [worksheets, setWorksheets] = useState<WorksheetRow[]>([]);
  const [mathTags, setMathTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"list" | "trash">("list");

  // 출제하기 창(학생을 골라 내고 빼기)
  const [assignTarget, setAssignTarget] = useState<WorksheetRow | null>(null);
  const [assignMsg, setAssignMsg] = useState("");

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
    const [wRes, tRes] = await Promise.all([fetch("/api/worksheets"), fetch("/api/tags?subject=math")]);
    const wsList: WorksheetRow[] = (await wRes.json()).worksheets || [];
    setWorksheets(wsList);
    setMathTags((await tRes.json()).tags || []);
    setLoading(false);
    // 학습지 만들기 화면의 "반에 숙제로 내기"로 오면(?assign=학습지id) 바로 숙제 내기 창을 연다
    const assignId = new URLSearchParams(window.location.search).get("assign");
    const target = assignId ? wsList.find((w) => w.id === assignId) : undefined;
    if (target) {
      openAssign(target);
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
          answer: plainAnswer(it.answer ?? ""),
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

  function openAssign(ws: WorksheetRow) {
    setAssignMsg("");
    setAssignTarget(ws);
  }

  const unitTags = mathTags.filter((t) => t.kind === "단원" || t.kind === "영역");

  return (
    <div className="max-w-6xl mx-auto space-y-6">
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

      {/* 탭: 학습지 목록 · 문제은행 · 즐겨찾는 문제 · 휴지통 */}
      <div className="flex gap-1 border-b border-gray-200 overflow-x-auto" role="tablist">
        {[
          { key: "list", label: "학습지 목록" },
          { key: "bank", label: "문제은행", href: "/math-bank" },
          { key: "fav", label: "★ 즐겨찾는 문제", href: "/math-bank?fav=1" },
          { key: "trash", label: "휴지통" },
        ].map((t) => {
          const cls = `px-4 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px ${
            tab === t.key ? "border-emerald-700 text-emerald-800 font-bold" : "border-transparent text-gray-600 hover:text-gray-900"
          }`;
          return t.href ? (
            <Link key={t.key} href={t.href} className={cls}>
              {t.label}
            </Link>
          ) : (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key as "list" | "trash")} className={cls}>
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "list" ? (
        <>
          {assignMsg && (
            <p className="text-sm rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2" data-testid="assign-msg">
              {assignMsg}
            </p>
          )}
          <WorksheetTable rows={worksheets} loading={loading} onAssign={(r) => openAssign(r)} onChanged={() => load()} />
        </>
      ) : (
        <WorksheetTrash onChanged={() => load()} />
      )}

      {/* 생성 폼 */}
      {tab === "list" && (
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
      )}

      {assignTarget && (
        <AssignDialog
          worksheet={assignTarget}
          onClose={() => setAssignTarget(null)}
          onDone={(names, message) => {
            setWorksheets((ws) => ws.map((w) => (w.id === assignTarget.id ? { ...w, assignees: names } : w)));
            setAssignMsg(message);
            setAssignTarget(null);
          }}
        />
      )}
    </div>
  );
}
