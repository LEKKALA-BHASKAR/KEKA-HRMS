-- CreateEnum
CREATE TYPE "NpsRespondent" AS ENUM ('TEMP', 'CLIENT');

-- CreateEnum
CREATE TYPE "SmsDirection" AS ENUM ('OUT', 'IN');

-- CreateEnum
CREATE TYPE "SmsStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'BLOCKED', 'RECEIVED');

-- AlterTable
ALTER TABLE "candidate_credentials" ADD COLUMN     "expiryAlertAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "staffing_nps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "respondent" "NpsRespondent" NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "score" INTEGER,
    "comment" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "staffing_nps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_messages" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "candidateId" TEXT,
    "phone" TEXT NOT NULL,
    "direction" "SmsDirection" NOT NULL,
    "body" TEXT NOT NULL,
    "status" "SmsStatus" NOT NULL,
    "sentById" TEXT,
    "providerRef" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "sms_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_opt_outs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_opt_outs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staffing_nps_token_key" ON "staffing_nps"("token");

-- CreateIndex
CREATE INDEX "staffing_nps_tenantId_answeredAt_idx" ON "staffing_nps"("tenantId", "answeredAt");

-- CreateIndex
CREATE UNIQUE INDEX "staffing_nps_placementId_respondent_key" ON "staffing_nps"("placementId", "respondent");

-- CreateIndex
CREATE INDEX "sms_messages_tenantId_phone_idx" ON "sms_messages"("tenantId", "phone");

-- CreateIndex
CREATE INDEX "sms_messages_candidateId_idx" ON "sms_messages"("candidateId");

-- CreateIndex
CREATE INDEX "sms_messages_tenantId_status_idx" ON "sms_messages"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "sms_opt_outs_tenantId_phone_key" ON "sms_opt_outs"("tenantId", "phone");

-- AddForeignKey
ALTER TABLE "staffing_nps" ADD CONSTRAINT "staffing_nps_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staffing_nps" ADD CONSTRAINT "staffing_nps_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "staffing_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_opt_outs" ADD CONSTRAINT "sms_opt_outs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

