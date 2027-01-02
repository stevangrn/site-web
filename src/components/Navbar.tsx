import { useEffect, useState } from 'react';
import { type Route } from '../lib/router';
import type { Profile } from '../lib/types';
import { ActiveMark, InternalLink, ThemeIcon } from './ui';

interface NavbarProps {
  profile: Profile | null;
  // Page affichée, pour mettre en surbrillance le bon lien
  route: Route;
  onToggleTheme: () => void;
}

// Liste des liens affichés dans la barre de navigation
const NAV_LINKS: { name: string; path: Route }[] = [
  { name: 'Accueil', path: '/' },
  { name: 'Portfolio', path: '/portfolio' },
  { name: 'À propos', path: '/about' },
  { name: 'Contact', path: '/contact' },
];

// Adresse du profil Instagram à partir du pseudo écrit dans content.ts
function instagramUrl(handle: string): string {
  return `https://www.instagram.com/${handle.trim().replace(/^@/, '')}/`;
}

export function Navbar({ profile, route, onToggleTheme }: NavbarProps) {
  // État du menu mobile ouvert ou fermé
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Menu mobile ouvert : la page derrière ne défile plus, et Échap le ferme.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  // Bouton de thème : les deux versions (« Clair » en thème sombre,
  // « Sombre » en thème clair) sont dans la page, et c'est le CSS qui affiche
  // la bonne selon l'attribut data-theme de <html> (voir index.css). Ainsi le
  // bouton est juste dès le premier affichage, même avant que le JavaScript
  // ne soit chargé. Le nom lu par les lecteurs d'écran contient le mot
  // affiché (règle d'accessibilité WCAG 2.5.3).
  const themeButtonContent = (withText: boolean) => (
    <>
      <span className="only-dark-theme inline-flex items-center gap-2.5">
        <ThemeIcon />
        <span className={withText ? '' : 'sr-only'}>
          <span className="sr-only">Passer au thème </span>
          {withText ? 'Clair' : 'clair'}
        </span>
      </span>
      <span className="only-light-theme inline-flex items-center gap-2.5">
        <ThemeIcon />
        <span className={withText ? '' : 'sr-only'}>
          <span className="sr-only">Passer au thème </span>
          {withText ? 'Sombre' : 'sombre'}
        </span>
      </span>
    </>
  );

  const isActive = (path: string) => route === path;
  const closeMenu = () => setMobileMenuOpen(false);

  return (
    // Barre fixe en haut : filet ambre de 3 px, puis un filet fin en dessous.
    <nav className="fixed left-0 right-0 top-0 z-50 border-b border-t-[3px] border-b-rule border-t-acc bg-bg">
      <div className="mx-auto flex h-[72px] max-w-page items-center gap-6 px-5 md:px-10">
        <InternalLink
          to="/"
          onNavigate={closeMenu}
          className="flex items-center gap-3"
        >
          {/* Monogramme SG de ton logo (public/logo-sg.png). L'image fait 3 fois
              la taille affichée, pour rester nette sur les écrans haute
              définition. */}
          <img
            src="/logo-sg.png"
            width={45}
            height={36}
            alt={`${profile?.name ?? 'Stevan Garon'} — accueil`}
            className="h-9 w-auto"
            draggable={false}
          />
          <span className="eyebrow hidden text-fg sm:inline" aria-hidden="true">
            Stevan Garon
          </span>
        </InternalLink>

        <div className="ml-auto hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) =>
            isActive(link.path) ? (
              <InternalLink
                key={link.path}
                to={link.path}
                aria-current="page"
                className="flex items-center gap-2 text-[15px] text-fg"
              >
                <ActiveMark />
                {link.name}
              </InternalLink>
            ) : (
              <InternalLink key={link.path} to={link.path} className="link-u text-[15px] text-mut">
                {link.name}
              </InternalLink>
            )
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="eyebrow inline-flex h-11 items-center border border-rule px-4 text-fg transition-colors hover:border-fg"
          >
            {themeButtonContent(true)}
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1 md:hidden">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-11 w-11 items-center justify-center text-fg touch-manipulation"
          >
            {themeButtonContent(false)}
          </button>

          <button
            type="button"
            className="eyebrow flex h-11 items-center gap-3 pl-3 text-fg touch-manipulation"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Fermer le menu mobile' : 'Ouvrir le menu mobile'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-menu"
          >
            <span aria-hidden="true">{mobileMenuOpen ? 'Fermer' : 'Menu'}</span>
            <svg width="20" height="12" viewBox="0 0 20 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              {mobileMenuOpen ? <path d="M3 0l14 12M17 0L3 12" /> : <path d="M0 1h20M0 6h20M0 11h20" />}
            </svg>
          </button>
        </div>
      </div>

      {/* Menu mobile plein écran : grands liens numérotés */}
      <div
        id="mobile-menu"
        // Ouverture : visible tout de suite, puis fondu. Fermeture : fondu,
        // puis masqué (le délai sur "visibility" laisse le fondu se finir).
        className={`fixed inset-x-0 bottom-0 top-[76px] flex flex-col overflow-y-auto bg-bg md:hidden ${
          mobileMenuOpen
            ? 'visible opacity-100 [transition:opacity_.3s]'
            : 'invisible opacity-0 [transition:opacity_.3s,visibility_0s_.3s]'
        }`}
      >
        <div className="px-5 pt-8">
          {NAV_LINKS.map((link, index) => (
            <InternalLink
              key={link.path}
              to={link.path}
              onNavigate={closeMenu}
              aria-current={isActive(link.path) ? 'page' : undefined}
              className={`flex items-baseline gap-4 border-b border-rule py-5 ${index === 0 ? 'border-t' : ''}`}
            >
              <span className="eyebrow w-6 text-ink" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="display flex-1 text-[52px] leading-none">{link.name}</span>
              {isActive(link.path) && <span aria-hidden="true" className="h-2 w-2 self-center bg-ink" />}
            </InternalLink>
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-3 border-t border-rule px-5 py-6">
          <a href={`mailto:${profile?.email || 'stevan.garon@gmail.com'}`} className="text-[15px] text-fg">
            {profile?.email || 'stevan.garon@gmail.com'}
          </a>
          {profile?.social_instagram && (
            <a
              href={instagramUrl(profile.social_instagram)}
              target="_blank"
              rel="noopener noreferrer"
              className="eyebrow text-fg"
            >
              Instagram — {profile.social_instagram}
            </a>
          )}
          <p className="eyebrow">Réponse sous 24 h</p>
        </div>
      </div>
    </nav>
  );
}
