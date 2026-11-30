import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "dist-tsc/**", "node_modules/**", "coverage/**", "infra/**"] },
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
);
