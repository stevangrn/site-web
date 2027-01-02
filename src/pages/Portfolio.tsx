import { useState, useEffect } from 'react';
import { Lightbox } from '../components/Lightbox';
import { isPlainClick, navigate as goTo, portfolioPath, toHref } from '../lib/router';
import {
  buildCloudinaryCropSrcSet,
  buildCloudinarySrcSet,
  buildPhotoAlt,
  cropCloudinaryUrl,
  fetchPriority,
  optimizeCloudinaryUrl,
} from '../lib/seo';
import { pickCategoryCover } from '../lib/photos';
import { ArrowLeft, ArrowRight, InternalLink } from '../components/ui';
import type { Category, Photo } from '../lib/types';

interface PortfolioProps {
  categories: Category[];
  photos: Photo[];
  // Catégorie affichée, déduite de l'adresse (/portfolio/sports/ -> Sports).
  // null = l'écran « Choisissez une catégorie » (/portfolio/).
  category: Category | null;
}

// Largeurs pour les vignettes de la grille en mosaïque (1 à 3 colonnes selon
// l'écran) : pas besoin d'envoyer une photo de 3000px de large pour une
// vignette qui n'en affichera jamais plus de 700-800. Les paliers sont
// rapprochés (800, 1000) pour que les téléphones reçoivent une image proche
// de la taille affichée, au lieu de sauter directement de 600 à 900 px.
const GRID_WIDTHS = [400, 600, 800, 1000, 1200];

// Nombre de vignettes téléchargées tout de suite (la première rangée sur
// ordinateur) ; les suivantes attendent qu'on approche en faisant défiler.
// Sur téléphone, une seule colonne : charger plus de photos d'un coup
// ralentirait l'affichage de la première.
const EAGER_COUNT = 3;

// Place occupée par une vignette de la mosaïque : 1 colonne sur téléphone,
// 2 sur tablette, 3 sur petit ordinateur, 4 au-delà de 1280 px.
const GRID_SIZES =
  '(max-width: 639px) calc(100vw - 40px), (max-width: 1023px) calc(50vw - 44px), (max-width: 1279px) calc(33vw - 40px), (max-width: 1439px) calc(25vw - 38px), 322px';

// Petites couvertures des catégories (téléphone), recadrées par Cloudinary.
const COVER_WIDTHS = [80, 160, 240];

// Grande couverture affichée au survol d'une catégorie (ordinateur).
const PREVIEW_WIDTHS = [640, 960, 1280];

// Nombre de photos affichées au départ, puis ajoutées à chaque clic sur
// "Charger plus". 18 = multiple de 2 et 3 colonnes (bonne coupe en grille).
const PAGE_SIZE = 18;

