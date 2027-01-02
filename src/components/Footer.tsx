import { navigate as goTo, toHref, isPlainClick, type Route } from '../lib/router';
import type { Profile } from '../lib/types';
import { ArrowRight, InternalLink } from './ui';

interface FooterProps {
  profile: Profile | null;
  // Page affichée : l'appel à me contacter change (ou disparaît sur la page
  // Contact elle-même).
  route: Route;
  // Rouvre le bandeau cookies pour changer son choix à tout moment
  // (la CNIL demande que retirer son accord soit aussi simple que le donner).
  onManageConsent: () => void;
}

// Construit l'adresse du profil Instagram à partir du pseudo écrit dans
// content.ts, avec ou sans "@" (instagram.com/@pseudo n'est pas le format
// officiel : le bon format est https://www.instagram.com/pseudo/).
function instagramUrl(handle: string): string {
  return `https://www.instagram.com/${handle.trim().replace(/^@/, '')}/`;
}

// Liens du footer vers les pages du site
const NAV_LINKS: { name: string; path: Route }[] = [
  { name: 'Accueil', path: '/' },
  { name: 'Portfolio', path: '/portfolio' },
  { name: 'À propos', path: '/about' },
  { name: 'Contact', path: '/contact' },
];

export function Footer({ profile, route, onManageConsent }: FooterProps) {
  const email = profile?.email || 'stevan.garon@gmail.com';

  // Grand appel à me contacter en haut du footer, sur toutes les pages sauf
  // Contact (on y est déjà) et la page introuvable.
  const showCta = route !== '/contact' && route !== '/404';
  const ctaTitle = route === '/about' ? 'Une collaboration ?' : 'Un projet en tête ?';
  const ctaLine = route === '/about' ? 'Parlons de votre projet.' : 'Réponse sous 24 h.';

  // Ouvre la politique de confidentialité directement à sa section
  // (ancre #confidentialite de la page Mentions légales).
  const openPrivacyPolicy = () => {
    goTo('/mentions-legales#confidentialite');
    // Si la page est déjà affichée, on fait défiler tout de suite ; sinon,
    // c'est la page Mentions légales qui le fait à son ouverture.
    window.requestAnimationFrame(() => {
      document.getElementById('confidentialite')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  return (
    <footer className="border-t border-rule bg-bg">
      <div className="mx-auto max-w-page px-5 pb-8 md:px-10">
        {showCta && (
          <div className="flex flex-col gap-10 py-16 md:flex-row md:items-end md:justify-between md:py-20">
            <p className="display text-[clamp(48px,8vw,128px)] leading-[0.92]">
              {ctaTitle}
              <br />
              <em className="text-ink">{ctaLine}</em>
            </p>
            <InternalLink to="/contact" className="btn-acc self-start md:self-auto">
              Me contacter
              <ArrowRight />
            </InternalLink>
          </div>
        )}

        <div className="eyebrow flex flex-wrap items-center gap-x-7 gap-y-4 border-t border-rule pt-6">
          {/* Même monogramme SG que dans le menu */}
          <img
            src="/logo-sg.png"
            width={45}
            height={36}
            alt={profile?.name ?? 'Stevan Garon'}
            className="h-8 w-auto"
            loading="lazy"
            draggable={false}
          />
          <nav aria-label="Pied de page" className="flex flex-wrap gap-x-6 gap-y-3">
            {NAV_LINKS.map((link) => (
              <InternalLink key={link.path} to={link.path} className="link-u text-fg">
                {link.name}
              </InternalLink>
            ))}
          </nav>
          <a href={`mailto:${email}`} className="link-u text-fg normal-case tracking-[0.02em]">
            {email}
          </a>
          {profile?.social_instagram && (
            <a
              href={instagramUrl(profile.social_instagram)}
              target="_blank"
              rel="noopener noreferrer"
              className="link-u text-fg"
            >
              Instagram — {profile.social_instagram}
            </a>
          )}
          {profile?.social_facebook && (
            <a href={profile.social_facebook} target="_blank" rel="noopener noreferrer" className="link-u text-fg">
              Facebook
            </a>
          )}
          {/* suppressHydrationWarning : l'année est calculée au build puis dans
              le navigateur ; si elles diffèrent (site construit en décembre,
              visité en janvier), le navigateur affiche simplement la bonne. */}
          <p className="md:ml-auto" suppressHydrationWarning>
            © {new Date().getFullYear()} {profile?.name || 'Photographe'}. Tous droits réservés.
          </p>
        </div>

        <div className="eyebrow mt-4 flex flex-wrap gap-x-6 gap-y-3">
          <InternalLink to="/mentions-legales" className="link-u">
            Mentions légales
          </InternalLink>
          <a
            href={toHref('/mentions-legales#confidentialite')}
            onClick={(event) => {
              // Ctrl/Cmd + clic ou clic molette : nouvel onglet, comme un lien normal
              if (!isPlainClick(event)) return;
              event.preventDefault();
              openPrivacyPolicy();
            }}
            className="link-u"
          >
            Politique de confidentialité
          </a>
          <button type="button" onClick={onManageConsent} className="eyebrow link-u">
            Gérer les cookies
          </button>
        </div>
      </div>
    </footer>
  );
}
