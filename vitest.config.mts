import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";

// "npm test" never calls a paid API. "npm run test:live" runs only *.live.test.ts.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    ...(mode === "live"
      ? { include: ["**/*.live.test.ts"], testTimeout: 120_000 }
      : { exclude: [...configDefaults.exclude, "**/*.live.test.ts"] }),
  },
}));
