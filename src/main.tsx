import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
// Les polices (Geist, Instrument Serif, JetBrains Mono) sont hébergées avec
// le site : elles sont déclarées au début de index.css.
import './index.css';

const container = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App initialPath={window.location.pathname} />
  </StrictMode>
);

// Sur le site publié, chaque page arrive déjà remplie (HTML généré au build
// par scripts/prerender.mjs) : React se contente de la "réveiller"
// (hydratation) au lieu de tout redessiner. En développement (npm run dev),
// la page arrive vide et React l'affiche normalement.
if (container.hasChildNodes()) {
  hydrateRoot(container, app);
} else {
  createRoot(container).render(app);
}
