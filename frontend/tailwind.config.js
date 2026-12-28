/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Noto Sans Telugu', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // Serial numbers, addresses and readings: the same letters as the rest, with figures that line up
        mono: [['Inter', 'Noto Sans Telugu', 'ui-sans-serif', 'system-ui', 'sans-serif'], { fontFeatureSettings: '"tnum", "zero"' }],
        // Logs and raw router messages
        code: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.75rem', '1.1rem'],
        xs: ['0.8125rem', '1.2rem'],
        sm: ['0.875rem', '1.35rem'],
        base: ['0.9375rem', '1.45rem'],
        lg: ['1.0625rem', '1.5rem'],
        xl: ['1.25rem', '1.65rem'],
        '2xl': ['1.5rem', '1.9rem'],
      },
      colors: {
        // Cool greys that all lean the same way
        slate: {
          50: '#f5f7fa', 100: '#ecf0f5', 200: '#dde3ec', 300: '#c3cddb', 400: '#8d9bb0', 500: '#5b6b82',
          600: '#43526a', 700: '#2f3c52', 800: '#1d293d', 900: '#111b2e', 950: '#0a1220',
        },
        // The values are in index.css; an operator with an own colour changes them while the page runs
        brand: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, `rgb(var(--brand-${n}) / <alpha-value>)`])),
        ink: { 700: '#24365a', 800: '#182644', 900: '#101b34', 950: '#0b1428' },
      },
      boxShadow: {
        '2xs': 'none', xs: 'none', sm: 'none', subtle: 'none', card: 'none',
        elevated: '0 12px 32px -8px rgba(11, 20, 40, 0.22), 0 2px 6px rgba(11, 20, 40, 0.06)',
      },
      borderRadius: { xs: '2px', md: '5px', lg: '7px', xl: '9px', '2xl': '12px', '3xl': '14px' },
      backdropBlur: { xs: '2px' },
      keyframes: { fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } } },
      animation: { fadeIn: 'fadeIn 150ms ease-out' },
    },
  },
  plugins: [],
};
