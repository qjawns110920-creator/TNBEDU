# TNBMath 운영 준비 안내서

TNBMath를 실제로 쓰려면 원장님 계정으로 아래 서비스를 만들어야 합니다. 영어 앱에서 쓰던 DB·키·Vercel 프로젝트는 **쓰지 않고** 모두 새로 만듭니다(인수인계서 6장).

만든 값은 **이 문서나 대화창에 적지 마세요.** 마지막 단계에서 Vercel의 환경 변수 칸에만 넣습니다.

## 한눈에 보기

| 순서 | 서비스 | 하는 일 | 비용(대략) |
|---|---|---|---|
| 1 | Turso | 운영 DB | 무료 한도로 시작, 사용량이 늘면 유료 |
| 2 | Cloudflare R2 | 문제 그림·매일 백업 저장 | 10GB까지 무료 수준 |
| 3 | Anthropic | 문제 인식·AI 기능 | 쓴 만큼 |
| 4 | (직접 만듦) | 로그인·알림용 비밀값 | 없음 |
| 5 | Vercel | 관리자 앱·학생 앱 주소 | 무료로 시작 가능 |

비용은 각 서비스 요금표를 기준으로 원장님이 확인해 주세요. 위 금액은 참고용입니다.

---

## 1. Turso (운영 DB)

1. turso.tech에 가입하고 **Create Database**를 누릅니다. 이름은 `tnbmath`, 지역은 가까운 곳(예: Tokyo)을 고릅니다.
2. DB 화면에서 두 값을 복사해 둡니다.
   - **URL**: `libsql://`로 시작하는 주소 → `TURSO_DATABASE_URL`
   - **Create Token**으로 만든 토큰 → `TURSO_AUTH_TOKEN`
3. **빈 DB에 표 만들기는 따로 하지 않아도 됩니다.** 운영 주소에서 처음 로그인할 때 TNBMath가 빈 DB를 알아보고 표와 색인을 스스로 만듭니다(`src/lib/db-bootstrap.ts`).
   - 표가 하나도 없을 때만 만들고, 데이터를 지우거나 바꾸지 않습니다.
   - 영어 앱 DB에 잘못 연결하면 아무것도 하지 않고 멈춥니다.
   - 직접 만들고 싶으면 `scripts/init-production-db.mjs`로도 할 수 있습니다(같은 문장).

## 2. Cloudflare R2 (그림·백업 저장)

1. Cloudflare에 가입하고 왼쪽 메뉴 **R2**에서 버킷을 만듭니다. 이름: `tnbmath`
2. **R2 → Manage API Tokens → Create API Token**: 권한은 **Object Read & Write**, 대상은 `tnbmath` 버킷만.
3. 만든 뒤 나오는 값을 복사합니다.
   - Account ID → `R2_ACCOUNT_ID`
   - Access Key ID → `R2_ACCESS_KEY_ID`
   - Secret Access Key → `R2_SECRET_ACCESS_KEY` (이 화면에서 한 번만 보입니다)
   - 버킷 이름 `tnbmath` → `R2_BUCKET`
4. **오래된 백업 자동 삭제**: 버킷 **Settings → Object lifecycle rules**에서 규칙을 추가합니다. 접두사 `backups/`, **30일 뒤 삭제**. (문제 그림이 있는 `math-images/`에는 규칙을 걸지 마세요.)

## 3. Anthropic (AI)

1. console.anthropic.com에서 **TNBMath 전용 새 키**를 만듭니다(영어 앱 키와 따로 두면 비용을 따로 볼 수 있습니다) → `ANTHROPIC_API_KEY`
2. 같은 화면에서 월 사용 한도를 정해 두면 예상치 못한 비용을 막을 수 있습니다.

## 4. 직접 만드는 비밀값

