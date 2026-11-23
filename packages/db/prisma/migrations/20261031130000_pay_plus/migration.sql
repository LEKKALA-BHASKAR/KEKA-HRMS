-- CreateEnum
CREATE TYPE "EwaStatus" AS ENUM ('REQUESTED', 'PAID', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaySplitKind" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "GarnishmentKind" AS ENUM ('ATTACHMENT', 'MAINTENANCE', 'TAX_RECOVERY', 'OTHER');

-- CreateEnum
CREATE TYPE "GarnishmentStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'COMPLETED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PledgeStatus" AS ENUM ('ACTIVE', 'STOPPED');

-- CreateEnum
CREATE TYPE "AutopilotStatus" AS ENUM ('SCHEDULED', 'SUBMITTED', 'CANCELLED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "VerificationScope" AS ENUM ('EMPLOYMENT', 'INCOME_BAND', 'INCOME_EXACT');

-- AlterEnum
ALTER TYPE "AuditModule" ADD VALUE 'PAY_PLUS';

-- AlterTable
ALTER TABLE "payment_batch_items" ADD COLUMN     "allocations" JSONB;

-- CreateTable
CREATE TABLE "ewa_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "maxPct" INTEGER NOT NULL DEFAULT 50,
    "maxRequestsPerMonth" INTEGER NOT NULL DEFAULT 2,
    "minAmount" DECIMAL(12,2) NOT NULL DEFAULT 500,
    "fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "needsApproval" BOOLEAN NOT NULL DEFAULT true,
    "closeDaysBeforeMonthEnd" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ewa_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ewa_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "EwaStatus" NOT NULL DEFAULT 'REQUESTED',
    "earnedAtRequest" DECIMAL(14,2) NOT NULL,
    "availableAtRequest" DECIMAL(14,2) NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidReference" TEXT,
    "adhocTransactionId" TEXT,

    CONSTRAINT "ewa_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_splits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "PaySplitKind" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "goalAmount" DECIMAL(14,2),
    "priority" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_splits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "garnishments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" "GarnishmentKind" NOT NULL,
    "authority" TEXT NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "payeeName" TEXT NOT NULL,
    "payeeDetails" TEXT,
    "totalAmount" DECIMAL(14,2),
    "monthlyAmount" DECIMAL(12,2),
    "percentOfNet" DECIMAL(5,2),
    "priority" INTEGER NOT NULL DEFAULT 1,
    "status" "GarnishmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "startYear" INTEGER NOT NULL,
    "startMonth" INTEGER NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "garnishments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "garnishment_deductions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "garnishmentId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "referenceNet" DECIMAL(14,2) NOT NULL,
    "attachableLimit" DECIMAL(14,2) NOT NULL,
    "capped" BOOLEAN NOT NULL DEFAULT false,
    "adhocTransactionId" TEXT,
    "remittedAt" TIMESTAMP(3),
    "remittanceRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "garnishment_deductions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charities" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "registrationNo" TEXT,
    "pan" TEXT,
    "has80G" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "giving_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "matchPct" INTEGER NOT NULL DEFAULT 0,
    "matchCapMonthly" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "giving_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "giving_pledges" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "charityId" TEXT NOT NULL,
    "monthlyAmount" DECIMAL(12,2) NOT NULL,
    "status" "PledgeStatus" NOT NULL DEFAULT 'ACTIVE',
    "startYear" INTEGER NOT NULL,
    "startMonth" INTEGER NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "giving_pledges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "giving_contributions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "pledgeId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "charityId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "matchAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "adhocTransactionId" TEXT,
    "remittedAt" TIMESTAMP(3),
    "remittanceRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "giving_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_positions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "asOf" TIMESTAMP(3) NOT NULL,
    "bankBalance" DECIMAL(16,2) NOT NULL,
    "upcomingBills" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "enteredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_autopilot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "daysBefore" INTEGER NOT NULL DEFAULT 2,
    "noticeHours" INTEGER NOT NULL DEFAULT 24,
    "enabledById" TEXT,
    "enabledAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_autopilot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_autopilot_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "status" "AutopilotStatus" NOT NULL,
    "scheduledFor" TIMESTAMP(3),
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "submittedAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_autopilot_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_benchmark_surveys" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pay_benchmark_surveys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_benchmark_rates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "jobTitle" TEXT NOT NULL,
    "city" TEXT,
    "p25" DECIMAL(14,2) NOT NULL,
    "p50" DECIMAL(14,2) NOT NULL,
    "p75" DECIMAL(14,2) NOT NULL,
    "p90" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "pay_benchmark_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employment_verifications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "verifierName" TEXT NOT NULL,
    "verifierEmail" TEXT,
    "purpose" TEXT NOT NULL,
    "scope" "VerificationScope" NOT NULL,
    "token" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxViews" INTEGER NOT NULL DEFAULT 5,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employment_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employment_verification_views" (
    "id" TEXT NOT NULL,
    "verificationId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "ok" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "employment_verification_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ewa_settings_tenantId_key" ON "ewa_settings"("tenantId");

-- CreateIndex
CREATE INDEX "ewa_requests_tenantId_status_idx" ON "ewa_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "ewa_requests_employeeId_year_month_idx" ON "ewa_requests"("employeeId", "year", "month");

-- CreateIndex
CREATE INDEX "pay_splits_tenantId_idx" ON "pay_splits"("tenantId");

-- CreateIndex
CREATE INDEX "pay_splits_employeeId_idx" ON "pay_splits"("employeeId");

-- CreateIndex
CREATE INDEX "pay_splits_bankAccountId_idx" ON "pay_splits"("bankAccountId");

-- CreateIndex
CREATE INDEX "garnishments_tenantId_status_idx" ON "garnishments"("tenantId", "status");

-- CreateIndex
CREATE INDEX "garnishments_employeeId_idx" ON "garnishments"("employeeId");

-- CreateIndex
CREATE INDEX "garnishment_deductions_tenantId_year_month_idx" ON "garnishment_deductions"("tenantId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "garnishment_deductions_garnishmentId_year_month_key" ON "garnishment_deductions"("garnishmentId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "charities_tenantId_name_key" ON "charities"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "giving_settings_tenantId_key" ON "giving_settings"("tenantId");

-- CreateIndex
CREATE INDEX "giving_pledges_tenantId_status_idx" ON "giving_pledges"("tenantId", "status");

-- CreateIndex
CREATE INDEX "giving_pledges_employeeId_idx" ON "giving_pledges"("employeeId");

-- CreateIndex
CREATE INDEX "giving_pledges_charityId_idx" ON "giving_pledges"("charityId");

-- CreateIndex
CREATE INDEX "giving_contributions_tenantId_year_month_idx" ON "giving_contributions"("tenantId", "year", "month");

-- CreateIndex
CREATE INDEX "giving_contributions_charityId_idx" ON "giving_contributions"("charityId");

-- CreateIndex
CREATE UNIQUE INDEX "giving_contributions_pledgeId_year_month_key" ON "giving_contributions"("pledgeId", "year", "month");

-- CreateIndex
CREATE INDEX "cash_positions_tenantId_asOf_idx" ON "cash_positions"("tenantId", "asOf");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_autopilot_tenantId_key" ON "payroll_autopilot"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_autopilot_runs_runId_key" ON "payroll_autopilot_runs"("runId");

-- CreateIndex
CREATE INDEX "payroll_autopilot_runs_tenantId_status_idx" ON "payroll_autopilot_runs"("tenantId", "status");

-- CreateIndex
CREATE INDEX "pay_benchmark_surveys_tenantId_idx" ON "pay_benchmark_surveys"("tenantId");

-- CreateIndex
CREATE INDEX "pay_benchmark_rates_surveyId_idx" ON "pay_benchmark_rates"("surveyId");

-- CreateIndex
CREATE INDEX "pay_benchmark_rates_tenantId_idx" ON "pay_benchmark_rates"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "employment_verifications_token_key" ON "employment_verifications"("token");

-- CreateIndex
CREATE INDEX "employment_verifications_tenantId_idx" ON "employment_verifications"("tenantId");

-- CreateIndex
CREATE INDEX "employment_verifications_employeeId_idx" ON "employment_verifications"("employeeId");

-- CreateIndex
CREATE INDEX "employment_verification_views_verificationId_idx" ON "employment_verification_views"("verificationId");

-- AddForeignKey
ALTER TABLE "ewa_settings" ADD CONSTRAINT "ewa_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ewa_requests" ADD CONSTRAINT "ewa_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ewa_requests" ADD CONSTRAINT "ewa_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_splits" ADD CONSTRAINT "pay_splits_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_splits" ADD CONSTRAINT "pay_splits_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_splits" ADD CONSTRAINT "pay_splits_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "employee_bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garnishments" ADD CONSTRAINT "garnishments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garnishments" ADD CONSTRAINT "garnishments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garnishment_deductions" ADD CONSTRAINT "garnishment_deductions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garnishment_deductions" ADD CONSTRAINT "garnishment_deductions_garnishmentId_fkey" FOREIGN KEY ("garnishmentId") REFERENCES "garnishments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charities" ADD CONSTRAINT "charities_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_settings" ADD CONSTRAINT "giving_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_pledges" ADD CONSTRAINT "giving_pledges_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_pledges" ADD CONSTRAINT "giving_pledges_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_pledges" ADD CONSTRAINT "giving_pledges_charityId_fkey" FOREIGN KEY ("charityId") REFERENCES "charities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_contributions" ADD CONSTRAINT "giving_contributions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_contributions" ADD CONSTRAINT "giving_contributions_pledgeId_fkey" FOREIGN KEY ("pledgeId") REFERENCES "giving_pledges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "giving_contributions" ADD CONSTRAINT "giving_contributions_charityId_fkey" FOREIGN KEY ("charityId") REFERENCES "charities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_positions" ADD CONSTRAINT "cash_positions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_autopilot" ADD CONSTRAINT "payroll_autopilot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_autopilot_runs" ADD CONSTRAINT "payroll_autopilot_runs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_autopilot_runs" ADD CONSTRAINT "payroll_autopilot_runs_runId_fkey" FOREIGN KEY ("runId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_benchmark_surveys" ADD CONSTRAINT "pay_benchmark_surveys_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_benchmark_rates" ADD CONSTRAINT "pay_benchmark_rates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_benchmark_rates" ADD CONSTRAINT "pay_benchmark_rates_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "pay_benchmark_surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_verifications" ADD CONSTRAINT "employment_verifications_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_verifications" ADD CONSTRAINT "employment_verifications_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employment_verification_views" ADD CONSTRAINT "employment_verification_views_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "employment_verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

