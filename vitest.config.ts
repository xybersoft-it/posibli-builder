// The desktop tests run with posibli-integration's vitest config (aliases, env pins, setup), rooted here.
import { defineConfig, mergeConfig } from "vitest/config";
import path from "node:path";
import base from "../posibli-integration/vitest.config";

const app = path.resolve(import.meta.dirname, "..", "posibli-integration");
const merged: any = mergeConfig(base, defineConfig({ test: { root: import.meta.dirname } }));
// mergeConfig concatenates arrays: replace the repo's lists instead of appending to them.
merged.test.include = ["license/**/*.test.ts", "data/**/*.test.ts", "electron/**/*.test.ts", "cashier/**/*.test.ts"];
merged.test.exclude = ["**/node_modules/**", "electron/release/**", "dist-desktop/**", "dist-cashier/**"];
merged.test.setupFiles = [path.join(app, "client/src/test/setup.ts")];
export default merged;
