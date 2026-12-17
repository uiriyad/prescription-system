import { defineConfig } from "vitest/config";
export default defineConfig({ test: { fileParallelism: false, env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://rx:rx@localhost:5432/rx_test", OTP_ECHO: "true" } } });
