import { useEffect, useRef } from 'react';
import { buildCloudinarySrcSet, buildPhotoAlt, LIGHTBOX_DEFAULT_WIDTH, optimizeCloudinaryUrl } from '../lib/seo';
import type { Photo } from '../lib/types';

interface LightboxProps {
  photo: Photo | null;
  photos: Photo[];
  onClose: () => void;
  onNavigate: (photo: Photo) => void;
  // Nom de la catégorie affichée (ex : « Sports »), en haut de la visionneuse
  categoryName?: string;
}

// Sélecteur standard des éléments focusables, pour le piège de focus.
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

// La lightbox affiche l'image en grand (jusqu'à ~1024px de large, 90vh de
// haut) : pas besoin d'aller chercher la version originale à 3000px+.
const LIGHTBOX_WIDTHS = [640, 1024, 1600, 2000];

// Distance minimale (en pixels) pour qu'un glissement tactile soit interprété
// comme un balayage (swipe) plutôt qu'un simple tapotement imprécis.
const SWIPE_THRESHOLD = 50;

export function Lightbox({ photo, photos, onClose, onNavigate, categoryName }: LightboxProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Élément qui avait le focus juste avant l'ouverture (la vignette cliquée),
  // pour lui rendre le focus à la fermeture au lieu de le perdre.
  const previouslyFocusedElement = useRef<HTMLElement | null>(null);

  const isOpen = photo !== null;

  // Ouverture/fermeture : focus, verrouillage du scroll de fond, restauration
  // du focus. Ne dépend que de isOpen (et non de photo) pour ne pas se
  // redéclencher à chaque navigation précédent/suivant sur la même ouverture.
  useEffect(() => {
    if (!isOpen) return;

    previouslyFocusedElement.current = document.activeElement as HTMLElement | null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // On envoie le focus sur le bouton de fermeture dès l'ouverture, pour
    // qu'un utilisateur clavier arrive directement dans la boîte de dialogue.
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      // On rend le focus à la vignette d'origine, sinon il retombe sur <body>
      // et l'utilisateur clavier perd sa position dans la page.
      previouslyFocusedElement.current?.focus();
    };
  }, [isOpen]);

  // Position de la photo actuelle dans la liste, pour savoir si on peut
  // aller précédent/suivant et pour l'indicateur "3 / 42".
  const currentIndex = photo ? photos.findIndex((p) => p.id === photo.id) : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < photos.length - 1;

  const goToPrev = () => {
    if (hasPrev) onNavigate(photos[currentIndex - 1]);
  };
  const goToNext = () => {
    if (hasNext) onNavigate(photos[currentIndex + 1]);
  };

  // Navigation tactile : glisser vers la gauche = photo suivante, vers la
  // droite = photo précédente (comportement attendu sur mobile/tablette).
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (event: React.TouchEvent) => {
    touchStartX.current = event.touches[0].clientX;
    touchStartY.current = event.touches[0].clientY;
  };

  const handleTouchEnd = (event: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;

    const deltaX = event.changedTouches[0].clientX - touchStartX.current;
    const deltaY = event.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    // On ignore les glissements surtout verticaux (l'utilisateur essaie
    // probablement de faire défiler ou de fermer, pas de naviguer).
    if (Math.abs(deltaX) < SWIPE_THRESHOLD || Math.abs(deltaX) < Math.abs(deltaY)) return;

    if (deltaX < 0) {
      goToNext();
    } else {
      goToPrev();
    }
  };

  // Raccourcis clavier : Échap pour fermer, flèches pour naviguer, Tab piégé
  // dans la boîte de dialogue tant qu'elle est ouverte.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'ArrowLeft' && hasPrev) {
        event.preventDefault();
        goToPrev();
        return;
      }

      if (event.key === 'ArrowRight' && hasNext) {
        event.preventDefault();
        goToNext();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, photo, hasPrev, hasNext]);

  if (!photo) return null;

  // "on-dark" : la visionneuse reste sombre en thème clair (voir index.css).
  return (
    <div
      className="on-dark fixed inset-0 z-[60] flex flex-col bg-bg text-fg"
      onClick={onClose}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lightbox-title"
        className="contents"
      >
        {/* Barre du haut : catégorie, position, fermeture */}
        <div className="flex h-16 shrink-0 items-center gap-6 border-b border-rule px-5 md:px-10" onClick={(e) => e.stopPropagation()}>
          <p className="eyebrow text-fg">
            {categoryName || photo.categories?.name || 'Photographie'}
            {currentIndex >= 0 && photos.length > 1 && (
              <>
                {' — '}
                <span className="text-ink">{String(currentIndex + 1).padStart(2, '0')}</span> / {photos.length}
              </>
            )}
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Fermer l'aperçu de la photo"
            className="eyebrow ml-auto flex h-11 items-center gap-2.5 border border-rule px-4 text-fg transition-colors hover:bg-fg hover:text-bg"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M1 1l10 10M11 1L1 11" />
            </svg>
            Fermer
          </button>
        </div>

        {/* Photo, avec les flèches de part et d'autre */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-4 md:px-24">
          {hasPrev && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToPrev();
              }}
              aria-label="Photo précédente"
              className="absolute left-2 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center border border-rule bg-bg text-fg transition-colors hover:bg-fg hover:text-bg md:left-6 md:h-14 md:w-14"
            >
              <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M18 6H2M7 1L2 6l5 5" />
              </svg>
            </button>
          )}

          <img
            src={optimizeCloudinaryUrl(photo.image_url, LIGHTBOX_DEFAULT_WIDTH)}
            srcSet={buildCloudinarySrcSet(photo.image_url, LIGHTBOX_WIDTHS)}
            sizes="(max-width: 1024px) 100vw, 1024px"
            alt={buildPhotoAlt(photo)}
            draggable={false}
            decoding="async"
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full object-contain"
          />

          {hasNext && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goToNext();
              }}
              aria-label="Photo suivante"
              className="absolute right-2 top-1/2 z-10 flex h-12 w-12 -translate-y-1/2 items-center justify-center border border-rule bg-bg text-fg transition-colors hover:bg-fg hover:text-bg md:right-6 md:h-14 md:w-14"
            >
              <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M0 6h16M11 1l5 5-5 5" />
              </svg>
            </button>
          )}
        </div>

        {/* Légende : titre, description, raccourcis clavier */}
        <div
          className="flex shrink-0 items-center gap-10 border-t border-rule px-5 py-4 md:px-10 md:py-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="min-w-0 flex-1">
            <h3 id="lightbox-title" className="display text-2xl leading-tight md:text-[34px]">
              {photo.title}
            </h3>
            {photo.description && (
              <p className="mt-1.5 max-w-[860px] text-sm leading-relaxed text-mut">{photo.description}</p>
            )}
          </div>
          <p className="eyebrow hidden shrink-0 text-right leading-loose lg:block" aria-hidden="true">
            <span className="border border-rule px-1.5 py-0.5">←</span> <span className="border border-rule px-1.5 py-0.5">→</span> naviguer
            <br />
            <span className="border border-rule px-1.5 py-0.5">Échap</span> fermer
          </p>
        </div>
      </div>
    </div>
  );
}
