import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "Noto Sans Tamil", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "Noto Sans Tamil", "ui-monospace", "monospace"],
      },
      colors: {
        // Industrial palette: steel neutrals + molten amber accent + glass teal
        steel: {
          50: "#f6f7f9", 100: "#eceef2", 200: "#d5d9e2", 300: "#b0b8c9", 400: "#8591aa",
          500: "#66728f", 600: "#515b76", 700: "#424a60", 800: "#2b3040", 900: "#1b1f2a", 950: "#11141b",
        },
        molten: { 400: "#ffb347", 500: "#f59e0b", 600: "#d97706" },
        glass: { 300: "#67e8f9", 400: "#22d3ee", 500: "#06b6d4", 600: "#0891b2" },
      },
      boxShadow: {
        card: "0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px -4px rgb(0 0 0 / 0.08)",
      },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
        pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".35" } },
      },
      animation: {
        shimmer: "shimmer 1.4s infinite",
        "pulse-dot": "pulseDot 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
