// 학생 앱 ↔ 백엔드(기존 Next 앱) 통신. 토큰(Bearer) 기반.
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3000";
const TOKEN_KEY = "teb_student_token";
const STUDENT_KEY = "teb_student";

export interface Student {
  id: string;
  username: string;
  name: string;
  grade: string;
  status: string; // "enrolled" | "guest"
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStudent(): Student | null {
  try {
    const s = localStorage.getItem(STUDENT_KEY);
    return s ? (JSON.parse(s) as Student) : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string, student: Student) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(STUDENT_KEY, JSON.stringify(student));
  } catch {
    /* ignore */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(STUDENT_KEY);
  } catch {
    /* ignore */
  }
}

async function postJson(path: string, body: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "요청에 실패했습니다");
  return data;
}

export interface AuthResult {
  token: string;
  student: Student;
}

export function login(username: string, password: string): Promise<AuthResult> {
  return postJson("/api/auth/student/login", { username, password });
}

export interface RegisterInput {
  username: string;
  password: string;
  name: string;
  grade: string;
  classCode?: string;
}

export function register(input: RegisterInput): Promise<AuthResult> {
  return postJson("/api/auth/student/register", input);
}

// 로그인 토큰이 만료되면(30일) 빈 화면 대신 다시 로그인하게 한다
export const EXPIRED_KEY = "teb_session_expired";
function checkExpired(res: Response) {
  if (res.status !== 401 || !getToken()) return;
  clearSession();
  try {
    sessionStorage.setItem(EXPIRED_KEY, "1");
  } catch {
    /* ignore */
  }
  window.location.reload();
}

// 인증이 필요한 GET
export async function authGet(path: string) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  checkExpired(res);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "요청에 실패했습니다");
  return data;
}

async function authPost(path: string, body: unknown) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  checkExpired(res);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "요청에 실패했습니다");
  return data;
}

export interface AssignmentRow {
  id: string;
  title: string;
  dueAt: string | null;
  subject: string;
  className: string;
  submission: {
    id: string;
    status: string;
    score: number;
    totalPoints: number;
    submittedAt: string | null;
  } | null;
}

export function getAssignments(): Promise<{ assignments: AssignmentRow[] }> {
  return authGet("/api/student/assignments");
}

// ── 교재(쪽마다 답을 내고 바로 채점) ──
export type BookItemState = "none" | "O" | "X" | "review";
export interface BookProgress {
  total: number;
  marked: number;
  wrong: number;
  review: number;
  complete: boolean;
}
export interface BookRow extends BookProgress {
  assignmentId: string;
  title: string;
}
export interface BookItem {
  itemId: string;
  label: string;
  choicesCount: number | null;
  multi?: number; // 객관식 정답 개수(2 이상이면 여러 개 고르기)
  selected: string;
  state: BookItemState;
  correct: string | null; // 틀린 문항만
}
export interface BookPage {
  page: number;
  progress: BookProgress;
  items: BookItem[];
}
export interface BookDetail {
  assignment: { id: string; title: string };
  progress: BookProgress;
  sections: { title: string; pages: BookPage[] }[];
}
export function getBooks(): Promise<{ books: BookRow[] }> {
  return authGet("/api/student/textbooks");
}
export function getBook(assignmentId: string): Promise<BookDetail> {
  return authGet(`/api/student/textbooks/${assignmentId}`);
}
export function submitBookPage(
  assignmentId: string,
  page: number,
  answers: { itemId: string; selected: string }[]
): Promise<{ graded: number }> {
  return authPost(`/api/student/textbooks/${assignmentId}/pages/${page}`, { answers });
}


export interface WorksheetSolveItem {
  itemId: string;
  number: number;
  points: number;
  choicesCount: number | null; // 객관식이면 선지 수, 주관식이면 null
  problemLatex?: string | null; // 문제은행으로 만든 학습지면 문제 본문(수식 $...$)
  figure?: string | null; // 그림(임시 주소 또는 data URL)
  paperOnly?: boolean; // 교재 문제: 본문 없이 번호만(종이로 풀고 답만 입력)
}

export interface AssessmentResponse {
  assignment: { id: string; title: string; dueAt: string | null };
  type: "worksheet";
  items: WorksheetSolveItem[];
  fileUrl?: string | null;
  worksheetTitle?: string;
  timeLimit?: number | null; // 분
}

export function getAssessment(
  assignmentId: string
): Promise<AssessmentResponse> {
  return authGet(`/api/student/assessments/${assignmentId}`);
}

export interface ResultItem {
  refId: string;
  label: string; // "1번" 등
  order: number;
  selected: string;
  correct: string; // 표시용 정답(서술형은 "")
  isCorrect: boolean;
  points: number;
  maxPoints: number;
  writing: boolean;
  feedback: string | null;
  review?: boolean; // 선생님 확인을 기다리는 주관식 답
  explanation?: string | null; // 틀린 문항의 해설
}

