-- CreateTable
CREATE TABLE "demand_drivers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "departmentId" TEXT,
    "unitsPerStaffHour" DECIMAL(12,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demand_drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demand_volumes" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "volume" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "demand_volumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "labour_budgets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "departmentId" TEXT,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "labour_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auto_schedule_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "departmentId" TEXT,
    "fromDate" TIMESTAMP(3) NOT NULL,
    "days" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "proposal" JSONB NOT NULL,
    "unfilled" JSONB NOT NULL,
    "needs" JSONB NOT NULL,
    "cost" DECIMAL(18,2) NOT NULL,
    "lockedCost" DECIMAL(18,2) NOT NULL,
    "budget" DECIMAL(18,2),
    "overBudget" BOOLEAN NOT NULL DEFAULT false,
    "coveragePct" INTEGER NOT NULL,
    "createdById" TEXT,
    "appliedAt" TIMESTAMP(3),
    "appliedById" TEXT,
    "appliedCount" INTEGER,
    "skippedCount" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auto_schedule_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "demand_drivers_tenantId_idx" ON "demand_drivers"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "demand_drivers_tenantId_name_key" ON "demand_drivers"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "demand_volumes_driverId_date_key" ON "demand_volumes"("driverId", "date");

-- CreateIndex
CREATE INDEX "labour_budgets_tenantId_year_month_idx" ON "labour_budgets"("tenantId", "year", "month");

-- CreateIndex
CREATE INDEX "auto_schedule_runs_tenantId_createdAt_idx" ON "auto_schedule_runs"("tenantId", "createdAt");

-- AddForeignKey
ALTER TABLE "demand_drivers" ADD CONSTRAINT "demand_drivers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_volumes" ADD CONSTRAINT "demand_volumes_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "demand_drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "labour_budgets" ADD CONSTRAINT "labour_budgets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auto_schedule_runs" ADD CONSTRAINT "auto_schedule_runs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

