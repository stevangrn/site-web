/* atelier.js — le mode créateur : préparer et publier les surprises */
'use strict';

(() => {
  const { h, store } = AV;
  const app = document.getElementById('app');
  const API = store.get('apiBase') || 'https://api.github.com';
  const YEAR_NOW = AV.parisToday().y;
  const DEFAULT_REMINDER = '🎄 Pense à ouvrir ta case du jour !';
  const DEFAULT_NOTIF = 'Ta case du jour t\'attend ❤️';
  const ACCUEIL = 'accueil.json';
  const EMOJIS = ['💆‍♀️', '🥐', '🍝', '🎬', '🛁', '🍫', '💐', '📸', '🤗', '🌙', '🎁', '❤️'];
  const IDEAS = [
    ['💆‍♀️', 'un massage de 30 minutes'], ['🥐', 'un petit-déj au lit'], ['🍝', 'un resto en amoureux'],
    ['🎬', 'une soirée film, c\'est toi qui choisis'], ['🛁', 'un bain tout préparé'], ['🤗', 'des câlins à volonté'],
    ['📸', 'une séance photo rien que pour toi'], ['🍫', 'ton dessert préféré'], ['🌙', 'une soirée sans écrans, rien que nous'],
    ['❤️', 'un joker fin de dispute'],
  ];

  let cfg = store.get('atelier');
  let gh = null, config = null, key = null, manifest = null, accueil = null;

  // ---------------------------------------------------------------- GitHub
  const encPath = p => p.split('/').map(encodeURIComponent).join('/');
  const joinPath = (dir, rel) => {
    const d = String(dir || '').replace(/^\/+|\/+$/g, '');
    return d ? d + '/' + rel : rel;
  };

  class GH {
    constructor(c) { this.c = c; this.base = `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`; }
    async req(method, path, body, accept) {
      let r;
      try {
        r = await fetch(API + path, {
          method, cache: 'no-store',
          headers: {
            Authorization: `Bearer ${this.c.token}`,
            Accept: accept || 'application/vnd.github+json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        throw new Error('Impossible de joindre GitHub. Vérifie ta connexion internet.');
      }
      if (r.ok) return accept && accept.includes('raw') ? r : (r.status === 204 ? null : r.json());
      let msg = '';
      try { msg = (await r.json()).message || ''; } catch { /* pas de JSON */ }
      const err = new Error(
        r.status === 401 ? 'GitHub refuse ce token : vérifie qu\'il est bien copié en entier et qu\'il n\'a pas expiré.'
          : r.status === 403 ? (/rate limit/i.test(msg) ? 'GitHub demande de patienter un peu (trop de requêtes). Réessaie dans quelques minutes.'
            : 'Ce token n\'a pas le droit d\'écrire dans ce repo. Donne-lui la permission « Contents : Read and write ».')
            : r.status === 404 ? 'Introuvable sur GitHub.'
              : `GitHub a répondu une erreur ${r.status}${msg ? ' : ' + msg : ''}.`);
      err.status = r.status;
      throw err;
    }
    path(rel) { return joinPath(this.c.dir, rel); }
    // Lit un fichier du repo. Le contenu voyage en base64 dans du JSON (jamais en binaire brut,
    // que certains VPN ou antivirus abîment au passage) ; au-delà de 1 Mo, via l'API des blobs.
    async read(rel, abs = false) {
      let meta;
      try {
        meta = await this.req('GET', `${this.base}/contents/${encPath(abs ? rel : this.path(rel))}?ref=${encodeURIComponent(this.c.branch)}`);
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
      if (!meta || Array.isArray(meta)) return null;
      if (meta.encoding === 'base64' && meta.content) return AV.fromB64(meta.content.replace(/\s/g, ''));
      if (meta.size === 0) return new Uint8Array(0);
      const blob = await this.req('GET', `${this.base}/git/blobs/${meta.sha}`);
      return AV.fromB64(String(blob.content || '').replace(/\s/g, ''));
    }
    // Un seul commit pour tous les fichiers (bytes === null : suppression)
    async commit(files, message, onProgress) {
      const entries = [];
      let i = 0;
      const toUpload = files.filter(f => f.bytes).length;
      for (const f of files) {
        const fp = f.abs ? f.path : this.path(f.path);
        if (f.bytes === null) { entries.push({ path: fp, mode: '100644', type: 'blob', sha: null }); continue; }
        onProgress && onProgress(`Envoi ${++i}/${toUpload}…`);
        const blob = await this.req('POST', `${this.base}/git/blobs`, { content: AV.toB64(f.bytes), encoding: 'base64' });
        entries.push({ path: fp, mode: '100644', type: 'blob', sha: blob.sha });
      }
      onProgress && onProgress('Publication…');
      const branch = encPath(this.c.branch);
      for (let attempt = 0; attempt < 6; attempt++) {
        const ref = await this.req('GET', `${this.base}/git/ref/heads/${branch}?t=${Date.now()}`);
        let parent = ref.object.sha;
        // Juste après une publication, GitHub peut encore renvoyer l'ancienne version de la branche :
        // on repart alors de notre propre dernier commit.
        if (this.lastHead && parent !== this.lastHead && Date.now() - this.lastAt < 120000 && attempt % 2 === 0) parent = this.lastHead;
        const pc = await this.req('GET', `${this.base}/git/commits/${parent}`);
        const tree = await this.req('POST', `${this.base}/git/trees`, { base_tree: pc.tree.sha, tree: entries });
        const c = await this.req('POST', `${this.base}/git/commits`, { message, tree: tree.sha, parents: [parent] });
        try {
          await this.req('PATCH', `${this.base}/git/refs/heads/${branch}`, { sha: c.sha });
          this.lastHead = c.sha; this.lastAt = Date.now();
          return c.sha;
        } catch (e) {
          if (e.status === 422 && attempt < 5) { // la branche a bougé, ou GitHub n'est pas encore à jour : on patiente
            onProgress && onProgress('GitHub met à jour, nouvel essai…');
            await AV.sleep(1200 * (attempt + 1));
            continue;
          }
          if (e.status === 422) e.message = 'GitHub n\'a pas accepté la publication (la branche a changé entre-temps). Attends une minute et republie.';
          throw e;
        }
      }
    }
  }

  // ---------------------------------------------------------------- démarrage
  async function boot() {
    if (!cfg || !cfg.token) return screenConnect();
    loading('Connexion à GitHub…');
    try { await connect(); } catch (e) { console.error(e); screenConnect(errText(e, 'Connexion impossible')); }
  }

  async function connect() {
    gh = new GH(cfg);
    try {
      await gh.req('GET', gh.base);
    } catch (e) {
      if (e.status === 404) throw new Error(`Je ne trouve pas le repo « ${cfg.owner}/${cfg.repo} ». Vérifie son nom, et que le token y a bien accès.`);
      throw e;
    }
    try {
      await gh.req('GET', `${gh.base}/git/ref/heads/${encPath(cfg.branch)}`);
    } catch (e) {
      if (e.status === 404) throw new Error(`La branche « ${cfg.branch} » n'existe pas dans ce repo.`);
      throw e;
    }
    // Retrouver le dossier du calendrier dans le repo (racine, ou public/ pour un site avec build)
    if (!(await gh.read('atelier.html'))) {
      const base = String(cfg.dir || '').split('/').filter(Boolean).pop() || 'avent';
      for (const cand of [base, `public/${base}`, `static/${base}`, `docs/${base}`, `src/public/${base}`]) {
        if (cand === cfg.dir) continue;
        const probe = new GH({ ...cfg, dir: cand });
        if (await probe.read('atelier.html')) {
          cfg = { ...cfg, dir: cand };
          store.set('atelier', cfg);
          gh = probe;
          break;
        }
      }
    }
    const raw = await gh.read(AV.paths.config);
    if (!raw) {
      const hasIndex = !!(await gh.read('index.html'));
      return screenCreate(hasIndex);
    }
    config = JSON.parse(AV.td.decode(raw));
    const saved = store.get('key');
    if (saved) {
      try { const k = await AV.importKey(saved); if (await AV.checkKey(k, config)) key = k; } catch { /* rien */ }
    }
    if (!key) return screenUnlock();
    await loadManifest();
    await ensureAccueil();
    screenBoard();
  }

  // Fichier public (non chiffré) lu par l'écran verrouillé : expéditeur, monogramme, notifications
  async function readAccueil() {
    const b = await gh.read(ACCUEIL);
    try { return b ? JSON.parse(AV.td.decode(b)) : null; } catch { return null; }
  }
  function buildAccueil(m, prev) {
    prev = prev || {};
    return {
      v: 1,
      vapid: prev.vapid || undefined,
      from: (m.fromName || '').trim(),
      monogramme: ((m.herName || '').trim().charAt(0) || '').toUpperCase(),
      texte: (m.notifText || '').trim() || DEFAULT_NOTIF,
      jours: prev.jours || {},
    };
  }
  const accueilFile = a => ({ path: ACCUEIL, bytes: AV.te.encode(JSON.stringify(a, null, 2)) });
  async function ensureAccueil() {
    accueil = await readAccueil();
    if (accueil) return;
    accueil = buildAccueil(manifest, {});
    try { await gh.commit([accueilFile(accueil)], 'Calendrier de l\'Avent : écran verrouillé'); } catch { /* sera écrit à la prochaine publication */ }
  }

  async function loadManifest() {
    const b = await readEncrypted(AV.paths.manifest, Date.now());
    manifest = b ? JSON.parse(AV.td.decode(b)) : { days: {} };
    manifest.days = manifest.days || {};
    return manifest;
  }

  function siteURL() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
  async function icsFile(m) {
    return { path: AV.paths.ics, bytes: AV.te.encode(AV.buildICS({ url: siteURL(), summary: m.reminderText || DEFAULT_REMINDER, year: config.year, host: location.hostname })) };
  }

  // ---------------------------------------------------------------- composants
  function loading(msg) { AV.put(app, h('p', { class: 'chargement' }, msg)); }
  function field(label, input, hint) {
    return h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, label), input, hint ? h('span', { class: 'champ-aide' }, hint) : null);
  }
  function input(props) { return h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...props }); }
  function errorBox() { return h('p', { class: 'erreur', role: 'alert' }); }
  let toastTimer;
  function toast(msg, long) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visible'), long ? 5000 : 2800);
  }
  async function busy(btn, label, fn) {
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = label;
    try { return await fn(t => { btn.textContent = t; }); } finally { btn.disabled = false; btn.textContent = old; }
  }

  // ---------------------------------------------------------------- écran : connexion GitHub
  function screenConnect(error) {
    const c = cfg || {};
    const guessDir = location.pathname.replace(/[^/]*$/, '').replace(/^\/+|\/+$/g, '') || 'avent';
    const owner = input({ value: c.owner || 'stevangrn', placeholder: 'stevangrn' });
    const repo = input({ value: c.repo || 'site-web', placeholder: 'site-web' });
    const branch = input({ value: c.branch || 'main', placeholder: 'main' });
    const dir = input({ value: c.dir ?? guessDir, placeholder: 'avent' });
    const token = input({ type: 'password', value: c.token || '', placeholder: 'github_pat_…' });
    const err = errorBox();
    if (error) err.textContent = error;
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Se connecter');
    const form = h('form', { class: 'carte' },
      h('h2', {}, 'Connexion à ton repo'),
      h('p', { class: 'texte' }, 'L\'atelier publie tes surprises directement dans le repo GitHub de ton site. Tout est chiffré avec votre code secret avant l\'envoi.'),
      field('Ton identifiant GitHub', owner),
      field('Nom du repo du site', repo),
      field('Branche', branch, 'Souvent « main », parfois « master » ou « gh-pages ».'),
      field('Dossier du calendrier dans le repo', dir, 'Le dossier qui contient index.html et atelier.html. Pour un site avec build : « public/avent ». Je le retrouve tout seul s\'il est ailleurs.'),
      field('Token GitHub', token, 'Il reste uniquement sur cet appareil.'),
      h('details', { class: 'aide' },
        h('summary', {}, 'Créer le token (2 minutes)'),
        h('ol', {},
          h('li', {}, 'Ouvre ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'github.com/settings/personal-access-tokens/new'), '.'),
          h('li', {}, 'Nom : « calendrier ». Expiration : une date après Noël.'),
          h('li', {}, 'Repository access : « Only select repositories », puis choisis le repo de ton site.'),
          h('li', {}, 'Permissions → Repository permissions → Contents : « Read and write ».'),
          h('li', {}, 'Clique sur « Generate token », copie-le et colle-le ici.'))),
      btn, err);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      const next = {
        owner: owner.value.trim(), repo: repo.value.trim(), branch: branch.value.trim() || 'main',
        dir: dir.value.trim().replace(/^\/+|\/+$/g, ''), token: token.value.trim(),
      };
      if (!next.owner || !next.repo || !next.token) { err.textContent = 'Remplis au moins l\'identifiant, le repo et le token.'; return; }
      cfg = next;
      store.set('atelier', cfg);
      await busy(btn, 'Connexion…', async () => {
        try { await connect(); } catch (ex) { err.textContent = errText(ex, 'Ça n\'a pas marché'); }
      });
    });
    AV.put(app, header('L\'atelier', 'Ici, tu prépares ses surprises.'), form);
  }

  function header(title, sub, extra) {
    return h('header', { class: 'entete' }, h('h1', { class: 'titre' }, title), sub ? h('p', { class: 'sous-titre' }, sub) : null, extra || null);
  }

  // ---------------------------------------------------------------- écran : création du calendrier
  function screenCreate(hasIndex) {
    const her = input({ placeholder: 'Son prénom ou son surnom', autocapitalize: 'words' });
    const me = input({ value: 'Stevan', placeholder: 'Ton prénom', autocapitalize: 'words' });
    const phone = input({ type: 'tel', placeholder: '06 12 34 56 78', autocomplete: 'tel' });
    const code = input({ placeholder: '6 chiffres', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const code2 = input({ placeholder: 'Les mêmes 6 chiffres', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const notif = input({ value: DEFAULT_NOTIF, autocapitalize: 'sentences', spellcheck: 'true' });
    const reminder = input({ value: DEFAULT_REMINDER, autocapitalize: 'sentences', spellcheck: 'true' });
    const err = errorBox();
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Créer le calendrier');
    const form = h('form', { class: 'carte' },
      h('h2', {}, 'Nouveau calendrier'),
      hasIndex ? null : h('p', { class: 'alerte' }, `Je ne trouve pas index.html dans le dossier « ${cfg.dir || '(racine)'} » du repo. Vérifie que tu as bien envoyé le dossier du calendrier, sinon sa page ne s'affichera pas.`),
      field('Pour qui ?', her, 'Affiché en titre : « L\'Avent de … »'),
      field('De la part de', me),
      field('Ton numéro (facultatif)', phone, 'Quand elle utilise un bon, elle pourra te prévenir par SMS en un geste.'),
      field('Code secret (6 chiffres)', code, 'Elle le tapera sur le clavier façon iPhone, à chaque visite.'),
      field('Confirme le code', code2),
      field('Message de l\'écran verrouillé', notif, 'Affiché comme une notification de ta part, avant le code (donc visible sans le code). Tu pourras en mettre un différent chaque jour.'),
      field('Texte du rappel de 10h', reminder),
      btn, err,
      h('p', { class: 'petit' }, 'Le code ne pourra plus être changé ensuite sans tout recommencer.'));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      if (!her.value.trim()) { err.textContent = 'Indique son prénom.'; return; }
      if (!/^\d{6}$/.test(code.value.trim())) { err.textContent = 'Le code doit faire exactement 6 chiffres.'; return; }
      if (code.value.trim() !== code2.value.trim()) { err.textContent = 'Les deux codes ne sont pas identiques.'; return; }
      await busy(btn, 'Création…', async progress => {
        try {
          const salt = AV.toB64(crypto.getRandomValues(new Uint8Array(16)));
          const kdf = { salt, iterations: 310000 };
          const k = await AV.deriveKey(code.value, kdf);
          const verifier = AV.toB64(await AV.encryptJSON(k, { ok: 'avent', at: new Date().toISOString() }));
          const conf = { v: 1, year: YEAR_NOW, kdf, verifier };
          const m = {
            v: 1, herName: her.value.trim(), fromName: me.value.trim(), fromPhone: phone.value.trim(),
            reminderText: reminder.value.trim() || DEFAULT_REMINDER, notifText: notif.value.trim() || DEFAULT_NOTIF,
            days: {}, updatedAt: new Date().toISOString(),
          };
          const acc = buildAccueil(m, {});
          config = conf; key = k;
          await gh.commit([
            { path: AV.paths.config, bytes: AV.te.encode(JSON.stringify(conf, null, 2)) },
            { path: AV.paths.manifest, bytes: await AV.encryptJSON(k, m) },
            await icsFile(m),
            accueilFile(acc),
          ], 'Calendrier de l\'Avent : création', progress);
          accueil = acc;
          store.set('key', await AV.exportKey(k));
          manifest = m;
          toast('Calendrier créé ! Ajoute maintenant la surprise du 1er.', true);
          screenBoard();
        } catch (ex) {
          config = null; key = null;
          err.textContent = errText(ex, 'Ça n\'a pas marché');
        }
      });
    });
    AV.put(app, header('L\'atelier', 'Dernière étape avant les surprises.'), form);
  }

  // ---------------------------------------------------------------- écran : déverrouillage
  function screenUnlock() {
    const code = input({ placeholder: 'Votre code à 6 chiffres', enterkeyhint: 'go', inputmode: 'numeric', maxlength: '6' });
    const err = errorBox();
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Ouvrir l\'atelier');
    const form = h('form', { class: 'carte' },
      h('h2', {}, 'Le code secret'),
      h('p', { class: 'texte' }, 'Le même que celui que tu lui donnes. Il sert à chiffrer et déchiffrer les surprises.'),
      code, btn, err,
      h('button', { class: 'lien', type: 'button', onclick: () => screenConnect() }, 'Changer de repo ou de token'));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      await busy(btn, 'Vérification…', async () => {
        const k = await AV.deriveKey(code.value, config.kdf);
        if (!(await AV.checkKey(k, config))) { err.textContent = 'Ce n\'est pas le bon code.'; return; }
        key = k;
        store.set('key', await AV.exportKey(k));
        try { await loadManifest(); await ensureAccueil(); screenBoard(); } catch (ex) { console.error('Ouverture de l\'atelier', ex); err.textContent = errText(ex, 'L\'atelier ne s\'ouvre pas'); }
      });
    });
    AV.put(app, header('L\'atelier', null), form);
    code.focus();
  }

  // ---------------------------------------------------------------- écran : les 24 jours
  function screenBoard() {
    window.onbeforeunload = null;
    const up = AV.unlockedUpTo(config.year);
    const filled = Object.keys(manifest.days).length;
    const grid = h('div', { class: 'jours' });
    for (let d = 1; d <= 24; d++) {
      const info = manifest.days[d] || manifest.days[String(d)];
      const n = info ? info.n || 1 : 0;
      const wd = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(config.year, 11, d, 12)));
      AV.add(grid, h('button', {
        class: ['jour', n ? 'rempli' : 'vide', d <= up ? 'visible' : '', d === up ? 'aujourdhui' : '', d === 24 ? 'final' : ''].filter(Boolean).join(' '),
        type: 'button', onclick: () => screenDay(d),
        'aria-label': `${AV.dateLabel(d, config.year)} : ${n ? n + ' surprise' + (n > 1 ? 's' : '') : 'vide'}`,
      },
      h('span', { class: 'jour-num' }, String(d)),
      h('span', { class: 'jour-sem' }, wd.replace('.', '')),
      h('span', { class: 'jour-etat' }, n ? `${n} surprise${n > 1 ? 's' : ''}` : d === 24 ? 'Le cadeau' : 'Vide')));
    }
    const next = (() => { for (let d = Math.max(1, up); d <= 24; d++) if (!manifest.days[d]) return d; return 0; })();
    AV.put(app, 
      header('L\'atelier', `Le calendrier de ${manifest.herName || 'ta chérie'} : ${filled}/24 jours préparés.`,
        h('div', { class: 'actions' },
          h('a', { class: 'btn-fil', href: './?apercu', target: '_blank', rel: 'noopener' }, 'Aperçu complet'),
          h('a', { class: 'btn-fil', href: './', target: '_blank', rel: 'noopener' }, 'Sa page'),
          h('button', { class: 'btn-fil', type: 'button', onclick: screenBons }, '🎟️ Bons'),
          h('button', { class: 'btn-fil', type: 'button', onclick: screenNotifs }, '🔔 Notifs'),
          h('button', { class: 'btn-fil', type: 'button', onclick: screenLettres }, '✉️ Lettres'),
          h('button', { class: 'btn-fil', type: 'button', onclick: screenSecret }, '✦ Écrin secret'),
          h('button', { class: 'btn-fil', type: 'button', onclick: screenSettings }, 'Réglages'))),
      next && next <= up ? h('p', { class: 'alerte' }, `La case du ${AV.dateLabel(next, config.year, false)} est déjà ouvrable et elle est vide : remplis-la vite !`) : null,
      grid,
      h('section', { class: 'carte partage' },
        h('h2', {}, 'Le lien à lui envoyer'),
        h('p', { class: 'lien-site' }, siteURL()),
        h('div', { class: 'actions' },
          h('button', { class: 'btn-fil sombre', type: 'button', onclick: () => navigator.clipboard?.writeText(siteURL()).then(() => toast('Lien copié')) }, 'Copier le lien')),
        h('p', { class: 'petit' }, 'Donne-lui aussi le code secret (à l\'oral, c\'est plus mignon). Les cases s\'ouvrent à minuit, heure de Paris.'),
        h('a', { class: 'lien', href: './?apercu&resume', target: '_blank', rel: 'noopener' }, 'Voir l\'aperçu de « Ton Avent en résumé » (le 25)')));
  }

  // ---------------------------------------------------------------- écran : réglages
  function screenSettings() {
    const her = input({ value: manifest.herName || '', autocapitalize: 'words' });
    const me = input({ value: manifest.fromName || '', autocapitalize: 'words' });
    const phone = input({ type: 'tel', value: manifest.fromPhone || '' });
    const reminder = input({ value: manifest.reminderText || DEFAULT_REMINDER, autocapitalize: 'sentences', spellcheck: 'true' });
    const notif = input({ value: manifest.notifText || (accueil && accueil.texte) || DEFAULT_NOTIF, autocapitalize: 'sentences', spellcheck: 'true' });
    const err = errorBox();
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Enregistrer les réglages');
    const form = h('form', { class: 'carte' },
      field('Pour qui ?', her), field('De la part de', me),
      field('Ton numéro (facultatif)', phone, 'Pour qu\'elle te prévienne par SMS quand elle utilise un bon.'),
      field('Message de l\'écran verrouillé (par défaut)', notif, 'Visible sans le code. Tu peux le remplacer jour par jour dans chaque case.'),
      field('Texte du rappel de 10h', reminder, 'Si elle a déjà ajouté le rappel, le nouveau texte ne s\'appliquera que si elle le rajoute.'),
      btn, err);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      await busy(btn, 'Enregistrement…', async progress => {
        try {
          const fresh = await loadManifest();
          Object.assign(fresh, { herName: her.value.trim(), fromName: me.value.trim(), fromPhone: phone.value.trim(), reminderText: reminder.value.trim() || DEFAULT_REMINDER, notifText: notif.value.trim() || DEFAULT_NOTIF, updatedAt: new Date().toISOString() });
          const acc = buildAccueil(fresh, (await readAccueil()) || {});
          await gh.commit([{ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, fresh) }, await icsFile(fresh), accueilFile(acc)], 'Calendrier de l\'Avent : réglages', progress);
          manifest = fresh; accueil = acc;
          toast('Réglages enregistrés');
          screenBoard();
        } catch (ex) { err.textContent = errText(ex, 'Ça n\'a pas marché'); }
      });
    });
    AV.put(app, 
      h('button', { class: 'retour', type: 'button', onclick: screenBoard }, '‹ Les 24 jours'),
      header('Réglages', null), form,
      codeCard(),
      h('section', { class: 'carte' },
        h('h2', {}, 'Cet appareil'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn-fil sombre', type: 'button', onclick: () => screenConnect() }, 'Changer de repo ou de token'),
          h('button', {
            class: 'btn-fil sombre', type: 'button', onclick: () => {
              if (!confirm('Oublier le token et le code sur cet appareil ?')) return;
              store.del('atelier'); store.del('key'); cfg = null; key = null; screenConnect();
            },
          }, 'Verrouiller l\'atelier ici'))));
  }

  // ---------------------------------------------------------------- lettres « Ouvre quand… »
  var IDEES_LETTRES = ['tu stresses pour un partiel', 'je te manque', 'tu as besoin de rire', 'tu n\'arrives pas à dormir', 'tu doutes de toi', 'tu es triste', 'on vient de se disputer', 'tu es heureuse'];
  function cheminLettre(id) { return `data/l-${id}.bin`; }
  async function screenLettres() {
    loading('Chargement des lettres…');
    try { await loadManifest(); } catch (e) { toast(errText(e, 'Chargement impossible'), true); return screenBoard(); }
    const lettres = manifest.lettres || [];
    AV.put(app,
      h('button', { class: 'retour', type: 'button', onclick: screenBoard }, '‹ Les 24 jours'),
      header('Lettres « Ouvre quand… »', 'Des enveloppes qu\'elle peut ouvrir à tout moment, quand elle est dans la bonne situation. Elles restent après Noël.'),
      h('section', { class: 'carte' },
        h('h2', {}, `Tes lettres (${lettres.length})`),
        lettres.length ? h('div', { class: 'bons-liste' }, lettres.map(l => h('div', { class: 'bon-ligne' },
          h('span', { class: 'bon-ligne-emoji', 'aria-hidden': 'true' }, '✉️'),
          h('div', { class: 'bon-ligne-texte' }, h('strong', {}, 'Ouvre quand ' + l.titre), h('span', {}, `${l.n || 0} élément${(l.n || 0) > 1 ? 's' : ''}`)),
          h('button', { class: 'mini fort', type: 'button', onclick: () => editerLettre(l) }, 'Modifier')))) : h('p', { class: 'texte' }, 'Aucune lettre pour l\'instant.'),
        h('button', { class: 'btn-plein', type: 'button', onclick: () => editerLettre(null) }, 'Écrire une nouvelle lettre')));
  }
  function editerLettre(l) {
    const etat = { titre: l ? l.titre : '' };
    const id = l ? l.id : AV.randId();
    const spec = {
      titre: l ? 'Ouvre quand ' + l.titre : 'Nouvelle lettre',
      sousTitre: 'Écris ce qu\'elle doit lire dans ce moment-là : un petit mot, un vocal, une photo…',
      path: cheminLettre(id), key, exists: !!l, rev: l ? l.rev : 0,
      back: screenLettres, retour: '‹ Les lettres', publier: 'Publier la lettre', apercu: './?apercu&lettres',
      top: setDirty => {
        const champ = input({ value: etat.titre, placeholder: 'tu stresses pour un partiel', autocapitalize: 'off', spellcheck: 'true' });
        champ.addEventListener('input', () => { etat.titre = champ.value; setDirty(); });
        const del = l ? h('button', { class: 'mini danger', type: 'button', onclick: () => supprimerLettre(l) }, 'Supprimer la lettre') : null;
        return h('section', { class: 'element' },
          h('div', { class: 'el-tete' }, h('h3', {}, '✉️ Sur l\'enveloppe'), del),
          h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Ouvre quand…'), champ),
          h('details', { class: 'idees-wrap' }, h('summary', {}, 'Des idées'), h('div', { class: 'idees' }, IDEES_LETTRES.map(t => h('button', { type: 'button', class: 'idee', onclick: () => { etat.titre = t; champ.value = t; setDirty(); } }, t)))));
      },
      valider: () => (String(etat.titre).trim() ? null : 'Écris ce qu\'il y a sur l\'enveloppe (« Ouvre quand… »).'),
      appliquer: async ({ out, fresh }) => {
        const list = (fresh.lettres || []).filter(x => x.id !== id);
        if (out.length) {
          const entree = { id, titre: String(etat.titre).trim().replace(/^ouvre quand\s*/i, ''), rev: Date.now(), n: out.length };
          const pos = (fresh.lettres || []).findIndex(x => x.id === id);
          if (pos >= 0) list.splice(pos, 0, entree); else list.push(entree);
        }
        fresh.lettres = list;
      },
    };
    screenDay(0, spec);
  }
  async function supprimerLettre(l) {
    if (!confirm(`Supprimer la lettre « Ouvre quand ${l.titre} » ?`)) return;
    try {
      const fresh = await loadManifest();
      const files = [{ path: cheminLettre(l.id), bytes: null }];
      try {
        const data = await readEncrypted(cheminLettre(l.id), l.rev);
        for (const it of (data ? JSON.parse(AV.td.decode(data)).items : []) || []) if (it.media) files.push({ path: AV.paths.media(it.media), bytes: null });
      } catch { /* médias déjà absents */ }
      fresh.lettres = (fresh.lettres || []).filter(x => x.id !== l.id);
      files.push({ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, fresh) });
      await gh.commit(files, 'Calendrier de l\'Avent : lettre supprimée');
      manifest = fresh;
      toast('Lettre supprimée');
    } catch (e) { toast(errText(e, 'Suppression impossible'), true); }
    window.onbeforeunload = null;
    screenLettres();
  }

  // ---------------------------------------------------------------- écrin secret (2e code sur l'écran verrouillé)
  async function cleSecrete(code, kdf) { return AV.deriveKey(code, kdf); }
  async function screenSecret() {
    loading('Ouverture de l\'écrin secret…');
    try { await loadManifest(); } catch (e) { toast(errText(e, 'Chargement impossible'), true); return screenBoard(); }
    const s = manifest.secret;
    if (!s || !config.secret) return formCodeSecret(null);
    const k2 = await cleSecrete(s.code, config.secret.kdf);
    if (!(await AV.checkKey(k2, config.secret))) return formCodeSecret('Le code de l\'écrin secret enregistré ne correspond plus. Choisis-en un nouveau.');
    screenDay(0, {
      titre: '✦ L\'écrin secret',
      sousTitre: 'Il s\'ouvre quand elle tape ce code sur l\'écran verrouillé, à la place de son code habituel. Elle revient ensuite à l\'écran verrouillé.',
      path: 'data/secret.bin', key: k2, exists: !!s.n, rev: s.rev,
      back: screenBoard, retour: '‹ Les 24 jours', publier: 'Publier l\'écrin secret', apercu: './?apercu&secret',
      top: () => h('section', { class: 'element' },
        h('div', { class: 'el-tete' }, h('h3', {}, '🔑 Le code de l\'écrin : ' + s.code)),
        h('p', { class: 'petit' }, 'À toi de lui glisser un indice (une date à vous, une devinette…). Changer ce code vide l\'écrin secret.'),
        h('button', { class: 'lien', type: 'button', onclick: () => { if (confirm('Changer le code de l\'écrin secret ? Son contenu actuel sera effacé.')) formCodeSecret(null, true); } }, 'Changer le code de l\'écrin')),
      appliquer: async ({ out, fresh }) => { fresh.secret = { ...(fresh.secret || s), n: out.length, rev: Date.now() }; },
    });
  }
  function formCodeSecret(erreurTexte, remplacer = false) {
    const c1 = input({ placeholder: '6 chiffres', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const c2 = input({ placeholder: 'Les mêmes 6 chiffres', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const err = errorBox();
    if (erreurTexte) err.textContent = erreurTexte;
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Créer l\'écrin secret');
    const form = h('form', { class: 'carte' },
      h('h2', {}, 'Choisis le code de l\'écrin'),
      h('p', { class: 'texte' }, 'Un deuxième code à 6 chiffres, différent de son code habituel : une date à vous, un anniversaire… Quand elle le tape sur l\'écran verrouillé, l\'écrin secret s\'ouvre.'),
      field('Code de l\'écrin', c1), field('Confirme le code', c2), btn, err);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      const code = c1.value.trim();
      if (!/^\d{6}$/.test(code)) { err.textContent = 'Le code doit faire exactement 6 chiffres.'; return; }
      if (code !== c2.value.trim()) { err.textContent = 'Les deux codes ne sont pas identiques.'; return; }
      await busy(btn, 'Création…', async progress => {
        try {
          if (await AV.checkKey(await AV.deriveKey(code, config.kdf), config)) { err.textContent = 'C\'est déjà son code habituel : choisis-en un autre.'; return; }
          const kdf = { salt: AV.toB64(crypto.getRandomValues(new Uint8Array(16))), iterations: 310000 };
          const k2 = await cleSecrete(code, kdf);
          const conf = { ...config, secret: { kdf, verifier: AV.toB64(await AV.encryptJSON(k2, { ok: 'avent', at: new Date().toISOString() })) } };
          const fresh = await loadManifest();
          const files = [{ path: AV.paths.config, bytes: AV.te.encode(JSON.stringify(conf, null, 2)) }];
          if (remplacer && fresh.secret && fresh.secret.n) files.push({ path: 'data/secret.bin', bytes: null });
          fresh.secret = { code, n: 0, rev: Date.now() };
          files.push({ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, fresh) });
          await gh.commit(files, 'Calendrier de l\'Avent : écrin secret', progress);
          config = conf; manifest = fresh;
          toast('Code enregistré. Remplis maintenant l\'écrin secret.', true);
          screenSecret();
        } catch (ex) { err.textContent = errText(ex, 'Création impossible'); }
      });
    });
    AV.put(app, h('button', { class: 'retour', type: 'button', onclick: screenBoard }, '‹ Les 24 jours'),
      header('✦ L\'écrin secret', 'Un écrin bonus caché, qui ne s\'ouvre qu\'avec un code à vous.'), form);
  }

  // ---------------------------------------------------------------- onglet : notifications push
  const SUBS = '.github/avent/abonnements.json';
  const b64u = u8 => AV.toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function screenNotifs() {
    loading('Chargement des notifications…');
    let abonnes = [];
    try {
      accueil = (await readAccueil()) || accueil;
      const b = await gh.read(SUBS, true);
      if (b) abonnes = JSON.parse(AV.td.decode(b)).abonnes || [];
    } catch (e) { toast(errText(e, 'Chargement impossible'), true); return screenBoard(); }
    const repoURL = `https://github.com/${cfg.owner}/${cfg.repo}`;

    // 1. Les clés
    const cles = h('section', { class: 'carte' }, h('h2', {}, '1. Les clés'));
    const drawCles = privee => {
      AV.put(cles, h('h2', {}, '1. Les clés'));
      if (privee) {
        const champ = input({ value: privee, readonly: true });
        AV.add(cles,
          h('p', { class: 'alerte' }, 'Copie cette clé maintenant : elle ne sera plus jamais affichée.'),
          field('Clé privée', champ),
          h('div', { class: 'actions' }, h('button', { class: 'btn-fil sombre', type: 'button', onclick: () => navigator.clipboard?.writeText(privee).then(() => toast('Clé copiée')) }, 'Copier la clé')),
          h('ol', { class: 'etapes' },
            h('li', {}, 'Ouvre ', h('a', { href: `${repoURL}/settings/secrets/actions/new`, target: '_blank', rel: 'noopener' }, 'les secrets de ton repo'), '.'),
            h('li', {}, 'Name : ', h('code', {}, 'VAPID_PRIVATE_KEY')),
            h('li', {}, 'Secret : colle la clé, puis « Add secret ».')));
      } else if (accueil && accueil.vapid) {
        AV.add(cles, h('p', { class: 'texte' }, '✓ Les clés sont en place. La clé privée doit être enregistrée dans GitHub (secret VAPID_PRIVATE_KEY).'),
          h('button', { class: 'lien', type: 'button', onclick: () => { if (confirm('Créer de nouvelles clés ? Lalie devra réactiver les notifications.')) generer(); } }, 'Recréer les clés'));
      } else {
        const btn = h('button', { class: 'btn-plein', type: 'button' }, 'Créer les clés');
        btn.addEventListener('click', generer);
        AV.add(cles, h('p', { class: 'texte' }, 'Une paire de clés permet à GitHub de signer les notifications envoyées à son iPhone. La clé publique est publiée avec le calendrier ; la clé privée va dans les secrets de ton repo.'), btn);
      }
    };
    async function generer() {
      try {
        const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const pub = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
        const priv = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d;
        const prev = (await readAccueil()) || accueil || {};
        const acc = buildAccueil(manifest, { ...prev, vapid: pub });
        await gh.commit([accueilFile(acc)], 'Calendrier de l\'Avent : clés de notification');
        accueil = acc;
        drawCles(priv);
        drawMoi();
        toast('Clés créées. Enregistre la clé privée dans GitHub.', true);
      } catch (e) { toast(errText(e, 'Création des clés impossible'), true); }
    }
    drawCles(null);

    // 2. Les téléphones
    const tel = h('section', { class: 'carte' });
    let drawTel = () => {
      const zone = h('textarea', { rows: 3, placeholder: 'Colle ici le SMS « 🔔 Mon code de notifications : … »', spellcheck: 'false' });
      const btn = h('button', { class: 'btn-plein', type: 'button' }, 'Ajouter ce téléphone');
      btn.addEventListener('click', () => ajouter(zone.value, btn));
      const siens = abonnes.map((a, i) => [a, i]).filter(([a]) => a.role !== 'createur');
      AV.put(tel, h('h2', {}, `2. Son téléphone (${siens.length})`),
        siens.length ? h('div', { class: 'bons-liste' }, siens.map(([a, i]) => h('div', { class: 'bon-ligne' },
          h('span', { class: 'bon-ligne-emoji', 'aria-hidden': 'true' }, '📱'),
          h('div', { class: 'bon-ligne-texte' }, h('strong', {}, a.nom || 'Téléphone'), h('span', {}, 'Ajouté le ' + new Date(a.ajoute).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))),
          h('button', { class: 'mini danger', type: 'button', onclick: () => retirer(i) }, 'Retirer')))) : h('p', { class: 'texte' }, 'Sur son iPhone, dans l\'appli de l\'écran d\'accueil, elle touche « Activer » puis « Envoyer le code à Stevan ». Tu reçois un SMS : colle-le ci-dessous.'),
        zone, btn);
    };
    async function sauver(list, msg) {
      await gh.commit([{ path: SUBS, abs: true, bytes: AV.te.encode(JSON.stringify({ v: 1, abonnes: list }, null, 2)) }], msg);
      abonnes = list;
    }
    async function ajouter(texte, btn) {
      const m = String(texte).match(/[A-Za-z0-9_-]{80,}/);
      let sub = null;
      try { sub = m && JSON.parse(AV.td.decode(AV.fromB64(m[0].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((m[0].length + 3) % 4)))); } catch { sub = null; }
      if (!sub || !/^https:\/\//.test(sub.endpoint || '') || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) { toast('Ce code n\'est pas valide. Copie tout le SMS reçu et réessaie.', true); return; }
      await busy(btn, 'Ajout…', async progress => {
        try {
          const list = abonnes.filter(a => a.endpoint !== sub.endpoint);
          list.push({ nom: 'iPhone de ' + (manifest.herName || 'Lalie'), role: 'elle', endpoint: sub.endpoint, keys: sub.keys, ajoute: new Date().toISOString() });
          await sauver(list, 'Calendrier de l\'Avent : téléphone pour les notifications');
          toast('Téléphone ajouté ! Elle recevra la notification de demain matin.', true);
        } catch (e) { toast(errText(e, 'Ajout impossible'), true); }
      });
      drawTel();
    }
    async function retirer(i) {
      if (!confirm('Retirer ce téléphone des notifications ?')) return;
      try { await sauver(abonnes.filter((_, j) => j !== i), 'Calendrier de l\'Avent : téléphone retiré'); toast('Téléphone retiré'); } catch (e) { toast(errText(e, 'Impossible'), true); }
      drawTel();
    }
    drawTel();

    // 3. Pour toi : rappel si l'écrin du lendemain est vide
    const moi = h('section', { class: 'carte' });
    const drawMoi = () => {
      const miens = abonnes.map((a, i) => [a, i]).filter(([a]) => a.role === 'createur');
      const iosNav = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
      const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      const btn = h('button', { class: 'btn-plein', type: 'button' }, miens.length ? 'Ajouter ce téléphone aussi' : 'Activer sur ce téléphone');
      btn.addEventListener('click', () => activerMoi(btn));
      AV.put(moi, h('h2', {}, '3. Rappel pour toi'),
        h('p', { class: 'texte' }, 'Chaque soir vers 20h, si l\'écrin du lendemain est encore vide, tu reçois une notification sur ton téléphone. Si tout est prêt, rien.'),
        miens.length ? h('div', { class: 'bons-liste' }, miens.map(([a, i]) => h('div', { class: 'bon-ligne' },
          h('span', { class: 'bon-ligne-emoji', 'aria-hidden': 'true' }, '🛠️'),
          h('div', { class: 'bon-ligne-texte' }, h('strong', {}, a.nom || 'Ton téléphone'), h('span', {}, 'Activé le ' + new Date(a.ajoute).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))),
          h('button', { class: 'mini danger', type: 'button', onclick: () => retirer(i) }, 'Retirer')))) : null,
        !(accueil && accueil.vapid) ? h('p', { class: 'alerte' }, 'Crée d\'abord les clés (étape 1).')
          : iosNav ? h('p', { class: 'alerte' }, 'Sur iPhone, ajoute d\'abord l\'atelier à ton écran d\'accueil (Partager → Sur l\'écran d\'accueil), puis ouvre-le depuis l\'icône.')
            : !possible ? h('p', { class: 'alerte' }, 'Ce navigateur ne gère pas les notifications. Essaie avec Chrome.')
              : btn);
    };
    async function activerMoi(btn) {
      await busy(btn, 'Activation…', async () => {
        try {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') { toast('Notifications refusées pour ce site. Autorise-les dans les réglages du navigateur.', true); return; }
          const reg = await navigator.serviceWorker.register('sw.js');
          await navigator.serviceWorker.ready;
          const k = accueil.vapid;
          const key = AV.fromB64(k.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((k.length + 3) % 4));
          let sub = await reg.pushManager.getSubscription();
          if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
          const j = sub.toJSON();
          const list = abonnes.filter(a => a.endpoint !== j.endpoint);
          list.push({ nom: 'Téléphone de ' + (manifest.fromName || 'Stevan'), role: 'createur', endpoint: j.endpoint, keys: j.keys, ajoute: new Date().toISOString() });
          await sauver(list, 'Calendrier de l\'Avent : rappel pour le créateur');
          toast('Rappel activé ! Tu seras prévenu à 20h si l\'écrin du lendemain est vide.', true);
        } catch (e) { toast(errText(e, 'Activation impossible'), true); }
      });
      drawMoi();
    }
    drawMoi();
    const redraw = drawTel;
    drawTel = () => { redraw(); drawMoi(); };

    AV.put(app,
      h('button', { class: 'retour', type: 'button', onclick: screenBoard }, '‹ Les 24 jours'),
      header('Notifications', 'De vraies notifications sur son iPhone, chaque matin vers 10h, avec ton message du jour.'),
      cles, tel, moi,
      h('section', { class: 'carte' },
        h('h2', {}, '4. L\'envoi automatique'),
        h('p', { class: 'texte' }, 'GitHub envoie sa notification du jour chaque matin vers 10h, du 1er au 24 décembre, et ton rappel chaque soir vers 20h (fichier .github/workflows/avent-notifs.yml). Le texte du matin est celui de la « notification de l\'écran verrouillé » de chaque case.'),
        h('p', { class: 'texte' }, 'Pour tester tout de suite : ', h('a', { href: `${repoURL}/actions/workflows/avent-notifs.yml`, target: '_blank', rel: 'noopener' }, 'Actions → Notifications du calendrier'), ' → « Run workflow ».')));
  }

  // ---------------------------------------------------------------- onglet : ses bons
  async function screenBons() {
    loading('Je rassemble ses bons…');
    let fresh;
    const bons = [];
    try {
      fresh = await loadManifest();
      const days = Object.keys(fresh.days).map(Number).filter(Boolean).sort((a, b) => a - b);
      for (const d of days) {
        const bytes = await readEncrypted(AV.paths.day(d), (fresh.days[d] || {}).rev);
        if (!bytes) continue;
        for (const it of JSON.parse(AV.td.decode(bytes)).items || []) if (it.type === 'coupon') bons.push({ ...it, day: d });
      }
      for (const l of fresh.lettres || []) {
        const bytes = await readEncrypted(cheminLettre(l.id), l.rev);
        if (!bytes) continue;
        for (const it of JSON.parse(AV.td.decode(bytes)).items || []) if (it.type === 'coupon') bons.push({ ...it, day: 0, ou: `Dans la lettre « Ouvre quand ${l.titre} »` });
      }
      if (fresh.secret && fresh.secret.n && config.secret) {
        const bytes = await readEncrypted('data/secret.bin', fresh.secret.rev, await cleSecrete(fresh.secret.code, config.secret.kdf));
        for (const it of (bytes ? JSON.parse(AV.td.decode(bytes)).items : []) || []) if (it.type === 'coupon') bons.push({ ...it, day: 0, ou: 'Dans l\'écrin secret' });
      }
    } catch (e) {
      console.error('Bons', e);
      toast(errText(e, 'Impossible de charger ses bons'), true);
      return screenBoard();
    }
    const up = AV.unlockedUpTo(config.year);
    const used = () => manifest.bonsUtilises || {};
    const fmt = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

    const body = h('div');
    function row(b) {
      const u = used()[b.id];
      const etat = u ? 'utilise' : b.day <= up ? 'dispo' : 'avenir';
      const btn = etat === 'avenir' ? null : h('button', { class: 'mini' + (u ? '' : ' fort'), type: 'button' }, u ? 'Remettre disponible' : 'Marquer utilisé');
      if (btn) btn.addEventListener('click', () => toggle(b, !u, btn));
      return h('div', { class: 'bon-ligne ' + etat },
        h('span', { class: 'bon-ligne-emoji', 'aria-hidden': 'true' }, b.emoji || '🎁'),
        h('div', { class: 'bon-ligne-texte' },
          h('strong', {}, 'Bon pour ' + (b.title || 'une surprise')),
          h('span', {}, b.ou ? (u ? `${b.ou} · utilisé le ${fmt(u)}` : b.ou)
            : etat === 'avenir' ? `Dans l'écrin du ${AV.dateLabel(b.day, config.year, false)}`
              : u ? `Trouvé le ${AV.dateLabel(b.day, config.year, false)} · utilisé le ${fmt(u)}`
                : `Trouvé le ${AV.dateLabel(b.day, config.year, false)}`)),
        btn);
    }
    function draw() {
      const u = bons.filter(b => used()[b.id]);
      const dispo = bons.filter(b => !used()[b.id] && b.day <= up);
      const avenir = bons.filter(b => !used()[b.id] && b.day > up);
      const section = (titre, list, vide) => h('section', { class: 'carte' }, h('h2', {}, `${titre} (${list.length})`),
        list.length ? h('div', { class: 'bons-liste' }, list.map(row)) : h('p', { class: 'petit' }, vide));
      AV.put(body,
        section('Disponibles', dispo, 'Aucun bon disponible pour l\'instant.'),
        section('Utilisés', u, 'Elle n\'a encore utilisé aucun bon.'),
        section('À venir', avenir, 'Aucun autre bon prévu dans les prochains écrins.'));
    }
    async function toggle(b, toUsed, btn) {
      await busy(btn, '…', async progress => {
        try {
          const m = await loadManifest();
          m.bonsUtilises = m.bonsUtilises || {};
          if (toUsed) m.bonsUtilises[b.id] = new Date().toISOString(); else delete m.bonsUtilises[b.id];
          m.updatedAt = new Date().toISOString();
          await gh.commit([{ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, m) }], 'Calendrier de l\'Avent : bons', progress);
          manifest = m;
          toast(toUsed ? 'Bon marqué utilisé. Le cachet apparaîtra chez elle d\'ici quelques minutes.' : 'Bon remis disponible.');
        } catch (e) {
          console.error('Bon', e);
          toast(errText(e, 'Le bon n\'a pas été mis à jour'), true);
        }
      });
      draw();
    }
    draw();
    AV.put(app,
      h('button', { class: 'retour', type: 'button', onclick: screenBoard }, '‹ Les 24 jours'),
      header('Ses bons', bons.length ? `${bons.length} bon${bons.length > 1 ? 's' : ''} dans le calendrier.` : 'Aucun bon dans le calendrier pour l\'instant.'),
      h('p', { class: 'alerte' }, 'Quand Lalie touche « Utiliser ce bon », c\'est enregistré sur son téléphone et elle peut te prévenir par SMS. Ton site n\'ayant pas de serveur, marque-le ici : le cachet « Utilisé » s\'affichera aussi chez elle.'),
      body);
  }

  // ---------------------------------------------------------------- changer son code (celui de chaque visite)
  function codeCard() {
    const c1 = input({ placeholder: 'Nouveau code (6 chiffres)', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const c2 = input({ placeholder: 'Le même, une deuxième fois', inputmode: 'numeric', maxlength: '6', pattern: '[0-9]*' });
    const err = errorBox();
    const btn = h('button', { class: 'btn-plein', type: 'submit' }, 'Changer le code');
    const form = h('form', { class: 'carte' },
      h('h2', {}, 'Changer son code'),
      h('p', { class: 'texte' }, 'Toutes les surprises déjà publiées sont rechiffrées avec le nouveau code, en une seule publication. L\'ancien code ne marchera plus : pense à donner le nouveau à Lalie.'),
      field('Nouveau code', c1), field('Confirme le nouveau code', c2), btn, err);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.textContent = '';
      const code = c1.value.trim();
      if (!/^\d{6}$/.test(code)) { err.textContent = 'Le code doit faire exactement 6 chiffres.'; return; }
      if (code !== c2.value.trim()) { err.textContent = 'Les deux codes ne sont pas identiques.'; return; }
      if (manifest.secret && manifest.secret.code === code) { err.textContent = 'C\'est le code de l\'écrin secret : choisis-en un autre.'; return; }
      if (!confirm(`Remplacer son code par ${code} ? L'ancien ne fonctionnera plus.`)) return;
      await busy(btn, 'Préparation…', async progress => {
        try {
          await changeCode(code, progress);
          toast(`Code changé ! Le nouveau code (${code}) marchera sur sa page d'ici 2 à 3 minutes.`, true);
          screenBoard();
        } catch (ex) {
          console.error('Changement de code', ex);
          err.textContent = errText(ex, 'Le code n\'a pas été changé (rien n\'a été modifié)');
        }
      });
    });
    return form;
  }

  async function changeCode(code, progress) {
    // 1. Tout relire et déchiffrer avec l'ancien code
    const fresh = await loadManifest();
    const plain = new Map(); // chemin -> octets en clair
    plain.set(AV.paths.manifest, AV.te.encode(JSON.stringify(fresh)));
    const days = Object.keys(fresh.days).map(Number).filter(Boolean);
    let i = 0;
    for (const d of days) {
      progress(`Lecture ${++i}/${days.length}…`);
      const p = AV.paths.day(d);
      const bytes = await readEncrypted(p, (fresh.days[d] || {}).rev);
      if (!bytes) continue;
      plain.set(p, bytes);
      for (const it of JSON.parse(AV.td.decode(bytes)).items || []) {
        if (!it.media) continue;
        const mp = AV.paths.media(it.media);
        if (plain.has(mp)) continue;
        const mb = await readEncrypted(mp, 1);
        if (!mb) throw new Error(`un fichier du ${AV.dateLabel(d, config.year, false)} est introuvable`);
        plain.set(mp, mb);
      }
    }
    for (const l of fresh.lettres || []) {
      progress('Lecture des lettres…');
      const p = cheminLettre(l.id);
      const bytes = await readEncrypted(p, l.rev);
      if (!bytes) continue;
      plain.set(p, bytes);
      for (const it of JSON.parse(AV.td.decode(bytes)).items || []) {
        if (!it.media) continue;
        const mp = AV.paths.media(it.media);
        if (plain.has(mp)) continue;
        const mb = await readEncrypted(mp, 1);
        if (mb) plain.set(mp, mb);
      }
    }
    // 2. Nouvelle clé, nouveau sel, nouveau vérificateur
    progress('Chiffrement…');
    const kdf = { salt: AV.toB64(crypto.getRandomValues(new Uint8Array(16))), iterations: 310000 };
    const k2 = await AV.deriveKey(code, kdf);
    const conf = { ...config, kdf, verifier: AV.toB64(await AV.encryptJSON(k2, { ok: 'avent', at: new Date().toISOString() })) };
    const files = [{ path: AV.paths.config, bytes: AV.te.encode(JSON.stringify(conf, null, 2)) }];
    for (const [p, bytes] of plain) files.push({ path: p, bytes: await AV.encrypt(k2, bytes) });
    // 3. Une seule publication : sa page passe d'un coup de l'ancien au nouveau code
    await gh.commit(files, 'Calendrier de l\'Avent : nouveau code', progress);
    config = conf; key = k2; manifest = fresh;
    store.set('key', await AV.exportKey(k2));
    mediaCache.clear();
  }

  // ---------------------------------------------------------------- écran : un jour
  // spec (facultatif) : { titre, sousTitre, path, key, exists, rev, back, retour, top(setDirty), valider(), appliquer({ out, files, fresh }), apercu, publier }
  async function screenDay(d, spec = null) {
    const K = spec ? spec.key : key;
    const back = spec ? spec.back : screenBoard;
    loading(spec ? 'Ouverture…' : 'J\'ouvre le ' + AV.dateLabel(d, config.year, false) + '…');
    let items = [];
    const published = new Set(); // médias déjà en ligne pour ce contenu
    try {
      if (spec) {
        if (spec.exists) {
          const data = await readEncrypted(spec.path, spec.rev, K);
          if (data) items = JSON.parse(AV.td.decode(data)).items || [];
        }
      } else {
        const info = manifest.days[d] || manifest.days[String(d)];
        if (info) {
          const data = await readEncrypted(AV.paths.day(d), info.rev);
          if (data) items = JSON.parse(AV.td.decode(data)).items || [];
        }
      }
    } catch (e) {
      console.error('Ouverture', d, e);
      toast(errText(e, spec ? 'Impossible d\'ouvrir ce contenu' : `Impossible d'ouvrir le ${AV.dateLabel(d, config.year, false)}`), true);
      return back();
    }
    items.forEach(it => { if (it.media) published.add(it.media); });
    const removed = new Set();
    let dirty = false;
    let notifJour = (accueil && accueil.jours && accueil.jours[d]) || '';
    const up = AV.unlockedUpTo(config.year);

    const list = h('div', { class: 'elements' });
    const status = h('p', { class: 'etat-pub', role: 'status' });
    const pubBtn = h('button', { class: 'btn-plein', type: 'button', disabled: true }, spec ? spec.publier : `Publier le ${AV.dateLabel(d, config.year, false)}`);
    const setDirty = () => { dirty = true; pubBtn.disabled = false; status.textContent = 'Modifications non publiées'; };

    const leave = () => {
      if (dirty && !confirm('Tu as des modifications non publiées. Quitter quand même ?')) return;
      stopAllAudio();
      window.onbeforeunload = null;
      back();
    };

    function render() {
      AV.put(list, ...items.map((it, i) => itemEditor(it, i)));
      if (!items.length) AV.add(list, h('p', { class: 'vide-msg' }, spec ? 'Vide pour l\'instant. Ajoute un petit mot, un vocal, une photo ou un bon.' : 'Cette case est vide. Ajoute une ou plusieurs surprises : elles s\'afficheront dans cet ordre.'));
    }
    function move(i, dir) { const j = i + dir; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; setDirty(); render(); }
    function remove(i) {
      if (!confirm('Supprimer cette surprise ?')) return;
      const it = items[i];
      if (it.media && published.has(it.media)) removed.add(it.media);
      items.splice(i, 1); setDirty(); render();
    }
    function add(type) {
      const base = { id: AV.randId(), type };
      if (type === 'coupon') Object.assign(base, { emoji: '💆‍♀️', title: '', details: '' });
      if (type === 'note') base.text = '';
      if (type === 'photo' || type === 'voice') base.caption = '';
      items.push(base); setDirty(); render();
      list.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function itemEditor(it, i) {
      const titles = { note: '💌 Petit mot', coupon: '🎟️ Bon', photo: '📷 Photo', voice: '🎙️ Note vocale' };
      const tools = h('div', { class: 'el-outils' },
        h('button', { type: 'button', class: 'mini', disabled: i === 0, 'aria-label': 'Monter', onclick: () => move(i, -1) }, '↑'),
        h('button', { type: 'button', class: 'mini', disabled: i === items.length - 1, 'aria-label': 'Descendre', onclick: () => move(i, 1) }, '↓'),
        h('button', { type: 'button', class: 'mini danger', onclick: () => remove(i) }, 'Supprimer'));
      let body;
      if (it.type === 'note') body = noteEditor(it);
      else if (it.type === 'coupon') body = couponEditor(it);
      else if (it.type === 'photo') body = photoEditor(it);
      else if (it.type === 'voice') body = voiceEditor(it);
      return h('section', { class: 'element el-' + it.type }, h('div', { class: 'el-tete' }, h('h3', {}, titles[it.type] || it.type), tools), body);
    }

    function noteEditor(it) {
      const ta = h('textarea', { rows: 6, placeholder: 'Écris-lui quelque chose…', spellcheck: 'true' });
      ta.value = it.text || '';
      ta.addEventListener('input', () => { it.text = ta.value; setDirty(); });
      return ta;
    }

    function couponEditor(it) {
      const emojis = h('div', { class: 'emojis', role: 'radiogroup', 'aria-label': 'Icône du bon' });
      const drawEmojis = () => AV.put(emojis, ...EMOJIS.map(e => h('button', {
        type: 'button', class: 'emoji' + (it.emoji === e ? ' choisi' : ''), role: 'radio', 'aria-checked': String(it.emoji === e),
        onclick: () => { it.emoji = e; setDirty(); drawEmojis(); },
      }, e)));
      drawEmojis();
      const title = input({ value: it.title || '', placeholder: 'un massage de 30 minutes', autocapitalize: 'off', spellcheck: 'true' });
      title.addEventListener('input', () => { it.title = title.value; setDirty(); });
      const details = h('textarea', { rows: 2, placeholder: 'Ex. Valable un soir de ton choix', spellcheck: 'true' });
      details.value = it.details || '';
      details.addEventListener('input', () => { it.details = details.value; setDirty(); });
      const ideas = h('div', { class: 'idees' }, IDEAS.map(([e, t]) => h('button', {
        type: 'button', class: 'idee', onclick: () => { it.emoji = e; it.title = t; title.value = t; drawEmojis(); setDirty(); },
      }, `${e} ${t}`)));
      return h('div', { class: 'el-corps' },
        h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Bon pour…'), title),
        h('details', { class: 'idees-wrap' }, h('summary', {}, 'Des idées de bons'), ideas),
        h('div', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Icône'), emojis),
        h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Détails (facultatif)'), details));
    }

    function captionInput(it, placeholder) {
      const c = input({ value: it.caption || '', placeholder, autocapitalize: 'sentences', spellcheck: 'true' });
      c.addEventListener('input', () => { it.caption = c.value; setDirty(); });
      return c;
    }

    function photoEditor(it) {
      const preview = h('div', { class: 'apercu-photo' });
      const file = h('input', { type: 'file', accept: 'image/*', class: 'cache' });
      const pick = h('button', { type: 'button', class: 'btn-fil sombre', onclick: () => file.click() }, it.media || it._pending ? 'Changer la photo' : 'Choisir une photo');
      const showUrl = url => AV.put(preview, h('img', { src: url, alt: '' }));
      if (it._pending) showUrl(it._previewUrl);
      else if (it.media) mediaURL(it, K).then(showUrl).catch(() => AV.put(preview, h('p', { class: 'petit' }, 'Aperçu indisponible')));
      else AV.put(preview, h('p', { class: 'petit' }, 'Aucune photo pour l\'instant'));
      file.addEventListener('change', async () => {
        const f = file.files[0];
        if (!f) return;
        pick.disabled = true; pick.textContent = 'Préparation…';
        try {
          const blob = await processPhoto(f);
          setPending(it, new Uint8Array(await blob.arrayBuffer()), 'image/jpeg');
          it._previewUrl = URL.createObjectURL(blob);
          showUrl(it._previewUrl);
          setDirty();
        } catch {
          toast('Cette photo ne peut pas être lue. Essaie une capture d\'écran ou une autre photo.', true);
        } finally { pick.disabled = false; pick.textContent = 'Changer la photo'; file.value = ''; }
      });
      return h('div', { class: 'el-corps' }, preview, h('div', { class: 'actions' }, pick), file,
        h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Légende (facultatif)'), captionInput(it, 'Notre premier Noël…')));
    }

    function setPending(it, bytes, mime) {
      if (it.media && published.has(it.media)) removed.add(it.media);
      it._pending = bytes; it.mime = mime;
    }

    function voiceEditor(it) {
      const zone = h('div', { class: 'enregistreur' });
      const file = h('input', { type: 'file', accept: 'audio/*,.m4a,.mp3,.wav,.aac,.ogg,.opus,.webm', class: 'cache' });
      let rec = null, stream = null, t0 = 0, tick = null;

      const drawIdle = (url) => {
        const player = url ? h('audio', { controls: true, src: url, preload: 'metadata' }) : null;
        if (player) audios.add(player);
        AV.put(zone, 
          player || h('p', { class: 'petit' }, 'Enregistre ta voix ici, ou importe un fichier (par exemple depuis l\'appli Dictaphone).'),
          it.duration ? h('p', { class: 'petit' }, 'Durée : ' + AV.fmtDuration(it.duration) + (it.mime ? ' · ' + it.mime : '')) : null,
          it.mime && /webm|ogg/.test(it.mime) ? h('p', { class: 'petit alerte-petit' }, 'Ce format peut ne pas se lire sur certains iPhone. Si elle en a un et que ça ne marche pas, importe plutôt un fichier .m4a.') : null,
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn-rec', onclick: startRec }, url ? '● Refaire l\'enregistrement' : '● Enregistrer'),
            h('button', { type: 'button', class: 'btn-fil sombre', onclick: () => file.click() }, 'Importer un fichier')));
      };
      const drawRecording = () => {
        const timer = h('span', { class: 'rec-temps' }, '0:00');
        AV.put(zone, 
          h('div', { class: 'rec-en-cours' }, h('span', { class: 'rec-point', 'aria-hidden': 'true' }), 'Enregistrement… ', timer),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn-plein', onclick: stopRec }, '■ Arrêter')));
        tick = setInterval(() => {
          const s = (performance.now() - t0) / 1000;
          timer.textContent = AV.fmtDuration(s);
          if (s >= 300) stopRec();
        }, 250);
      };

      async function startRec() {
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
          toast('Ce navigateur ne sait pas enregistrer. Importe un fichier audio à la place.', true); return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        } catch {
          toast('Accès au micro refusé. Autorise le micro pour ce site dans les réglages du navigateur.', true); return;
        }
        const mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
          .find(t => MediaRecorder.isTypeSupported(t)) || '';
        rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
        const chunks = [];
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = async () => {
          clearInterval(tick);
          stream.getTracks().forEach(t => t.stop());
          const secs = (performance.now() - t0) / 1000;
          const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
          const blob = new Blob(chunks, { type });
          await useAudio(blob, type, secs);
        };
        rec.start(250);
        t0 = performance.now();
        drawRecording();
      }
      function stopRec() { if (rec && rec.state !== 'inactive') rec.stop(); }

      async function useAudio(blob, type, secs) {
        if (blob.size > 12 * 1024 * 1024) { toast('Fichier trop lourd (12 Mo maximum). Fais plus court.', true); drawIdle(it._previewUrl); return; }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const info = await analyseAudio(bytes);
        setPending(it, bytes, type);
        it.duration = Math.round((info.duration || secs || 0) * 10) / 10;
        if (info.peaks) it.peaks = info.peaks; else delete it.peaks;
        it._previewUrl = URL.createObjectURL(blob);
        setDirty();
        drawIdle(it._previewUrl);
      }

      file.addEventListener('change', async () => {
        const f = file.files[0];
        if (!f) return;
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        const guess = { m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' }[ext];
        let type = f.type && f.type !== 'application/octet-stream' ? f.type : (guess || 'audio/mp4');
        if (type === 'audio/x-m4a') type = 'audio/mp4';
        await useAudio(f, type, 0);
        file.value = '';
      });

      if (it._pending) drawIdle(it._previewUrl);
      else if (it.media) { AV.put(zone, h('p', { class: 'petit' }, 'Chargement…')); mediaURL(it, K).then(u => drawIdle(u)).catch(() => drawIdle(null)); }
      else drawIdle(null);

      return h('div', { class: 'el-corps' }, zone, file,
        h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Titre (facultatif)'), captionInput(it, 'Un message vocal pour toi')));
    }

    async function publish() {
      const empty = items.find(it => (it.type === 'photo' || it.type === 'voice') && !it.media && !it._pending);
      if (empty) { toast(empty.type === 'photo' ? 'Une photo n\'a pas encore d\'image.' : 'Une note vocale n\'a pas encore d\'enregistrement.', true); return; }
      const emptyCoupon = items.find(it => it.type === 'coupon' && !String(it.title || '').trim());
      if (emptyCoupon) { toast('Un bon n\'a pas de titre (« Bon pour… »).', true); return; }
      if (spec && spec.valider) { const err = spec.valider(); if (err) { toast(err, true); return; } }

      await busy(pubBtn, 'Chiffrement…', async progress => {
        try {
          const files = [];
          const newIds = new Map();
          const out = [];
          for (const it of items) {
            const o = {};
            for (const [k, v] of Object.entries(it)) if (!k.startsWith('_')) o[k] = v;
            if (it._pending) {
              const id = AV.randId();
              files.push({ path: AV.paths.media(id), bytes: await AV.encrypt(K, it._pending) });
              newIds.set(it, id);
              o.media = id;
            }
            if (o.type === 'note' && !String(o.text || '').trim()) continue;
            out.push(o);
          }
          const fresh = await loadManifest();
          if (spec) {
            if (out.length) files.push({ path: spec.path, bytes: await AV.encryptJSON(K, { v: 1, items: out }) });
            else if (spec.exists) files.push({ path: spec.path, bytes: null });
            await spec.appliquer({ out, files, fresh });
          } else if (out.length) {
            files.push({ path: AV.paths.day(d), bytes: await AV.encryptJSON(key, { v: 1, day: d, items: out }) });
            fresh.days[d] = { rev: Date.now(), n: out.length };
          } else if (fresh.days[d] || fresh.days[String(d)]) {
            files.push({ path: AV.paths.day(d), bytes: null });
            delete fresh.days[d]; delete fresh.days[String(d)];
          }
          fresh.updatedAt = new Date().toISOString();
          files.push({ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, fresh) });
          let accFresh = accueil;
          if (!spec) {
            accFresh = buildAccueil(fresh, (await readAccueil()) || {});
            if (notifJour.trim()) accFresh.jours[d] = notifJour.trim(); else delete accFresh.jours[d];
            files.push(accueilFile(accFresh));
          }
          for (const m of removed) files.push({ path: AV.paths.media(m), bytes: null });

          await gh.commit(files, 'Calendrier de l\'Avent : mise à jour', progress);

          manifest = fresh; accueil = accFresh;
          for (const [it, id] of newIds) { it.media = id; delete it._pending; published.add(id); }
          removed.forEach(m => published.delete(m));
          removed.clear();
          dirty = false;
          if (spec) { spec.exists = out.length > 0; spec.rev = Date.now(); }
          status.textContent = spec || d <= up ? 'Publié. Visible sur sa page d\'ici 2 à 3 minutes (le temps que ton site se reconstruise).' : `Publié. Elle le découvrira le ${AV.dateLabel(d, config.year, false)}.`;
          toast('Publié !');
        } catch (e) {
          console.error('Publication', e);
          status.textContent = errText(e, 'La publication a échoué');
          toast(status.textContent, true);
          throw e;
        }
      }).catch(() => { /* déjà affiché */ });
      pubBtn.disabled = !dirty;
    }
    pubBtn.addEventListener('click', publish);

    render();
    const adders = h('div', { class: 'ajouts' },
      h('button', { type: 'button', class: 'ajout', onclick: () => add('voice') }, h('span', {}, '🎙️'), 'Note vocale'),
      h('button', { type: 'button', class: 'ajout', onclick: () => add('coupon') }, h('span', {}, '🎟️'), 'Bon'),
      h('button', { type: 'button', class: 'ajout', onclick: () => add('note') }, h('span', {}, '💌'), 'Petit mot'),
      h('button', { type: 'button', class: 'ajout', onclick: () => add('photo') }, h('span', {}, '📷'), 'Photo'));

    AV.put(app, 
      h('button', { class: 'retour', type: 'button', onclick: leave }, spec ? spec.retour : '‹ Les 24 jours'),
      spec ? header(spec.titre, spec.sousTitre) : header(d === 24 ? 'Le 24 : le cadeau' : AV.cap(AV.dateLabel(d, config.year, false)),
        d === 24 ? 'La dernière case, avec confettis à l\'ouverture. Mets-y ton indice ou ton message pour le cadeau.' : AV.cap(AV.dateLabel(d, config.year))),
      !spec && d <= up ? h('p', { class: 'alerte' }, 'Cette case est déjà ouvrable : elle verra tes changements peu après la publication.') : null,
      spec ? (spec.top ? spec.top(setDirty) : null) : (() => {
        const n = input({ value: notifJour, placeholder: (accueil && accueil.texte) || DEFAULT_NOTIF, autocapitalize: 'sentences', spellcheck: 'true' });
        n.addEventListener('input', () => { notifJour = n.value; setDirty(); });
        return h('section', { class: 'element el-notif' },
          h('div', { class: 'el-tete' }, h('h3', {}, '🔔 Notification de l\'écran verrouillé')),
          h('label', { class: 'champ' }, n, h('span', { class: 'champ-aide' }, 'Facultatif. Elle la verra ce jour-là sur l\'écran verrouillé, avant de taper le code (donc visible sans le code). Vide : le message par défaut.')));
      })(),
      list,
      h('h2', { class: 'ajouts-titre' }, 'Ajouter une surprise'),
      adders,
      h('div', { class: 'barre-pub' }, status, pubBtn,
        h('a', { class: 'lien', href: spec ? spec.apercu : `./?apercu&jour=${d}`, target: '_blank', rel: 'noopener' }, spec ? 'Voir l\'aperçu' : 'Voir l\'aperçu de ce jour')));
    window.onbeforeunload = () => (dirty ? true : undefined);
  }

  // ---------------------------------------------------------------- médias
  const mediaCache = new Map();
  const audios = new Set();
  function stopAllAudio() { audios.forEach(a => { try { a.pause(); } catch { /* rien */ } }); audios.clear(); }
  // Message d'erreur toujours lisible (certaines erreurs du navigateur n'ont pas de texte)
  function errText(e, prefix) {
    const m = (e && (e.message || e.name)) || String(e || '');
    if (e && e.name === 'OperationError') return `${prefix} : le fichier reçu ne se déchiffre pas. Recharge la page et réessaie.`;
    return m ? `${prefix} : ${m}` : prefix + '.';
  }
  // Lit un fichier chiffré : d'abord via l'API GitHub, puis via la copie publiée sur le site
  async function readEncrypted(rel, rev, k = key) {
    let lastErr = null;
    try {
      const b = await gh.read(rel);
      if (b) return await AV.decrypt(k, b);
    } catch (e) { lastErr = e; console.warn('Lecture API', rel, e); }
    try {
      const b = await AV.fetchBytes(rel + '?v=' + (rev || Date.now()));
      if (b) return await AV.decrypt(k, b);
    } catch (e) { lastErr = lastErr || e; console.warn('Lecture site', rel, e); }
    if (lastErr) throw lastErr;
    return null;
  }

  async function mediaURL(it, k = key) {
    if (mediaCache.has(it.media)) return mediaCache.get(it.media);
    const p = (async () => {
      const plain = await readEncrypted(AV.paths.media(it.media), 1, k);
      if (!plain) throw new Error('introuvable');
      return URL.createObjectURL(new Blob([plain], { type: it.mime || '' }));
    })();
    mediaCache.set(it.media, p);
    p.catch(() => mediaCache.delete(it.media));
    return p;
  }

  async function processPhoto(file) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      src = await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img); img.onerror = rej;
        img.src = URL.createObjectURL(file);
      });
    }
    const w0 = src.width, h0 = src.height;
    const s = Math.min(1, 1280 / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
    if (!blob) throw new Error('conversion impossible');
    return blob;
  }

  async function analyseAudio(bytes) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return {};
      const ctx = new Ctx();
      const buf = await new Promise((res, rej) => {
        const p = ctx.decodeAudioData(bytes.slice().buffer, res, rej);
        if (p && p.then) p.then(res, rej);
      });
      const data = buf.getChannelData(0);
      const N = 36, step = Math.floor(data.length / N) || 1;
      const peaks = [];
      for (let i = 0; i < N; i++) {
        let m = 0;
        for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(data[j]));
        peaks.push(m);
      }
      const max = Math.max(...peaks) || 1;
      ctx.close && ctx.close();
      return { duration: buf.duration, peaks: peaks.map(p => Math.round((0.15 + 0.85 * p / max) * 100) / 100) };
    } catch {
      return {};
    }
  }

  boot();
})();
