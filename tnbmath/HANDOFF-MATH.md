# 수학 앱 개발 인수인계서

> 작성일: 2026-12-01
> 대상: 수학 문제은행 앱을 새로 만들 직원과, 그 직원이 쓰는 Claude Code 세션
> 기준 코드: 이 저장소(`woo1103/T-BEDU`)의 `학원-홍보` 브랜치에 있는 영어 문제은행 앱

이 문서는 두 부분으로 되어 있습니다.

- **1부. 사용 지침**: 영어 앱이 실제로 어떻게 쓰이는지 설명합니다. 직원이 읽고 "무엇을 만들어야 하는지" 감을 잡는 부분입니다.
- **2부. 기술 인수인계**: 구조, DB, 배포, 지켜야 할 규칙을 설명합니다. Claude 세션이 읽고 바로 작업할 수 있게 썼습니다.

---

## 0. 결정된 사항 (먼저 읽기)

1. **수학 앱은 별도 앱으로 새로 만든다.** 영어 앱을 복사해 시작하되, 앱·DB·배포는 영어 앱과 완전히 분리한다.
2. **영어 앱 안의 수학 기능은 앞으로 쓰지 않는다.**
   - 영어 앱에는 수학 문제은행, 수학 문제지, 수학 유형코드표가 이미 만들어져 있다.
   - 수학 앱은 **이 코드를 출발점으로 가져가 키우는 것**이 가장 빠르다(5장 참고).
3. **영어 앱의 운영 DB, 비밀 키, Vercel 프로젝트는 공유하지 않는다.** 수학 앱은 자기 것을 새로 만든다(6장 참고).

---

# 1부. 사용 지침: 영어 문제은행 앱은 이렇게 쓰인다

## 1-1. 앱 구성

| 앱 | 사용자 | 주소 | 형태 |
|---|---|---|---|
| 시험지 앱 (관리자 콘솔) | 원장·선생님 | https://english-exam-app.vercel.app | Next.js 웹 |
| 학생 앱 | 학생 | https://student-app-blush.vercel.app | 설치형 웹앱(PWA) |

- 학생 앱은 화면만 있고, 데이터는 모두 시험지 앱의 `/api/student/*`에서 받아 온다.
- 학생은 반 코드로 가입하고, 선생님이 배정한 시험지·영상·단어를 풀거나 본다.

## 1-2. 선생님의 하루 흐름

```
① 문제 모으기 ──▶ ② 시험지 만들기 ──▶ ③ 반에 배정 ──▶ ④ 학생 풀이 ──▶ ⑤ 자동 채점·분석
(문제 은행)        (시험지 구성)        (과제 관리)       (학생 앱)        (현황판·학생 리포트)
```

| 단계 | 메뉴 | 하는 일 |
|---|---|---|
| ① 문제 모으기 | 문제 만들기, 생성 작업, 문제 은행 | AI로 문제를 만들거나 직접 입력해 은행에 쌓는다. 출처·유형·태그가 붙는다. 서버에 맡기면 창을 닫아도 계속 만든다. |
| ② 시험지 만들기 | 시험지 구성 | 왼쪽 문제 카드를 눌러 담고, 오른쪽에서 미리 보며 순서·배점을 정한다. PDF로 인쇄한다. |
| ③ 배정 | 과제 관리, 반 편성 | 시험지를 반이나 특정 학생에게 마감일과 함께 배정한다. 학생에게 알림(웹 푸시)이 간다. |
| ④ 풀이 | (학생 앱) | 학생이 답을 고르고 제출한다. 종이로 풀었다면 선생님이 숫자 한 줄로 답을 빠르게 입력할 수 있다(OMR 입력). |
| ⑤ 채점·분석 | 현황판, 학생 관리 | 자동 채점 결과가 나온다. 영역별 정답률, 성적 추이, 오답노트가 생기고, 선생님 코멘트와 학부모 리포트(PDF)를 만들 수 있다. |

## 1-3. 메뉴 전체 (왼쪽 사이드바)

