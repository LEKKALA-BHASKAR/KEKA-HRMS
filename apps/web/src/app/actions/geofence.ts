"use server";

import { redirect } from "next/navigation";
import { prisma } from "@keka/db";
import { PERMISSIONS } from "@keka/rbac";
import { RADIUS_RANGE, GEOFENCE_SCOPE_LABEL, isValidCoordinate } from "@keka/services";
import { requireAuth } from "@/lib/context";
import { z, parseForm, writeAudit, actionDone as done, zName, zOptional, zBool, zRequiredNumber, zId, zOptionalId, type ActionState } from "@/lib/forms";
import { assignmentTargetName, type AssignableScope } from "@/lib/geofence-admin";

/**
 * Geo-fence configuration: workplaces drawn as a circle, and who each one
 * covers. Only attendance managers may change them, and every lookup is
 * pinned to the viewer's tenant, so an id from another tenant is simply
 * "not found".
 */

const P = PERMISSIONS;
const ROOT = "/time/geofences";
const KINDS = ["OFFICE", "BRANCH", "WAREHOUSE", "PROJECT_SITE", "CLIENT_SITE", "OTHER"] as const;
const SCOPES = ["EVERYONE", "EMPLOYEE", "DEPARTMENT", "BUSINESS_UNIT", "LOCATION", "SHIFT", "TEAM"] as const;

const fenceSchema = z.object({
  id: zOptionalId(),
  name: zName(80),
  kind: z.enum(KINDS),
  address: zOptional(300),
  latitude: zRequiredNumber({ min: -90, max: 90 }),
  longitude: zRequiredNumber({ min: -180, max: 180 }),
  radiusM: zRequiredNumber({ min: RADIUS_RANGE.min, max: RADIUS_RANGE.max }),
  isActive: zBool(),
}).refine((v) => isValidCoordinate(v.latitude, v.longitude), {
  message: "Pick the workplace on the map or enter its coordinates", path: ["latitude"],
});

export async function saveGeofenceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAuth(P.ATTENDANCE_MANAGE);
  const parsed = parseForm(fenceSchema, formData);
  if (parsed.state) return parsed.state;
  const { id, ...d } = parsed.data;
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));
  const clash = await prisma.geofence.findFirst({
    where: { tenantId: viewer.tenantId, name: d.name, ...(id ? { id: { not: id } } : {}) }, select: { id: true },
  });
  if (clash) return { ok: false, message: "Another workplace already has that name.", errors: { name: "Already used" }, values };

  if (id) {
    const before = await prisma.geofence.findFirst({ where: { id, tenantId: viewer.tenantId } });
    if (!before) return { ok: false, message: "Workplace not found." };
    await prisma.geofence.update({ where: { id }, data: d });
    await writeAudit(viewer, {
      module: "ATTENDANCE", action: "UPDATE", entityType: "Geofence", entityId: id,
      summary: `Updated geo-fence ${d.name}: ${d.radiusM} m${d.isActive ? "" : ", inactive"}`,
      oldValue: { latitude: Number(before.latitude), longitude: Number(before.longitude), radiusM: before.radiusM, isActive: before.isActive },
      newValue: { latitude: d.latitude, longitude: d.longitude, radiusM: d.radiusM, isActive: d.isActive },
    });
    return done([ROOT, `${ROOT}/${id}`], `Saved ${d.name}.`);
  }

  const row = await prisma.geofence.create({ data: { ...d, tenantId: viewer.tenantId, createdBy: viewer.user.id }, select: { id: true } });
  await writeAudit(viewer, {
    module: "ATTENDANCE", action: "CREATE", entityType: "Geofence", entityId: row.id,
    summary: `Created geo-fence ${d.name} (${d.radiusM} m)`,
    newValue: { latitude: d.latitude, longitude: d.longitude, radiusM: d.radiusM },
  });
  redirect(`${ROOT}/${row.id}?created=1`);
}

export async function deleteGeofenceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAuth(P.ATTENDANCE_MANAGE);
  const id = String(formData.get("id") ?? "");
  const fence = await prisma.geofence.findFirst({ where: { id, tenantId: viewer.tenantId }, select: { id: true, name: true } });
  if (!fence) return { ok: false, message: "Workplace not found." };
  // Assignments go with it; past punch attempts keep the fence's name.
  await prisma.geofence.delete({ where: { id: fence.id } });
  await writeAudit(viewer, { module: "ATTENDANCE", action: "DELETE", entityType: "Geofence", entityId: fence.id, summary: `Deleted geo-fence ${fence.name}` });
  redirect(`${ROOT}?deleted=${encodeURIComponent(fence.name)}`);
}

const assignSchema = z.object({ geofenceId: zId(), scope: z.enum(SCOPES), targetId: z.string().optional() });

export async function addGeofenceAssignmentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAuth(P.ATTENDANCE_MANAGE);
  const parsed = parseForm(assignSchema, formData);
  if (parsed.state) return parsed.state;
  const d = parsed.data;
  const fence = await prisma.geofence.findFirst({ where: { id: d.geofenceId, tenantId: viewer.tenantId }, select: { id: true, name: true } });
  if (!fence) return { ok: false, message: "Workplace not found." };
  const scopeLabel = GEOFENCE_SCOPE_LABEL[d.scope].toLowerCase();
  const targetId = d.scope === "EVERYONE" ? "*" : (d.targetId ?? "").trim();
  if (!targetId) return { ok: false, message: `Choose the ${scopeLabel}.`, errors: { targetId: "Required" } };
  const name = await assignmentTargetName(viewer.tenantId, d.scope as AssignableScope, targetId);
  if (!name) return { ok: false, message: `That ${scopeLabel} is not in your organisation.`, errors: { targetId: "Not found" } };

  const exists = await prisma.geofenceAssignment.findFirst({ where: { geofenceId: fence.id, scope: d.scope, targetId }, select: { id: true } });
  if (exists) return { ok: false, message: `${name} is already assigned to ${fence.name}.` };
  const row = await prisma.geofenceAssignment.create({
    data: { tenantId: viewer.tenantId, geofenceId: fence.id, scope: d.scope, targetId, createdBy: viewer.user.id }, select: { id: true },
  });
  await writeAudit(viewer, {
    module: "ATTENDANCE", action: "CREATE", entityType: "GeofenceAssignment", entityId: row.id,
    summary: `Assigned ${fence.name} to ${d.scope === "EVERYONE" ? "everyone" : `${scopeLabel} ${name}`}`,
  });
  return done([ROOT, `${ROOT}/${fence.id}`], `${fence.name} now covers ${d.scope === "EVERYONE" ? "everyone" : name}.`);
}

export async function removeGeofenceAssignmentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireAuth(P.ATTENDANCE_MANAGE);
  const id = String(formData.get("id") ?? "");
  const row = await prisma.geofenceAssignment.findFirst({
    where: { id, tenantId: viewer.tenantId }, select: { id: true, scope: true, targetId: true, geofence: { select: { id: true, name: true } } },
  });
  if (!row) return { ok: false, message: "Assignment not found." };
  await prisma.geofenceAssignment.delete({ where: { id: row.id } });
  await writeAudit(viewer, {
    module: "ATTENDANCE", action: "DELETE", entityType: "GeofenceAssignment", entityId: row.id,
    summary: `Removed ${GEOFENCE_SCOPE_LABEL[row.scope].toLowerCase()} assignment from ${row.geofence.name}`,
  });
  return done([ROOT, `${ROOT}/${row.geofence.id}`], "Assignment removed.");
}
