-- CreateEnum
CREATE TYPE "StaffingJobType" AS ENUM ('TEMP', 'CONTRACT', 'PERMANENT');

-- CreateEnum
CREATE TYPE "StaffingJobStatus" AS ENUM ('OPEN', 'ON_HOLD', 'FILLED', 'CLOSED');

-- CreateEnum
CREATE TYPE "StaffingRateUnit" AS ENUM ('HOUR', 'DAY');

-- CreateEnum
CREATE TYPE "StaffingSubmissionStatus" AS ENUM ('SUBMITTED', 'CLIENT_REVIEW', 'INTERVIEW', 'OFFERED', 'PLACED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "StaffingPlacementStatus" AS ENUM ('PENDING', 'APPROVED', 'ACTIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StaffingChangeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "StaffingTimesheetStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'INVOICED');

-- CreateEnum
CREATE TYPE "StaffingInvoiceStatus" AS ENUM ('ISSUED', 'PAID', 'VOID');

-- AlterEnum
ALTER TYPE "AuditModule" ADD VALUE 'STAFFING';

-- CreateTable
CREATE TABLE "staffing_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "defaultBurdenPct" DECIMAL(6,2) NOT NULL DEFAULT 18,
    "otAfterHours" DECIMAL(6,2) NOT NULL DEFAULT 48,
    "otPayMultiplier" DECIMAL(5,2) NOT NULL DEFAULT 2,
    "otBillMultiplier" DECIMAL(5,2) NOT NULL DEFAULT 2,
    "commissionPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "recruiterSplitPct" DECIMAL(5,2) NOT NULL DEFAULT 50,
    "invoiceTaxPct" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "invoicePrefix" TEXT NOT NULL DEFAULT 'STF',
    "redeployWindowDays" INTEGER NOT NULL DEFAULT 42,
    "approvalLinkDays" INTEGER NOT NULL DEFAULT 14,
    "minMarginPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "nextJobNo" INTEGER NOT NULL DEFAULT 1,
    "nextPlacementNo" INTEGER NOT NULL DEFAULT 1,
    "nextInvoiceNo" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staffing_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_contacts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "isHiringManager" BOOLEAN NOT NULL DEFAULT false,
    "isBilling" BOOLEAN NOT NULL DEFAULT false,
    "isTimesheetApprover" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_job_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contactId" TEXT,
    "opportunityId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "StaffingJobType" NOT NULL DEFAULT 'TEMP',
    "status" "StaffingJobStatus" NOT NULL DEFAULT 'OPEN',
    "openings" INTEGER NOT NULL DEFAULT 1,
    "city" TEXT,
    "isRemote" BOOLEAN NOT NULL DEFAULT false,
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minExperience" DECIMAL(4,1),
    "maxExperience" DECIMAL(4,1),
    "rateUnit" "StaffingRateUnit" NOT NULL DEFAULT 'HOUR',
    "payRate" DECIMAL(12,2),
    "billRate" DECIMAL(12,2),
    "salary" DECIMAL(14,2),
    "feePct" DECIMAL(5,2),
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "requiredCredentials" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ownerUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staffing_job_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_submissions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "jobOrderId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "status" "StaffingSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "matchScore" INTEGER,
    "note" TEXT,
    "rejectReason" TEXT,
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "statusAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staffing_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_placements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "jobOrderId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "submissionId" TEXT,
    "clientId" TEXT NOT NULL,
    "type" "StaffingJobType" NOT NULL,
    "status" "StaffingPlacementStatus" NOT NULL DEFAULT 'PENDING',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "rateUnit" "StaffingRateUnit" NOT NULL DEFAULT 'HOUR',
    "payRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "billRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "burdenPct" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "otherCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otAfterHours" DECIMAL(6,2) NOT NULL DEFAULT 48,
    "otPayMultiplier" DECIMAL(5,2) NOT NULL DEFAULT 2,
    "otBillMultiplier" DECIMAL(5,2) NOT NULL DEFAULT 2,
    "salary" DECIMAL(14,2),
    "feePct" DECIMAL(5,2),
    "commissionPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "recruiterSplitPct" DECIMAL(5,2) NOT NULL DEFAULT 50,
    "recruiterUserId" TEXT,
    "salesUserId" TEXT,
    "approverContactId" TEXT,
    "poNumber" TEXT,
    "tempToken" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "lowMarginAccepted" BOOLEAN NOT NULL DEFAULT false,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "redeployAlertAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staffing_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_placement_rates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "payRate" DECIMAL(12,2) NOT NULL,
    "billRate" DECIMAL(12,2) NOT NULL,
    "changeRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staffing_placement_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_change_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "newPayRate" DECIMAL(12,2),
    "newBillRate" DECIMAL(12,2),
    "newEndDate" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "status" "StaffingChangeStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,

    CONSTRAINT "staffing_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_credentials" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" TEXT,
    "issuedOn" TIMESTAMP(3),
    "expiresOn" TIMESTAMP(3),
    "fileUrl" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_timesheets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "days" DECIMAL(5,2)[],
    "units" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "regularUnits" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "overtimeUnits" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "payRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "billRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "billAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "costAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "spread" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "StaffingTimesheetStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "submittedAt" TIMESTAMP(3),
    "approvalToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "approvedByContactId" TEXT,
    "approvedByName" TEXT,
    "rejectReason" TEXT,
    "invoiceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staffing_timesheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "poNumber" TEXT,
    "periodFrom" TIMESTAMP(3) NOT NULL,
    "periodTo" TIMESTAMP(3) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "taxPct" DECIMAL(5,2) NOT NULL,
    "taxAmount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "status" "StaffingInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "createdById" TEXT,

    CONSTRAINT "staffing_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staffing_invoice_lines" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "timesheetId" TEXT,
    "placementId" TEXT,

    CONSTRAINT "staffing_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staffing_settings_tenantId_key" ON "staffing_settings"("tenantId");

-- CreateIndex
CREATE INDEX "client_contacts_tenantId_clientId_idx" ON "client_contacts"("tenantId", "clientId");

-- CreateIndex
CREATE INDEX "client_contacts_clientId_idx" ON "client_contacts"("clientId");

-- CreateIndex
CREATE INDEX "staffing_job_orders_tenantId_status_idx" ON "staffing_job_orders"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_job_orders_clientId_idx" ON "staffing_job_orders"("clientId");

-- CreateIndex
CREATE INDEX "staffing_job_orders_contactId_idx" ON "staffing_job_orders"("contactId");

-- CreateIndex
CREATE INDEX "staffing_job_orders_opportunityId_idx" ON "staffing_job_orders"("opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_job_orders_tenantId_number_key" ON "staffing_job_orders"("tenantId", "number");

-- CreateIndex
CREATE INDEX "staffing_submissions_tenantId_status_idx" ON "staffing_submissions"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_submissions_candidateId_idx" ON "staffing_submissions"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_submissions_jobOrderId_candidateId_key" ON "staffing_submissions"("jobOrderId", "candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_placements_submissionId_key" ON "staffing_placements"("submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_placements_tempToken_key" ON "staffing_placements"("tempToken");

-- CreateIndex
CREATE INDEX "staffing_placements_tenantId_status_idx" ON "staffing_placements"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_placements_jobOrderId_idx" ON "staffing_placements"("jobOrderId");

-- CreateIndex
CREATE INDEX "staffing_placements_candidateId_idx" ON "staffing_placements"("candidateId");

-- CreateIndex
CREATE INDEX "staffing_placements_clientId_idx" ON "staffing_placements"("clientId");

-- CreateIndex
CREATE INDEX "staffing_placements_approverContactId_idx" ON "staffing_placements"("approverContactId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_placements_tenantId_number_key" ON "staffing_placements"("tenantId", "number");

-- CreateIndex
CREATE INDEX "staffing_placement_rates_tenantId_idx" ON "staffing_placement_rates"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_placement_rates_placementId_effectiveFrom_key" ON "staffing_placement_rates"("placementId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "staffing_change_requests_tenantId_status_idx" ON "staffing_change_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_change_requests_placementId_idx" ON "staffing_change_requests"("placementId");

-- CreateIndex
CREATE INDEX "candidate_credentials_tenantId_expiresOn_idx" ON "candidate_credentials"("tenantId", "expiresOn");

-- CreateIndex
CREATE INDEX "candidate_credentials_candidateId_idx" ON "candidate_credentials"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_timesheets_approvalToken_key" ON "staffing_timesheets"("approvalToken");

-- CreateIndex
CREATE INDEX "staffing_timesheets_tenantId_status_idx" ON "staffing_timesheets"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_timesheets_invoiceId_idx" ON "staffing_timesheets"("invoiceId");

-- CreateIndex
CREATE INDEX "staffing_timesheets_approvedByContactId_idx" ON "staffing_timesheets"("approvedByContactId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_timesheets_placementId_weekStart_key" ON "staffing_timesheets"("placementId", "weekStart");

-- CreateIndex
CREATE INDEX "staffing_invoices_tenantId_status_idx" ON "staffing_invoices"("tenantId", "status");

-- CreateIndex
CREATE INDEX "staffing_invoices_clientId_idx" ON "staffing_invoices"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_invoices_tenantId_number_key" ON "staffing_invoices"("tenantId", "number");

-- CreateIndex
CREATE INDEX "staffing_invoice_lines_invoiceId_idx" ON "staffing_invoice_lines"("invoiceId");

-- AddForeignKey
ALTER TABLE "staffing_settings" ADD CONSTRAINT "staffing_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_job_orders" ADD CONSTRAINT "staffing_job_orders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_job_orders" ADD CONSTRAINT "staffing_job_orders_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_job_orders" ADD CONSTRAINT "staffing_job_orders_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "client_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_job_orders" ADD CONSTRAINT "staffing_job_orders_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_submissions" ADD CONSTRAINT "staffing_submissions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_submissions" ADD CONSTRAINT "staffing_submissions_jobOrderId_fkey" FOREIGN KEY ("jobOrderId") REFERENCES "staffing_job_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_submissions" ADD CONSTRAINT "staffing_submissions_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_jobOrderId_fkey" FOREIGN KEY ("jobOrderId") REFERENCES "staffing_job_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "staffing_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placements" ADD CONSTRAINT "staffing_placements_approverContactId_fkey" FOREIGN KEY ("approverContactId") REFERENCES "client_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placement_rates" ADD CONSTRAINT "staffing_placement_rates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_placement_rates" ADD CONSTRAINT "staffing_placement_rates_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "staffing_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_change_requests" ADD CONSTRAINT "staffing_change_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_change_requests" ADD CONSTRAINT "staffing_change_requests_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "staffing_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_credentials" ADD CONSTRAINT "candidate_credentials_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_credentials" ADD CONSTRAINT "candidate_credentials_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_timesheets" ADD CONSTRAINT "staffing_timesheets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_timesheets" ADD CONSTRAINT "staffing_timesheets_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "staffing_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_timesheets" ADD CONSTRAINT "staffing_timesheets_approvedByContactId_fkey" FOREIGN KEY ("approvedByContactId") REFERENCES "client_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_timesheets" ADD CONSTRAINT "staffing_timesheets_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "staffing_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_invoices" ADD CONSTRAINT "staffing_invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_invoices" ADD CONSTRAINT "staffing_invoices_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_invoice_lines" ADD CONSTRAINT "staffing_invoice_lines_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "staffing_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

