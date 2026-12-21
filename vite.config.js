import { demoPlugin } from "./demo.mjs";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [demoPlugin()],
  server: {
    fs: {
      deny: ["**/.admin-code", "**/.env*", "**/*.{crt,pem}", "**/.git/**"],
    },
  },
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
});
