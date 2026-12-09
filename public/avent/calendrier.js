/* calendrier.js — la page de Lalie : écran verrouillé façon iPhone, puis le plateau d'écrins */
'use strict';

/* ------------------------------------------------------------------ Paillettes d'or (fond) */
const Paillettes = (() => {
  let started = false;
  function start() {
    if (started || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = document.getElementById('paillettes');
    if (!c) return;
    started = true;
    const ctx = c.getContext('2d');
    let W, H, dpr, pts = [];
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = c.width = innerWidth * dpr; H = c.height = innerHeight * dpr;
      const n = Math.round(Math.min(46, innerWidth / 9));
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H, r: (Math.random() * 1.1 + .4) * dpr,
        s: (Math.random() * .12 + .04) * dpr, ph: Math.random() * Math.PI * 2, sp: Math.random() * .02 + .008,
      }));
    }
    resize();
    addEventListener('resize', resize);
    (function frame() {
      if (document.visibilityState === 'visible') {
        ctx.clearRect(0, 0, W, H);
        for (const p of pts) {
          p.y += p.s; p.ph += p.sp;
          if (p.y > H + 4) { p.y = -4; p.x = Math.random() * W; }
          const a = Math.max(0, Math.sin(p.ph)) * .85;
          if (a < .02) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = '#f3dfa8';
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
          if (a > .7 && p.r > 1.1 * dpr) { // petit éclat en croix
            ctx.globalAlpha = (a - .7) * 2;
            ctx.fillRect(p.x - p.r * 3, p.y - .4 * dpr, p.r * 6, .8 * dpr);
            ctx.fillRect(p.x - .4 * dpr, p.y - p.r * 3, .8 * dpr, p.r * 6);
          }
        }
        ctx.globalAlpha = 1;
      }
      requestAnimationFrame(frame);
    })();
  }
  return { start };
})();

