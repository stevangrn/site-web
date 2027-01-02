import { ArrowRight, InternalLink } from '../components/ui';

// Page affichée quand l'adresse ne correspond à aucune page du site
// (ex: un ancien lien ou une faute de frappe). Avant, ces adresses
// affichaient l'accueil, ce qui pouvait laisser croire à un doublon de la
// page d'accueil. Elle est exclue de Google (balise robots "noindex",
// voir src/lib/seo.ts).
export function NotFound() {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-page flex-col gap-10 px-5 py-16 md:px-10 lg:flex-row lg:items-end lg:py-20">
      <div className="lg:w-7/12">
        <p className="eyebrow">Erreur 404</p>
        <p className="display mt-4 text-[clamp(160px,24vw,340px)] leading-[0.8]" aria-hidden="true">
          4<em className="text-ink">0</em>4
        </p>
      </div>
      <div className="flex flex-col gap-6 pb-6 lg:flex-1">
        <h1 className="display text-[clamp(44px,4vw,56px)] leading-none">Page introuvable</h1>
        <p className="max-w-[440px] text-lg leading-relaxed text-mut">
          Cette page est hors cadre : elle n'existe pas ou a été déplacée. Vous pouvez revenir à l'accueil ou parcourir
          le portfolio.
        </p>
        <div className="flex flex-wrap items-center gap-7">
          <InternalLink to="/" className="btn-acc">
            Retour à l'accueil
          </InternalLink>
          <InternalLink to="/portfolio" className="link-u flex items-center gap-3 py-1.5 font-medium">
            Voir le portfolio
            <ArrowRight />
          </InternalLink>
        </div>
      </div>
    </section>
  );
}
