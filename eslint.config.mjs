import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Fetch-on-mount and reset-on-change effects are this app's data loading; it has no data layer
    rules: {
      "react-hooks/set-state-in-effect": "off",
      // next.config turns image optimisation off, so <Image> would add nothing
      "@next/next/no-img-element": "off",
    },
  },
  {
    // Test harnesses hand the hook under test out of the render
    files: ["**/*.test.{ts,tsx}"],
    rules: { "react-hooks/globals": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
