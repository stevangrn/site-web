/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Polices hébergées avec le site (voir src/main.tsx) :
        // Geist pour le texte, Instrument Serif pour les grands titres,
        // JetBrains Mono pour les petits libellés et les numéros.
        sans: ['"Geist Variable"', 'Geist', 'system-ui', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        // Couleurs du thème, définies dans src/index.css (elles changent
        // toutes seules entre thème clair et thème sombre)
        bg: 'var(--bg)',
        fg: 'var(--fg)',
        mut: 'var(--mut)',
        rule: 'var(--rule)',
        acc: 'var(--acc)',
        ink: 'var(--ink)',
      },
      maxWidth: {
        page: '1440px',
      },
    },
  },
  plugins: [],
};
