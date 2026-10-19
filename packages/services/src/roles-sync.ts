import { prisma } from "@keka/db";
import { SYSTEM_ROLES } from "@keka/rbac";

/**
 * Built-in roles are copied into each company's database when the company is
 * created, so a permission or built-in role added to the code later never
 * reaches existing companies on its own — and an administrator sees a 403
 * for something their role plainly includes. This brings every company's
 * built-in roles up to the code: missing roles are created and missing
 * permissions granted. Nothing is removed, and built-in roles cannot be
 * edited by hand, so there is no customisation to overwrite.
 */
export async function syncSystemRoles(tenantId?: string): Promise<{ tenants: number; rolesCreated: number; permissionsGranted: number }> {
  const tenants = await prisma.tenant.findMany({ where: tenantId ? { id: tenantId } : {}, select: { id: true } });
  let rolesCreated = 0;
  let permissionsGranted = 0;
  for (const t of tenants) {
    const roles = await prisma.role.findMany({
      where: { tenantId: t.id, isSystem: true },
      select: { id: true, key: true, permissions: { select: { permission: true } } },
    });
    for (const def of SYSTEM_ROLES) {
      const role = roles.find((r) => r.key === def.key);
      if (!role) {
        await prisma.role.create({
          data: {
            tenantId: t.id, key: def.key, name: def.name, description: def.description, isSystem: true,
            permissions: { create: def.permissions.map((permission) => ({ permission })) },
          },
        });
        rolesCreated++;
        permissionsGranted += def.permissions.length;
        continue;
      }
      const have = new Set(role.permissions.map((p) => p.permission));
      const missing = def.permissions.filter((p) => !have.has(p));
      if (missing.length) {
        await prisma.rolePermission.createMany({ data: missing.map((permission) => ({ roleId: role.id, permission })), skipDuplicates: true });
        permissionsGranted += missing.length;
      }
    }
  }
  return { tenants: tenants.length, rolesCreated, permissionsGranted };
}
