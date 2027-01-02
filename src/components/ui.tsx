// ============================================================================
// Petits éléments réutilisés partout dans le site
// ============================================================================
// - InternalLink : un vrai lien (<a href>) vers une page du site, qui change
//   de page sans recharger ; Ctrl/Cmd + clic ou clic molette ouvrent un
//   nouvel onglet, comme sur n'importe quel site.
// - ArrowRight, ArrowLeft, ThemeIcon : icônes fines dessinées en SVG.
// ============================================================================

import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { isPlainClick, navigate, toHref } from '../lib/router';

interface InternalLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  // Page visée, ex : "/contact" ou "/portfolio/sports?photo=photo-3"
  to: string;
  children: ReactNode;
  // Remonter en haut de la page après le changement (oui par défaut)
  scrollToTop?: boolean;
  // Action en plus après le changement de page (fermer le menu mobile...)
  onNavigate?: () => void;
}

export function InternalLink({ to, children, scrollToTop = true, onNavigate, onClick, ...rest }: InternalLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Ctrl/Cmd + clic ou clic molette : nouvel onglet, comme un lien normal
    if (event.defaultPrevented || !isPlainClick(event)) return;
    event.preventDefault();
    navigate(to);
    if (scrollToTop) window.scrollTo({ top: 0, behavior: 'smooth' });
    onNavigate?.();
  };

  return (
    <a href={toHref(to)} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export function ArrowRight({ className = '' }: { className?: string }) {
  return (
    <svg
      width="18"
      height="12"
      viewBox="0 0 18 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M0 6h16M11 1l5 5-5 5" />
    </svg>
  );
}

export function ArrowLeft({ className = '' }: { className?: string }) {
  return (
    <svg
      width="18"
      height="12"
      viewBox="0 0 18 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M18 6H2M7 1L2 6l5 5" />
    </svg>
  );
}

// Demi-cercle plein : l'icône du bouton de thème clair / sombre
export function ThemeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" />
      <path d="M8 1a7 7 0 0 1 0 14z" fill="currentColor" />
    </svg>
  );
}

// Petit carré ambre qui signale la page active
export function ActiveMark() {
  return <span aria-hidden="true" className="inline-block h-1.5 w-1.5 shrink-0 bg-ink" />;
}
