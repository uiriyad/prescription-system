import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({ base: process.env.APP_BASE ?? "/", plugins: [react()], clearScreen: false, server: { port: 1420, strictPort: true } });
