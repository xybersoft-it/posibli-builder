import { defineConfig } from "prisma/config";
export default defineConfig({
  schema: process.env.SPIKE_SCHEMA ?? "generated/schema.prisma",
  datasource: { url: "file:./generated/spike.db" },
});
