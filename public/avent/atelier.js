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
    async read(rel) {
      let meta;
      try {
        meta = await this.req('GET', `${this.base}/contents/${encPath(this.path(rel))}?ref=${encodeURIComponent(this.c.branch)}`);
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
        if (f.bytes === null) { entries.push({ path: this.path(f.path), mode: '100644', type: 'blob', sha: null }); continue; }
        onProgress && onProgress(`Envoi ${++i}/${toUpload}…`);
        const blob = await this.req('POST', `${this.base}/git/blobs`, { content: AV.toB64(f.bytes), encoding: 'base64' });
        entries.push({ path: this.path(f.path), mode: '100644', type: 'blob', sha: blob.sha });
      }
      onProgress && onProgress('Publication…');
      const branch = encPath(this.c.branch);
      for (let attempt = 0; attempt < 3; attempt++) {
        const ref = await this.req('GET', `${this.base}/git/ref/heads/${branch}`);
        const parent = ref.object.sha;
        const pc = await this.req('GET', `${this.base}/git/commits/${parent}`);
        const tree = await this.req('POST', `${this.base}/git/trees`, { base_tree: pc.tree.sha, tree: entries });
        const c = await this.req('POST', `${this.base}/git/commits`, { message, tree: tree.sha, parents: [parent] });
        try {
          await this.req('PATCH', `${this.base}/git/refs/heads/${branch}`, { sha: c.sha });
          return c.sha;
        } catch (e) {
          if (e.status === 422 && attempt < 2) continue; // quelqu'un a poussé entre-temps : on recommence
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
  function buildAccueil(m, jours) {
    return {
      v: 1,
      from: (m.fromName || '').trim(),
      monogramme: ((m.herName || '').trim().charAt(0) || '').toUpperCase(),
      texte: (m.notifText || '').trim() || DEFAULT_NOTIF,
      jours: jours || {},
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
          h('button', { class: 'btn-fil', type: 'button', onclick: screenSettings }, 'Réglages'))),
      next && next <= up ? h('p', { class: 'alerte' }, `La case du ${AV.dateLabel(next, config.year, false)} est déjà ouvrable et elle est vide : remplis-la vite !`) : null,
      grid,
      h('section', { class: 'carte partage' },
        h('h2', {}, 'Le lien à lui envoyer'),
        h('p', { class: 'lien-site' }, siteURL()),
        h('div', { class: 'actions' },
          h('button', { class: 'btn-fil sombre', type: 'button', onclick: () => navigator.clipboard?.writeText(siteURL()).then(() => toast('Lien copié')) }, 'Copier le lien')),
        h('p', { class: 'petit' }, 'Donne-lui aussi le code secret (à l\'oral, c\'est plus mignon). Les cases s\'ouvrent à minuit, heure de Paris.')));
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
          const acc = buildAccueil(fresh, ((await readAccueil()) || {}).jours);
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

  // ---------------------------------------------------------------- écran : un jour
  async function screenDay(d) {
    loading('J\'ouvre le ' + AV.dateLabel(d, config.year, false) + '…');
    let items = [];
    const published = new Set(); // médias déjà en ligne pour ce jour
    try {
      const info = manifest.days[d] || manifest.days[String(d)];
      if (info) {
        const data = await readEncrypted(AV.paths.day(d), info.rev);
        if (data) items = JSON.parse(AV.td.decode(data)).items || [];
      }
    } catch (e) {
      console.error('Ouverture du jour', d, e);
      toast(errText(e, `Impossible d'ouvrir le ${AV.dateLabel(d, config.year, false)}`), true);
      return screenBoard();
    }
    items.forEach(it => { if (it.media) published.add(it.media); });
    const removed = new Set();
    let dirty = false;
    let notifJour = (accueil && accueil.jours && accueil.jours[d]) || '';
    const up = AV.unlockedUpTo(config.year);

    const list = h('div', { class: 'elements' });
    const status = h('p', { class: 'etat-pub', role: 'status' });
    const pubBtn = h('button', { class: 'btn-plein', type: 'button', disabled: true }, `Publier le ${AV.dateLabel(d, config.year, false)}`);
    const setDirty = () => { dirty = true; pubBtn.disabled = false; status.textContent = 'Modifications non publiées'; };

    const leave = () => {
      if (dirty && !confirm('Tu as des modifications non publiées. Quitter quand même ?')) return;
      stopAllAudio();
      window.onbeforeunload = null;
      screenBoard();
    };

    function render() {
      AV.put(list, ...items.map((it, i) => itemEditor(it, i)));
      if (!items.length) AV.add(list, h('p', { class: 'vide-msg' }, 'Cette case est vide. Ajoute une ou plusieurs surprises : elles s\'afficheront dans cet ordre.'));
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
      else if (it.media) mediaURL(it).then(showUrl).catch(() => AV.put(preview, h('p', { class: 'petit' }, 'Aperçu indisponible')));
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
      else if (it.media) { AV.put(zone, h('p', { class: 'petit' }, 'Chargement…')); mediaURL(it).then(u => drawIdle(u)).catch(() => drawIdle(null)); }
      else drawIdle(null);

      return h('div', { class: 'el-corps' }, zone, file,
        h('label', { class: 'champ' }, h('span', { class: 'champ-label' }, 'Titre (facultatif)'), captionInput(it, 'Un message vocal pour toi')));
    }

    async function publish() {
      const empty = items.find(it => (it.type === 'photo' || it.type === 'voice') && !it.media && !it._pending);
      if (empty) { toast(empty.type === 'photo' ? 'Une photo n\'a pas encore d\'image.' : 'Une note vocale n\'a pas encore d\'enregistrement.', true); return; }
      const emptyCoupon = items.find(it => it.type === 'coupon' && !String(it.title || '').trim());
      if (emptyCoupon) { toast('Un bon n\'a pas de titre (« Bon pour… »).', true); return; }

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
              files.push({ path: AV.paths.media(id), bytes: await AV.encrypt(key, it._pending) });
              newIds.set(it, id);
              o.media = id;
            }
            if (o.type === 'note' && !String(o.text || '').trim()) continue;
            out.push(o);
          }
          const fresh = await loadManifest();
          if (out.length) {
            files.push({ path: AV.paths.day(d), bytes: await AV.encryptJSON(key, { v: 1, day: d, items: out }) });
            fresh.days[d] = { rev: Date.now(), n: out.length };
          } else if (fresh.days[d] || fresh.days[String(d)]) {
            files.push({ path: AV.paths.day(d), bytes: null });
            delete fresh.days[d]; delete fresh.days[String(d)];
          }
          fresh.updatedAt = new Date().toISOString();
          files.push({ path: AV.paths.manifest, bytes: await AV.encryptJSON(key, fresh) });
          const accFresh = buildAccueil(fresh, ((await readAccueil()) || {}).jours);
          if (notifJour.trim()) accFresh.jours[d] = notifJour.trim(); else delete accFresh.jours[d];
          files.push(accueilFile(accFresh));
          for (const m of removed) files.push({ path: AV.paths.media(m), bytes: null });

          await gh.commit(files, 'Calendrier de l\'Avent : mise à jour', progress);

          manifest = fresh; accueil = accFresh;
          for (const [it, id] of newIds) { it.media = id; delete it._pending; published.add(id); }
          removed.forEach(m => published.delete(m));
          removed.clear();
          dirty = false;
          status.textContent = d <= up ? 'Publié. Visible sur sa page d\'ici 2 à 3 minutes (le temps que ton site se reconstruise).' : `Publié. Elle le découvrira le ${AV.dateLabel(d, config.year, false)}.`;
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
      h('button', { class: 'retour', type: 'button', onclick: leave }, '‹ Les 24 jours'),
      header(d === 24 ? 'Le 24 : le cadeau' : AV.cap(AV.dateLabel(d, config.year, false)),
        d === 24 ? 'La dernière case, avec confettis à l\'ouverture. Mets-y ton indice ou ton message pour le cadeau.' : AV.cap(AV.dateLabel(d, config.year))),
      d <= up ? h('p', { class: 'alerte' }, 'Cette case est déjà ouvrable : elle verra tes changements peu après la publication.') : null,
      (() => {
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
        h('a', { class: 'lien', href: `./?apercu&jour=${d}`, target: '_blank', rel: 'noopener' }, 'Voir l\'aperçu de ce jour')));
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
  async function readEncrypted(rel, rev) {
    let lastErr = null;
    try {
      const b = await gh.read(rel);
      if (b) return await AV.decrypt(key, b);
    } catch (e) { lastErr = e; console.warn('Lecture API', rel, e); }
    try {
      const b = await AV.fetchBytes(rel + '?v=' + (rev || Date.now()));
      if (b) return await AV.decrypt(key, b);
    } catch (e) { lastErr = lastErr || e; console.warn('Lecture site', rel, e); }
    if (lastErr) throw lastErr;
    return null;
  }

  async function mediaURL(it) {
    if (mediaCache.has(it.media)) return mediaCache.get(it.media);
    const p = (async () => {
      const plain = await readEncrypted(AV.paths.media(it.media), 1);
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