| 메뉴 | 수학 앱에서 |
|---|---|
| 대시보드 | 그대로 |
| 지문 관리 | **필요 없음** (영어 지문용) |
| 문제 은행 / 문제 만들기 / 생성 작업 | **수학용으로 새로 만듦** (5장) |
| 시험지 관리 / 시험지 구성 | 구조는 그대로, 문제 표시만 수식으로 |
| 교재 관리 | 선택 |
| 반 편성 / 학생 관리 / 현황판 | 그대로 |
| 문항 태그 | 그대로 (수학 단원·개념 태그) |
| 수학 문제지 / 수학 문제 은행 / 수학 유형코드표 | **수학 앱의 핵심 출발점** |
| 영상 강의 | 그대로 (과목 무관) |
| 단어 학습 | **필요 없음** (영어 단어용) |
| 과제 관리 | 그대로 |
| AI 지시문 / 계정 관리 / AI 사용량 / 데이터 백업 | 그대로 |

## 1-4. 수학 앱의 사용 설명서도 같이 만들 것

수학 앱 개발자는 기능을 만들 때마다 **선생님용 사용 설명서**(`USER-GUIDE.md`)를 함께 갱신해 주세요. 원장님이 직원·선생님에게 그대로 나눠 줄 수 있어야 합니다.

권장 목차:

1. 로그인과 계정
2. 문제 올리기 (PDF·사진 → 확인 → 저장)
3. 문제 찾기와 고치기 (단원·유형·난이도 필터)
4. 학습지·시험지 만들기와 인쇄
5. 반 편성과 학생 등록 (반 코드)
6. 과제 배정과 마감
7. 채점 결과와 학생 분석 보기
8. 자주 묻는 질문 / 문제가 생겼을 때

설명서는 버튼 이름을 화면에 보이는 그대로 쓰고, 개발 용어(API, DB 등)는 쓰지 않습니다.

---

# 2부. 기술 인수인계 (Claude 세션용)

## 2-1. 기술 스택

| 영역 | 사용 기술 | 주의 |
|---|---|---|
| 웹 | **Next.js 16.2** App Router + React 19 + TypeScript + Tailwind 4 | 학습 데이터와 다른 최신 버전이다. 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽을 것(`AGENTS.md` 규칙). 미들웨어 파일 이름은 `src/proxy.ts`. |
| DB | **Prisma 7** + `@prisma/adapter-libsql` | 운영 DB는 Turso(libSQL), 로컬은 SQLite 파일 `file:./dev.db`. Prisma 클라이언트는 `src/generated/prisma`에 생성. |
| 인증 | 교사·관리자는 bcrypt + jose JWT를 httpOnly 쿠키(`teb_session`)에 담음. 학생은 Bearer 토큰. | `src/lib/auth.ts`, `src/lib/student-auth.ts`, `src/lib/api-auth.ts`(`requireStaff`, 담당반 범위) |
| AI | Anthropic Claude (`claude-sonnet-4-6`) | **모든 AI 호출은 `src/lib/claude.ts` 한 곳에** 둔다(나중에 로컬 LLM으로 바꾸기 쉽게). JSON 응답은 `askJson` 헬퍼로 최대 3번 다시 시도. 호출마다 `AiUsage`에 토큰 기록. |
| 수식 | KaTeX | `src/components/MathText.tsx`: `$…$`(인라인), `$$…$$`(블록) |
| PDF 인쇄 | `@react-pdf/renderer` | `src/components/pdf/*` |
| PDF 읽기 | `pdfjs-dist` 4.10 | 브라우저에서 쪽 이미지로 바꿔 AI에 보냄 |
| 끌어서 순서 바꾸기 | `@dnd-kit` | 시험지 구성 화면 |
| 파일 저장 | Cloudflare R2(선택) | `src/lib/r2.ts`. 운영에는 아직 설정 안 됨. **수학 그림은 지금 DB의 `MathImage` 표에 직접 저장**한다. |
| 알림 | web-push (VAPID) | `src/lib/notify.ts`, `src/lib/web-push.ts` |
| 테스트 | Vitest | `tests/*.test.ts`. 순수 함수 위주로 테스트. |
| 학생 앱 | Vite + React + TS + Tailwind + vite-plugin-pwa | `영어문제 출제/student-app/`. API 주소는 `VITE_API_BASE`로 지정. |

