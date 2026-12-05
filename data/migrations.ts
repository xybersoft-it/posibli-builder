// Ordered, append-only SQL applied after the generated baseline (see open-database.ts).
// Add an entry whenever prisma/schema.prisma changes in a way the desktop must follow; never edit or
// reorder an entry that has shipped.
import type { DesktopMigration } from "./open-database";
import { LICENSE_MIGRATION } from "./license-store";
export const DESKTOP_MIGRATIONS: DesktopMigration[] = [LICENSE_MIGRATION];
