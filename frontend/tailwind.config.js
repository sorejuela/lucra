/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        sidebar: "rgba(255, 255, 255, 0.54)",
        canvas: "rgba(241, 246, 252, 0.68)",
        surface: "rgba(255, 255, 255, 0.64)",
        raised: "rgba(255, 255, 255, 0.88)",
        ink: "#0F172A",
        secondary: "#334155",
        muted: "#5B6B82",
        line: "rgba(15, 23, 42, 0.09)",
        gain: "#0D9464",
        leak: "#DC263E",
        warn: "#C27803",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 8px 30px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
        raised: "0 4px 16px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.98)",
        float: "0 24px 60px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.96)",
      },
    },
  },
  plugins: [],
};
