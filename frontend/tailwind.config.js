/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F7F4EE",
        surface: "#FFFFFF",
        raised: "#EFE9DF",
        ink: "#1F1B16",
        secondary: "#5E554A",
        muted: "#756B5F",
        line: "rgba(31, 27, 22, 0.09)",
        leak: "#C2352B",
        gain: "#0E7459",
        warn: "#9A5B00",
      },
      fontFamily: {
        serif: ['"Instrument Serif"', "Georgia", "serif"],
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(31, 27, 22, 0.05)",
        float: "0 8px 24px rgba(31, 27, 22, 0.08)",
      },
    },
  },
  plugins: [],
};