## 2-2. 폴더 구조

```
영어문제 출제/
├ english-exam-app/            ← 백엔드 + 관리자 콘솔 (Next.js)
│  ├ prisma/schema.prisma      ← DB 구조 전체
│  ├ scripts/deploy.mjs        ← 운영 배포 스크립트
│  ├ src/app/                  ← 화면(page.tsx)과 API(api/**/route.ts)
│  ├ src/app/api/student/*     ← 학생 앱 전용 API (Bearer 토큰)
│  ├ src/app/api/teacher/*     ← 교사용 분석·리포트 API
│  ├ src/lib/                  ← 업무 로직 (아래 2-4)
│  ├ src/components/           ← 공용 컴포넌트 (math/, exams/, pdf/ …)
│  ├ src/data/math-types.json  ← 수학 유형코드표 (2022 개정, 초~고)
│  └ tests/                    ← Vitest
└ student-app/                 ← 학생 PWA (Vite)
   └ src/pages/                ← Home, Solve, WrongNotes, Videos, Notifications …
```

## 2-3. DB 구조 (`prisma/schema.prisma`)

**과목과 상관없이 그대로 쓰는 뼈대**

| 묶음 | 표 | 역할 |
|---|---|---|
| 계정·조직 | `User`(admin/teacher/student), `Center`(청명·서천), `StudentProfile`, `AcademicTerm`(학년도), `Class`(`subject` 칸 있음), `Enrollment` | 반 코드로 학생 등록, 학년도별 반 |
| 배정·채점 | `Assessment`(시험지/학습지를 묶는 추상층) → `Assignment`(반·학생·마감) → `Submission`(1회 응시) → `Answer`(문항별 답·정오) | **영어 시험지와 수학 학습지가 같은 파이프를 쓴다.** `Answer.refType`이 `"question"` 또는 `"worksheet_item"` |
| 분석 | `Tag`(subject, kind=영역/단원/개념, 계층) + `QuestionTag`/`WorksheetItemTag`, `AchievementSnapshot`, `WrongNote`, `TeacherComment`, `PracticeAttempt` | 단원별 정답률, 성적 추이, 오답노트 |
| 기타 | `Video`·`VideoAssignment`·`WatchProgress`, `Notification`·`PushSubscription`, `AiUsage`, `GenJob`·`GenJobItem`(서버 백그라운드 생성), `PromptDirective`(관리자가 넣는 AI 지시문) | |

**영어 전용 (수학 앱에서는 빼거나 바꿈)**: `Question`, `Exam`, `ExamItem`, `Passage`, `Template`, `Vocab*`, `Textbook`·`Chapter`·`TextbookPage`·`Block`

**이미 있는 수학 표 (출발점)**

| 표 | 내용 |
|---|---|
| `MathProblem` | 문제 은행. `problemLatex`(본문, LaTeX 섞인 텍스트), `answer`, `solution`, `source`/`sourceType`(기출·교재·자작), `grade`, `unit`, `difficulty`(하·중·상·킬러), `typeCode`(유형코드표 코드), `cropImageId`(문제 영역 이미지), `figureImageId`(그림만 잘라낸 이미지), `templateCode`(쌍둥이 문제용, 미구현) |
| `MathImage` | 잘라낸 그림을 바이트로 저장(`data Bytes`) |
| `Worksheet` / `WorksheetItem` | 학습지와 문항별 정답키. 문제은행에서 골라 만들면 `mathProblemId`로 원본과 연결 |

## 2-4. 핵심 로직 파일 (`src/lib`)

