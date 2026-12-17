import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";

export default [
  { ignores: [".next/**", "out/**", "build/**"] },
  { languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
  next.configs["core-web-vitals"],
  hooks.configs.flat.recommended,
];
