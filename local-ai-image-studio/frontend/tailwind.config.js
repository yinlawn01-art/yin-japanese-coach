/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#12110f",
        panel: "#1c1a17",
        panel2: "#26231e",
        line: "#3d362e",
        cream: "#f4efe6",
        mute: "#a89b8c",
        amber: "#e4a04a",
        clay: "#d16a45",
      },
      fontFamily: {
        sans: ['"Segoe UI Variable"', "Segoe UI", "Avenir Next", "system-ui", "sans-serif"],
        mono: ['"Cascadia Code"', "Consolas", "ui-monospace", "monospace"],
      },
      boxShadow: {
        inset: "inset 0 0 0 1px rgba(244, 239, 230, 0.06)",
      },
    },
  },
  plugins: [],
};
