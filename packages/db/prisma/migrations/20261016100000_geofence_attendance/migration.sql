-- CreateEnum
CREATE TYPE "GeofenceKind" AS ENUM ('OFFICE', 'BRANCH', 'WAREHOUSE', 'PROJECT_SITE', 'CLIENT_SITE', 'OTHER');

-- CreateEnum
CREATE TYPE "GeofenceScope" AS ENUM ('EVERYONE', 'EMPLOYEE', 'DEPARTMENT', 'BUSINESS_UNIT', 'LOCATION', 'SHIFT', 'TEAM');

-- CreateEnum
CREATE TYPE "GeoPunchOutcome" AS ENUM ('ACCEPTED', 'EXCEPTION_REQUESTED', 'REJECTED_OUTSIDE', 'REJECTED_NO_LOCATION', 'REJECTED_INACCURATE', 'REJECTED_NO_GEOFENCE', 'REJECTED_MOCK_LOCATION', 'REJECTED_DUPLICATE');

-- AlterEnum
ALTER TYPE "AttendanceRequestType" ADD VALUE 'GEOFENCE_EXCEPTION';

-- AlterTable
ALTER TABLE "attendance_policies" ADD COLUMN     "geoAuditRetentionDays" INTEGER NOT NULL DEFAULT 180,
ADD COLUMN     "geofenceExceptionAllowed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "geofenceMaxAccuracyM" INTEGER NOT NULL DEFAULT 100;

-- CreateTable
CREATE TABLE "geofences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "GeofenceKind" NOT NULL DEFAULT 'OFFICE',
    "address" TEXT,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "radiusM" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "geofences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geofence_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "geofenceId" TEXT NOT NULL,
    "scope" "GeofenceScope" NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "geofence_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geo_punch_attempts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "direction" INTEGER NOT NULL,
    "source" "CaptureSource" NOT NULL,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "accuracyM" INTEGER,
    "outcome" "GeoPunchOutcome" NOT NULL,
    "reason" TEXT NOT NULL,
    "geofenceId" TEXT,
    "geofenceName" TEXT,
    "distanceM" INTEGER,
    "mockSuspected" BOOLEAN NOT NULL DEFAULT false,
    "attendanceLogId" TEXT,
    "attendanceRequestId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "geo_punch_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "geofences_tenantId_isActive_idx" ON "geofences"("tenantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "geofences_tenantId_name_key" ON "geofences"("tenantId", "name");

-- CreateIndex
CREATE INDEX "geofence_assignments_tenantId_scope_targetId_idx" ON "geofence_assignments"("tenantId", "scope", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "geofence_assignments_geofenceId_scope_targetId_key" ON "geofence_assignments"("geofenceId", "scope", "targetId");

-- CreateIndex
CREATE INDEX "geo_punch_attempts_tenantId_at_idx" ON "geo_punch_attempts"("tenantId", "at");

-- CreateIndex
CREATE INDEX "geo_punch_attempts_tenantId_outcome_at_idx" ON "geo_punch_attempts"("tenantId", "outcome", "at");

-- CreateIndex
CREATE INDEX "geo_punch_attempts_employeeId_at_idx" ON "geo_punch_attempts"("employeeId", "at");

-- AddForeignKey
ALTER TABLE "geofences" ADD CONSTRAINT "geofences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_assignments" ADD CONSTRAINT "geofence_assignments_geofenceId_fkey" FOREIGN KEY ("geofenceId") REFERENCES "geofences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geo_punch_attempts" ADD CONSTRAINT "geo_punch_attempts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geo_punch_attempts" ADD CONSTRAINT "geo_punch_attempts_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

