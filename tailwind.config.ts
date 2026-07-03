import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx,html}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          400: '#4c9aff',
          500: '#1d7bf0',
          600: '#1663c7',
          700: '#124e9c',
        },
      },
      boxShadow: {
        panel: '0 8px 32px rgba(0,0,0,0.24)',
      },
    },
  },
  plugins: [],
} satisfies Config;
