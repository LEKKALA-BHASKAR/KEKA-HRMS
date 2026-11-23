-- CreateTable
CREATE TABLE "compliance_hub_confirmations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_hub_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_hub_notices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "notifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_hub_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compliance_hub_confirmations_tenantId_key_key" ON "compliance_hub_confirmations"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_hub_notices_tenantId_key_severity_key" ON "compliance_hub_notices"("tenantId", "key", "severity");

-- AddForeignKey
ALTER TABLE "compliance_hub_confirmations" ADD CONSTRAINT "compliance_hub_confirmations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_hub_notices" ADD CONSTRAINT "compliance_hub_notices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

