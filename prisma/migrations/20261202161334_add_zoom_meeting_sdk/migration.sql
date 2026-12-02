-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SessionStatus" ADD VALUE 'LIVE';
ALTER TYPE "SessionStatus" ADD VALUE 'ONGOING';
ALTER TYPE "SessionStatus" ADD VALUE 'COMPLETED';

-- AlterTable
ALTER TABLE "ClassSession" ADD COLUMN     "meetingNumber" TEXT,
ADD COLUMN     "meetingPasscode" TEXT,
ADD COLUMN     "zoomMeetingUuid" TEXT;

-- CreateTable
CREATE TABLE "LiveJoinAuditLog" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiveJoinAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LiveJoinAuditLog_studentId_joinedAt_idx" ON "LiveJoinAuditLog"("studentId", "joinedAt");

-- CreateIndex
CREATE INDEX "LiveJoinAuditLog_sessionId_joinedAt_idx" ON "LiveJoinAuditLog"("sessionId", "joinedAt");
