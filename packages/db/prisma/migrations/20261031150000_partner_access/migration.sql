-- CreateEnum
CREATE TYPE "PartnerAccessStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- AlterEnum
ALTER TYPE "AuditModule" ADD VALUE 'PARTNER';

-- CreateTable
CREATE TABLE "partner_firms" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_firms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_users" (
    "id" TEXT NOT NULL,
    "firmId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT,
    "inviteToken" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_client_access" (
    "id" TEXT NOT NULL,
    "firmId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "PartnerAccessStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "grantedById" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,

    CONSTRAINT "partner_client_access_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partner_users_email_key" ON "partner_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "partner_users_inviteToken_key" ON "partner_users"("inviteToken");

-- CreateIndex
CREATE INDEX "partner_users_firmId_idx" ON "partner_users"("firmId");

-- CreateIndex
CREATE INDEX "partner_client_access_tenantId_idx" ON "partner_client_access"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "partner_client_access_firmId_tenantId_key" ON "partner_client_access"("firmId", "tenantId");

-- AddForeignKey
ALTER TABLE "partner_users" ADD CONSTRAINT "partner_users_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "partner_firms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_client_access" ADD CONSTRAINT "partner_client_access_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "partner_firms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_client_access" ADD CONSTRAINT "partner_client_access_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