| 이름 | 만드는 법 |
|---|---|
| `AUTH_SECRET` | 32자 이상 아무 글자. PowerShell에서 `[guid]::NewGuid().ToString() + [guid]::NewGuid().ToString()` |
| `CRON_SECRET` | 위와 같은 방법으로 다른 값 하나 더 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | PowerShell에서 `npx.cmd web-push generate-vapid-keys` (Public/Private 두 줄이 나옵니다) |
| `VAPID_SUBJECT` | `mailto:학원 대표 메일 주소` |
| `SEED_ADMIN_USERNAME` | 첫 관리자 아이디(예: `admin`) |
| `SEED_ADMIN_PASSWORD` | 첫 관리자 비밀번호. 12자 이상. **운영에서는 이 값이 없으면 관리자가 만들어지지 않습니다.** |

## 5. Vercel (주소 만들기)

**배포 방식(2026-12-01 원장님 결정): GitHub에 올리면 Vercel이 자동으로 반영합니다.** 인수인계서의 "배포 명령으로만" 규칙을 대신합니다. 대신 아래 안전장치로 "점검을 통과한 코드만 운영에 나간다"를 지킵니다.

### 5-1. 프로젝트 두 개 만들기

**먼저 할 일:** 지금 `main`에는 영어 앱을 복사한 첫 코드만 있습니다. Vercel을 연결하면 `main`을 바로 배포하므로, 연결하기 **전에** `문제은행` → `main` Pull request를 합쳐 주세요(Claude에게 "main에 합칠 PR 만들어 줘"라고 하시면 됩니다).

Vercel에서 **Add New → Project → GitHub 저장소 `TNBEDU` 가져오기**를 두 번 합니다.

| 프로젝트 | Root Directory | 넣을 환경 변수 |
|---|---|---|
| `tnbmath` (선생님용) | `tnbmath` | 1~4의 값 모두: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `ANTHROPIC_API_KEY`, `AUTH_SECRET`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` |
| `tnbmath-student` (학생용) | `tnbmath-student` | `VITE_API_BASE` = 선생님용 앱 주소(예: `https://tnbmath.vercel.app`) |

- 환경 변수는 **Production에만** 넣습니다. Preview·Development에는 넣지 마세요(테스트 코드가 운영 DB를 건드리지 않게).
- 각 프로젝트 **Settings → Git → Production Branch**가 `main`인지 확인합니다.
- `main`이 아닌 브랜치(예: `문제은행`)에 올라온 코드는 Vercel이 빌드하지 않고 건너뜁니다(`vercel.json`의 `ignoreCommand`). 배포 목록에 "Canceled by Ignored Build Step"으로 보이면 정상입니다.
- 매일 자동 작업(마감 알림 오전 9시 UTC, 백업 한국 시간 새벽 3시)은 `vercel.json`에 들어 있어 따로 설정할 필요가 없습니다.
- 두 주소가 정해지면 Claude에게 알려 주세요. 학생 앱의 `VITE_API_BASE`가 맞는지 함께 확인합니다.

### 5-2. 안전장치 ① GitHub: 점검을 통과해야 main에 합칠 수 있게 — ✅ 2026-12-04 설정함(ruleset "main 보호")

코드를 올릴 때마다 GitHub가 자동 점검(타입 검사·테스트·빌드)을 돌립니다(`.github/workflows/ci.yml`, 저장소 **Actions** 탭에서 결과 확인).

1. GitHub 저장소 **Settings → Branches → Add branch ruleset**(또는 Branch protection rule)
2. 대상 브랜치: `main`
3. 켤 것: **Require a pull request before merging**, **Require status checks to pass** → `admin (typecheck + test)`, `student (typecheck + build)` 두 개를 고릅니다. (점검이 한 번 이상 돈 뒤에 목록에 나타납니다.)

### 5-3. 안전장치 ② Vercel: 점검이 통과한 뒤에만 운영 주소에 반영 — 쓰지 않음

