import { portfolioPath } from '../lib/router';
import {
  buildCloudinaryCropSrcSet,
  buildCloudinarySrcSet,
  buildPhotoAlt,
  cropCloudinaryUrl,
  fetchPriority,
  HERO_DEFAULT_WIDTH,
  HERO_SIZES,
  HERO_WIDTHS,
  optimizeCloudinaryUrl,
} from '../lib/seo';
import { stats } from '../data/content';
import { ArrowRight, InternalLink } from '../components/ui';
import type { Category, Profile, Photo } from '../lib/types';

// Largeurs proposées pour les photos de la sélection
const FEATURED_WIDTHS = [400, 600, 900, 1200];

// Emplacements de la sélection, sur une grille de 12 colonnes (ordinateur) :
// une grande photo en largeur + une en hauteur, puis une rangée de trois.
// Les photos en largeur (paysage) vont dans les emplacements "wide", les
// photos en hauteur (portrait) dans les "tall", des plus récentes aux plus
// anciennes (display_order le plus grand d'abord, comme dans le portfolio).
// Pour changer la sélection : "featured_home: true" dans src/data/content.ts
// (5 photos : 2 en largeur et 3 en hauteur).
const SELECTION_SLOTS = [
  { shape: 'wide', span: 'lg:col-span-8', frame: 'aspect-[3/2] lg:aspect-auto lg:h-[600px]', sizes: '(min-width: 1024px) 60vw, (min-width: 640px) 50vw, 100vw' },
  { shape: 'tall', span: 'lg:col-span-4', frame: 'aspect-[4/5] lg:aspect-auto lg:h-[600px]', sizes: '(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw' },
  { shape: 'wide', span: 'lg:col-span-5', frame: 'aspect-[3/2] lg:aspect-auto lg:h-[440px]', sizes: '(min-width: 1024px) 38vw, (min-width: 640px) 50vw, 100vw' },
  { shape: 'tall', span: 'lg:col-span-3', frame: 'aspect-[4/5] lg:aspect-auto lg:h-[440px]', sizes: '(min-width: 1024px) 23vw, (min-width: 640px) 50vw, 100vw' },
  { shape: 'tall', span: 'lg:col-span-4', frame: 'aspect-[4/5] lg:aspect-auto lg:h-[440px]', sizes: '(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw' },
] as const;

function isLandscape(photo: Photo): boolean {
  return (photo.width ?? 1) >= (photo.height ?? 1);
}

// Place les photos de la sélection dans les emplacements ci-dessus
function arrangeSelection(photos: Photo[]) {
  const newestFirst = [...photos].sort((a, b) => (b.display_order ?? 0) - (a.display_order ?? 0));
  const wide = newestFirst.filter(isLandscape);
  const tall = newestFirst.filter((photo) => !isLandscape(photo));
  return SELECTION_SLOTS.flatMap((slot) => {
    const photo = slot.shape === 'wide' ? wide.shift() ?? tall.shift() : tall.shift() ?? wide.shift();
    return photo ? [{ slot, photo }] : [];
  });
}

interface HomeProps {
  profile: Profile | null;
  categories: Category[];
  featuredPhotos: Photo[];
  heroPhoto: Photo | null;
  aboutPreviewPhoto: Photo | null;
}

