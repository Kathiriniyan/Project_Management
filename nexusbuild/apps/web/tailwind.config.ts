import type { Config } from "tailwindcss";

/** Wraps a "R G B" CSS variable so Tailwind opacity modifiers (bg-x/15) work. */
function rgbVar(name: string) {
  return `rgb(var(${name}) / <alpha-value>)`;
}

export default {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          50: rgbVar("--brand-50"),
          100: rgbVar("--brand-100"),
          200: rgbVar("--brand-200"),
          300: rgbVar("--brand-300"),
          400: rgbVar("--brand-400"),
          500: rgbVar("--brand-500"),
          600: rgbVar("--brand-600"),
          700: rgbVar("--brand-700"),
          DEFAULT: rgbVar("--brand-500"),
        },
        sidebar: {
          DEFAULT: rgbVar("--sidebar"),
          hover: rgbVar("--sidebar-hover"),
          border: rgbVar("--sidebar-border"),
          fg: rgbVar("--sidebar-fg"),
          dim: rgbVar("--sidebar-fg-dim"),
        },
        surface: rgbVar("--surface"),
        border: rgbVar("--border"),
        bg: rgbVar("--bg"),
        fg: {
          DEFAULT: rgbVar("--fg"),
          muted: rgbVar("--fg-muted"),
          subtle: rgbVar("--fg-subtle"),
        },
        status: {
          planning: rgbVar("--status-planning"),
          progress: rgbVar("--status-progress"),
          hold: rgbVar("--status-hold"),
          completed: rgbVar("--status-completed"),
          cancelled: rgbVar("--status-cancelled"),
          pending: rgbVar("--status-pending"),
          approved: rgbVar("--status-approved"),
          ordered: rgbVar("--status-ordered"),
          delivered: rgbVar("--status-delivered"),
          rejected: rgbVar("--status-rejected"),
          blocked: rgbVar("--status-blocked"),
        },
        priority: {
          low: rgbVar("--priority-low"),
          medium: rgbVar("--priority-medium"),
          high: rgbVar("--priority-high"),
          urgent: rgbVar("--priority-urgent"),
        },
      },
      fontFamily: {
        mono: ["var(--font-mono)", "monospace"],
        sans: ["var(--font-sans)", "system-ui"],
      },
      borderRadius: { lg: "var(--radius)" },
    },
  },
  plugins: [],
} satisfies Config;