export interface GradeResult {
  submissionId: string;
  score: number;
  totalPoints: number;
  correctCount: number;
  itemCount: number;
  rate: number;
  results?: ResultItem[];
  alreadySubmitted?: boolean;
}

export function submitAnswers(
  assignmentId: string,
  answers: { questionId: string; selected: string }[]
): Promise<GradeResult> {
  return authPost("/api/student/submissions", { assignmentId, answers });
}

// 이미 제출한 과제의 결과 조회 (재채점 없음)
export function getSubmissionResult(
  assignmentId: string
): Promise<{ submitted: boolean } & Partial<GradeResult>> {
  return authGet(`/api/student/submissions?assignmentId=${assignmentId}`);
}

export interface AreaStat {
  name: string;
  correct: number;
  total: number;
  rate: number;
}

export function getAchievement(): Promise<{
  overall: { correct: number; total: number; rate: number };
  areas: AreaStat[];
  weak: AreaStat[];
  strong: AreaStat[];
  submissionCount: number;
}> {
  return authGet("/api/student/achievement");
}

export interface WrongNote {
  id: string;
  note: string | null;
  resolved: boolean;
  createdAt: string;
  selected: string;
  canPractice?: boolean;
  itemId?: string | null; // 학습지 문항 id(해설강의 찾기)
  question: {
    question: string;
    passage: string;
    choices: { label: string; text: string }[];
    correct: string | null;
    explanation: string | null;
    questionType?: string;
  } | null;
}

export function getWrongNotes(all = false): Promise<{ notes: WrongNote[] }> {
  return authGet(`/api/student/wrong-notes${all ? "?all=1" : ""}`);
}

export async function updateWrongNote(
  id: string,
  patch: { note?: string; resolved?: boolean }
) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/student/wrong-notes/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "수정 실패");
  return data;
}

export interface TrendPoint {
  rate: number;
  at: string;
}

export function getTrend(): Promise<{ points: TrendPoint[] }> {
  return authGet("/api/student/trend");
}

export interface StudentVideo {
  id: string;
  title: string;
  subject: string;
  description: string | null;
  url: string;
  provider: string;
  progress: { positionSec: number; percent: number; completed: boolean } | null;
}

export function getVideos(): Promise<{ videos: StudentVideo[] }> {
  return authGet("/api/student/videos");
}

// 해설강의: 학습지 문항 id → 영상. 답을 낸(제출·채점된) 문항 중 선생님이 영상을 붙인 것만 온다
export interface Lecture {
  videoId: string;
  title: string;
  provider: string;
  url: string;
  progress: StudentVideo["progress"];
}
export function getLectures(itemIds: string[]): Promise<{ lectures: Record<string, Lecture> }> {
  const ids = [...new Set(itemIds)].filter(Boolean);
  if (!ids.length) return Promise.resolve({ lectures: {} });
  return authGet(`/api/student/lectures?items=${encodeURIComponent(ids.join(","))}`);
}
export function lectureAsVideo(l: Lecture): StudentVideo {
  return { id: l.videoId, title: l.title, subject: "math", description: null, url: l.url, provider: l.provider, progress: l.progress ?? null };
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  linkUrl: string | null;
  read: boolean;
  createdAt: string;
}

export function getNotifications(): Promise<{
  notifications: AppNotification[];
  unread: number;
}> {
  return authGet("/api/student/notifications");
}

export function markNotificationsRead(id?: string) {
  return authPost("/api/student/notifications", id ? { id } : {});
}

export async function updateWatchProgress(
  videoId: string,
  data: { positionSec: number; percent: number; completed?: boolean }
): Promise<void> {
  const token = getToken();
  try {
    await fetch(`${API_BASE}/api/student/videos/${videoId}/progress`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
      keepalive: true,
    });
  } catch {
    /* 진도 저장 실패는 무시 */
  }
}

// ── 단어 학습 ──
// 사진으로 답 채우기: 학생이 "번호. 답"만 적은 종이를 찍으면 서버(AI)가 읽어 답 칸 값을 돌려준다(제출은 따로)
export interface PhotoFillRow {
  itemId?: string;
  number: number;
  value: string;
  status: "ok" | "check";
}
export interface PhotoFillResponse {
  fills: PhotoFillRow[];
  missing: number[];
  extra: number[];
  left: number;
}
export function getPhotoReadsLeft(assignmentId: string): Promise<{ left: number; enabled: boolean }> {
  return authGet(`/api/student/assessments/${assignmentId}/photo-answers`);
}
export function readAnswerPhoto(assignmentId: string, images: string[]): Promise<PhotoFillResponse> {
  return authPost(`/api/student/assessments/${assignmentId}/photo-answers`, { images });
}
