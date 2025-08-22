-- AlterTable
ALTER TABLE "public"."emails" ALTER COLUMN "from" DROP NOT NULL,
ALTER COLUMN "from" DROP DEFAULT;