export function Home({ profile, categories, featuredPhotos, heroPhoto, aboutPreviewPhoto }: HomeProps) {
  // Lien d'une photo de la sélection : sa page de catégorie, avec la photo
  // ouverte en grand (ex: /portfolio/nature/?photo=photo-2).
  const photoPath = (photo: Photo) => {
    const slug = categories.find((category) => category.id === photo.category_id)?.slug;
    return `${portfolioPath(slug)}?photo=${photo.id}`;
  };

  // Nom de la catégorie d'une photo (ex : « Sports »)
  const categoryName = (photo: Photo) => categories.find((category) => category.id === photo.category_id)?.name;

  // Prénom en italique ambre, nom en dessous (ex : « Stevan » / « GARON »)
  const name = profile?.name || 'Stevan Garon';
  const [firstName, ...otherNames] = name.split(' ');
  const lastName = otherNames.join(' ');

  // Photo d'accueil : celle marquée "hero: true" dans content.ts.
  // Son préchargement est écrit directement dans le HTML au moment du build
  // (voir src/entry-server.tsx), avant même que le JavaScript arrive.
  const heroImage = heroPhoto?.image_url || featuredPhotos[0]?.image_url || '';
  const selection = arrangeSelection(featuredPhotos);

  return (
    <>
      {/* Accueil : titre à gauche (5 colonnes), photo à droite (7 colonnes).
          Sur téléphone, la photo passe au-dessus du titre. */}
      <section className="mx-auto flex max-w-page flex-col-reverse gap-10 px-5 pt-6 md:px-10 lg:flex-row lg:items-end lg:pt-14">
        <div className="flex min-w-0 flex-col gap-8 lg:flex-1 lg:pb-[52px]">
          {/* Titre principal (H1) : le métier et le nom, pour que Google
              comprenne dès le titre de quoi parle le site. */}
          <h1>
            <span className="eyebrow flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-7 shrink-0 bg-ink" />
              {profile?.title || 'Photographe et télépilote de drone'} en Vendée
            </span>
            <span className="sr-only"> — </span>
            <span className="display mt-7 block text-[clamp(76px,10.5vw,164px)] leading-[0.86]">
              <em className="block text-ink">{firstName}</em>{' '}
              <span className="block">{lastName}</span>
            </span>
          </h1>
          <p className="max-w-[420px] text-lg leading-relaxed text-mut">
            Sport, événements, portraits et prises de vue aériennes. Basé à La Chaize-le-Vicomte, je me
            déplace dans toute la Vendée et au-delà.
          </p>
          <div className="flex flex-wrap items-center gap-7">
            <InternalLink to="/portfolio" className="btn-acc">
              Voir le portfolio
              <ArrowRight />
            </InternalLink>
            <InternalLink to="/contact" className="link-u py-1.5 text-[15px] font-medium">
              Me contacter
            </InternalLink>
          </div>
        </div>

        {heroImage && (
          <figure className="lg:w-7/12">
            <div className="zoom h-[300px] sm:h-[440px] lg:h-[min(44vw,640px)]">
              <img
                src={optimizeCloudinaryUrl(heroImage, HERO_DEFAULT_WIDTH)}
                srcSet={buildCloudinarySrcSet(heroImage, HERO_WIDTHS)}
                sizes={HERO_SIZES}
                alt={
                  heroPhoto
                    ? buildPhotoAlt(heroPhoto)
                    : 'Stevan Garon, photographe et télépilote de drone en Vendée'
                }
                draggable={false}
                loading="eager"
                decoding="async"
                {...fetchPriority('high')}
                className="h-full w-full object-cover"
              />
            </div>
            {heroPhoto && (
              <figcaption className="eyebrow flex justify-between gap-4 border-b border-rule py-3.5">
                <span>{heroPhoto.title}</span>
                <span className="shrink-0">{categoryName(heroPhoto)}</span>
              </figcaption>
            )}
          </figure>
        )}
      </section>

      {/* Chiffres clés, en très grand (les valeurs sont dans src/data/content.ts,
          liste "stats") */}
      <section aria-label="Chiffres clés" className="mx-auto max-w-page px-5 pt-20 md:px-10 lg:pt-24">
        <div className="flex flex-col border-y border-rule md:flex-row">
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className={`flex-1 py-7 md:px-8 ${index === 0 ? 'md:pl-0' : ''} ${
                index === stats.length - 1 ? 'md:pr-0' : 'border-b border-rule md:border-b-0 md:border-r'
              }`}
            >
              <span className="eyebrow text-ink" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <p className="display mt-3 text-[clamp(88px,11vw,176px)] leading-[0.9]">
                {stat.value.replace(/\+$/, '')}
                {stat.value.endsWith('+') && <span className="text-ink">+</span>}
              </p>
              <p className="mt-3 text-mut">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sélection de photos */}
      {selection.length > 0 && (
        <section id="featured" className="mx-auto max-w-page px-5 pt-28 md:px-10 lg:pt-36">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-rule pb-6">
            <div>
              <p className="eyebrow">
                <span className="text-ink">(02)</span> — Sélection
              </p>
              <h2 className="display mt-4 text-[clamp(64px,7vw,112px)] leading-[0.9]">Sélection</h2>
              <p className="mt-4 text-lg text-mut">Portraits, événements et paysages en Vendée</p>
            </div>
            <InternalLink to="/portfolio" className="link-u flex items-center gap-3 py-1.5 font-medium">
              Voir le portfolio
              <ArrowRight />
            </InternalLink>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-12">
            {selection.map(({ slot, photo }, index) => (
              <figure key={photo.id} className={slot.span}>
                <InternalLink to={photoPath(photo)} className={`zoom block ${slot.frame}`}>
                  <img
                    src={optimizeCloudinaryUrl(photo.image_url, 900)}
                    srcSet={buildCloudinarySrcSet(photo.image_url, FEATURED_WIDTHS)}
                    sizes={slot.sizes}
                    alt={buildPhotoAlt(photo)}
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </InternalLink>
                <figcaption className="flex items-baseline gap-4 pt-3.5">
                  <span className="eyebrow text-ink">{String(index + 1).padStart(2, '0')}</span>
                  <span className="text-[15px]">{photo.title}</span>
                  {categoryName(photo) && (
                    <span className="eyebrow ml-auto hidden shrink-0 sm:inline">{categoryName(photo)}</span>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Aperçu de la page À propos */}
      <section className="mx-auto max-w-page px-5 py-28 md:px-10 lg:py-40">
        <div className="flex flex-col gap-10 border-t border-rule pt-7 lg:flex-row">
          <div className="lg:w-4/12">
            <p className="eyebrow">
              <span className="text-ink">(03)</span> — À propos
            </p>
            <h2 className="display mt-4 text-[clamp(64px,7vw,112px)] leading-[0.9]">Mon histoire</h2>
            {aboutPreviewPhoto && (
              <div className="zoom mt-10 h-[280px] w-[220px]">
                <img
                  src={cropCloudinaryUrl(aboutPreviewPhoto.image_url, 440, '3:4')}
                  srcSet={buildCloudinaryCropSrcSet(aboutPreviewPhoto.image_url, [220, 440, 660], '3:4')}
                  sizes="220px"
                  alt="Stevan Garon, photographe et télépilote de drone en Vendée"
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
            )}
          </div>

          <div className="flex max-w-[720px] flex-col gap-6 lg:ml-auto lg:w-7/12">
            <p className="text-2xl leading-snug">
              Je m'appelle Stevan Garon, photographe et télépilote de drone basé en Vendée. Je travaille sur des
              portraits, des événements, des sports et des projets de paysage avec un regard à la fois documentaire et
              artistique.
            </p>
            <p className="text-[17px] leading-relaxed text-mut">
              Mon terrain de jeu favori ? Le sport, où je prends un plaisir fou à figer le mouvement et l'adrénaline.
              J'immortalise également l'énergie de vos événements (concerts, théâtre), la magie de vos mariages, ainsi
              que vos portraits en milieu naturel ou urbain.
            </p>
            <p className="text-[17px] leading-relaxed text-mut">
              Mon objectif : créer des images authentiques, sensibles et techniques, à la hauteur de vos projets, que
              ce soit à La Chaize-le-Vicomte, dans toute la Vendée ou au-delà.
            </p>
            <InternalLink to="/about" className="link-u mt-2 flex items-center gap-3 self-start py-1.5 font-medium">
              En savoir plus
              <ArrowRight />
            </InternalLink>
          </div>
        </div>
      </section>
    </>
  );
}
