// Ordered, append-only SQL applied after the frozen baseline (shipped/000-baseline.sql, see open-database.ts).
// When prisma/schema.prisma changes, `npm run desktop:check:migrations` fails the build and prints the SQL
// an existing install needs; `npm run desktop:migration:new -- <name>` writes it to schema-migrations/ and
// registers it below. Never edit, rename or reorder an entry that has shipped.
import type { DesktopMigration } from "./open-database";
import { LICENSE_MIGRATION } from "./license-store";
// schema-migrations imports (added by desktop:migration:new)

export const DESKTOP_MIGRATIONS: DesktopMigration[] = [
  LICENSE_MIGRATION,
];
