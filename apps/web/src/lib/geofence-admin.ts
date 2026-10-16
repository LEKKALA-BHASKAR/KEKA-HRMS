import { prisma } from "@keka/db";

/**
 * What a geo-fence assignment can point at, named, and always within one
 * tenant: an id from another tenant resolves to nothing, so it can be
 * neither assigned nor shown.
 */

export type AssignableScope = "EVERYONE" | "EMPLOYEE" | "DEPARTMENT" | "BUSINESS_UNIT" | "LOCATION" | "SHIFT" | "TEAM";
export const ASSIGNABLE_SCOPES: AssignableScope[] = ["EVERYONE", "DEPARTMENT", "LOCATION", "BUSINESS_UNIT", "SHIFT", "TEAM", "EMPLOYEE"];

export interface TargetOption { value: string; label: string }

const personName = (e: { displayName: string | null; firstName: string; lastName: string; employeeNumber?: string }) =>
  `${e.displayName ?? `${e.firstName} ${e.lastName}`}${e.employeeNumber ? ` · ${e.employeeNumber}` : ""}`;

/** Everything a fence can be assigned to, per scope, for the assignment picker. */
export async function assignmentTargets(tenantId: string): Promise<Record<AssignableScope, TargetOption[]>> {
  const [employees, departments, units, locations, shifts, managers] = await Promise.all([
    prisma.employee.findMany({ where: { tenantId, status: { not: "EXITED" } }, select: { id: true, displayName: true, firstName: true, lastName: true, employeeNumber: true }, orderBy: { firstName: "asc" } }),
    prisma.department.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.businessUnit.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.shift.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // Anyone with direct reports leads a team.
    prisma.employee.findMany({
      where: { tenantId, status: { not: "EXITED" }, directReports: { some: { status: { not: "EXITED" } } } },
      select: { id: true, displayName: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" },
    }),
  ]);
  const named = (rows: Array<{ id: string; name: string }>) => rows.map((r) => ({ value: r.id, label: r.name }));
  return {
    EVERYONE: [{ value: "*", label: "Everyone in the organisation" }],
    EMPLOYEE: employees.map((e) => ({ value: e.id, label: personName(e) })),
    DEPARTMENT: named(departments),
    BUSINESS_UNIT: named(units),
    LOCATION: named(locations),
    SHIFT: named(shifts),
    TEAM: managers.map((m) => ({ value: m.id, label: `${personName(m)}'s direct reports` })),
  };
}

/** The name of one assignment target in this tenant, or null when it is not one of the tenant's. */
export async function assignmentTargetName(tenantId: string, scope: AssignableScope, targetId: string): Promise<string | null> {
  return (await assignmentTargetNames(tenantId, [{ scope, targetId }])).get(`${scope}:${targetId}`) ?? null;
}

/** Names for a batch of assignments, keyed "SCOPE:targetId". Targets outside the tenant are left out. */
export async function assignmentTargetNames(tenantId: string, rows: Array<{ scope: string; targetId: string }>): Promise<Map<string, string>> {
  const ids = (scope: string) => rows.filter((r) => r.scope === scope).map((r) => r.targetId);
  const people = [...ids("EMPLOYEE"), ...ids("TEAM")];
  const [employees, departments, units, locations, shifts] = await Promise.all([
    people.length ? prisma.employee.findMany({ where: { tenantId, id: { in: people } }, select: { id: true, displayName: true, firstName: true, lastName: true, employeeNumber: true } }) : [],
    ids("DEPARTMENT").length ? prisma.department.findMany({ where: { tenantId, id: { in: ids("DEPARTMENT") } }, select: { id: true, name: true } }) : [],
    ids("BUSINESS_UNIT").length ? prisma.businessUnit.findMany({ where: { tenantId, id: { in: ids("BUSINESS_UNIT") } }, select: { id: true, name: true } }) : [],
    ids("LOCATION").length ? prisma.location.findMany({ where: { tenantId, id: { in: ids("LOCATION") } }, select: { id: true, name: true } }) : [],
    ids("SHIFT").length ? prisma.shift.findMany({ where: { tenantId, id: { in: ids("SHIFT") } }, select: { id: true, name: true } }) : [],
  ]);
  const out = new Map<string, string>();
  if (rows.some((r) => r.scope === "EVERYONE" && r.targetId === "*")) out.set("EVERYONE:*", "Everyone in the organisation");
  for (const e of employees) {
    out.set(`EMPLOYEE:${e.id}`, personName(e));
    out.set(`TEAM:${e.id}`, `${personName({ ...e, employeeNumber: undefined })}'s direct reports`);
  }
  for (const [scope, list] of [["DEPARTMENT", departments], ["BUSINESS_UNIT", units], ["LOCATION", locations], ["SHIFT", shifts]] as const) {
    for (const r of list) out.set(`${scope}:${r.id}`, r.name);
  }
  return out;
}
