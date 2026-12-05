// Desktop data layer:  The repo's vitest config with mongoose / @prisma/client / @prisma/adapter-pg aliased to the SQLite shims.
import { defineConfig, mergeConfig } from "vitest/config";
import path from "node:path";
import base from "../../posibli-integration/vitest.config";
const here = import.meta.dirname;
const files = (process.env.SLICE_FILES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const merged: any = mergeConfig(base, defineConfig({
  resolve: { alias: {
    mongoose: path.join(here, "shim/mongoose.ts"),
    "@prisma/client": path.join(here, "shim/prisma-client.ts"),
    "@prisma/adapter-pg": path.join(here, "shim/adapter-pg.ts"),
  } },
  test: {
    root: path.resolve(here, "../../posibli-integration"),
    globalSetup: [path.join(here, "global-setup.mjs")],
    env: { SHIM_SYNCHRONOUS: "NORMAL", SHIM_TRACE: process.env.SHIM_TRACE ?? "", SHIM_SQL_DB: path.join(here, "generated/slice-sql.db"), SHIM_DOC_DB: path.join(here, "generated/slice-doc.db") },
    server: { deps: { inline: [/builder\/data/] } },
  },
}));
// mergeConfig concatenates arrays: replace, don't append, the repo's include list
merged.test.include = files.length ? files : ["server/__tests__/auth-acl.api.test.ts"];
merged.test.exclude = ["**/node_modules/**"];
export default merged;
