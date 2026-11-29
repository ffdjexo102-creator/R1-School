/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/remotion/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        slate: {
          50: "#FAFAFA",
          100: "#F5F5F5",
          200: "#E5E5E5",
          300: "#D4D4D4",
          400: "#A3A3A3",
          500: "#737373",
          600: "#525252",
          700: "#404040",
          800: "#262626",
          900: "#171717",
          950: "#0A0A0A",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        surface: "hsl(var(--surface))",
        "surface-secondary": "hsl(var(--surface-secondary))",
        sidebar: {
          DEFAULT: "hsl(var(--sidebar))",
          foreground: "hsl(var(--sidebar-foreground))",
          border: "hsl(var(--sidebar-border))",
        },
        navigation: "hsl(var(--navigation))",
        overlay: "hsl(var(--overlay))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          dark: "#000000",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        ai: {
          DEFAULT: "#1D4ED8",
          dark: "#1E40AF",
          light: "#EEF2FF",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        success: "#22C55E",
        warning: "#F59E0B",
        danger: "#EF4444",
        // R1 Ink — landing + authentication design system (see globals.css).
        ink: {
          DEFAULT: "#08090A",
          0: "#08090A",
          50: "#0B0C0E",
          100: "#111214",
          200: "#17181B",
          300: "#1E1F23",
        },
        bone: {
          DEFAULT: "#EDE9E1",
          2: "rgba(237,233,225,0.64)",
          3: "rgba(237,233,225,0.42)",
          4: "rgba(237,233,225,0.24)",
        },
        ember: {
          DEFAULT: "#F26430",
          2: "#FF8A5B",
          soft: "rgba(242,100,48,0.14)",
        },
        paper: {
          DEFAULT: "#FAF7F1",
          card: "#FFFFFF",
          ink: "#1C1917",
          dim: "#78716C",
          line: "#E7E1D6",
          line2: "#D8D1C4",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        subtle: "0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.03)",
        card: "0 1px 2px 0 rgba(15, 23, 42, 0.04)",
        elevated: "0 4px 12px -4px rgba(15, 23, 42, 0.08)",
      },
      fontFamily: {
        // `var(--font-inter)` is set by next/font on <html>; the Arabic face is
        // first so Arabic glyphs resolve to it, with Latin as the fallback for
        // any embedded Latin inside an Arabic string. Under dir="ltr" the Arabic
        // face is never reached.
        sans: [
          'var(--font-inter, Inter)',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'sans-serif',
        ],
        arabic: [
          'var(--font-arabic, "Noto Kufi Arabic")',
          '"Inter"',
          'system-ui',
          'sans-serif',
        ],
        display: ["Charter", "Bitstream Charter", "Sitka Text", "Cambria", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};