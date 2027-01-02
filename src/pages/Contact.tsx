import { useState } from 'react';
import { toTelHref } from '../lib/phone';
import { ArrowRight } from '../components/ui';
import type { Profile } from '../lib/types';

interface ContactProps {
  profile: Profile | null;
}

// Formulaire réduit au strict minimum : qui, comment vous répondre, et quoi.
// Le reste (date, lieu, programme, tarifs...) se règle ensuite par e-mail,
// dans une conversation normale.
interface ContactFormData {
  name: string;
  email: string;
  projectType: string;
  message: string;
}

// « Vous organisez quoi ? » (valeur envoyée, texte du bouton) : un seul clic.
// Reprend les catégories du concept « Déclenchez », complétées pour couvrir
// tous les services (portraits, et « Autre chose » pour le reste).
const PROJECT_TYPES = [
  { value: 'competition', label: 'Une compétition' },
  { value: 'mariage', label: 'Un mariage' },
  { value: 'evenement', label: 'Un événement (gala, concert…)' },
  { value: 'portrait', label: 'Un portrait' },
  { value: 'drone', label: 'Un lieu vu du ciel' },
  { value: 'autre', label: 'Autre chose' },
];

const DEFAULT_EMAIL = 'stevan.garon@gmail.com';

// Lien qui ouvre la messagerie du visiteur avec un e-mail déjà rempli : son
// message et ses coordonnées. Proposé quand l'envoi par le formulaire échoue
// (service d'envoi en panne, connexion coupée...), pour qu'aucune demande ne
// se perde.
function buildMailtoHref(recipient: string, data: ContactFormData): string {
  const projectLabel = PROJECT_TYPES.find((type) => type.value === data.projectType)?.label;
  const lines = [
    data.message.trim().replace(/\r?\n/g, '\r\n'),
    '',
    '---',
    `Nom : ${data.name.trim()}`,
    `E-mail : ${data.email.trim()}`,
    projectLabel ? `Type de projet : ${projectLabel}` : '',
  ].filter((line, index) => index < 3 || line !== '');
  const subject = `Demande depuis le site${data.name.trim() ? ` - ${data.name.trim()}` : ''}`;
  // Retours à la ligne au format \r\n, celui attendu dans un lien mailto.
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\r\n'))}`;
}

// Objet de l'e-mail reçu, ex : « Un mariage — Marie Dupont »
function buildSubject(name: string, projectType: string): string {
  const projectLabel = PROJECT_TYPES.find((type) => type.value === projectType)?.label;
  return `${projectLabel ?? 'Nouveau message'} — ${name}`;
}

const initialFormData: ContactFormData = {
  name: '',
  email: '',
  projectType: '',
  message: '',
};

