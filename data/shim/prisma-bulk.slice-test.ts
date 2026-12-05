// Bulk createMany through the SQLite Prisma client: row counts the app really produces (role seeding).
// Run with the slice config: (from builder/; the slice config runs from posibli-integration, so paths are relative to it)
//   SLICE_FILES=../builder/data/shim/prisma-bulk.slice-test.ts npx vitest run -c data/vitest.slice.config.ts
import { describe, it, expect, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "./prisma-client";

describe("prisma shim: bulk createMany", () => {
  let prisma: any; let roleId: string; let permIds: string[] = [];
  beforeAll(async () => {
    prisma = new PrismaClient();
    roleId = randomUUID();
    await prisma.role.create({ data: { id: roleId, code: "bulk-" + roleId.slice(0, 6), name: "bulk", roleType: "custom" } });
    for (let i = 0; i < 600; i++) permIds.push(randomUUID());
    await prisma.permission.createMany({ data: permIds.map((id, i) => ({ id, permissionKey: `bulk:${i}:${id.slice(0, 6)}`, module: "bulk", action: `a${i}`, name: `p${i}` })) });
  }, 60_000);

  for (const n of [10, 60, 150, 300, 600]) {
    it(`createMany of ${n} role permissions completes quickly`, async () => {
      await prisma.rolePermission.deleteMany({ where: { roleId } });
      const t = Date.now();
      const r = await prisma.rolePermission.createMany({ data: permIds.slice(0, n).map((permissionId) => ({ roleId, permissionId, dataScope: "all" })) });
      console.log(`createMany ${n} rows: ${Date.now() - t}ms`);
      expect(r.count).toBe(n);
    }, 30_000);
  }

  it("createMany with skipDuplicates ignores rows that already exist", async () => {
    await prisma.rolePermission.deleteMany({ where: { roleId } });
    await prisma.rolePermission.createMany({ data: permIds.slice(0, 3).map((permissionId) => ({ roleId, permissionId })) });
    const r = await prisma.rolePermission.createMany({ data: permIds.slice(0, 5).map((permissionId) => ({ roleId, permissionId })), skipDuplicates: true });
    expect(r.count).toBe(2);
  });

  it("skipDuplicates over 300 rows that all exist returns count 0 in reasonable time", async () => {
    await prisma.rolePermission.deleteMany({ where: { roleId } });
    const rows = permIds.slice(0, 300).map((permissionId) => ({ roleId, permissionId, dataScope: "all" }));
    await prisma.rolePermission.createMany({ data: rows });
    const t = Date.now();
    const r = await prisma.rolePermission.createMany({ data: rows, skipDuplicates: true });
    console.log(`skipDuplicates 300 dup rows: ${Date.now() - t}ms`);
    expect(r.count).toBe(0);
  }, 60_000);
});
