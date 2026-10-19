-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('INVITED', 'PENDING_APPROVAL', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'DENIED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "VisitPurpose" AS ENUM ('MEETING', 'INTERVIEW', 'DELIVERY', 'VENDOR', 'CONTRACTOR', 'GOVERNMENT', 'PERSONAL', 'OTHER');

-- CreateEnum
CREATE TYPE "VisitSource" AS ENUM ('INVITE', 'WALK_IN', 'KIOSK', 'API');

-- CreateEnum
CREATE TYPE "WatchlistAction" AS ENUM ('BLOCK', 'ALERT');

-- CreateEnum
CREATE TYPE "VmsDeviceKind" AS ENUM ('CAMERA', 'ACCESS_CONTROL', 'KIOSK', 'NVR', 'OTHER');

-- CreateEnum
CREATE TYPE "VmsEventKind" AS ENUM ('FACE_MATCH', 'FACE_UNKNOWN', 'WATCHLIST_MATCH', 'ANPR', 'OCCUPANCY', 'TAILGATING', 'LOITERING', 'DOOR_FORCED', 'ENTRY', 'EXIT', 'OTHER');

-- AlterEnum
ALTER TYPE "AuditModule" ADD VALUE 'VISITOR';

-- CreateTable
CREATE TABLE "vms_visitors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "company" TEXT,
    "idType" TEXT,
    "idLast4" TEXT,
    "photoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vms_visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vms_visits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "hostEmployeeId" TEXT NOT NULL,
    "locationId" TEXT,
    "purpose" "VisitPurpose" NOT NULL DEFAULT 'MEETING',
    "purposeNote" TEXT,
    "status" "VisitStatus" NOT NULL DEFAULT 'INVITED',
    "source" "VisitSource" NOT NULL DEFAULT 'INVITE',
    "expectedAt" TIMESTAMP(3) NOT NULL,
    "expectedUntil" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3),
    "checkedInBy" TEXT,
    "checkedOutBy" TEXT,
    "badgeNumber" TEXT,
    "passCode" TEXT NOT NULL,
    "passToken" TEXT NOT NULL,
    "ndaAcceptedAt" TIMESTAMP(3),
    "vehicleNumber" TEXT,
    "guests" INTEGER NOT NULL DEFAULT 0,
    "carrying" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedBy" TEXT,
    "denyReason" TEXT,
    "cancelReason" TEXT,
    "watchlistHit" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vms_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vms_watchlist" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "idLast4" TEXT,
    "company" TEXT,
    "reason" TEXT NOT NULL,
    "action" "WatchlistAction" NOT NULL DEFAULT 'BLOCK',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vms_watchlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vms_devices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "locationId" TEXT,
    "name" TEXT NOT NULL,
    "kind" "VmsDeviceKind" NOT NULL DEFAULT 'CAMERA',
    "serial" TEXT NOT NULL,
    "zone" TEXT,
    "punchesAttendance" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vms_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vms_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceId" TEXT,
    "locationId" TEXT,
    "kind" "VmsEventKind" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "visitId" TEXT,
    "employeeId" TEXT,
    "personName" TEXT,
    "plate" TEXT,
    "count" INTEGER,
    "confidence" DECIMAL(4,3),
    "snapshotUrl" TEXT,
    "outcome" TEXT,
    "externalId" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vms_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vms_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ndaText" TEXT,
    "requireNda" BOOLEAN NOT NULL DEFAULT false,
    "requireIdProof" BOOLEAN NOT NULL DEFAULT false,
    "walkInNeedsApproval" BOOLEAN NOT NULL DEFAULT true,
    "defaultVisitMinutes" INTEGER NOT NULL DEFAULT 120,
    "overstayGraceMinutes" INTEGER NOT NULL DEFAULT 30,
    "badgePrefix" TEXT NOT NULL DEFAULT 'V',
    "nextBadgeNumber" INTEGER NOT NULL DEFAULT 1001,
    "kioskToken" TEXT,
    "retentionDays" INTEGER NOT NULL DEFAULT 365,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vms_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vms_visitors_tenantId_phone_idx" ON "vms_visitors"("tenantId", "phone");

-- CreateIndex
CREATE INDEX "vms_visitors_tenantId_email_idx" ON "vms_visitors"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "vms_visits_passCode_key" ON "vms_visits"("passCode");

-- CreateIndex
CREATE UNIQUE INDEX "vms_visits_passToken_key" ON "vms_visits"("passToken");

-- CreateIndex
CREATE INDEX "vms_visits_tenantId_status_expectedAt_idx" ON "vms_visits"("tenantId", "status", "expectedAt");

-- CreateIndex
CREATE INDEX "vms_visits_tenantId_hostEmployeeId_expectedAt_idx" ON "vms_visits"("tenantId", "hostEmployeeId", "expectedAt");

-- CreateIndex
CREATE INDEX "vms_visits_tenantId_locationId_status_idx" ON "vms_visits"("tenantId", "locationId", "status");

-- CreateIndex
CREATE INDEX "vms_watchlist_tenantId_active_idx" ON "vms_watchlist"("tenantId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "vms_devices_tenantId_serial_key" ON "vms_devices"("tenantId", "serial");

-- CreateIndex
CREATE INDEX "vms_events_tenantId_occurredAt_idx" ON "vms_events"("tenantId", "occurredAt");

-- CreateIndex
CREATE INDEX "vms_events_tenantId_kind_acknowledgedAt_idx" ON "vms_events"("tenantId", "kind", "acknowledgedAt");

-- CreateIndex
CREATE UNIQUE INDEX "vms_events_tenantId_externalId_key" ON "vms_events"("tenantId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "vms_settings_tenantId_key" ON "vms_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "vms_settings_kioskToken_key" ON "vms_settings"("kioskToken");

-- AddForeignKey
ALTER TABLE "vms_visitors" ADD CONSTRAINT "vms_visitors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_visits" ADD CONSTRAINT "vms_visits_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_visits" ADD CONSTRAINT "vms_visits_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "vms_visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_visits" ADD CONSTRAINT "vms_visits_hostEmployeeId_fkey" FOREIGN KEY ("hostEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_visits" ADD CONSTRAINT "vms_visits_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_watchlist" ADD CONSTRAINT "vms_watchlist_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_devices" ADD CONSTRAINT "vms_devices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_devices" ADD CONSTRAINT "vms_devices_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_events" ADD CONSTRAINT "vms_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_events" ADD CONSTRAINT "vms_events_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "vms_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_events" ADD CONSTRAINT "vms_events_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "vms_visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vms_settings" ADD CONSTRAINT "vms_settings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

