import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          royal: '#0645CC',
          navy: '#0A184E',
          gold: '#F1A20A',
          yellow: '#FCD010',
          green: '#269B27',
          red: '#E52421',
          orange: '#E97812',
          white: '#F5F5F2',
        },
        slate: {
          850: '#111827',
          950: '#0A184E',
        },
      },
    },
  },
  plugins: [],
};

export default config;