| 파일 | 역할 | 수학 앱 |
|---|---|---|
| `claude.ts` | 모든 AI 호출. `extractMathProblems`(쪽 이미지 → 문항 분리·LaTeX·위치 상자), `recognizeAnswerKey`(정답표 인식), `askJson` | **핵심** |
| `math-image.ts` | 이미지 base64 해석, 크기 제한 | 그대로 |
| `math-types.ts` + `data/math-types.json` | 유형코드표 검색·검증 | 그대로 |
| `math-worksheet.ts` | 본문에서 ①~⑤ 선지 감지·추출(문제은행 → 학습지) | 그대로 |
| `math-problem-delete.ts` | 문제 삭제 시 이미지 정리 | 그대로 |
| `grading.ts` | 답 정규화(①/1/(1)/1. 같게 봄) | 그대로. 주관식 수식 답(분수, √ 등) 비교는 보강 필요 |
| `submission-grade.ts`, `achievement.ts` | 제출 채점, 영역·단원별 정답률 | 그대로 |
| `omr.ts` | 종이 답 빠른 입력 | 그대로 |
| `assignment-targets.ts`, `notify.ts`, `web-push.ts` | 배정 대상, 알림 | 그대로 |
| `auth.ts`, `student-auth.ts`, `api-auth.ts`, `usage-check.ts` | 인증·권한·AI 사용 한도 | 그대로 |
| `pdf-layout.ts`, `components/pdf/*` | 인쇄 레이아웃 | 수식 렌더링 확인 필요 |
| `question-*.ts`, `prompts/*`, `variations.ts`, `generate-core.ts`, `passage-*.ts`, `vocab.ts`, `english-areas.ts`, `auto-compose.ts` | 영어 문제 생성·검증 | 빼거나, 구조만 참고 |

## 2-5. 이미 만들어진 수학 기능 (그대로 가져갈 것)

**① 수학 문제 은행** (`src/app/math-bank/page.tsx`, `src/app/api/math-problems/*`)
1. 선생님이 PDF나 사진을 올린다. PDF는 쪽 범위를 지정할 수 있다.
2. 브라우저가 쪽마다 이미지로 바꿔 `POST /api/math-problems/ingest`에 보낸다.
3. AI가 문항을 나누고 LaTeX 본문, 정답, 문제 위치 상자(`box`), 그림 위치 상자(`figureBox`)를 돌려준다. **이 단계에서는 DB에 저장하지 않는다.**
4. 브라우저가 상자대로 문제 영역과 그림을 잘라 "확인 트레이"에 보여 준다.
5. 선생님이 고른 문항만 `POST /api/math-problems/save`로 저장한다. 문제와 이미지를 한 트랜잭션으로 저장한다.
6. 실패한 쪽은 건너뛰고 계속한다. 저장하지 않고 창을 닫으려 하면 경고한다.
- 관련 컴포넌트: `components/math/FigureCropper.tsx`(그림 상자 직접 조정), `MathProblemEditor.tsx`, `MathTypePicker.tsx`
- 일괄 삭제: `api/math-problems/bulk-delete`

**② 수학 문제지·학습지** (`src/app/worksheets/*`, `src/app/api/worksheets/*`)
- 외부 문제지 파일과 정답키로 학습지를 만든다. 정답표 사진은 AI가 인식한다(`recognize-answers`).
- 문제은행에서 골라 학습지를 만든다(`from-bank`).
- 인쇄 화면: `worksheets/[id]/print`
- 반에 배정하면 학생이 앱에서 답을 마킹하고 자동 채점된다.

**③ 수학 유형코드표** (`src/app/math-types`): 2022 개정 교육과정 초1~고등 단원·유형 코드(예: `M1-1-01-07`)

## 2-6. 수학 앱에서 새로 만들 것 (제안, 원장님과 우선순위 확정 필요)