export function Portfolio({ categories, photos, category }: PortfolioProps) {
  // Stocke la photo ouverte dans la lumière/agrandissement
  const [lightboxPhoto, setLightboxPhoto] = useState<Photo | null>(null);

  // Nombre de photos actuellement affichées dans la grille (pagination)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Toutes les photos de la galerie, de la plus récente à la plus ancienne
  // (ordre inverse du fichier de contenu). Les photos réservées au About
  // sont exclues de la galerie.
  const sortedPhotos = [...photos]
    .filter((photo) => !photo.about)
    .sort((a, b) => (b.display_order ?? 0) - (a.display_order ?? 0));

  // Catégories dans l'ordre choisi dans content.ts (display_order)
  const sortedCategories = [...categories].sort((a, b) => a.display_order - b.display_order);
  const currentCategory = category;
  const selectedCategory = category?.id ?? null;

  const filteredPhotos = selectedCategory
    ? sortedPhotos.filter((p) => p.category_id === selectedCategory)
    : [];

  // Revient à la première page de résultats à chaque changement de catégorie,
  // pour ne pas garder un "visibleCount" hérité d'un autre filtre.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setLightboxPhoto(null);
  }, [selectedCategory]);

  // Si l’URL contient une photo de cette catégorie (?photo=photo-12), on
  // l'ouvre automatiquement dans la lightbox, et on affiche assez de photos
  // pour qu'elle soit présente dans la grille (liens venant de l'accueil).
  // Lu après l'affichage (et non pendant) : la page générée au build ne
  // contient pas de photo ouverte.
  useEffect(() => {
    const photoId = new URLSearchParams(window.location.search).get('photo');
    if (!photoId) return;

    const index = filteredPhotos.findIndex((p) => p.id === photoId);
    if (index < 0) return;

    setLightboxPhoto(filteredPhotos[index]);
    const requiredCount = Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE;
    setVisibleCount((current) => Math.max(current, requiredCount));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory]);

  // Photos réellement affichées à l'écran, et s'il en reste à charger
  const visiblePhotos = filteredPhotos.slice(0, visibleCount);
  const hasMore = filteredPhotos.length > visibleCount;

  const handleLoadMore = () => {
    setVisibleCount((current) => current + PAGE_SIZE);
  };

  // Nombre de photos et photo de couverture de chaque catégorie
  const photosOf = (c: Category) => sortedPhotos.filter((p) => p.category_id === c.id);
  const coverOf = (c: Category) => pickCategoryCover(c, photos);

  // Change de catégorie (ou revient à l'écran de choix avec null) : chaque
  // catégorie a sa propre page (/portfolio/sports/), App.tsx affiche la bonne
  // quand l'adresse change.
  const chooseCategory = (target: Category | null, scrollTargetId: string) => {
    goTo(portfolioPath(target?.slug));
    window.requestAnimationFrame(() => {
      document.getElementById(scrollTargetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Catégorie survolée dans la liste de choix : sa couverture s'affiche en
  // grand à droite (ordinateur). hasHovered : la ligne ne passe en ambre
  // qu'après un premier survol, pas dès l'arrivée sur la page.
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasHovered, setHasHovered] = useState(false);
  const activeCover = sortedCategories[activeIndex] ? coverOf(sortedCategories[activeIndex]) : null;

  const pageCount = currentCategory ? filteredPhotos.length : sortedPhotos.length;

  return (
    <>
      {/* En-tête : sur une page de catégorie, le titre principal (H1) est le
          nom de la catégorie, pour que chaque page ait son propre titre aux
          yeux de Google. */}
      <section className="mx-auto max-w-page px-5 pt-10 md:px-10 lg:pt-14">
        {currentCategory ? (
          <nav aria-label="Fil d'Ariane" className="eyebrow flex flex-wrap gap-2.5">
            <InternalLink to="/" className="link-u">
              Accueil
            </InternalLink>
            <span aria-hidden="true">/</span>
            <a
              href={toHref(portfolioPath())}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                chooseCategory(null, 'portfolio-categories');
              }}
              className="link-u"
            >
              Portfolio
            </a>
            <span aria-hidden="true">/</span>
            <span aria-current="page" className="text-fg">
              {currentCategory.name}
            </span>
          </nav>
        ) : (
          <p className="eyebrow">
            <span className="text-ink">(01)</span> — Portfolio
          </p>
        )}
        <div className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-6 lg:mt-10">
          <h1 className="display text-[clamp(76px,12vw,200px)] leading-[0.86]">
            {currentCategory ? currentCategory.name : 'Mes créations'}
          </h1>
          <div className="flex max-w-[420px] flex-col gap-3 lg:pb-4">
            <p className="text-lg leading-relaxed text-mut">
              {currentCategory?.description
                ? `${currentCategory.description}.`
                : 'Un portfolio photographique en Vendée : portraits, événements, sports, mariages et paysages, avec une approche naturelle, documentaire et artistique.'}
            </p>
            <p className="eyebrow text-fg">
              {currentCategory
                ? `${pageCount} ${pageCount > 1 ? 'photos' : 'photo'}`
                : `${pageCount} photos — ${sortedCategories.length} catégories`}
            </p>
          </div>
        </div>
      </section>

      {currentCategory === null ? (
        /* Écran de choix : une ligne par catégorie ; au survol, sa couverture
           s'affiche en grand à droite (ordinateur) */
        <section id="portfolio-categories" className="mx-auto max-w-page scroll-mt-20 px-5 pb-24 pt-14 md:px-10 lg:pb-36">
          <h2 className="eyebrow mb-5">Choisissez une catégorie</h2>
          <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
            <div className="border-t border-rule lg:w-7/12">
              {sortedCategories.map((category, index) => {
                const cover = coverOf(category);
                const count = photosOf(category).length;
                const select = () => {
                  setActiveIndex(index);
                  setHasHovered(true);
                };
                return (
                  <a
                    key={category.id}
                    href={toHref(portfolioPath(category.slug))}
                    onClick={(event) => {
                      // Ctrl/Cmd + clic ou clic molette : nouvel onglet, comme un lien normal
                      if (!isPlainClick(event)) return;
                      event.preventDefault();
                      chooseCategory(category, 'portfolio-galerie');
                    }}
                    onMouseEnter={select}
                    onFocus={select}
                    data-active={hasHovered && index === activeIndex}
                    className="row-acc flex min-h-[120px] items-center gap-5 border-b border-rule px-3 py-5 md:gap-8 md:px-6 lg:min-h-[164px]"
                  >
                    <span className="eyebrow w-6 shrink-0" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    {cover && (
                      <img
                        src={cropCloudinaryUrl(cover.image_url, 160)}
                        srcSet={buildCloudinaryCropSrcSet(cover.image_url, COVER_WIDTHS)}
                        sizes="64px"
                        alt=""
                        draggable={false}
                        loading="lazy"
                        decoding="async"
                        className="h-20 w-16 shrink-0 object-cover lg:hidden"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <h3 className="display text-[clamp(34px,4.4vw,68px)] leading-none">{category.name}</h3>
                      {category.description && (
                        <span className="mt-2 hidden text-[15px] opacity-80 sm:block">{category.description}</span>
                      )}
                      {/* Sur téléphone, le nombre de photos passe sous le nom */}
                      <span className="eyebrow mt-2 block sm:hidden">
                        {count} {count > 1 ? 'photos' : 'photo'}
                      </span>
                    </span>
                    <span className="eyebrow hidden shrink-0 whitespace-nowrap sm:inline">
                      {count} {count > 1 ? 'photos' : 'photo'}
                    </span>
                    <ArrowRight className="hidden sm:block" />
                  </a>
                );
              })}
            </div>

            <figure className="hidden lg:block lg:w-5/12" aria-hidden="true">
              <div className="relative h-[656px] overflow-hidden">
                {sortedCategories.map((category, index) => {
                  const cover = coverOf(category);
                  if (!cover) return null;
                  return (
                    <img
                      key={category.id}
                      src={optimizeCloudinaryUrl(cover.image_url, 960)}
                      srcSet={buildCloudinarySrcSet(cover.image_url, PREVIEW_WIDTHS)}
                      sizes="(min-width: 1024px) 40vw, 1px"
                      alt=""
                      draggable={false}
                      loading="lazy"
                      decoding="async"
                      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                        index === activeIndex ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  );
                })}
              </div>
              {activeCover && (
                <figcaption className="eyebrow flex justify-between gap-4 border-b border-rule py-3.5">
                  <span>{activeCover.title}</span>
                  <span className="shrink-0">Couverture</span>
                </figcaption>
              )}
            </figure>
          </div>
        </section>
      ) : (
        <>
          {/* Passage d'une catégorie à l'autre (reste visible en haut de l'écran) */}
          <section id="portfolio-galerie" className="sticky top-[76px] z-40 scroll-mt-[76px] border-b border-rule bg-bg">
            {/* De vrais liens (et non des boutons) : Google les suit pour
                passer d'une catégorie à l'autre, et on peut les ouvrir dans
                un nouvel onglet (Ctrl/Cmd + clic). */}
            <nav
              aria-label="Changer de catégorie"
              className="mx-auto flex max-w-page overflow-x-auto px-5 text-[15px] md:px-10"
            >
              <a
                href={toHref(portfolioPath())}
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  chooseCategory(null, 'portfolio-categories');
                }}
                className="eyebrow flex min-h-[56px] shrink-0 items-center gap-2.5 whitespace-nowrap border-r border-rule pr-6 text-fg"
              >
                <ArrowLeft />
                Toutes les catégories
              </a>
              {sortedCategories.map((category) => {
                const isCurrent = selectedCategory === category.id;
                return (
                  <a
                    key={category.id}
                    href={toHref(portfolioPath(category.slug))}
                    onClick={(event) => {
                      if (!isPlainClick(event)) return;
                      event.preventDefault();
                      chooseCategory(category, 'portfolio-galerie');
                    }}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`flex min-h-[56px] shrink-0 items-center whitespace-nowrap px-5 md:px-6 ${
                      isCurrent ? 'text-fg shadow-[inset_0_-2px_0_var(--ink)]' : 'text-mut transition-colors hover:text-fg'
                    }`}
                  >
                    {category.name}
                  </a>
                );
              })}
            </nav>
          </section>

          {/* Mosaïque de photos */}
          <section className="mx-auto min-h-[60vh] max-w-page px-5 pb-24 pt-10 md:px-10">
            {/* Titre invisible à l'écran mais lu par les lecteurs d'écran et
                Google : il garde un ordre de titres logique (H1 > H2 > H3)
                entre le titre de la page et les titres des photos. */}
            <h2 className="sr-only">Photos : {currentCategory.name}</h2>
            {visiblePhotos.length > 0 ? (
              <>
                <div className="gap-6 sm:columns-2 lg:columns-3 xl:columns-4">
                  {visiblePhotos.map((photo, index) => (
                    <figure key={photo.id} className="mb-8 break-inside-avoid">
                      <button
                        type="button"
                        onClick={() => setLightboxPhoto(photo)}
                        aria-label={`Agrandir la photo : ${photo.title}`}
                        className="zoom block w-full cursor-zoom-in"
                      >
                        <img
                          src={optimizeCloudinaryUrl(photo.image_url, 600, 'eco')}
                          srcSet={buildCloudinarySrcSet(photo.image_url, GRID_WIDTHS, 'eco')}
                          sizes={GRID_SIZES}
                          // Taille de la photo : la page réserve sa place avant
                          // qu'elle arrive (pas de décalage pendant le chargement).
                          width={photo.width}
                          height={photo.height}
                          alt={buildPhotoAlt(photo)}
                          draggable={false}
                          loading={index < EAGER_COUNT ? 'eager' : 'lazy'}
                          // La première photo est souvent la plus grande visible :
                          // on la télécharge en priorité.
                          {...fetchPriority(index === 0 ? 'high' : 'auto')}
                          decoding="async"
                          className="h-auto w-full"
                        />
                      </button>
                      <figcaption className="flex items-baseline gap-3 pt-2.5">
                        <span className="eyebrow text-ink">{String(index + 1).padStart(2, '0')}</span>
                        <h3 className="text-sm leading-snug">{photo.title}</h3>
                      </figcaption>
                    </figure>
                  ))}
                </div>

                {/* Pagination : compteur, barre de progression et bouton pour charger la suite */}
                <div className="mt-6 flex flex-wrap items-end justify-between gap-8 border-t border-rule pt-10">
                  <div>
                    <p className="display text-[clamp(64px,7vw,96px)] leading-none" aria-hidden="true">
                      <span className="text-ink">{visiblePhotos.length}</span> / {filteredPhotos.length}
                    </p>
                    <div className="mt-4 h-0.5 w-[min(360px,80vw)] bg-rule" aria-hidden="true">
                      <div
                        className="h-0.5 bg-ink transition-[width] duration-500"
                        style={{ width: `${Math.round((visiblePhotos.length / filteredPhotos.length) * 100)}%` }}
                      />
                    </div>
                    <p className="eyebrow mt-3">
                      {visiblePhotos.length} / {filteredPhotos.length} photos affichées
                    </p>
                  </div>
                  {hasMore && (
                    <button type="button" onClick={handleLoadMore} className="btn-line">
                      Charger plus
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="py-16 text-center text-mut">Aucune photo dans cette catégorie</p>
            )}
          </section>
        </>
      )}

      <Lightbox
        photo={lightboxPhoto}
        photos={filteredPhotos}
        onClose={() => setLightboxPhoto(null)}
        onNavigate={setLightboxPhoto}
        categoryName={currentCategory?.name}
      />
    </>
  );
}
