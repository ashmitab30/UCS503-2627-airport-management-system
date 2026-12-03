/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx}',
  ],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-display)', "'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', "'Inter'", 'system-ui', 'sans-serif'],
        'headline-lg': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'headline-sm': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'label-md': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'label-sm': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'body-md': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'body-sm': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        telemetry: ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'iata-code': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
        'iata-code-sm': ["'Plus Jakarta Sans'", 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'headline-lg': ['32px', { lineHeight: '40px', letterSpacing: '-0.02em', fontWeight: '700' }],
        'headline-sm': ['20px', { lineHeight: '28px', letterSpacing: '-0.01em', fontWeight: '600' }],
        'label-md': ['13px', { lineHeight: '18px', letterSpacing: '0.01em', fontWeight: '600' }],
        'label-sm': ['11px', { lineHeight: '16px', letterSpacing: '0.03em', fontWeight: '600' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0em', fontWeight: '400' }],
        'body-sm': ['12px', { lineHeight: '16px', letterSpacing: '0em', fontWeight: '400' }],
        telemetry: ['14px', { lineHeight: '18px', letterSpacing: '0.02em', fontWeight: '600' }],
        'iata-code': ['28px', { lineHeight: '32px', letterSpacing: '0.02em', fontWeight: '800' }],
        'iata-code-sm': ['18px', { lineHeight: '22px', letterSpacing: '0.04em', fontWeight: '700' }],
      },
      colors: {
        primary: {
          DEFAULT: 'var(--color-primary)',
          container: 'var(--color-primary-container)',
          fixed: 'var(--color-primary-fixed)',
          'fixed-dim': 'var(--color-primary-fixed-dim)',
        },
        'on-primary': {
          DEFAULT: 'var(--color-on-primary)',
          container: '#f8f7ff',
          fixed: 'var(--color-on-primary-fixed)',
        },
        secondary: {
          DEFAULT: 'var(--color-secondary)',
          cyan: 'var(--color-secondary-cyan)',
          container: 'var(--color-secondary-container)',
          fixed: 'var(--color-secondary-fixed)',
        },
        'on-secondary': {
          DEFAULT: 'var(--color-on-secondary)',
          fixed: 'var(--color-on-secondary-fixed)',
        },
        tertiary: {
          DEFAULT: 'var(--color-tertiary)',
          fixed: 'var(--color-tertiary-fixed)',
        },
        'on-tertiary': 'var(--color-on-tertiary)',
        background: 'var(--color-background)',
        surface: {
          DEFAULT: 'var(--color-surface)',
          lowest: 'var(--color-surface-lowest)',
          low: 'var(--color-surface-low)',
          container: 'var(--color-surface-container)',
          high: 'var(--color-surface-high)',
          highest: 'var(--color-surface-highest)',
          dim: 'var(--color-surface-dim)',
          bright: 'var(--color-surface-bright)',
          variant: '#d7e3ff',
        },
        'on-surface': {
          DEFAULT: 'var(--color-on-surface)',
          variant: 'var(--color-on-surface-variant)',
        },
        outline: {
          DEFAULT: 'var(--color-outline)',
          variant: 'var(--color-outline-variant)',
        },
        success: {
          DEFAULT: 'var(--color-success)',
          bg: 'var(--color-success-bg)',
          text: 'var(--color-success-text)',
        },
        warn: {
          DEFAULT: 'var(--color-warn)',
          bg: 'var(--color-warn-bg)',
          text: 'var(--color-warn-text)',
        },
        error: {
          DEFAULT: 'var(--color-error)',
          container: 'var(--color-error-container)',
          on: 'var(--color-on-error)',
        },
        'on-error': {
          DEFAULT: 'var(--color-on-error)',
          container: 'var(--color-on-error-container)',
        },
        'inverse-surface': '#1e3050',
        'inverse-on-surface': '#ecf0ff',
      },
      borderWidth: {
        3: '3px',
      },
      borderRadius: {
        card: '2rem',
      },
      spacing: {
        '0.2': '0.05rem',
        'space-xs': '0.25rem',
        'space-sm': '0.5rem',
        'space-md': '1rem',
        'space-lg': '1.5rem',
        'space-xl': '2rem',
        gutter: '1rem',
        'gutter-tablet': '1.5rem',
        'gutter-desktop': '2rem',
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        card: 'var(--shadow-card)',
        elevated: 'var(--shadow-elevated)',
        glow: 'var(--shadow-glow)',
      },
      animation: {
        fadeIn: 'fadeIn 0.2s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
