/** @type {import('tailwindcss').Config} */
const colors = require("tailwindcss/colors");

module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  // Force light mode — disable Tailwind dark class generation interference
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        // Map brand → indigo so existing brand-* classes remain valid
        brand: colors.indigo,
      },
      boxShadow: {
        card: "0 1px 3px rgba(15,23,42,0.06)",
        "card-md": "0 4px 12px rgba(15,23,42,0.08)",
      },
    },
  },
  plugins: [],
};