1. **시험지 구성 화면의 수학판**: 영어 `components/exams/ExamComposer.tsx` 구조(왼쪽 카드 클릭으로 담기, 오른쪽 미리보기, 끌어서 순서·배점)를 `MathProblem`에 맞게 바꾼다.
2. **수식 인쇄 품질**: KaTeX 결과와 그림을 A4 2단 시험지로 깔끔하게 인쇄한다.
3. **주관식 답 채점**: 분수, 근호, 소수, 범위 표기를 같은 값으로 보는 비교 로직.
4. **쌍둥이(유사) 문제 생성**: `templateCode` 칸이 준비만 되어 있다. AI로 숫자만 바꾼 문제를 만들고, 정답은 계산으로 검증한다.
5. **AI 독립 검수**: 영어 앱 `verify.ts`처럼 AI가 정답을 모른 채 풀어 보고 정답키와 비교해 오류를 잡는다.
6. **중복 문제 검사**: 같은 기출이 두 번 들어가지 않게 본문 유사도로 경고한다.

---

## 3. 새 수학 앱 만드는 순서 (권장)

1. **새 저장소를 만들고 코드를 복사한다.** `english-exam-app`과 `student-app`을 복사한다. `node_modules`, `.env*`, `dev.db`, `.next`, `dist`는 복사하지 않는다.
2. **영어 전용 부분을 걷어 낸다.** 2-3과 2-4의 "영어 전용" 표·화면·API·테스트를 지우고, 사이드바(`components/layout/Sidebar.tsx`)를 정리한다. 지울 때마다 `npx tsc --noEmit`과 `npx vitest run`이 통과하는지 확인한다.
3. **로컬 DB를 만든다.** `.env`에 `TURSO_DATABASE_URL=file:./dev.db`를 넣고 `npx prisma db push`를 실행한다. 관리자 계정은 `scripts/promote-admin.mjs`나 시드로 만든다.
4. **새 외부 서비스를 만든다.** 6장의 목록대로 새 DB, 새 키, 새 Vercel 프로젝트를 준비한다.
5. **기능을 키운다.** 2-6 목록을 원장님과 우선순위를 정해 하나씩 만들고, 만들 때마다 `USER-GUIDE.md`를 갱신한다.
6. **배포 스크립트를 고친다.** `scripts/deploy.mjs`의 앱 이름, 운영 주소, 폴더를 새 앱에 맞게 바꾼다.

## 4. 개발할 때 지킬 규칙 (영어 앱에서 겪고 정한 것)

**운영 DB는 조심해서 다룬다**
- `prisma migrate`를 쓰지 않는다. 운영에 `prisma db push`도 하지 않는다.
- 운영 DB 구조를 바꿀 때는 이 순서를 지킨다.
  1. `vercel env pull <임시파일> --environment=production`으로 운영 접속 정보를 받는다.
  2. 전체 데이터를 JSON으로 백업한다.
  3. `CREATE TABLE IF NOT EXISTS`와 `ALTER TABLE … ADD COLUMN`처럼 **추가만** 한다. 두 번 실행해도 안전하게 만든다.
  4. 임시 env 파일을 바로 지운다.
  5. 배포한다.
- SQL은 `npx prisma migrate diff --from-schema <이전 schema> --to-schema prisma/schema.prisma --script`로 만든다.
- 운영 데이터를 지우거나 바꾸는 작업은 **반드시 원장님 확인을 받은 뒤** 한다.

**Turso의 한계를 알고 쓴다**
- `IN (...)`에 값을 수천 개 넣으면 매개변수 한도에 걸린다. 500개씩 나눠서 조회한다.
- **서버(Vercel 함수)는 DB와 같은 지역에 둔다.** 운영 DB가 도쿄(aws-ap-northeast-1)라서 `vercel.json`의 `regions`를 `hnd1`(도쿄)로 정했다. 예전엔 미국 동부(iad1)라 DB 질문 하나에 약 147ms가 걸렸다. DB를 옮기면 이 값도 같이 바꾸고, 관리 → 데이터 백업 → 속도 점검으로 확인한다(15ms 안쪽이면 같은 곳).
- 읽은 행 수로 사용량이 계산된다. 자주 조회하는 칸에는 `@@index`를 단다. 영어 앱은 무료 한도를 넘어 앱이 멈춘 적이 있어 유료로 올렸다.

