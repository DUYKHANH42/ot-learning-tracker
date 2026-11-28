/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        industrial: {
          50: '#f4f6f8',
          100: '#e5e9ee',
          200: '#cbd4df',
          300: '#a3b4c7',
          400: '#758ea9',
          500: '#54708d',
          600: '#415772',
          700: '#35465c',
          800: '#2d3b4d',
          900: '#1b2430',
          950: '#0f151d',
        },
        cyber: {
          green: '#10b981',
          amber: '#f59e0b',
          blue: '#3b82f6',
          red: '#ef4444',
        }
      }
    },
  },
  plugins: [],
}