**2026-12-04 원장님 결정: 켜지 않습니다.** 5-2 설정으로 점검을 통과한 코드만 `main`에 들어가고 Vercel은 `main`만 운영에 배포하므로 같은 확인의 반복이고, 켜면 운영 반영이 몇 분 늦어집니다. 나중에 5-2를 끄거나 `main`에 PR 없이 올리는 길이 생기면 아래 순서로 켭니다.

1. 각 Vercel 프로젝트 **Settings → Build and Deployment → Deployment Checks**
2. GitHub 점검 `admin (typecheck + test)`, `student (typecheck + build)`를 추가합니다.
3. Vercel이 제공하는 기본 점검 중 **lint는 켜지 마세요.** 영어 앱에서 넘어온 화면 몇 곳에 lint 경고가 있어 배포가 막힙니다(typecheck는 켜도 됩니다).

## 업데이트가 운영에 나가는 흐름

1. Claude가 `문제은행` 브랜치에 작업을 올립니다. → GitHub 자동 점검이 돕니다.
2. 원장님이 확인한 단계만 GitHub에서 **Pull request(`문제은행` → `main`)**를 만들고, 점검이 초록색이면 **Merge**를 누릅니다. (Claude에게 "PR 만들어 줘"라고 하셔도 됩니다.)
3. `main`이 바뀌면 Vercel이 자동으로 빌드해 운영 주소에 반영합니다(점검은 2번에서 이미 통과).
4. 문제가 생기면 Vercel 프로젝트 **Deployments**에서 이전 배포를 골라 **Instant Rollback**으로 바로 되돌립니다. (되돌린 뒤에는 새 배포가 자동으로 나가지 않으니, 고친 뒤 Promote를 눌러 다시 켭니다.)

운영 DB의 구조를 바꾸는 단계는 3번 전에 Claude가 백업 → 추가만 하는 SQL 실행 순서로 먼저 준비하고, 원장님 확인을 받습니다(인수인계서 4장 규칙 그대로).

**새 칸 자동 덧붙이기(2026-12-03부터):** 기존 표에 새 칸만 더하는 변경은 `src/lib/db-bootstrap.ts`의 `ADDED_COLUMNS` 목록에 적어 두면, 서버가 켜질 때(`src/instrumentation.ts`) 빠진 칸만 `ALTER TABLE ... ADD COLUMN`으로 덧붙입니다. 지우거나 바꾸는 문장은 절대 실행하지 않고, 이미 있으면 아무것도 안 합니다. 그래도 **PR을 merge하기 전에 관리 → 데이터 백업을 먼저 받고**, PR merge를 원장님 승인으로 봅니다. 덧붙인 기록은 Vercel 로그에 "DB에 새 칸을 덧붙입니다"로 남습니다.
- 2026-12-03: MathProblem에 `figureRedrawImageId`(AI가 새로 그린 그림), `useFigureRedraw`(새 그림 쓰기) 추가

**새 표 자동 만들기(2026-12-04부터):** 새 기능이 **새 표**를 쓰면, 서버가 켜질 때 운영 DB에 없는 표와 그 색인만 `CREATE TABLE/INDEX IF NOT EXISTS`로 만듭니다(`planMissingTables`). 있는 표는 건드리지 않습니다. 기록은 Vercel 로그에 "DB에 새 표를 만듭니다"로 남습니다. 이때도 merge 전에 백업을 받습니다.
- 2026-12-04: 입학테스트 `PlacementTest`·`PlacementAnswer` 표 새로 만들기, Worksheet에 `isPlacement`(입학테스트용) 칸 추가
- 2026-12-04: 리포트 `ReportShare`(학부모 링크) 표 새로 만들기, TeacherComment에 `period`(한마디를 묶은 기간) 칸 추가
- 2026-12-04: AI 변형 문제 — MathProblem에 `variantOfId`(원본 문제), `variantKind`(숫자·구조 변형), `variantCheck`(저장 때 정답 확인 결과) 칸 추가
- 2026-12-04: 화면 손보기 — Worksheet에 `category`(분류), `createdById`(만든 선생님), `deletedAt`(휴지통에 넣은 때) 칸 추가, `ProblemFavorite`(선생님별 즐겨찾는 문제) 표 새로 만들기

