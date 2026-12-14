/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        sidebar: "#0F0F10",
        canvas: "#141415",
        surface: "#19191B",
        raised: "#232325",
        ink: "#EDEDED",
        secondary: "#A1A1A6",
        muted: "#85858B",
        line: "rgba(237, 237, 237, 0.08)",
        gain: "#4CC38A",
        leak: "#E5484D",
        warn: "#E5A037",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "inset 0 1px 0 rgba(255, 255, 255, 0.05)",
        raised: "inset 0 1px 0 rgba(255, 255, 255, 0.09)",
        float: "0 16px 40px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
      },
    },
  },
  plugins: [],
};
