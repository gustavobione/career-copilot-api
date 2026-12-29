-- AlterTable
ALTER TABLE "ProfileDraft" ADD COLUMN     "version" TEXT NOT NULL DEFAULT gen_random_uuid();

