import theme from './theme.cjs';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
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
        slate: theme.slate,
        // The values are in index.css; an operator with an own colour changes them while the page runs
        brand: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, `rgb(var(--brand-${n}) / <alpha-value>)`])),
        ink: { 700: '#24365a', 800: '#182644', 900: '#0b1733', 950: '#071026' },
      },
      // Surfaces, letters and lines each have their own dark look: see theme.cjs
      backgroundColor: theme.scale.bg,
      gradientColorStops: theme.scale.bg,
      textColor: theme.scale.tx,
      placeholderColor: theme.scale.tx,
      fill: theme.scale.tx,
      stroke: theme.scale.tx,
      borderColor: theme.scale.bd,
      divideColor: theme.scale.bd,
      ringColor: theme.scale.bd,
      boxShadow: {
        '2xs': 'none', xs: 'none', sm: 'none', subtle: 'none',
        card: 'var(--shadow-card)',
        elevated: 'var(--shadow-elevated)',
      },
      borderRadius: { xs: '2px', md: '6px', lg: '9px', xl: '12px', '2xl': '14px', '3xl': '18px' },
      backdropBlur: { xs: '2px' },
      keyframes: { fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } } },
      animation: { fadeIn: 'fadeIn 150ms ease-out' },
    },
  },
  plugins: [({ addBase }) => addBase({ ':root': theme.light, '.dark': theme.dark })],
};
