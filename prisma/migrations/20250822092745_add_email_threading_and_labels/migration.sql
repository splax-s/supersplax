-- AlterTable
ALTER TABLE "public"."emails" ADD COLUMN     "bcc" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "body" TEXT,
ADD COLUMN     "cc" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "from" TEXT NOT NULL DEFAULT 'unknown@supersplax.com',
ADD COLUMN     "inReplyTo" TEXT,
ADD COLUMN     "threadId" TEXT,
ADD COLUMN     "to" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "public"."user_emails" ADD COLUMN     "important" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "read" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "starred" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "emails_threadId_idx" ON "public"."emails"("threadId");

-- CreateIndex
CREATE INDEX "emails_inReplyTo_idx" ON "public"."emails"("inReplyTo");

-- CreateIndex
CREATE INDEX "user_emails_userId_folder_idx" ON "public"."user_emails"("userId", "folder");

-- CreateIndex
CREATE INDEX "user_emails_userId_isRead_idx" ON "public"."user_emails"("userId", "isRead");

-- CreateIndex
CREATE INDEX "user_emails_userId_isStarred_idx" ON "public"."user_emails"("userId", "isStarred");

-- CreateIndex
CREATE INDEX "user_emails_userId_important_idx" ON "public"."user_emails"("userId", "important");
