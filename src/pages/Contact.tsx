import { useState } from 'react';
import { toTelHref } from '../lib/phone';
import { ArrowRight } from '../components/ui';
import type { Profile } from '../lib/types';

interface ContactProps {
  profile: Profile | null;
}

interface ContactFormData {
  name: string;
  email: string;
  phone: string;
  projectType: string;
  eventDate: string;
  eventLocation: string;
  message: string;
}

// Types de projet proposés dans le formulaire (valeur envoyée, texte affiché)
const PROJECT_TYPES = [
  { value: 'mariage', label: 'Mariage' },
  { value: 'sport', label: 'Sport' },
  { value: 'evenement', label: 'Événement (concert, gala, fête…)' },
  { value: 'portrait', label: 'Portrait' },
  { value: 'drone', label: 'Drone / prise de vue aérienne' },
  { value: 'paysage', label: 'Paysage' },
  { value: 'autre', label: 'Autre' },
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
    data.phone.trim() ? `Téléphone : ${data.phone.trim()}` : '',
    projectLabel ? `Type de projet : ${projectLabel}` : '',
    data.eventDate.trim() ? `Date : ${data.eventDate.trim()}` : '',
    data.eventLocation.trim() ? `Lieu : ${data.eventLocation.trim()}` : '',
  ].filter((line, index) => index < 3 || line !== '');
  const subject = `Demande depuis le site${data.name.trim() ? ` - ${data.name.trim()}` : ''}`;
  // Retours à la ligne au format \r\n, celui attendu dans un lien mailto.
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\r\n'))}`;
}

const initialFormData: ContactFormData = {
  name: '',
  email: '',
  phone: '',
  projectType: '',
  eventDate: '',
  eventLocation: '',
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
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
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
    const trimmedPhone = formData.phone.trim();
    const trimmedProjectType = formData.projectType.trim();
    const trimmedEventDate = formData.eventDate.trim();
    const trimmedEventLocation = formData.eventLocation.trim();
    const trimmedMessage = formData.message.trim();

    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setError('Veuillez renseigner votre nom, votre email et votre message.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Veuillez saisir une adresse e-mail valide.');
      return;
    }

    if (trimmedPhone && !/^[0-9\s+().-]{4,20}$/.test(trimmedPhone)) {
      setError('Veuillez saisir un numéro de téléphone valide.');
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
          phone: trimmedPhone,
          projectType: trimmedProjectType,
          eventDate: trimmedEventDate,
          eventLocation: trimmedEventLocation,
          message: trimmedMessage,
          recipientEmail,
          source: 'site-web',
          _subject: `Nouveau message depuis le site - ${trimmedName}`,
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
                  J’ai bien reçu votre demande et je vous réponds sous 24 h pour en discuter.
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
              <div className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
                <h3 className="display text-[40px] leading-none">Envoyez un message</h3>
                <p className="eyebrow">Réponse sous 24 h</p>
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
                <div className="grid gap-8 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-phone" className={labelClassName}>
                      Votre téléphone (optionnel)
                    </label>
                    <input
                      id="contact-phone"
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      className="field"
                      placeholder="06 12 34 56 78"
                      maxLength={20}
                      autoComplete="tel"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-project-type" className={labelClassName}>
                      Type de projet
                    </label>
                    <select
                      id="contact-project-type"
                      name="projectType"
                      value={formData.projectType}
                      onChange={handleChange}
                      className="contact-select field"
                    >
                      <option value="">Sélectionnez un type</option>
                      {PROJECT_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid gap-8 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-event-date" className={labelClassName}>
                      Date (optionnel)
                    </label>
                    <input
                      id="contact-event-date"
                      type="date"
                      name="eventDate"
                      value={formData.eventDate}
                      onChange={handleChange}
                      className="field"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-event-location" className={labelClassName}>
                      Lieu (optionnel)
                    </label>
                    <input
                      id="contact-event-location"
                      type="text"
                      name="eventLocation"
                      value={formData.eventLocation}
                      onChange={handleChange}
                      className="field"
                      placeholder="La Roche-sur-Yon"
                      maxLength={120}
                      autoComplete="address-level2"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="contact-message" className={labelClassName}>
                    Votre message
                  </label>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={5}
                    value={formData.message}
                    onChange={handleChange}
                    className="field resize-none leading-relaxed"
                    placeholder="Décrivez votre projet..."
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
                  <p className="eyebrow">Réponse sous 24 h</p>
                </div>
              </form>
            </>
          )}
        </div>
      </section>
    </>
  );
}
