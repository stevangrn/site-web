import { useEffect } from 'react';
import { Mail, Phone, MapPin } from 'lucide-react';
import { toTelHref } from '../lib/phone';
import type { Profile } from '../lib/types';

interface MentionsLegalesProps {
  profile: Profile | null;
}

// Page obligatoire pour un site professionnel en France (article 6-III de la
// loi n°2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique,
// dite "LCEN"). Les informations ci-dessous reflètent la situation réelle du
// site : édité par un particulier, sans structure juridique immatriculée à
// ce jour (donc pas de numéro SIRET, RCS ou de TVA intracommunautaire).
//
// Si un statut juridique est créé plus tard (auto-entreprise, société...),
// il faudra compléter la section "Éditeur du site" avec le numéro SIRET,
// la forme juridique, et le cas échéant le capital social et le numéro de
// TVA intracommunautaire.
export function MentionsLegales({ profile }: MentionsLegalesProps) {
  const name = profile?.name || 'Stevan Garon';
  const email = profile?.email || 'stevan.garon@gmail.com';
  const phone = profile?.phone || '06 27 24 56 73';
  const location = profile?.location || 'La Chaize-le-Vicomte, Vendée, France';

  // Arrivée par le lien "Politique de confidentialité" (adresse se terminant
  // par #confidentialite) : on fait défiler jusqu'à cette section.
  useEffect(() => {
    if (window.location.hash === '#confidentialite') {
      document.getElementById('confidentialite')?.scrollIntoView();
    }
  }, []);

  return (
    <>
      {/* En-tête */}
      <section className="mx-auto max-w-page px-5 pt-10 md:px-10 lg:pt-14">
        <p className="eyebrow">
          <span className="text-ink">(i)</span> — Informations légales
        </p>
        <h1 className="display mt-4 text-[clamp(64px,10vw,160px)] leading-[0.88]">Mentions légales</h1>
        <p className="mt-6 max-w-[640px] text-lg leading-relaxed text-mut">
          Conformément à la loi n°2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique.
        </p>
      </section>

      {/* Content */}
      <section className="mx-auto max-w-page px-5 pb-24 pt-16 md:px-10 lg:pb-32">
        <div className="max-w-3xl space-y-14 leading-relaxed text-mut">
          {/* Éditeur du site */}
          <div>
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">
              Éditeur du site
            </h2>
            <p>
              Le site <span className="text-fg">stevangaron.fr</span> est
              édité à titre individuel par :
            </p>
            <div className="mt-4 space-y-3 border border-rule p-6">
              <p className="text-fg">{name}</p>
              <div className="flex items-center gap-3">
                <MapPin className="h-4 w-4 shrink-0 text-ink" />
                <span>{location}</span>
              </div>
              <div className="flex items-center gap-3">
                <Mail className="h-4 w-4 shrink-0 text-ink" />
                <a href={`mailto:${email}`} className="link-u">
                  {email}
                </a>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="h-4 w-4 shrink-0 text-ink" />
                <a href={toTelHref(phone)} className="link-u">
                  {phone}
                </a>
              </div>
            </div>
            <p className="mt-4 text-sm text-mut">
              Cette activité de photographie est exercée à titre individuel et n'est, à ce
              jour, rattachée à aucune structure juridique immatriculée (pas de numéro SIRET,
              de numéro RCS, ni de numéro de TVA intracommunautaire).
            </p>
          </div>

          {/* Directeur de la publication */}
          <div>
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">
              Directeur de la publication
            </h2>
            <p>{name}, également éditeur du site (coordonnées ci-dessus).</p>
          </div>

          {/* Hébergement */}
          <div>
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">Hébergement</h2>
            <p>Le site est hébergé par :</p>
            <div className="mt-4 space-y-1 border border-rule p-6">
              <p className="text-fg">GitHub, Inc.</p>
              <p>88 Colin P Kelly Jr Street</p>
              <p>San Francisco, CA 94107</p>
              <p>États-Unis</p>
              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className="link-u mt-2 inline-block text-fg"
              >
                github.com
              </a>
            </div>
          </div>

          {/* Propriété intellectuelle */}
          <div>
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">
              Propriété intellectuelle
            </h2>
            <p>
              L'ensemble des photographies, textes, logos et éléments graphiques présents sur
              ce site sont la propriété exclusive de {name}, sauf mention contraire. Toute
              reproduction, représentation, modification ou diffusion, totale ou partielle, de
              ce site ou de son contenu, par quelque procédé que ce soit, est interdite sans
              autorisation écrite préalable.
            </p>
          </div>

          {/* Politique de confidentialité — id utilisé par les liens
              "Politique de confidentialité" (scroll-mt : laisse la place de
              la barre de navigation fixe en haut de l'écran). */}
          <div id="confidentialite" className="scroll-mt-24">
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">
              Politique de confidentialité
            </h2>
            <p>
              Cette politique décrit les informations personnelles collectées sur le site
              <span className="text-fg"> stevangaron.fr</span> et la manière
              dont elles sont utilisées.
            </p>
            <div className="mt-4 space-y-3 text-sm">
              <p>
                <span className="font-medium text-fg">Données collectées :</span>{' '}
                lorsque vous utilisez le formulaire de contact, je peux recueillir votre nom,
                votre adresse e-mail, votre numéro de téléphone, le type de projet, la date et
                le lieu de l'événement (ces trois derniers seulement si vous les renseignez)
                ainsi que votre message. Ces informations sont uniquement utilisées pour
                répondre à votre demande.
              </p>
              <p>
                <span className="font-medium text-fg">Finalités :</span>{' '}
                les données sont traitées pour permettre la prise de contact, la préparation
                d’une réponse personnalisée et, si nécessaire, la mise en place d’un projet
                photographique.
              </p>
              <div>
                <p>
                  <span className="font-medium text-fg">Prestataires et services tiers :</span>{' '}
                  le site s’appuie sur les services suivants, qui peuvent recevoir votre adresse IP
                  lors de votre visite :
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>
                    <span className="text-fg">FormSubmit</span> (formsubmit.co,
                    États-Unis) : transmet les messages du formulaire de contact à mon adresse e-mail ;
                  </li>
                  <li>
                    <span className="text-fg">Cloudinary</span> (États-Unis) :
                    héberge et diffuse les photographies du site ;
                  </li>
                  <li>
                    <span className="text-fg">Google</span> (États-Unis) : fournit,
                    uniquement si vous l’acceptez, l’outil de mesure d’audience Google Tag Manager ;
                  </li>
                  <li>
                    <span className="text-fg">GitHub</span> (États-Unis) : héberge
                    le site (voir «&nbsp;Hébergement&nbsp;» ci-dessus).
                  </li>
                </ul>
                <p className="mt-2">
                  Ces prestataires étant établis aux États-Unis, vos données peuvent y être
                  transférées. Aucune donnée personnelle n’est vendue ou cédée à des fins
                  commerciales.
                </p>
              </div>
              <p>
                <span className="font-medium text-fg">Cookies et stockage local :</span>{' '}
                ce site n’utilise pas de cookies de suivi publicitaires. Un stockage local de
                votre navigateur est utilisé pour mémoriser votre préférence de thème (clair ou
                sombre) et votre choix concernant les cookies. Google Tag Manager n’est chargé
                qu’après votre accord. Vous pouvez modifier ce choix à tout moment grâce au lien
                «&nbsp;Gérer les cookies&nbsp;» en bas de chaque page.
              </p>
              <p>
                <span className="font-medium text-fg">Conservation :</span>{' '}
                les données sont conservées le temps strictement nécessaire au traitement de
                votre demande, puis supprimées ou anonymisées, sauf obligation légale ou besoin
                de conservation pour la preuve d’une relation commerciale.
              </p>
              <p>
                <span className="font-medium text-fg">Vos droits :</span>{' '}
                vous pouvez à tout moment demander l’accès, la correction, la suppression ou la
                limitation du traitement de vos données personnelles. Vous pouvez également
                retirer votre consentement ou introduire une réclamation auprès de la CNIL si
                vous estimez que vos droits ne sont pas respectés.
              </p>
              <p>
                <span className="font-medium text-fg">Contact :</span>{' '}
                pour exercer vos droits ou pour toute question relative à cette politique,
                vous pouvez me contacter à{' '}
                {/* Souligné : un lien au milieu d'une phrase ne doit pas se
                    distinguer uniquement par sa couleur (accessibilité). */}
                <a
                  href={`mailto:${email}`}
                  className="text-fg underline decoration-[var(--ink)] underline-offset-4"
                >
                  {email}
                </a>
                .
              </p>
            </div>
          </div>

          {/* Crédits */}
          <div>
            <h2 className="display mb-4 border-t border-rule pt-6 text-[40px] leading-none text-fg">Crédits</h2>
            <p>Conception et développement du site : {name}.</p>
          </div>
        </div>
      </section>
    </>
  );
}
