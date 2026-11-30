-- CreateEnum
CREATE TYPE "StrategyStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "GoalMetric" AS ENUM ('MANUAL', 'REVENUE', 'PROFIT', 'EXPENSES');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "assistant_conversations" ADD COLUMN     "strategy_id" TEXT;

-- AlterTable
ALTER TABLE "company_goals" ADD COLUMN     "current_value" DOUBLE PRECISION,
ADD COLUMN     "deadline" TIMESTAMP(3),
ADD COLUMN     "expected_result" TEXT,
ADD COLUMN     "metric" "GoalMetric" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "owner_id" TEXT,
ADD COLUMN     "priority" "ProjectPriority" NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "start_value" DOUBLE PRECISION,
ADD COLUMN     "strategy_id" TEXT,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "weight" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "employee_kpis" ADD COLUMN     "goal_id" TEXT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "depends_on_id" TEXT,
ADD COLUMN     "plan_id" TEXT,
ADD COLUMN     "plan_order" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "strategies" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "direction" TEXT,
    "desired_result" TEXT,
    "reason" TEXT,
    "current_state" TEXT,
    "planned_result" TEXT,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "owner_id" TEXT,
    "priority" "ProjectPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "StrategyStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "strategies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "strategy_plans" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "owner_id" TEXT,
    "priority" "ProjectPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "PlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "strategy_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_plans" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "revenue" DOUBLE PRECISION NOT NULL,
    "expenses" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TJS',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "finance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_GoalPlans" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_GoalPlans_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "strategies_company_id_status_idx" ON "strategies"("company_id", "status");

-- CreateIndex
CREATE INDEX "strategy_plans_company_id_idx" ON "strategy_plans"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "finance_plans_company_id_month_key" ON "finance_plans"("company_id", "month");

-- CreateIndex
CREATE INDEX "_GoalPlans_B_index" ON "_GoalPlans"("B");

-- AddForeignKey
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "strategies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "strategy_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_depends_on_id_fkey" FOREIGN KEY ("depends_on_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_goals" ADD CONSTRAINT "company_goals_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "strategies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_goals" ADD CONSTRAINT "company_goals_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategy_plans" ADD CONSTRAINT "strategy_plans_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategy_plans" ADD CONSTRAINT "strategy_plans_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_plans" ADD CONSTRAINT "finance_plans_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_kpis" ADD CONSTRAINT "employee_kpis_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "company_goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_GoalPlans" ADD CONSTRAINT "_GoalPlans_A_fkey" FOREIGN KEY ("A") REFERENCES "company_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_GoalPlans" ADD CONSTRAINT "_GoalPlans_B_fkey" FOREIGN KEY ("B") REFERENCES "strategy_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

