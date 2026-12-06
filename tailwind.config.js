/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        amoled: '#000000',
        canvas: 'rgb(var(--bg) / <alpha-value>)',
        scrim: 'rgb(var(--scrim) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        surface2: 'rgb(var(--surface2) / <alpha-value>)',
        surface3: 'rgb(var(--surface3) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        ink2: 'rgb(var(--ink2) / <alpha-value>)',
        ink3: 'rgb(var(--ink3) / <alpha-value>)',
        brand: 'rgb(var(--brand) / <alpha-value>)',
        brand2: 'rgb(var(--brand2) / <alpha-value>)',
        ok: 'rgb(var(--ok) / <alpha-value>)',
        warn: 'rgb(var(--warn) / <alpha-value>)',
        bad: 'rgb(var(--bad) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgb(var(--brand)/0.4), 0 0 24px -4px rgb(var(--brand)/0.45)',
        'glow-lg': '0 0 0 1px rgb(var(--brand)/0.5), 0 0 36px -4px rgb(var(--brand)/0.65)',
        'glow-ok': '0 0 0 1px rgb(var(--ok)/0.4), 0 0 24px -4px rgb(var(--ok)/0.45)',
        'glow-warn': '0 0 0 1px rgb(var(--warn)/0.4), 0 0 24px -4px rgb(var(--warn)/0.45)',
        'glow-bad': '0 0 0 1px rgb(var(--bad)/0.4), 0 0 24px -4px rgb(var(--bad)/0.45)',
        card: 'var(--shadow-card)',
        floating: 'var(--shadow-floating)',
      },
      keyframes: {
        fadein: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        modalin: { '0%': { transform: 'translateY(12px) scale(.97)', opacity: '0' }, '100%': { transform: 'translateY(0) scale(1)', opacity: '1' } },
        pop: { '0%': { transform: 'scale(.94)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        slideup: { '0%': { transform: 'translateY(18px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        slideright: { '0%': { transform: 'translateX(-100%)', opacity: '0.6' }, '100%': { transform: 'translateX(0)', opacity: '1' } },
        slidedown: { '0%': { transform: 'translateY(-16px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        pulseGlow: {
          '0%, 100%': { opacity: '0.4', transform: 'scale(1)' },
          '50%': { opacity: '0.9', transform: 'scale(1.04)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        fadein: 'fadein .18s cubic-bezier(0.22, 1, 0.36, 1)',
        modalin: 'modalin .22s cubic-bezier(0.22, 1, 0.36, 1)',
        pop: 'pop .2s cubic-bezier(0.22, 1, 0.36, 1)',
        slideup: 'slideup .24s cubic-bezier(0.22, 1, 0.36, 1)',
        slideright: 'slideright .24s cubic-bezier(0.22, 1, 0.36, 1)',
        slidedown: 'slidedown .22s cubic-bezier(0.22, 1, 0.36, 1)',
        'pulse-glow': 'pulseGlow 2.5s infinite ease-in-out',
        shimmer: 'shimmer 1.8s infinite',
      },
    },
  },
  plugins: [],
};