**학부모 리포트 링크(2026-12-04 원장님 결정):** `/r/토큰`은 로그인 없이 열립니다. 토큰은 32바이트 무작위(추측 불가), 30일 뒤 만료, 선생님이 끌 수 있고, 검색엔진에 안 올라가게 막았습니다. 열 때마다 그 기간 리포트를 새로 계산합니다.

**입학테스트 응시자 개인정보(2026-12-04 원장님 결정):** 등록하지 않은 응시자의 이름·학교·연락처·메모는 응시 6개월(183일) 뒤 지웁니다. 매일 백업 크론(`/api/cron/backup`)이 백업을 올린 **뒤에** 지우고, 결과에 `placementPiiPurged`(지운 건수)를 남깁니다. 백업 파일은 30일간 남으므로, 지운 정보도 백업에는 최대 30일 더 남았다가 사라집니다.

**학습지 휴지통(2026-12-04 원장님 결정):** 학습지 삭제는 `deletedAt`만 적는 "휴지통 옮기기"입니다. 매일 백업 크론이 백업을 올린 **뒤에** 휴지통에 30일 넘게 있던 학습지를 완전히 지우고 결과에 `trashPurged`(지운 개수)를 남깁니다. 숙제로 낸 적이 있거나 입학테스트 기록이 있는 학습지는 자동으로 지우지 않습니다. 예전 학습지는 만든 사람이 비어 있습니다(그 뒤에 만든 것부터 기록).

**AI 변형 문제(2026-12-04 원장님 결정):** 숫자 변형 2개 + 구조 변형 1개를 만들고, ① AI가 준 계산식을 앱이 계산해 정답과 비교, ② 정답을 숨긴 채 AI가 다시 풀어 비교해 "검증됨 / 불일치 / 검증 못 함"을 붙입니다. 만든 문제는 저장 전에는 DB에 남지 않고, 선생님이 저장한 것만 문제은행에 들어갑니다. 그림 있는 문제는 만들지 않습니다. 비용 기록: AI 사용량의 "AI 변형 문제 만들기"(만들기)와 "문제 검수(풀어 보기)"(다시 풀기). `ANTHROPIC_API_KEY`가 없으면 만들기 버튼이 오류를 보여 줍니다.

## 나중에 고칠 것
- **AI 그림 새로 그리기 품질**(2026-12-04): 실제 그래프·도형 문제로 써 보니 원본과 잘 맞지 않았다. 고칠 때까지 올릴 때 자동으로 그리지 않고 버튼으로만 그린다(`math-bank/page.tsx`). 고칠 때는 잘 안 된 사례 캡처(원본·새 그림)와 틀린 점부터 모으고, 그리는 지시문(`claude.ts`의 `redrawFigure`)·모델·생각하기(thinking) 사용을 비교한 뒤 자동 그리기를 다시 켤지 정한다.

## 6. 첫 운영 점검표

- [ ] 선생님용 주소에서 `SEED_ADMIN_USERNAME`/`PASSWORD`로 로그인된다
- [ ] 관리 → 계정 관리에서 선생님 계정을 만들었다
- [ ] 관리 → 반 편성에서 시범 반을 만들고 반 코드를 확인했다
- [ ] 학생용 주소에서 반 코드로 학생 1명 가입했다
- [ ] 문제은행에 PDF 1쪽을 올려 문제가 저장되고 그림이 보인다(R2 확인)
- [ ] 학습지를 만들어 시범 반에 숙제로 냈고, 학생 앱에서 풀고 채점됐다
- [ ] 다음 날 R2 `backups/` 폴더에 백업 파일이 생겼다
- [ ] 관리 → 데이터 백업으로 손으로도 백업을 받아 안전한 곳에 보관했다
