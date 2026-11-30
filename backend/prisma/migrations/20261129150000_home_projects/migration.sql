-- AlterEnum
ALTER TYPE "ProjectStatus" ADD VALUE 'ARCHIVED';

-- CreateEnum
CREATE TYPE "MarginMethod" AS ENUM ('GROSS', 'OPERATING', 'NET');

-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN "margin_method" "MarginMethod" NOT NULL DEFAULT 'OPERATING';

-- AlterTable
ALTER TABLE "finance_periods" ADD COLUMN "cogs" DOUBLE PRECISION,
ADD COLUMN "taxes" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN "goal" TEXT,
ADD COLUMN "expected_result" TEXT,
ADD COLUMN "owner_id" TEXT,
ADD COLUMN "team" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "start_date" TIMESTAMP(3),
ADD COLUMN "budget" DOUBLE PRECISION,
ADD COLUMN "kpi" TEXT,
ADD COLUMN "show_on_page" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "source_message_id" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "weight" INTEGER NOT NULL DEFAULT 1;

-- Projects created by commands keep the choice made for the command
UPDATE "projects" p SET "show_on_page" = d."show_on_page" FROM "admin_directives" d WHERE d."project_id" = p."id";

-- CreateTable
CREATE TABLE "pinned_projects" (
    "user_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pinned_projects_pkey" PRIMARY KEY ("user_id","project_id")
);

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pinned_projects" ADD CONSTRAINT "pinned_projects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pinned_projects" ADD CONSTRAINT "pinned_projects_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
