import { buildCloudinaryCropSrcSet, buildCloudinarySrcSet, buildPhotoAlt, cropCloudinaryUrl, fetchPriority, optimizeCloudinaryUrl } from '../lib/seo';
import { stats } from '../data/content';
import type { Profile, Photo } from '../lib/types';

// Largeurs du portrait (format 3/4), recadré par Cloudinary : la photo
// d'origine pesait 660 Ko, la version adaptée à l'écran 5 à 10 fois moins.
const ABOUT_WIDTHS = [400, 600, 800, 1000];

// Largeurs de la photo vue du ciel qui illustre le service Drone
const DRONE_WIDTHS = [480, 800, 1200];

// Services proposés (le dernier, Drone, est illustré par une photo)
const SERVICES = [
  { title: 'Portraits', desc: 'Individuels, familles, professionnels' },
  { title: 'Paysages', desc: 'Nature, urbain, architecture' },
  { title: 'Événements', desc: 'Mariages, célébrations, corporate' },
  { title: 'Sports', desc: 'Action, intensité, performance' },
];

interface AboutProps {
  profile: Profile | null;
  aboutPhoto: Photo | null;
  // Photo qui illustre le service Drone (la couverture de Nature / Paysages)
  dronePhoto: Photo | null;
}

export function About({ profile, aboutPhoto, dronePhoto }: AboutProps) {
  return (
    // Cette page raconte qui est le photographe et ce qu'il propose
    <>
      {/* En-tête */}
      <section className="mx-auto max-w-page px-5 pt-10 md:px-10 lg:pt-14">
        <p className="eyebrow">
          <span className="text-ink">(01)</span> — À propos
        </p>
        <h1 className="display mt-4 text-[clamp(76px,10vw,160px)] leading-[0.88]">Mon histoire</h1>
        <p className="mt-6 text-xl text-mut">Découvrez mon parcours et ma passion pour la photographie.</p>
      </section>

      {/* Portrait et récit */}
      <section className="mx-auto flex max-w-page flex-col gap-12 px-5 pt-16 md:px-10 lg:flex-row lg:items-start lg:pt-20">
        <figure className="lg:w-5/12">
          <div className="zoom aspect-[3/4] lg:aspect-auto lg:h-[760px]">
            {aboutPhoto && (
              <img
                src={cropCloudinaryUrl(aboutPhoto.image_url, 800, '3:4')}
                srcSet={buildCloudinaryCropSrcSet(aboutPhoto.image_url, ABOUT_WIDTHS, '3:4')}
                sizes="(max-width: 1024px) calc(100vw - 40px), 560px"
                alt="Stevan Garon, photographe et télépilote de drone en Vendée"
                draggable={false}
                loading="eager"
                decoding="async"
                {...fetchPriority('high')}
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <figcaption className="eyebrow flex justify-between gap-4 border-b border-rule py-3.5">
            <span>{profile?.name || 'Stevan Garon'}</span>
            <span>La Chaize-le-Vicomte, Vendée</span>
          </figcaption>
        </figure>

        <div className="flex max-w-[760px] flex-col gap-7 border-t border-rule pt-7 lg:flex-1">
          <p className="text-[clamp(21px,2vw,26px)] leading-snug">
            Je m'appelle Stevan Garon et je capture le mouvement, l'émotion et l'énergie à travers mon objectif. La
            photographie m'accompagne depuis l'enfance ; depuis trois ans, elle est devenue bien plus qu'une passion :
            une véritable vocation.
          </p>
          <p className="text-[17px] leading-relaxed text-mut">
            Au départ, tout a commencé avec un petit appareil et une envie simple : montrer ma vision du monde aux
            autres. Encouragé par mes proches à partager mon regard, j'ai sauté le pas. Aujourd'hui, j'accompagne mes
            clients pour immortaliser leurs plus beaux moments.
          </p>
          <p className="text-[17px] leading-relaxed text-mut">
            Spécialisé dans la photographie de sport, c'est sur le terrain, dans l'action et la vitesse, que je prends
            le plus de plaisir. Mon univers s'étend également à l'événementiel (concerts, théâtre) et aux mariages, sans
            oublier quelques séances de portraits. Mon approche allie une technique maîtrisée à une sensibilité
            artistique pour créer des images authentiques, vibrantes, et riches en émotions.
          </p>
          <blockquote className="mt-4 border-t border-rule pt-8">
            <p className="display text-[clamp(30px,3vw,40px)] italic leading-tight">
              « Pour une fois les photos nous mettent en valeur... Merci merci, c'est trop bien de les avoir ! »
            </p>
            <footer className="eyebrow mt-4">— Jeanne, une cliente ravie</footer>
          </blockquote>
        </div>
      </section>

      {/* Chiffres clés (les valeurs sont dans src/data/content.ts, liste "stats") */}
      <section aria-label="Chiffres clés" className="mx-auto max-w-page px-5 pt-24 md:px-10">
        <div className="flex flex-col border-y border-rule md:flex-row">
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className={`min-w-0 flex-1 py-7 md:px-8 ${index === 0 ? 'md:pl-0' : ''} ${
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
              <p className="mt-3 break-words text-mut">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Services : une liste pleine largeur, la ligne survolée passe en ambre */}
      <section className="mx-auto max-w-page px-5 py-28 md:px-10 lg:py-36">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-rule pb-6">
          <div>
            <p className="eyebrow">
              <span className="text-ink">(02)</span> — Services
            </p>
            <h2 className="display mt-4 text-[clamp(64px,7vw,112px)] leading-[0.9]">Services</h2>
          </div>
          <p className="eyebrow pb-3">{SERVICES.length + 1} prestations</p>
        </div>

        {SERVICES.map((service, index) => (
          <div
            key={service.title}
            className="row-acc flex min-h-[120px] flex-wrap items-center gap-x-8 gap-y-2 border-b border-rule px-3 py-5 md:px-6"
          >
            <span className="eyebrow w-7" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
            <h3 className="display text-[clamp(40px,4vw,56px)] leading-none md:w-[380px]">{service.title}</h3>
            <p className="text-[17px] opacity-80">{service.desc}</p>
          </div>
        ))}

        <div className="flex flex-col gap-10 border-b border-rule px-3 py-10 md:px-6 lg:flex-row lg:items-stretch">
          <div className="flex flex-col justify-between gap-6 lg:w-5/12">
            <div>
              <span className="eyebrow text-ink" aria-hidden="true">
                {String(SERVICES.length + 1).padStart(2, '0')}
              </span>
              <h3 className="display mt-3 text-[clamp(64px,6vw,88px)] leading-none">Drone</h3>
            </div>
            <p className="max-w-[420px] text-[17px] leading-relaxed text-mut">
              Prises de vue aériennes : événements, lieux et paysages vus du ciel
            </p>
            <p className="eyebrow flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-7 bg-ink" />
              Télépilote de drone
            </p>
          </div>
          {dronePhoto && (
            <div className="zoom h-[260px] sm:h-[380px] lg:flex-1">
              <img
                src={optimizeCloudinaryUrl(dronePhoto.image_url, 1200)}
                srcSet={buildCloudinarySrcSet(dronePhoto.image_url, DRONE_WIDTHS)}
                sizes="(min-width: 1024px) 50vw, 100vw"
                alt={buildPhotoAlt(dronePhoto)}
                draggable={false}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          )}
        </div>
      </section>
    </>
  );
}
