import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        safe: { DEFAULT: "#16a34a", bg: "#dcfce7" },
        warn: { DEFAULT: "#ca8a04", bg: "#fef9c3" },
        danger: { DEFAULT: "#dc2626", bg: "#fee2e2" },
      },
    },
  },
  plugins: [],
};
export default config;