/* ------------------------------------------------------------------ Sons discrets (synthétisés, 0 fichier) */
const Son = (() => {
  let ctx = null, out = null;
  function ensure() {
    try {
      if (!ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        ctx = new C();
        out = ctx.createGain(); out.gain.value = .55; out.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch { return null; }
  }
  function tone(f, t, dur, g = .1, type = 'sine') {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    v.gain.setValueAtTime(.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + .006);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(v).connect(out); o.start(t); o.stop(t + dur + .05);
  }
  function cloche(f, t, g = .08, dur = 1.6) { // timbre de célesta
    tone(f, t, dur, g); tone(f * 2.76, t, dur * .45, g * .28); tone(f * 5.4, t, dur * .2, g * .1);
  }
  const play = fn => { if (!ensure()) return; try { fn(ctx.currentTime + .01); } catch { /* rien */ } };
  return {
    ensure,
    clic: () => play(t => { tone(1450, t, .045, .05, 'triangle'); tone(320, t, .03, .04); }),
    erreur: () => play(t => { tone(196, t, .12, .09, 'triangle'); tone(185, t + .15, .16, .09, 'triangle'); }),
    deverrouille: () => play(t => { tone(900, t, .05, .05, 'triangle'); cloche(1318.5, t + .05, .05, .9); cloche(1975.5, t + .13, .045, 1); }),
    carillon: () => play(t => { [1318.5, 1661.2, 1975.5, 2637].forEach((f, i) => cloche(f, t + i * .075, .065)); }),
    grandCarillon: () => play(t => {
      [1046.5, 1318.5, 1568, 2093, 2637, 3136].forEach((f, i) => cloche(f, t + i * .09, .06, 2));
      [2093, 2637, 3136].forEach((f, i) => cloche(f, t + .75 + i * .12, .04, 2.2));
    }),
  };
})();

(() => {
  const { h, store, svg, icons } = AV;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
  document.addEventListener('touchstart', () => { }, { passive: true }); // active :active sur iOS

  // Disposition du plateau (4 colonnes) : le 24 au centre en grand, le 6 en large
  const LAYOUT = [7, 15, 2, 21, 11, 6, 18, 13, 1, 23, 9, 20, 24, 3, 16, 10, 8, 22, 14, 17, 5, 12, 19, 4];

  const ICO = {
    lock: '<svg class="vl-cadenas" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0 1 10 0V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="4.5" y="10" width="15" height="11" rx="3" fill="currentColor"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v3.5L4.5 16h15L18 12.5V9a6 6 0 0 0-6-6zm-2 15a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 7v10" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 2"/></svg>',
    share: '<svg class="ico-partage" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  };

  let config, key, manifest, year, unlocked = 0, preview = false, accueil = {};
  const dayCache = new Map();
  const mediaCache = new Map();
  const players = new Set();
  const opened = new Set(store.get('ouvertes', []));
  let statusEl = null;

  init();

  // ---------------------------------------------------------------- démarrage
  async function init() {
    Paillettes.start();
    try {
      config = await AV.fetchJSON('config.json?t=' + Date.now());
    } catch {
      return renderMessage('Le calendrier ne se charge pas', 'Vérifie ta connexion internet, puis recharge la page.');
    }
    if (!config) return renderMessage('Le calendrier se prépare…', 'Reviens un peu plus tard : tes surprises sont en train d\'être emballées.');
    year = config.year;
    preview = params.has('apercu') && !!store.get('atelier');
    try { accueil = (await AV.fetchJSON('accueil.json?t=' + Date.now())) || {}; } catch { accueil = {}; }
    computeUnlocked();

    // Aperçu depuis l'atelier : on saute le verrouillage avec la clé de l'atelier
    if (preview && store.get('key')) {
      try { const k = await AV.importKey(store.get('key')); if (await AV.checkKey(k, config)) key = k; } catch { /* rien */ }
    }
    if (!key) await renderLock(); // le code est demandé à chaque visite

    try { manifest = await loadManifest(); } catch {
      return renderMessage('Le calendrier ne se charge pas', 'Recharge la page dans un instant.');
    }
    renderCalendar(true);

    // Revenue après plus de 10 minutes : on reverrouille, comme un téléphone
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (!preview && hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000) location.reload();
    });
  }

  function computeUnlocked() {
    if (preview) {
      const j = parseInt(params.get('jour'), 10);
      unlocked = j >= 0 && j <= 24 ? j : 24;
    } else {
      unlocked = AV.unlockedUpTo(year);
    }
  }

  async function loadManifest() {
    const b = await AV.fetchBytes(AV.paths.manifest + '?t=' + Date.now());
    if (!b) return { days: {} };
    const m = await AV.decryptJSON(key, b);
    m.days = m.days || {};
    return m;
  }

  function mono() { return (accueil.monogramme || (manifest && manifest.herName ? manifest.herName.trim().charAt(0).toUpperCase() : '') || '✦'); }

  // ---------------------------------------------------------------- écrans simples
  function renderMessage(title, text) {
    AV.put(app, h('section', { class: 'message' }, h('h1', {}, title), h('p', {}, text)));
  }

  // ---------------------------------------------------------------- écran verrouillé + code
  function notifText() {
    const t = AV.parisToday();
    if (unlocked === 0) return 'Ton calendrier de l\'Avent s\'ouvre le 1er décembre ✨';
    if (t.y > year || (t.m === 12 && t.d > 24)) return 'Joyeux Noël ❤️';
    return (accueil.jours && accueil.jours[unlocked]) || accueil.texte || 'Ta case du jour t\'attend ❤️';
  }

  function renderLock() {
    return new Promise(resolve => {
      const fmtH = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
      const fmtD = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
      const timeEl = h('div', { class: 'vl-heure' });
      const dateEl = h('div', { class: 'vl-date' });
      const tick = () => { const n = new Date(); timeEl.textContent = fmtH.format(n); dateEl.textContent = AV.cap(fmtD.format(n)); };
      tick();
      const clock = setInterval(tick, 5000);

      const lock = h('section', { class: 'verrouillage', 'aria-label': 'Écran verrouillé' },
        h('div', { class: 'vl-filigrane', 'aria-hidden': 'true' }, mono()),
        h('div', { class: 'vl-haut' }, svg(ICO.lock), dateEl, timeEl),
        h('div', { class: 'notif' },
          h('div', { class: 'notif-icone', 'aria-hidden': 'true' }, h('span', { class: 'metal' }, mono())),
          h('div', {},
            h('div', { class: 'notif-tete' }, h('strong', {}, accueil.from || 'Calendrier de l\'Avent'), h('span', {}, 'maintenant')),
            h('p', {}, notifText()))),
        h('button', { class: 'vl-glisser', type: 'button' }, h('span', {}, 'Balayez vers le haut pour déverrouiller'), h('span', { class: 'vl-barre', 'aria-hidden': 'true' })));

      const dots = h('div', { class: 'code-points', 'aria-hidden': 'true' }, Array.from({ length: 6 }, () => h('span')));
      const live = h('p', { class: 'sr-only', 'aria-live': 'assertive' });
      const action = h('button', { class: 'clavier-action', type: 'button' }, 'Annuler');
      const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ']];
      const keyBtn = (n, l) => {
        const b = h('button', { class: 'touche', type: 'button', 'aria-label': n }, h('span', { class: 'touche-chiffre' }, n), h('span', { class: 'touche-lettres' }, l));
        b.addEventListener('click', () => press(n));
        b.addEventListener('pointerdown', () => b.classList.add('appui'));
        const off = () => setTimeout(() => b.classList.remove('appui'), 90);
        b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
        return b;
      };
      const pad = h('div', { class: 'clavier' }, KEYS.map(([n, l]) => keyBtn(n, l)), h('span'), keyBtn('0', ''), action);
      const panel = h('section', { class: 'code', 'aria-label': 'Saisie du code', hidden: true },
        h('div', { class: 'code-mono metal', 'aria-hidden': 'true' }, mono()),
        h('p', { class: 'code-titre' }, 'Saisissez le code'), dots, pad, live);
      const screen = h('div', { class: 'ecran-verrou' }, lock, panel);
      AV.put(app, screen);

      let digits = '', busy = false;
      const draw = () => {
        [...dots.children].forEach((d, i) => d.classList.toggle('plein', i < digits.length));
        action.textContent = digits.length ? 'Supprimer' : 'Annuler';
      };
      function showPanel() {
        Son.ensure();
        if (!panel.hidden) return;
        lock.classList.add('cache');
        panel.hidden = false;
        requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('visible')));
      }
      function hidePanel() {
        digits = ''; draw();
        panel.classList.remove('visible');
        lock.classList.remove('cache');
        setTimeout(() => { if (!panel.classList.contains('visible')) panel.hidden = true; }, 350);
      }
      async function press(n) {
        if (busy || digits.length >= 6) return;
        Son.clic();
        digits += n; draw();
        if (digits.length === 6) { busy = true; await AV.sleep(90); await verify(); }
      }
      async function verify() {
        let ok = false, k = null;
        try { k = await AV.deriveKey(digits, config.kdf); ok = await AV.checkKey(k, config); } catch { ok = false; }
        if (ok) {
          key = k;
          Son.deverrouille();
          clearInterval(clock);
          document.removeEventListener('keydown', onKey);
          screen.classList.add('ouvert');
          await AV.sleep(reduceMotion ? 0 : 480);
          resolve();
          return;
        }
        Son.erreur();
        if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
        live.textContent = 'Code incorrect';
        dots.classList.remove('secoue'); void dots.offsetWidth; dots.classList.add('secoue');
        await AV.sleep(500);
        digits = ''; draw(); busy = false;
      }
      action.addEventListener('click', () => {
        if (digits.length) { digits = digits.slice(0, -1); draw(); } else hidePanel();
      });

      // Ouvrir le clavier : balayer vers le haut, ou toucher l'écran
      let y0 = null;
      lock.addEventListener('pointerdown', e => { y0 = e.clientY; });
      lock.addEventListener('pointerup', e => { if (y0 !== null) { y0 = null; showPanel(); } });
      lock.addEventListener('pointermove', e => { if (y0 !== null && y0 - e.clientY > 30) { y0 = null; showPanel(); } });
      lock.querySelector('.vl-glisser').addEventListener('click', showPanel);

      // Clavier physique (ordinateur)
      function onKey(e) {
        if (/^\d$/.test(e.key)) {
          showPanel(); press(e.key);
          const k = pad.querySelector(`.touche[aria-label="${e.key}"]`);
          if (k) { k.classList.add('appui'); setTimeout(() => k.classList.remove('appui'), 110); }
        }
        else if (e.key === 'Backspace') { if (digits.length) { digits = digits.slice(0, -1); draw(); } }
        else if (e.key === 'Escape') hidePanel();
        else if (e.key === 'Enter' || e.key === ' ') showPanel();
      }
      document.addEventListener('keydown', onKey);
    });
  }

  // ---------------------------------------------------------------- le calendrier
  function statusText() {
    if (unlocked === 0) return 'Rendez-vous le 1er décembre pour ouvrir le premier écrin.';
    if (unlocked >= 24) return opened.has(24) ? 'Joyeux Noël ❤️' : 'C\'est le grand jour : le grand écrin t\'attend.';
    if (!opened.has(unlocked)) return `L'écrin du ${AV.dateLabel(unlocked, year, false)} t'attend.`;
    const reste = 24 - unlocked;
    return reste === 1 ? 'Prochain écrin demain : le grand cadeau.' : `Prochain écrin demain. Plus que ${reste} jours avant le grand cadeau.`;
  }

  function renderCalendar(entree) {
    const name = (manifest.herName || '').trim();
    statusEl = h('p', { class: 'statut' }, statusText());
    const today = unlocked >= 1 && unlocked <= 24 ? unlocked : 0;
    const grid = h('div', { class: 'grille' }, LAYOUT.map(d => ecrin(d, today)));

    AV.put(app, h('div', { class: 'vue' + (entree && !reduceMotion ? ' entree' : '') },
      preview ? h('p', { class: 'bandeau-apercu' }, unlocked === 24
        ? 'Aperçu : tout est ouvert. Lalie, elle, découvrira un écrin par jour.'
        : `Aperçu au ${AV.dateLabel(unlocked || 1, year, false)}.`) : null,
      h('header', { class: 'tete' },
        h('div', { class: 'sceau', 'aria-hidden': 'true' }, h('span', { class: 'metal' }, mono())),
        h('p', { class: 'tete-sur' }, 'Le calendrier de l\'Avent de'),
        h('h1', { class: 'tete-nom metal' }, name || 'toi'),
        statusEl),
      h('div', { class: 'actions' },
        h('button', { class: 'btn-filet', type: 'button', onclick: openCoupons }, svg(ICO.ticket), 'Mes bons'),
        unlocked < 24 || preview ? h('button', { class: 'btn-filet', type: 'button', onclick: openReminderSheet }, svg(ICO.bell), 'Rappel de 10h') : null),
      encart(),
      h('div', { class: 'plateau' }, grid),
      manifest.fromName ? h('p', { class: 'pied' }, `Créé pour toi par ${manifest.fromName} `, h('span', { class: 'coeur' }, svg(icons.heart))) : null));
  }

  function pocketState(d) {
    if (d > unlocked) return 'verrouillee';
    return opened.has(d) ? 'est-ouverte' : 'a-ouvrir';
  }

  function ecrin(d, today) {
    const state = pocketState(d);
    const label = `${AV.dateLabel(d, year, false)}, ${state === 'verrouillee' ? 's\'ouvre plus tard' : state === 'est-ouverte' ? 'déjà ouvert' : 'à ouvrir'}`;
    const cls = ['ecrin', state, d === 24 ? 'geant' : '', d === 6 ? 'large' : '', d === today && !opened.has(d) ? 'aujourdhui' : ''];
    const b = h('button', { class: cls.filter(Boolean).join(' '), type: 'button', 'aria-label': label, 'data-jour': d },
      h('span', { class: 'ecrin-interieur', 'aria-hidden': 'true' }),
      h('span', { class: 'ecrin-couvercle', 'aria-hidden': 'true' }, h('span', { class: 'fermoir' })),
      d === 24 ? [h('span', { class: 'ruban', 'aria-hidden': 'true' }), h('span', { class: 'noeud', 'aria-hidden': 'true' })] : null,
      h('span', { class: 'ecrin-num', 'aria-hidden': 'true' }, String(d)));
    b.addEventListener('click', () => onEcrin(d, b));
    return b;
  }

  async function onEcrin(d, b) {
    Son.ensure();
    if (d > unlocked) {
      b.classList.remove('non'); void b.offsetWidth; b.classList.add('non');
      toast(d - unlocked === 1 ? 'Patience : celui-ci s\'ouvre demain.' : `Patience : celui-ci s'ouvre le ${AV.dateLabel(d, year, false)}.`);
      return;
    }
    const first = !opened.has(d);
    if (first) {
      (d === 24 ? Son.grandCarillon : Son.carillon)();
      if (!reduceMotion) { b.classList.add('ouvre'); await AV.sleep(520); }
    }
    openDay(d, first);
    if (first) {
      opened.add(d);
      store.set('ouvertes', [...opened]);
      b.classList.remove('ouvre', 'a-ouvrir', 'aujourdhui');
      b.classList.add('est-ouverte');
      if (statusEl) statusEl.textContent = statusText();
    }
  }

  // ---------------------------------------------------------------- contenu d'un jour
  async function getDay(d) {
    if (dayCache.has(d)) return dayCache.get(d);
    const info = manifest.days[d] || manifest.days[String(d)];
    if (!info) return null;
    const b = await AV.fetchBytes(AV.paths.day(d) + '?v=' + (info.rev || 0));
    if (!b) return null;
    const data = await AV.decryptJSON(key, b);
    dayCache.set(d, data);
    return data;
  }

  function getMedia(item) {
    if (mediaCache.has(item.media)) return mediaCache.get(item.media);
    const p = (async () => {
      const b = await AV.fetchBytes(AV.paths.media(item.media));
      if (!b) throw new Error('média introuvable');
      const plain = await AV.decrypt(key, b);
      return URL.createObjectURL(new Blob([plain], { type: item.mime || 'application/octet-stream' }));
    })();
    mediaCache.set(item.media, p);
    p.catch(() => mediaCache.delete(item.media));
    return p;
  }

  async function openDay(d, first) {
    const gift = d === 24;
    const { body } = openSheet({ gift });
    const list = h('div', { class: 'contenus' }, h('p', { class: 'attente' }, 'J\'ouvre l\'écrin…'));
    AV.add(body,
      h('div', { class: 'feuille-tete' },
        gift ? h('div', { class: 'mini-ecrin', 'aria-hidden': 'true' }, h('div', { class: 'satin' }), h('div', { class: 'boite' }), h('div', { class: 'couv' })) : h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'),
        gift ? h('h2', {}, 'Le grand jour') : h('h2', { class: 'chiffre' }, String(d)),
        h('p', { class: 'date' }, AV.cap(AV.dateLabel(d, year, true)))),
      list);
    if (gift && first && !reduceMotion) setTimeout(poussiereDor, 380);

    let data = null;
    try { data = await getDay(d); } catch {
      AV.put(list, h('p', { class: 'attente' }, 'Cet écrin ne s\'ouvre pas pour l\'instant. Vérifie ta connexion et réessaie.'));
      return;
    }
    if (!data || !data.items || !data.items.length) {
      AV.put(list, h('div', { class: 'mot' }, h('p', {}, 'Ta surprise arrive très bientôt… reviens un peu plus tard ❤️')));
      return;
    }
    AV.put(list, data.items.map(it => renderItem(it, d)));
  }

  function renderItem(it, d) {
    switch (it.type) {
      case 'note': return h('div', { class: 'mot' }, h('p', {}, it.text || ''));
      case 'voice': return voicePlayer(it);
      case 'photo': return photoCard(it);
      case 'coupon': return couponCard(it, d);
      default: return null;
    }
  }

  function voicePlayer(it) {
    const peaks = Array.isArray(it.peaks) && it.peaks.length ? it.peaks : fakePeaks(it.media || 'x');
    const bars = peaks.map(p => h('span', { style: `height:${Math.max(18, Math.round(p * 100))}%` }));
    const time = h('span', { class: 'vocal-temps' }, it.duration ? AV.fmtDuration(it.duration) : '…');
    const btn = h('button', { class: 'vocal-play', type: 'button', 'aria-label': 'Écouter le message vocal', disabled: true }, svg(icons.play));
    const box = h('div', { class: 'vocal' }, btn,
      h('div', {}, h('span', { class: 'vocal-titre' }, it.caption || 'Un message vocal pour toi'), h('div', { class: 'vocal-ondes', 'aria-hidden': 'true' }, bars)),
      time);
    let audio = null;
    const total = () => (audio && isFinite(audio.duration) && audio.duration > 0 ? audio.duration : it.duration || 0);
    const setPlaying = on => { AV.put(btn, svg(on ? icons.pause : icons.play)); btn.setAttribute('aria-label', on ? 'Mettre en pause' : 'Écouter le message vocal'); };
    getMedia(it).then(url => {
      audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      players.add(audio);
      btn.disabled = false;
      audio.addEventListener('timeupdate', () => {
        const r = total() ? audio.currentTime / total() : 0;
        const n = Math.round(r * bars.length);
        bars.forEach((b, i) => b.classList.toggle('joue', i < n));
        time.textContent = AV.fmtDuration(audio.currentTime) + ' / ' + AV.fmtDuration(total());
      });
      audio.addEventListener('loadedmetadata', () => { if (!it.duration && isFinite(audio.duration)) time.textContent = AV.fmtDuration(audio.duration); });
      audio.addEventListener('play', () => setPlaying(true));
      audio.addEventListener('pause', () => setPlaying(false));
      audio.addEventListener('ended', () => { setPlaying(false); bars.forEach(b => b.classList.remove('joue')); time.textContent = AV.fmtDuration(total()); });
      audio.addEventListener('error', () => { box.classList.add('erreur'); time.textContent = 'Lecture impossible'; btn.disabled = true; });
    }).catch(() => { box.classList.add('erreur'); time.textContent = 'Indisponible'; });
    btn.addEventListener('click', () => {
      if (!audio) return;
      if (audio.paused) {
        players.forEach(p => { if (p !== audio) p.pause(); });
        audio.play().catch(() => toast('Le son ne démarre pas. Monte le volume et réessaie.'));
      } else audio.pause();
    });
    return box;
  }

  function fakePeaks(seed) {
    let x = 0;
    for (const c of seed) x = (x * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 36 }, (_, i) => {
      x = (x * 1103515245 + 12345) >>> 0;
      return 0.25 + 0.6 * Math.abs(Math.sin(i / 3)) * ((x % 100) / 100 * 0.6 + 0.4);
    });
  }

  function photoCard(it) {
    const img = h('img', { alt: it.caption || 'Photo surprise', decoding: 'async' });
    const btn = h('button', { class: 'photo-cadre', type: 'button', 'aria-label': 'Agrandir la photo' }, img);
    const fig = h('figure', { class: 'photo' }, btn, it.caption ? h('figcaption', {}, it.caption) : null);
    getMedia(it).then(url => { img.src = url; }).catch(() => { AV.put(btn, h('p', { class: 'attente' }, 'Photo indisponible')); });
    btn.addEventListener('click', () => {
      if (!img.src) return;
      const v = h('div', { class: 'visionneuse', role: 'dialog', 'aria-label': 'Photo', tabindex: '-1' }, h('img', { src: img.src, alt: img.alt }));
      const close = () => { v.remove(); document.removeEventListener('keydown', esc); };
      const esc = e => { if (e.key === 'Escape') close(); };
      v.addEventListener('click', close);
      document.addEventListener('keydown', esc);
      AV.add(document.body, v);
      v.focus();
    });
    return fig;
  }

  function couponCard(it, d, withDay = false) {
    const actions = h('div', { class: 'bon-actions' });
    const card = h('div', { class: 'bon' },
      withDay ? h('span', { class: 'bon-jour' }, 'Trouvé le ' + AV.dateLabel(d, year, false)) : null,
      h('span', { class: 'bon-emoji', 'aria-hidden': 'true' }, it.emoji || '🎁'),
      h('p', { class: 'bon-pour' }, 'Bon pour'),
      h('h3', { class: 'bon-titre' }, it.title || 'une surprise'),
      it.details ? h('p', { class: 'bon-details' }, it.details) : null,
      actions);

    const who = manifest.fromName || 'lui';
    const text = `J'utilise mon bon pour ${it.title || 'une surprise'} 😘`;
    const phone = (manifest.fromPhone || '').replace(/[^\d+]/g, '');
    const notifyBtn = cls => {
      if (phone) return h('a', { class: cls, href: `sms:${phone}${isIOS ? '&' : '?'}body=${encodeURIComponent(text)}` }, `Prévenir ${who}`);
      return h('button', {
        class: cls, type: 'button', onclick: () => {
          if (navigator.share) navigator.share({ text }).catch(() => { /* annulé */ });
          else navigator.clipboard?.writeText(text).then(() => toast('Message copié : envoie-le-lui !'), () => toast(text));
        },
      }, `Prévenir ${who}`);
    };
    const draw = justUsed => {
      const local = store.get('bons', {})[it.id];
      const u = local || (manifest.bonsUtilises || {})[it.id];
      card.classList.toggle('est-utilise', !!u);
      card.querySelector('.cachet')?.remove();
      if (u) {
        AV.add(card, h('div', { class: 'cachet', 'aria-label': 'Bon utilisé' }, h('span', {}, 'Utilisé', h('br'), new Date(u).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))));
        AV.put(actions, local ? notifyBtn(justUsed ? 'bon-btn plein' : 'bon-annuler') : null);
      } else {
        const useBtn = h('button', { class: 'bon-btn', type: 'button' }, 'Utiliser ce bon');
        useBtn.addEventListener('click', () => {
          AV.put(actions,
            h('button', {
              class: 'bon-btn plein', type: 'button', onclick: () => {
                const all = store.get('bons', {}); all[it.id] = new Date().toISOString(); store.set('bons', all);
                Son.deverrouille();
                draw(true);
              },
            }, 'Oui, je l\'utilise'),
            h('button', { class: 'bon-annuler', type: 'button', onclick: () => draw(false) }, 'Annuler'));
        });
        AV.put(actions, useBtn);
      }
    };
    draw(false);
    return card;
  }

  // ---------------------------------------------------------------- mes bons
  async function openCoupons() {
    const { body } = openSheet();
    const list = h('div', { class: 'contenus' }, h('p', { class: 'attente' }, 'Je rassemble tes bons…'));
    AV.add(body, h('div', { class: 'feuille-tete' }, h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'), h('h2', {}, 'Mes bons'), h('p', { class: 'date' }, 'Tous ceux que tu as trouvés dans tes écrins')), list);
    const found = [];
    const days = Object.keys(manifest.days).map(Number).filter(d => d <= unlocked && opened.has(d)).sort((a, b) => a - b);
    for (const d of days) {
      try {
        const data = await getDay(d);
        for (const it of (data && data.items) || []) if (it.type === 'coupon') found.push([it, d]);
      } catch { /* jour indisponible */ }
    }
    AV.put(list, found.length
      ? found.map(([it, d]) => couponCard(it, d, true))
      : h('p', { class: 'attente' }, 'Tes bons apparaîtront ici dès que tu les trouveras dans les écrins.'));
  }

  // ---------------------------------------------------------------- encarts : rappel 10h, puis écran d'accueil
  function reminderStart() {
    const t = AV.parisToday();
    if (t.y < year || (t.y === year && t.m < 12)) return 1;
    if (t.y > year) return 0;
    const start = t.h < 10 ? t.d : t.d + 1;
    return start > 24 ? 0 : start;
  }
  function googleLink() {
    const start = reminderStart() || 1;
    const day = `${year}12${AV.pad2(start)}`;
    const url = location.origin + location.pathname.replace(/[^/]*$/, '');
    const p = new URLSearchParams({
      action: 'TEMPLATE',
      text: manifest.reminderText || '🎄 Pense à ouvrir ta case du jour !',
      dates: `${day}T100000/${day}T101000`,
      ctz: 'Europe/Paris',
      details: 'Ta surprise du jour t\'attend : ' + url,
      recur: `RRULE:FREQ=DAILY;COUNT=${24 - start + 1}`,
    });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }
  function reminderButtons(onDone, primaryCls = 'btn-or', secondaryCls = 'btn-filet') {
    const done = () => { store.set('rappelVu', true); if (onDone) setTimeout(onDone, 400); };
    const apple = h('a', { class: isIOS ? primaryCls : secondaryCls, href: AV.paths.ics, onclick: done }, 'Agenda iPhone');
    const google = h('a', { class: isIOS ? secondaryCls : primaryCls, href: googleLink(), target: '_blank', rel: 'noopener', onclick: done }, 'Google Agenda');
    return isIOS ? [apple, google] : [google, apple];
  }
  function encart() {
    if (preview) return null;
    if (!store.get('rappelVu') && reminderStart()) {
      const card = h('section', { class: 'encart' });
      const close = () => card.remove();
      AV.add(card,
        h('h2', {}, 'Un rappel chaque matin à 10h ?'),
        h('p', {}, 'Ajoute-le à ton agenda : ton téléphone te préviendra jusqu\'au 24.'),
        h('div', { class: 'rangee' }, reminderButtons(close),
          h('button', { class: 'lien-discret', type: 'button', onclick: () => { store.set('rappelVu', true); close(); } }, 'Plus tard')));
      return card;
    }
    if (isIOS && !navigator.standalone && !store.get('accueilVu')) {
      const card = h('section', { class: 'encart' });
      const close = () => { store.set('accueilVu', true); card.remove(); };
      AV.add(card,
        h('h2', {}, 'Ton calendrier, comme une appli'),
        h('p', {}, 'Dans Safari, touche ', svg(ICO.share), ' Partager (ou ••• puis Partager), puis « Sur l\'écran d\'accueil ». Il s\'ouvrira en plein écran, avec son icône dorée.'),
        h('div', { class: 'rangee' },
          h('button', { class: 'btn-or', type: 'button', onclick: close }, 'C\'est fait'),
          h('button', { class: 'lien-discret', type: 'button', onclick: close }, 'Plus tard')));
      return card;
    }
    return null;
  }
  function openReminderSheet() {
    const { body, close } = openSheet();
    AV.add(body,
      h('div', { class: 'feuille-tete' }, h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'), h('h2', {}, 'Le rappel de 10h'), h('p', { class: 'date' }, 'Une notification chaque matin jusqu\'au 24')),
      h('div', { class: 'contenus' },
        h('p', { style: 'margin:0;line-height:1.5;text-align:center' }, 'Choisis ton agenda. Sur iPhone, touche « Tout ajouter » quand il te le propose.'),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center' }, reminderButtons(close, 'bon-btn plein', 'bon-btn'))));
  }

  // ---------------------------------------------------------------- feuille, toast, poussière d'or
  function openSheet({ gift = false } = {}) {
    const closeBtn = h('button', { class: 'feuille-fermer', type: 'button', 'aria-label': 'Fermer' }, '×');
    const body = h('div', { class: 'feuille-corps' });
    const sheet = h('div', { class: 'feuille' + (gift ? ' feuille-cadeau' : ''), role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }, closeBtn, body);
    const veil = h('div', { class: 'voile' }, sheet);
    const prev = document.activeElement;
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.visionneuse')) close(); };
    function close() {
      players.forEach(p => p.pause());
      veil.classList.remove('visible');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => { veil.remove(); if (!document.querySelector('.voile')) document.body.classList.remove('fige'); prev?.focus?.(); }, 320);
    }
    veil.addEventListener('click', e => { if (e.target === veil) close(); });
    closeBtn.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    AV.add(document.body, veil);
    document.body.classList.add('fige');
    requestAnimationFrame(() => requestAnimationFrame(() => veil.classList.add('visible')));
    sheet.focus({ preventScroll: true });
    return { body, close, sheet };
  }

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visible'), 2800);
  }

  function poussiereDor() {
    const c = h('canvas', { id: 'confettis', 'aria-hidden': 'true' });
    AV.add(document.body, c);
    const ctx = c.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.width = innerWidth * dpr, H = c.height = innerHeight * dpr;
    const colors = ['#f3dfa8', '#d8b46a', '#fff6dc', '#b8913f', '#b23149', '#f6efe1'];
    const parts = Array.from({ length: 170 }, (_, i) => ({
      x: W / 2 + (Math.random() - .5) * W * .25, y: H * .42,
      vx: (Math.random() - .5) * 15 * dpr, vy: -(Math.random() * 14 + 7) * dpr,
      s: (Math.random() * 3 + 1.5) * dpr, r: Math.random() * 6, vr: (Math.random() - .5) * .3,
      c: colors[i % colors.length], kind: i % 3, // 0 étoile, 1 paillette ronde, 2 ruban
    }));
    const t0 = performance.now();
    (function frame(t) {
      const el = t - t0;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += .34 * dpr; p.vx *= .985; p.vy *= .995; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.globalAlpha = Math.max(0, 1 - el / 3400);
        ctx.fillStyle = p.c;
        if (p.kind === 0) {
          ctx.beginPath();
          for (let k = 0; k < 8; k++) { const rr = k % 2 ? p.s * .45 : p.s * 1.6; ctx.lineTo(Math.cos(k * Math.PI / 4) * rr, Math.sin(k * Math.PI / 4) * rr); }
          ctx.closePath(); ctx.fill();
        } else if (p.kind === 1) {
          ctx.beginPath(); ctx.arc(0, 0, p.s * .7, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillRect(-p.s, -p.s * 2, p.s * 2, p.s * 4 * Math.abs(Math.cos(p.r * 2)));
        }
        ctx.restore();
      }
      if (el < 3400) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }
})();
