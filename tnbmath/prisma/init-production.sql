-- TNBMath 운영 DB 첫 준비용 SQL (빈 DB에 한 번 실행. 앱이 첫 로그인 때 자동으로도 실행한다)
-- 만든 방법: npm run gen:init-sql (prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script)
-- IF NOT EXISTS를 붙여 두 번 실행해도 안전하다. 데이터를 지우는 문장은 없다.

-- CreateTable
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'teacher',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Center" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudentProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'guest',
    "phone" TEXT,
    "parentPhone" TEXT,
    "centerId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentProfile_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AcademicTerm" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Class" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "centerId" TEXT NOT NULL,
    "termId" TEXT,
    "name" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'both',
    "code" TEXT NOT NULL,
    "teacherId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Class_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Class_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Class_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Enrollment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Enrollment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Tag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subject" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT '영역',
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Tag_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Tag" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Assessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subject" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "worksheetId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Assessment_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "Worksheet" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "studentIds" TEXT,
    "isBook" BOOLEAN NOT NULL DEFAULT false,
    "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "Assignment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assignment_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Submission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "score" INTEGER NOT NULL DEFAULT 0,
    "totalPoints" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Submission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Submission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "linkUrl" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "MathProblem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT,
    "sourceType" TEXT,
    "grade" TEXT,
    "unit" TEXT,
    "difficulty" TEXT,
    "number" INTEGER,
    "label" TEXT,
    "problemLatex" TEXT NOT NULL,
    "answer" TEXT,
    "answerLatex" TEXT,
    "answerSource" TEXT,
    "solution" TEXT,
    "imageUrl" TEXT,
    "templateCode" TEXT,
    "hasTemplate" BOOLEAN NOT NULL DEFAULT false,
    "sourcePage" INTEGER,
    "cropImageId" TEXT,
    "figureImageId" TEXT,
    "figureRedrawImageId" TEXT,
    "figureSpec" TEXT,
    "useFigureRedraw" BOOLEAN NOT NULL DEFAULT false,
    "typeCode" TEXT,
    "dupKey" TEXT,
    "variantOfId" TEXT,
    "variantKind" TEXT,
    "variantCheck" TEXT,
    "lectureVideoId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ProblemFavorite" (
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("userId", "problemId"),
    CONSTRAINT "ProblemFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProblemFavorite_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "MathProblem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Video" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subject" TEXT NOT NULL DEFAULT 'english',
    "grade" TEXT,
    "source" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'url',
    "url" TEXT NOT NULL,
    "durationSec" INTEGER,
    "purpose" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "VideoAssignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "videoId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoAssignment_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VideoAssignment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WatchProgress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "positionSec" INTEGER NOT NULL DEFAULT 0,
    "percent" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WatchProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WatchProgress_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Worksheet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subject" TEXT NOT NULL DEFAULT 'math',
    "title" TEXT NOT NULL,
    "source" TEXT,
    "grade" TEXT,
    "fileUrl" TEXT,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "isPlacement" BOOLEAN NOT NULL DEFAULT false,
    "isBook" BOOLEAN NOT NULL DEFAULT false,
    "category" TEXT,
    "createdById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlacementTest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worksheetId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'app',
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "accessCode" TEXT,
    "codeExpiresAt" DATETIME,
    "name" TEXT,
    "grade" TEXT,
    "school" TEXT,
    "parentPhone" TEXT,
    "consentAt" DATETIME,
    "startedAt" DATETIME,
    "submittedAt" DATETIME,
    "score" INTEGER NOT NULL DEFAULT 0,
    "totalPoints" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "memo" TEXT,
    "studentId" TEXT,
    "registeredAt" DATETIME,
    "piiDeletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PlacementTest_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "Worksheet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PlacementTest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlacementAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "placementTestId" TEXT NOT NULL,
    "worksheetItemId" TEXT NOT NULL,
    "selected" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 0,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "feedback" TEXT,
    "timeSpentMs" INTEGER,
    CONSTRAINT "PlacementAnswer_placementTestId_fkey" FOREIGN KEY ("placementTestId") REFERENCES "PlacementTest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WorksheetItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worksheetId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "answer" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 1,
    "choicesCount" INTEGER,
    "mathProblemId" TEXT,
    "clinicOf" TEXT,
    "page" INTEGER,
    "section" TEXT,
    "label" TEXT,
    CONSTRAINT "WorksheetItem_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "Worksheet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WorksheetItemTag" (
    "itemId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,

    PRIMARY KEY ("itemId", "tagId"),
    CONSTRAINT "WorksheetItemTag_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "WorksheetItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorksheetItemTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Answer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "submissionId" TEXT NOT NULL,
    "refType" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "selected" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 0,
    "feedback" TEXT,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Answer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AchievementSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "submissionId" TEXT,
    "subject" TEXT NOT NULL DEFAULT 'english',
    "overallRate" INTEGER NOT NULL DEFAULT 0,
    "byArea" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AchievementSnapshot_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WrongNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "note" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WrongNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WrongNote_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "Answer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TeacherComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teacherId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'overall',
    "tagId" TEXT,
    "submissionId" TEXT,
    "period" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TeacherComment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReportShare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "periodKind" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "lastViewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReportShare_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "MathImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mime" TEXT NOT NULL,
    "data" BLOB,
    "storageKey" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AiUsage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Book" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "tagline" TEXT,
    "themes" TEXT NOT NULL DEFAULT '[]',
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PhotoRead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Center_name_key" ON "Center"("name");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StudentProfile_userId_key" ON "StudentProfile"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentProfile_centerId_idx" ON "StudentProfile"("centerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentProfile_status_idx" ON "StudentProfile"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Class_code_key" ON "Class"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Class_centerId_idx" ON "Class"("centerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Class_code_idx" ON "Class"("code");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Enrollment_classId_idx" ON "Enrollment"("classId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Enrollment_studentId_classId_key" ON "Enrollment"("studentId", "classId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Tag_subject_idx" ON "Tag"("subject");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Tag_subject_kind_name_key" ON "Tag"("subject", "kind", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Assessment_worksheetId_idx" ON "Assessment"("worksheetId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Assignment_classId_idx" ON "Assignment"("classId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Assignment_assessmentId_idx" ON "Assignment"("assessmentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Submission_studentId_idx" ON "Submission"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Submission_assignmentId_idx" ON "Submission"("assignmentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_userId_idx" ON "Notification"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_userId_read_idx" ON "Notification"("userId", "read");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_grade_idx" ON "MathProblem"("grade");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_unit_idx" ON "MathProblem"("unit");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_typeCode_idx" ON "MathProblem"("typeCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_dupKey_idx" ON "MathProblem"("dupKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_source_idx" ON "MathProblem"("source");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MathProblem_lectureVideoId_idx" ON "MathProblem"("lectureVideoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProblemFavorite_problemId_idx" ON "ProblemFavorite"("problemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "VideoAssignment_classId_idx" ON "VideoAssignment"("classId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "VideoAssignment_videoId_classId_key" ON "VideoAssignment"("videoId", "classId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WatchProgress_videoId_idx" ON "WatchProgress"("videoId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WatchProgress_studentId_videoId_key" ON "WatchProgress"("studentId", "videoId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PlacementTest_accessCode_key" ON "PlacementTest"("accessCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PlacementTest_worksheetId_idx" ON "PlacementTest"("worksheetId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PlacementTest_status_idx" ON "PlacementTest"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PlacementTest_createdAt_idx" ON "PlacementTest"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PlacementTest_studentId_idx" ON "PlacementTest"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PlacementAnswer_placementTestId_worksheetItemId_key" ON "PlacementAnswer"("placementTestId", "worksheetItemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WorksheetItem_worksheetId_idx" ON "WorksheetItem"("worksheetId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WorksheetItemTag_tagId_idx" ON "WorksheetItemTag"("tagId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Answer_submissionId_idx" ON "Answer"("submissionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Answer_refType_refId_idx" ON "Answer"("refType", "refId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Answer_needsReview_idx" ON "Answer"("needsReview");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AchievementSnapshot_studentId_idx" ON "AchievementSnapshot"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WrongNote_answerId_key" ON "WrongNote"("answerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WrongNote_studentId_idx" ON "WrongNote"("studentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TeacherComment_studentId_idx" ON "TeacherComment"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ReportShare_token_key" ON "ReportShare"("token");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReportShare_studentId_periodKind_periodKey_idx" ON "ReportShare"("studentId", "periodKind", "periodKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReportShare_expiresAt_idx" ON "ReportShare"("expiresAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AiUsage_createdAt_idx" ON "AiUsage"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PhotoRead_studentId_assignmentId_idx" ON "PhotoRead"("studentId", "assignmentId");