export function Contact({ profile }: ContactProps) {
  const [submitted, setSubmitted] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // true quand le service d'envoi a échoué : on propose alors l'envoi par e-mail
  const [sendFailed, setSendFailed] = useState(false);
  const [formData, setFormData] = useState<ContactFormData>(initialFormData);
  // Champ piège invisible : seuls les robots de spam le remplissent. C'est la
  // protection anti-spam du formulaire (l'ancien code reCAPTCHA, jamais
  // activé, a été retiré).
  const [honeypot, setHoneypot] = useState('');

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSendFailed(false);

    // Champ piège rempli = robot : on fait comme si l'envoi avait réussi,
    // sans rien envoyer.
    if (honeypot.trim() !== '') {
      setSubmitted(true);
      setFormData(initialFormData);
      setHoneypot('');
      return;
    }

    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();
    const trimmedProjectType = formData.projectType.trim();
    const trimmedMessage = formData.message.trim();

    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setError('Veuillez renseigner votre nom, votre email et votre message.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }

    if (trimmedMessage.length > 2000) {
      setError('Votre message est trop long. Veuillez limiter votre demande à 2000 caractères.');
      return;
    }

    setIsSending(true);

    try {
      const recipientEmail = profile?.email || DEFAULT_EMAIL;
      const response = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(recipientEmail)}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          projectType: trimmedProjectType,
          message: trimmedMessage,
          recipientEmail,
          source: 'site-web',
          // Objet de l'e-mail reçu : type de projet et nom d'un coup d'œil. Répondre à l'e-mail écrit directement à la personne
          // (_replyto) : la suite se fait dans une conversation normale.
          _subject: buildSubject(trimmedName, trimmedProjectType),
          _replyto: trimmedEmail,
          _captcha: 'false',
          _template: 'table',
          _honeypot: honeypot,
        }),
      });

      if (!response.ok) {
        throw new Error('Le service d’envoi a refusé la requête.');
      }

      setSubmitted(true);
      setFormData(initialFormData);
      setHoneypot('');
    } catch (err) {
      console.error('Contact form error:', err);
      // Le message tapé est conservé dans le formulaire : le visiteur peut
      // réessayer, ou l'envoyer depuis sa messagerie avec le bouton proposé.
      setSendFailed(true);
      setError('L’envoi du message a échoué. Vous pouvez réessayer, ou m’envoyer le même message depuis votre messagerie :');
    } finally {
      setIsSending(false);
    }
  };

  // Style des champs : un simple filet sous chaque champ (classe "field"
  // dans index.css), aux couleurs du thème clair ou sombre.
  const labelClassName = 'eyebrow mb-1 block';
  const email = profile?.email || DEFAULT_EMAIL;

  return (
    <>
      {/* En-tête */}
      <section className="mx-auto max-w-page px-5 pt-10 md:px-10 lg:pt-14">
        <p className="eyebrow">
          <span className="text-ink">(01)</span> — Contact
        </p>
        <h1 className="display mt-4 text-[clamp(64px,10vw,160px)] leading-[0.88]">Travaillons ensemble</h1>
        <p className="mt-6 max-w-[640px] text-xl leading-relaxed text-mut">
          Disponible pour vos projets photographiques. N'hésitez pas à me contacter pour discuter de vos besoins.
        </p>
      </section>

      <section className="mx-auto flex max-w-page flex-col gap-12 px-5 pb-24 pt-16 md:px-10 lg:flex-row lg:items-start lg:pb-36 lg:pt-20">
        {/* Coordonnées */}
        <div className="border-t border-rule pt-7 lg:w-5/12">
          <h2 className="display text-[clamp(40px,4vw,56px)] leading-none">Parlons de votre projet</h2>
          <p className="mt-5 max-w-[480px] text-[17px] leading-relaxed text-mut">
            Que vous ayez besoin d'un portrait, d'une couverture d'événement, ou de photos artistiques, je suis là pour
            créer avec vous des images qui vous ressemblent.
          </p>

          <dl className="mt-10 border-t border-rule">
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-rule py-5">
              <dt className="eyebrow w-[170px] pt-0.5">Email</dt>
              <dd className="min-w-0 flex-1">
                <a href={`mailto:${email}`} className="link-u break-all">
                  {email}
                </a>
              </dd>
            </div>
            {profile?.phone && (
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-rule py-5">
                <dt className="eyebrow w-[170px] pt-0.5">Téléphone</dt>
                <dd className="min-w-0 flex-1">
                  <a href={toTelHref(profile.phone)} className="link-u">
                    {profile.phone}
                  </a>
                </dd>
              </div>
            )}
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-rule py-5">
              <dt className="eyebrow w-[170px] pt-0.5">Localisation</dt>
              <dd className="min-w-0 flex-1">{profile?.location || 'La Chaize-le-Vicomte'}</dd>
            </div>
            {/* Zone d'intervention : un simple lien ouvre Google Maps seulement
                si la personne le souhaite (pas de carte intégrée, qui se
                chargerait avant tout consentement). */}
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-rule py-5">
              <dt className="eyebrow w-[170px] pt-0.5">Zone d'intervention</dt>
              <dd className="min-w-0 flex-1 leading-relaxed">
                La Chaize-le-Vicomte, La Roche-sur-Yon, Fontenay-le-Comte et toute la Vendée. Déplacements possibles
                au-delà sur demande.
              </dd>
            </div>
          </dl>
          <a
            href="https://www.google.com/maps/search/?api=1&query=La+Chaize-le-Vicomte%2C+Vend%C3%A9e"
            target="_blank"
            rel="noopener noreferrer"
            className="link-u mt-7 inline-flex items-center gap-3 py-1.5 font-medium"
          >
            Voir sur Google Maps
            <ArrowRight />
          </a>
        </div>

        {/* Formulaire */}
        <div className="border border-rule p-6 sm:p-10 lg:flex-1">
          {submitted ? (
            <div role="status" aria-live="polite" className="flex min-h-[520px] flex-col justify-between gap-10">
              <p className="eyebrow flex items-center gap-3 text-ink">
                <span aria-hidden="true" className="h-2 w-2 bg-ink" />
                Message envoyé
              </p>
              <div>
                <h3 className="display text-[clamp(48px,5vw,72px)] leading-[0.95]">
                  Message envoyé !
                  <br />
                  <em className="text-ink">Merci.</em>
                </h3>
                <p className="mt-6 max-w-[460px] text-lg leading-relaxed text-mut">
                  J’ai bien reçu votre demande. Je vous réponds sous 24 h par e-mail, et on affine tout ensemble.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="link-u self-start py-1.5 font-medium"
              >
                Envoyer un autre message
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <h3 className="display text-[40px] leading-none">Envoyez un message</h3>
                <p className="mt-3 text-[15px] text-mut">Le strict minimum. Le reste, on en parle par e-mail.</p>
              </div>
              <form onSubmit={handleSubmit} className="flex flex-col gap-8">
                <div
                  aria-hidden="true"
                  style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }}
                >
                  <label htmlFor="website">Ne pas remplir ce champ</label>
                  <input
                    type="text"
                    id="website"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>
                <div className="grid gap-8 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-name" className={labelClassName}>
                      Votre nom
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      className="field"
                      placeholder="Jean Dupont"
                      required
                      maxLength={100}
                      autoComplete="name"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className={labelClassName}>
                      Votre email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className="field"
                      placeholder="jean@example.com"
                      required
                      maxLength={254}
                      autoComplete="email"
                    />
                  </div>
                </div>

                {/* Type de projet : un seul clic sur un bouton (de vrais boutons
                    radio, utilisables au clavier avec les flèches) */}
                <fieldset>
                  <legend className="eyebrow mb-3">Vous organisez quoi ? (optionnel)</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {PROJECT_TYPES.map((type) => (
                      <label key={type.value} className="relative">
                        <input
                          type="radio"
                          name="projectType"
                          value={type.value}
                          checked={formData.projectType === type.value}
                          onChange={handleChange}
                          className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                        <span className="flex min-h-[44px] items-center border border-rule px-4 text-[15px] transition-colors peer-checked:border-acc peer-checked:bg-acc peer-checked:text-[#121212] peer-hover:border-fg peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ink)]">
                          {type.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="contact-message" className={labelClassName}>
                    Votre projet en deux mots
                  </label>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={3}
                    value={formData.message}
                    onChange={handleChange}
                    className="field resize-none leading-relaxed"
                    placeholder="Ex : un tournoi de judo en mars, un mariage à La Roche-sur-Yon…"
                    required
                    maxLength={2000}
                  />
                </div>
                {error && (
                  <div role="alert" aria-live="assertive" className="text-error border border-current px-5 py-4 text-sm">
                    <p>{error}</p>
                    {sendFailed && (
                      <a
                        href={buildMailtoHref(email, formData)}
                        className="btn-acc mt-4 min-h-[48px] px-5 text-sm"
                      >
                        Envoyer par e-mail
                      </a>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-6">
                  <button type="submit" disabled={isSending} className="btn-acc">
                    <span>{isSending ? 'Envoi en cours...' : 'Envoyer'}</span>
                    <ArrowRight />
                  </button>
                  <p className="eyebrow">Réponse sous 24 h, par e-mail</p>
                </div>
              </form>
            </>
          )}
        </div>
      </section>
    </>
  );
}