**AI 호출**
- `src/lib/claude.ts` 밖에서 AI를 부르지 않는다.
- JSON 응답은 깨질 수 있으니 `askJson`으로 다시 시도한다.
- 큰 PDF는 쪽 단위로 나눠 보낸다. Vercel 요청 본문 한도가 4.5MB다.
- AI가 뽑은 결과는 **바로 저장하지 않고**, 선생님이 확인하고 고른 것만 저장한다.

**코드와 배포**
- 배포는 `npm run deploy`로만 한다(학생 앱은 `-- student`, 둘 다 `-- all`). 커밋 안 된 변경이나 푸시 안 된 커밋이 있으면 멈추고, 타입 검사와 테스트를 통과해야 배포된다.
- Vercel은 GitHub 연동이 아니라 CLI로 배포한다. 그래서 위 스크립트가 "배포되는 코드 = 커밋된 코드"를 보장한다.
- 로직은 `src/lib`의 순수 함수로 빼고 Vitest로 테스트한다.
- 화면 문구, 오류 메시지, 코드 주석은 한국어로 쓴다.

**보안**
- `.env`, 백업 파일, `dev.db`는 커밋하지 않는다. 학생 개인정보와 비밀번호 해시가 들어 있다.
- 학생 API(`/api/student/*`)는 쿠키가 아니라 Bearer 토큰으로 인증한다. 이 경로는 `proxy.ts`의 쿠키 검사에서 빠져 있으니, 핸들러마다 `getStudentFromRequest()`로 직접 확인한다.
- 교사 API는 `requireStaff()`로 막고, 담당반 범위(`classScopeWhere`, `canAccessClass`)를 지킨다.

## 5. 원장님과 정해야 할 것

1. **학생 계정을 영어 앱과 따로 둘지.** 앱을 분리하면 학생이 수학 앱에 따로 가입해야 한다. 같은 학생이 두 과목을 듣는다면 나중에 계정 연동이 필요할 수 있다.
2. **학생 앱도 수학 전용으로 따로 만들지.** 아니면 지금 학생 앱에 수학 탭을 붙일지.
3. 2-6 기능의 우선순위.
4. 수학 그림을 계속 DB에 둘지, R2 같은 파일 저장소로 옮길지. 문제가 수만 개로 늘면 DB 용량과 비용이 커진다.

## 6. 새로 만들어야 하는 외부 서비스와 환경 변수

영어 앱의 값을 **복사해 쓰지 말고** 새로 만든다.

| 환경 변수 | 용도 | 준비 |
|---|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | 운영 DB | Turso에서 새 DB 생성 |
| `AUTH_SECRET` | 로그인 토큰 서명 | 16자 이상 무작위 문자열 |
| `ANTHROPIC_API_KEY` | AI | Anthropic 콘솔에서 새 키 발급(비용을 따로 보려면 별도 키) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | 웹 푸시 | `npx web-push generate-vapid-keys` |
| `CRON_SECRET` | 마감 알림 크론(`vercel.json`) | 무작위 문자열 |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | 파일 저장(선택) | Cloudflare R2 |
| `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | 첫 관리자 계정 | |
| (학생 앱) `VITE_API_BASE` | 백엔드 주소 | 새 Vercel 백엔드 주소 |

- Vercel 프로젝트도 백엔드용과 학생 앱용을 새로 만든다.
- 비밀값은 Vercel 환경 변수에만 넣고, 로컬에서는 `vercel env pull`로 받는다.

## 7. 처음 시작하는 Claude 세션에게

1. 이 문서와 `AGENTS.md`를 먼저 읽는다.
2. 큰 작업은 계획을 먼저 세우고, DB 구조, 운영 데이터 변경, 비용이 드는 결정은 사용자에게 확인을 받는다.
3. 영어 앱 저장소(`T-BEDU`)는 **참고만** 하고 고치지 않는다. 수학 앱은 자기 저장소에서 작업한다.
4. 기능을 끝낼 때마다 테스트를 추가하고 `USER-GUIDE.md`를 갱신한다.
