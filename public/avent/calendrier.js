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

/* ------------------------------------------------------------------ Sons, musique de fond, bouton muet (tout est synthétisé : 0 fichier) */
const Son = (() => {
  let ctx = null, out = null, fx = null, music = null, wet = null;
  let musicOn = false, loopTimer = null, ducked = false;
  const muet = () => !!AV.store.get('muet', false);

  function ensure() {
    try {
      if (!ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        ctx = new C();
        out = ctx.createGain(); out.gain.value = 1; out.connect(ctx.destination);
        fx = ctx.createGain(); fx.gain.value = .55; fx.connect(out);
        // petite réverbération (deux échos) pour la boîte à musique
        music = ctx.createGain(); music.gain.value = 0; music.connect(out);
        wet = ctx.createGain(); wet.gain.value = .32;
        const d1 = ctx.createDelay(); d1.delayTime.value = .13;
        const d2 = ctx.createDelay(); d2.delayTime.value = .21;
        const fb = ctx.createGain(); fb.gain.value = .35;
        music.connect(d1); d1.connect(wet); d1.connect(d2); d2.connect(fb); fb.connect(d1); d2.connect(wet); wet.connect(out);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch { return null; }
  }
  function tone(dest, f, t, dur, g = .1, type = 'sine') {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    v.gain.setValueAtTime(.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + .006);
    v.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(v).connect(dest); o.start(t); o.stop(t + dur + .05);
  }
  function cloche(f, t, g = .08, dur = 1.6) { // timbre de célesta
    tone(fx, f, t, dur, g); tone(fx, f * 2.76, t, dur * .45, g * .28); tone(fx, f * 5.4, t, dur * .2, g * .1);
  }
  const play = fn => { if (muet() || !ensure()) return; try { fn(ctx.currentTime + .01); } catch { /* rien */ } };

  // « Douce nuit » (Franz Gruber, 1818 — domaine public), en boîte à musique.
  // [note MIDI, durée en croches] ; mesure à 6/8.
  const MELODIE = [
    [67, 3], [69, 1], [67, 2], [64, 6], [67, 3], [69, 1], [67, 2], [64, 6],
    [74, 4], [74, 2], [71, 6], [72, 4], [72, 2], [67, 6],
    [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
    [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
    [74, 4], [74, 2], [77, 3], [74, 1], [71, 2], [72, 6], [76, 6],
    [72, 3], [67, 1], [64, 2], [67, 3], [65, 1], [62, 2], [60, 12],
  ];
  const BASSES = [48, 48, 48, 48, 43, 43, 48, 48, 41, 48, 48, 48, 41, 48, 48, 48, 43, 43, 48, 48, 48, 43, 48, 48];
  const CROCHE = .36;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function noteBoite(m, t, g) {
    const f = hz(m + 12);
    tone(music, f, t, 1.8, g); tone(music, f * 2, t, .9, g * .32); tone(music, f * 3, t, .45, g * .12); tone(music, f * 4.2, t, .12, g * .08, 'triangle');
  }
  function boucle() {
    if (!musicOn || !ctx) return;
    let t = ctx.currentTime + .15;
    const t0 = t;
    for (const [m, dur] of MELODIE) { noteBoite(m, t, .09); t += dur * CROCHE; }
    BASSES.forEach((b, i) => noteBoite(b, t0 + i * 6 * CROCHE, .05));
    const total = (t - t0) + 2.5;
    loopTimer = setTimeout(boucle, total * 1000 - 400);
  }
  function setVolume(v, sec = .8) {
    if (!music) return;
    const now = ctx.currentTime;
    music.gain.cancelScheduledValues(now);
    music.gain.setValueAtTime(music.gain.value, now);
    music.gain.linearRampToValueAtTime(v, now + sec);
  }
  function startMusic() {
    if (muet() || musicOn || !ensure()) return;
    musicOn = true;
    setVolume(ducked ? 0 : .55, 2.5);
    boucle();
  }
  function stopMusic() {
    musicOn = false;
    clearTimeout(loopTimer);
    if (music && ctx) setVolume(0, .4);
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.visibilityState === 'hidden') { stopMusic(); ctx.suspend && ctx.suspend(); }
    else if (AV.store.get('musiqueVoulue', false) && !muet()) { ctx.resume(); startMusic(); }
  });
  return {
    ensure, muet,
    clic: () => play(t => { tone(fx, 1450, t, .045, .05, 'triangle'); tone(fx, 320, t, .03, .04); }),
    erreur: () => play(t => { tone(fx, 196, t, .12, .09, 'triangle'); tone(fx, 185, t + .15, .16, .09, 'triangle'); }),
    deverrouille: () => play(t => { tone(fx, 900, t, .05, .05, 'triangle'); cloche(1318.5, t + .05, .05, .9); cloche(1975.5, t + .13, .045, 1); }),
    carillon: () => play(t => { [1318.5, 1661.2, 1975.5, 2637].forEach((f, i) => cloche(f, t + i * .075, .065)); }),
    eclat: () => play(t => { [2093, 2637, 3136, 4186].forEach((f, i) => cloche(f, t + i * .05, .04, .9)); }),
    grandCarillon: () => play(t => {
      [1046.5, 1318.5, 1568, 2093, 2637, 3136].forEach((f, i) => cloche(f, t + i * .09, .06, 2));
      [2093, 2637, 3136].forEach((f, i) => cloche(f, t + .75 + i * .12, .04, 2.2));
    }),
    musique() { AV.store.set('musiqueVoulue', true); startMusic(); },
    attenuer(on) { ducked = on; if (musicOn) setVolume(on ? 0 : .55, on ? .3 : 1.5); },
    basculer() {
      const m = !muet();
      AV.store.set('muet', m);
      if (m) stopMusic(); else { ensure(); startMusic(); }
      return m;
    },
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
    coffret: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3.5" y="9" width="17" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 9h18M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zm0 0c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    lettre: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 7l8.5 6.5L20.5 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    serrure: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="9.5" r="3.6" fill="currentColor"/><path d="M10.2 11.5h3.6l1.2 8h-6z" fill="currentColor"/></svg>',
    sonOn: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    sonOff: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    share: '<svg class="ico-partage" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  };

  let config, key, manifest, year, unlocked = 0, preview = false, accueil = {};
  const dayCache = new Map();
  const mediaCache = new Map();
  const players = new Set();
  const opened = new Set(store.get('ouvertes', []));
  let statusEl = null;
  let countdownTimer = null;
  let bonsBtn = null;
  const lettresOuvertes = new Set(store.get('lettresOuvertes', []));
  const lettreCache = new Map();
  const isStandalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  // Les bons des écrins déjà ouverts avant cette version ne sont pas à gratter
  if (!store.get('gratteBase')) store.set('gratteBase', [...opened]);
  const gratteBase = new Set(store.get('gratteBase', []));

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
    majBadge();
    if (apresNoel() && (preview || !store.get('resumeVu'))) setTimeout(openResume, 900);
    if (preview && params.has('lettres')) setTimeout(() => openLettres(), 500);
    if (preview && params.has('secret') && manifest.secret && config.secret) {
      AV.deriveKey(manifest.secret.code, config.secret.kdf).then(k2 => setTimeout(() => openSecret(k2), 500)).catch(() => toast('Aperçu de l\'écrin secret impossible'));
    }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* pas de notifications */ });
    if (!Son.muet()) {
      Son.musique();
      // en aperçu (pas de code tapé), le son démarre au premier toucher
      document.addEventListener('pointerdown', () => { if (!Son.muet()) { Son.ensure(); Son.musique(); } }, { once: true });
    }

    // Revenue après plus de 10 minutes : on reverrouille, comme un téléphone
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (!preview && hiddenAt && Date.now() - hiddenAt > 10 * 60 * 1000) location.reload();
    });
  }

  function apresNoel() {
    const t = AV.parisToday();
    if (preview) return params.has('resume');
    return t.y > year || (t.y === year && t.m === 12 && t.d >= 25);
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
        let ok = false, k = null, k2 = null;
        try {
          const essais = [AV.deriveKey(digits, config.kdf)];
          if (config.secret) essais.push(AV.deriveKey(digits, config.secret.kdf));
          [k, k2] = await Promise.all(essais);
          ok = await AV.checkKey(k, config);
        } catch { ok = false; }
        if (!ok && k2) {
          let secretOk = false;
          try { secretOk = await AV.checkKey(k2, config.secret); } catch { secretOk = false; }
          if (secretOk) {
            Son.grandCarillon();
            if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
            screen.classList.add('secret-trouve');
            await AV.sleep(reduceMotion ? 0 : 420);
            openSecret(k2, () => { screen.classList.remove('secret-trouve'); digits = ''; draw(); busy = false; });
            return;
          }
        }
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
    if (apresNoel() && !preview) return 'Joyeux Noël ❤️ Ton coffret reste ouvert pour toujours.';
    if (unlocked >= 24) return opened.has(24) ? 'Joyeux Noël ❤️' : 'C\'est le grand jour : le grand écrin t\'attend.';
    if (!opened.has(unlocked)) return `L'écrin du ${AV.dateLabel(unlocked, year, false)} t'attend.`;
    const reste = 24 - unlocked;
    return reste === 1 ? 'Prochain écrin demain : le grand cadeau.' : `Prochain écrin demain. Plus que ${reste} jours avant le grand cadeau.`;
  }

  function renderCalendar(entree) {
    const name = (manifest.herName || '').trim();
    statusEl = h('p', { class: 'statut' }, statusText());
    const sonBtn = h('button', { class: 'btn-son', type: 'button', 'aria-label': Son.muet() ? 'Activer le son' : 'Couper le son', 'aria-pressed': String(Son.muet()) }, svg(Son.muet() ? ICO.sonOff : ICO.sonOn));
    sonBtn.addEventListener('click', () => {
      const m = Son.basculer();
      AV.put(sonBtn, svg(m ? ICO.sonOff : ICO.sonOn));
      sonBtn.setAttribute('aria-label', m ? 'Activer le son' : 'Couper le son');
      sonBtn.setAttribute('aria-pressed', String(m));
      toast(m ? 'Son coupé' : 'Son activé ♪');
    });
    const today = unlocked >= 1 && unlocked <= 24 ? unlocked : 0;
    const grid = h('div', { class: 'grille' }, LAYOUT.map(d => ecrin(d, today)));

    AV.put(app, h('div', { class: 'vue' + (entree && !reduceMotion ? ' entree' : '') }, sonBtn,
      preview ? h('p', { class: 'bandeau-apercu' }, unlocked === 24
        ? 'Aperçu : tout est ouvert. Lalie, elle, découvrira un écrin par jour.'
        : `Aperçu au ${AV.dateLabel(unlocked || 1, year, false)}.`) : null,
      h('header', { class: 'tete' },
        h('div', { class: 'sceau', 'aria-hidden': 'true' }, h('span', { class: 'metal' }, mono())),
        h('p', { class: 'tete-sur' }, 'Le calendrier de l\'Avent de'),
        h('h1', { class: 'tete-nom metal' }, name || 'toi'),
        statusEl,
        compteARebours()),
      h('div', { class: 'actions' },
        (bonsBtn = h('button', { class: 'btn-filet', type: 'button', onclick: openCoupons }, svg(ICO.ticket), 'Mes bons', h('span', { class: 'pastille', hidden: true }))),
        h('button', { class: 'btn-filet', type: 'button', onclick: openCoffret }, svg(ICO.coffret), 'Mon coffret'),
        (manifest.lettres || []).length ? h('button', { class: 'btn-filet', type: 'button', onclick: () => openLettres() }, svg(ICO.lettre), 'Ouvre quand…') : null,
        unlocked < 24 || preview ? h('button', { class: 'btn-filet', type: 'button', onclick: openReminderSheet }, svg(ICO.bell), 'Rappel de 10h') : null),
      apresNoel() ? h('section', { class: 'encart encart-resume' },
        h('h2', {}, 'Ton Avent en résumé'),
        h('p', {}, 'Vingt-quatre écrins plus tard, voici ton mois de décembre.'),
        h('div', { class: 'rangee' }, h('button', { class: 'btn-or', type: 'button', onclick: openResume }, 'Le revoir'))) : encart(),
      h('div', { class: 'plateau' }, grid),
      manifest.fromName ? h('p', { class: 'pied' }, `Créé pour toi par ${manifest.fromName} `, h('span', { class: 'coeur' }, svg(icons.heart))) : null));
  }

  // Tous les bons trouvés : dans les écrins ouverts, puis dans les lettres ouvertes
  async function bonsTrouves() {
    const found = [];
    const days = Object.keys(manifest.days).map(Number).filter(d => d <= unlocked && opened.has(d)).sort((a, b) => a - b);
    for (const d of days) {
      try { for (const it of ((await getDay(d)) || {}).items || []) if (it.type === 'coupon') found.push([it, d, true]); } catch { /* jour indisponible */ }
    }
    for (const l of (manifest.lettres || []).filter(x => lettresOuvertes.has(x.id))) {
      try { for (const it of ((await getLettre(l)) || {}).items || []) if (it.type === 'coupon') found.push([it, 'l-' + l.id, `Dans « Ouvre quand ${l.titre} »`]); } catch { /* lettre indisponible */ }
    }
    return found;
  }

  // Pastille « 2 à utiliser » sur « Mes bons »
  async function majBadge() {
    if (!bonsBtn || !manifest) return;
    const used = store.get('bons', {}), usedM = manifest.bonsUtilises || {};
    const n = (await bonsTrouves()).filter(([it]) => !used[it.id] && !usedM[it.id]).length;
    const p = bonsBtn.querySelector('.pastille');
    if (!p) return;
    p.hidden = !n;
    p.textContent = n ? `${n} à utiliser` : '';
    bonsBtn.setAttribute('aria-label', n ? `Mes bons, ${n} à utiliser` : 'Mes bons');
  }

  function compteARebours() {
    clearInterval(countdownTimer);
    if (unlocked >= 24) return null;
    const box = h('div', { class: 'compte', role: 'timer', 'aria-live': 'off' });
    const cell = label => { const n = h('span', { class: 'compte-n metal' }, '00'); return [n, h('span', { class: 'compte-bloc' }, n, h('span', { class: 'compte-l' }, label))]; };
    const [hN, hB] = cell('heures'), [mN, mB] = cell('minutes'), [sN, sB] = cell('secondes');
    const sep = () => h('span', { class: 'compte-sep', 'aria-hidden': 'true' }, ':');
    const label = h('p', { class: 'compte-titre' });
    const jx = h('p', { class: 'compte-j' });
    AV.add(box, label, h('div', { class: 'compte-temps' }, hB, sep(), mB, sep(), sB), jx);
    const tick = () => {
      const now = new Date();
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
      let left = 86400 - (+p.hour * 3600 + +p.minute * 60 + +p.second);
      if (left <= 0 || left > 86400) left = 86400;
      hN.textContent = AV.pad2(Math.floor(left / 3600)); mN.textContent = AV.pad2(Math.floor(left % 3600 / 60)); sN.textContent = AV.pad2(left % 60);
      const next = Math.min(24, unlocked + 1);
      if (unlocked === 0) {
        const t = AV.parisToday();
        const jours = Math.max(0, Math.round((Date.UTC(year, 11, 1) - Date.UTC(t.y, t.m - 1, t.d)) / 86400000));
        label.textContent = jours <= 1 ? 'Premier écrin dans' : `Premier écrin dans ${jours} jours et`;
        jx.textContent = '';
      } else {
        label.textContent = next === 24 ? 'Le grand écrin s\'ouvre dans' : 'Prochain écrin dans';
        const reste = 24 - unlocked;
        jx.textContent = reste <= 1 ? '' : `J-${reste} avant le grand écrin`;
      }
      if (left === 86400 || (left <= 1 && !preview)) {
        // minuit : on passe au jour suivant
        setTimeout(() => { computeUnlocked(); renderCalendar(false); }, 1200);
      }
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
    return box;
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
      const plain = await AV.decrypt(item._cle || key, b);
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
    AV.put(list, data.items.map(it => renderItem(it, d)), reactions(d));
    majBadge();
  }

  function reactions(d) {
    const EMOJIS = ['❤️', '😂', '🥹', '😍', '🔥'];
    const box = h('div', { class: 'reactions' });
    const draw = () => {
      const r = (store.get('reactions', {}))[d];
      const who = manifest.fromName || 'lui';
      const phone = (manifest.fromPhone || '').replace(/[^\d+]/g, '');
      const text = r ? `${r} Ma réaction à ton écrin du ${AV.dateLabel(d, year, false)}` : '';
      const send = r ? (phone
        ? h('a', { class: 'bon-btn plein', href: `sms:${phone}${isIOS ? '&' : '?'}body=${encodeURIComponent(text)}` }, `Envoyer à ${who}`)
        : h('button', { class: 'bon-btn plein', type: 'button', onclick: () => { if (navigator.share) navigator.share({ text }).catch(() => {}); else navigator.clipboard?.writeText(text).then(() => toast('Réaction copiée : envoie-la-lui !')); } }, `Envoyer à ${who}`)) : null;
      AV.put(box,
        h('p', { class: 'reactions-titre' }, r ? 'Ta réaction' : 'Ça t\'a plu ?'),
        h('div', { class: 'reactions-btns', role: 'group', 'aria-label': 'Réagir à cet écrin' }, EMOJIS.map(e => {
          const b = h('button', { class: 'reaction' + (r === e ? ' choisie' : ''), type: 'button', 'aria-pressed': String(r === e), 'aria-label': 'Réagir ' + e }, e);
          b.addEventListener('click', () => {
            const all = store.get('reactions', {}); all[d] = e; store.set('reactions', all);
            Son.clic();
            if (!reduceMotion) envol(b, e);
            draw();
          });
          return b;
        })),
        send);
    };
    draw();
    return box;
  }
  function envol(from, e) {
    const r = from.getBoundingClientRect();
    for (let i = 0; i < 5; i++) {
      const f = h('span', { class: 'envol', 'aria-hidden': 'true', style: `left:${r.left + r.width / 2}px;top:${r.top}px;--dx:${(Math.random() - .5) * 90}px;animation-delay:${i * 70}ms` }, e);
      AV.add(document.body, f);
      setTimeout(() => f.remove(), 1400 + i * 70);
    }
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
      audio.addEventListener('play', () => { setPlaying(true); Son.attenuer(true); });
      audio.addEventListener('pause', () => { setPlaying(false); Son.attenuer(false); });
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
    const M = manifest || { fromName: accueil.from };
    const actions = h('div', { class: 'bon-actions' });
    const card = h('div', { class: 'bon' },
      withDay ? h('span', { class: 'bon-jour' }, typeof withDay === 'string' ? withDay : 'Trouvé le ' + AV.dateLabel(d, year, false)) : null,
      h('span', { class: 'bon-emoji', 'aria-hidden': 'true' }, it.emoji || '🎁'),
      h('p', { class: 'bon-pour' }, 'Bon pour'),
      h('h3', { class: 'bon-titre' }, it.title || 'une surprise'),
      it.details ? h('p', { class: 'bon-details' }, it.details) : null,
      actions);

    const who = M.fromName || 'lui';
    const text = `J'utilise mon bon pour ${it.title || 'une surprise'} 😘`;
    const phone = (M.fromPhone || '').replace(/[^\d+]/g, '');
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
      const u = local || (M.bonsUtilises || {})[it.id];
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
                majBadge();
              },
            }, 'Oui, je l\'utilise'),
            h('button', { class: 'bon-annuler', type: 'button', onclick: () => draw(false) }, 'Annuler'));
        });
        AV.put(actions, useBtn);
      }
    };
    draw(false);
    const dejaVu = gratteBase.has(d) || (store.get('grattes', [])).includes(it.id) || store.get('bons', {})[it.id] || (M.bonsUtilises || {})[it.id];
    if (!dejaVu) grattage(card, it);
    return card;
  }

  // Feuille d'or à gratter du doigt pour découvrir le bon
  function grattage(card, it) {
    card.classList.add('a-gratter');
    const c = h('canvas', { class: 'gratter', 'aria-label': 'Gratte pour découvrir ton bon', role: 'img' });
    const skip = h('button', { class: 'gratter-passer', type: 'button' }, 'Découvrir sans gratter');
    AV.add(card, c, skip);
    let ctx, W, H, dpr, done = false, moves = 0, last = null;
    const finish = () => {
      if (done) return;
      done = true;
      const g = store.get('grattes', []); g.push(it.id); store.set('grattes', g);
      Son.eclat();
      c.classList.add('fini'); skip.remove();
      setTimeout(() => { c.remove(); card.classList.remove('a-gratter'); }, 600);
    };
    skip.addEventListener('click', finish);
    const setup = () => {
      if (!card.isConnected || !card.offsetWidth) { requestAnimationFrame(setup); return; }
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = c.width = card.offsetWidth * dpr; H = c.height = card.offsetHeight * dpr;
      ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#f6e3ad'); g.addColorStop(.35, '#d9b56c'); g.addColorStop(.55, '#a8823f'); g.addColorStop(.75, '#e8cd8c'); g.addColorStop(1, '#c79f55');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 900; i++) { // grain métallique
        ctx.fillStyle = `rgba(${Math.random() < .5 ? '255,250,230' : '90,60,20'},${Math.random() * .18})`;
        ctx.fillRect(Math.random() * W, Math.random() * H, dpr * 1.5, dpr * 1.5);
      }
      ctx.strokeStyle = 'rgba(90,60,20,.35)'; ctx.lineWidth = dpr; ctx.strokeRect(8 * dpr, 8 * dpr, W - 16 * dpr, H - 16 * dpr);
      ctx.fillStyle = 'rgba(70,45,10,.78)'; ctx.textAlign = 'center';
      ctx.font = `italic ${22 * dpr}px "Bodoni Moda", Georgia, serif`;
      ctx.fillText('Un bon rien que pour toi', W / 2, H / 2 - 8 * dpr);
      ctx.font = `500 ${14 * dpr}px Jost, system-ui, sans-serif`;
      ctx.fillText('Gratte avec ton doigt ✦', W / 2, H / 2 + 20 * dpr);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 46 * dpr;
    };
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr]; };
    const cleared = () => {
      const data = ctx.getImageData(0, 0, W, H).data; let clear = 0, n = 0;
      for (let i = 3; i < data.length; i += 4 * 97) { n++; if (data[i] < 40) clear++; }
      return clear / n;
    };
    c.addEventListener('pointerdown', e => { if (!ctx || done) return; c.setPointerCapture(e.pointerId); last = pos(e); ctx.beginPath(); ctx.arc(last[0], last[1], 23 * dpr, 0, Math.PI * 2); ctx.fill(); });
    c.addEventListener('pointermove', e => {
      if (!last || done) return;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      last = p;
      if (++moves % 12 === 0 && cleared() > .5) finish();
    });
    const up = () => { last = null; if (ctx && !done && cleared() > .5) finish(); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    requestAnimationFrame(setup);
  }

  // ---------------------------------------------------------------- mon coffret (souvenirs)
  function openCoffret() {
    const { body, sheet } = openSheet();
    AV.add(body, h('div', { class: 'feuille-tete' }, h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'), h('h2', {}, 'Mon coffret'), h('p', { class: 'date' }, 'Tous les mots, photos et vocaux de tes écrins')));
    const days = Object.keys(manifest.days).map(Number).filter(d => d <= unlocked && opened.has(d)).sort((a, b) => a - b);
    const videMsg = () => AV.add(body, h('p', { class: 'attente' }, 'Ton coffret se remplira au fil des écrins.'));
    if (!days.length) { videMsg(); return; }
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); remplir(e.target); }
    }, { root: sheet, rootMargin: '400px 0px' }) : null;
    let vides = 0;
    async function remplir(sec) {
      const d = +sec.dataset.jour;
      const zone = sec.querySelector('.coffret-items');
      try {
        const items = (((await getDay(d)) || {}).items || []).filter(it => it.type === 'note' || it.type === 'voice' || it.type === 'photo');
        if (!items.length) { sec.remove(); if (++vides === days.length) videMsg(); return; }
        AV.put(zone, items.map(it => renderItem(it, d)));
      } catch { AV.put(zone, h('p', { class: 'attente' }, 'Indisponible pour l\'instant.')); }
    }
    for (const d of days) {
      const sec = h('section', { class: 'coffret-jour', 'data-jour': d },
        h('h3', { class: 'coffret-date' }, h('span', { class: 'coffret-num' }, String(d)), AV.cap(AV.dateLabel(d, year, true))),
        h('div', { class: 'coffret-items contenus' }, h('p', { class: 'attente' }, '…')));
      AV.add(body, sec);
      if (io) io.observe(sec); else remplir(sec);
    }
  }

  // ---------------------------------------------------------------- ton Avent en résumé (à partir du 25)
  async function openResume() {
    store.set('resumeVu', true);
    clearInterval(countdownTimer);
    const ov = h('div', { class: 'resume fond-rubis', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Ton Avent en résumé', tabindex: '-1' });
    const barres = h('div', { class: 'resume-barres', 'aria-hidden': 'true' });
    const scene = h('div', { class: 'resume-scene' }, h('p', { class: 'resume-attente' }, 'Je prépare ton résumé…'));
    const fermer = h('button', { class: 'resume-fermer', type: 'button', 'aria-label': 'Fermer' }, '×');
    AV.add(ov, barres, scene, fermer);
    AV.add(document.body, ov);
    document.body.classList.add('fige');
    ov.focus();

    // les chiffres de son mois de décembre
    let vocaux = 0, secondes = 0, mots = 0, bons = 0, bonsUtil = 0, premierMot = '';
    const photos = [];
    const used = store.get('bons', {}), usedM = manifest.bonsUtilises || {};
    for (const d of Object.keys(manifest.days).map(Number).filter(x => x >= 1 && x <= 24).sort((a, b) => a - b)) {
      try {
        for (const it of ((await getDay(d)) || {}).items || []) {
          if (it.type === 'voice') { vocaux++; secondes += it.duration || 0; }
          else if (it.type === 'note') { mots++; if (!premierMot && it.text) premierMot = it.text.split(/\n/).find(l => l.trim()) || ''; }
          else if (it.type === 'photo') photos.push(it);
          else if (it.type === 'coupon') { bons++; if (used[it.id] || usedM[it.id]) bonsUtil++; }
        }
      } catch { /* jour indisponible */ }
    }
    const ouverts = [...opened].filter(d => d >= 1 && d <= 24).length;
    const reac = Object.values(store.get('reactions', {}));
    const freq = {};
    reac.forEach(e => { freq[e] = (freq[e] || 0) + 1; });
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
    const name = (manifest.herName || '').trim();
    const court = t => (t.length > 90 ? t.slice(0, 88).trimEnd() + '…' : t);
    const minutes = Math.round(secondes / 60);
    const tous = ouverts >= 24 || !ouverts;

    const gros = (n, cls = '') => h('div', { class: 'resume-gros ' + (cls || 'metal'), 'data-n': n }, '0');
    const slides = [
      { fond: 'rubis', el: () => [h('div', { class: 'resume-mono metal' }, (accueil.monogramme || name.charAt(0) || '✦')), h('p', { class: 'resume-sur' }, 'Ton Avent ' + year), h('h2', { class: 'resume-titre' }, 'Décembre, écrin par écrin')] },
      { fond: 'emeraude', el: () => [gros(tous ? 24 : ouverts), h('p', { class: 'resume-label' }, tous ? 'écrins ouverts' : (ouverts > 1 ? 'écrins ouverts sur 24' : 'écrin ouvert sur 24')), h('p', { class: 'resume-sous' }, tous ? 'Pas un seul jour sans surprise.' : 'Les autres t\'attendent encore dans le calendrier.')] },
      vocaux && { fond: 'nuit', el: () => [gros(vocaux), h('p', { class: 'resume-label' }, vocaux > 1 ? 'notes vocales' : 'note vocale'), h('p', { class: 'resume-sous' }, minutes >= 1 ? `${minutes} minute${minutes > 1 ? 's' : ''} de ma voix, rien que pour toi.` : `${Math.round(secondes)} secondes de ma voix, rien que pour toi.`)] },
      mots && { fond: 'ivoire', el: () => [gros(mots, 'sombre'), h('p', { class: 'resume-label' }, mots > 1 ? 'petits mots' : 'petit mot'), premierMot ? h('p', { class: 'resume-citation' }, 'Le premier disait : « ' + court(premierMot) + ' »') : null] },
      photos.length && { fond: 'emeraude', el: () => [gros(photos.length), h('p', { class: 'resume-label' }, photos.length > 1 ? 'photos de nous' : 'photo de nous'), h('div', { class: 'resume-photos' }, photos.slice(0, 3).map((it, k) => { const img = h('img', { alt: '' }); getMedia(it).then(u => { img.src = u; }).catch(() => {}); return h('div', { class: 'resume-polaroid p' + k }, img); }))] },
      bons && { fond: 'rubis', el: () => [gros(bonsUtil), h('p', { class: 'resume-label' }, `bon${bonsUtil > 1 ? 's' : ''} utilisé${bonsUtil > 1 ? 's' : ''} sur ${bons}`), h('p', { class: 'resume-sous' }, bonsUtil >= bons ? 'Tous utilisés. Respect.' : `Il t'en reste ${bons - bonsUtil} : ils n'expirent jamais 😉`)] },
      top && { fond: 'nuit', el: () => [h('div', { class: 'resume-emoji' }, top[0]), h('p', { class: 'resume-label' }, 'ta réaction préférée'), h('p', { class: 'resume-sous' }, `${top[1]} fois sur ${reac.length} réaction${reac.length > 1 ? 's' : ''}.`)] },
      { fond: 'final', fin: true, el: () => [h('p', { class: 'resume-sur' }, 'Joyeux Noël'), h('h2', { class: 'resume-nom metal' }, name || 'toi'), h('p', { class: 'resume-sous' }, 'Merci d\'avoir ouvert chaque écrin. Ce n\'est que le début.'), manifest.fromName ? h('p', { class: 'resume-signature' }, manifest.fromName + ' ❤️') : null,
        h('div', { class: 'resume-actions' },
          h('button', { class: 'btn-or', type: 'button', onclick: e => { e.stopPropagation(); aller(0); } }, 'Revoir'),
          h('button', { class: 'btn-filet', type: 'button', onclick: e => { e.stopPropagation(); fin(); openCoffret(); } }, 'Mon coffret'),
          h('button', { class: 'btn-filet', type: 'button', onclick: e => { e.stopPropagation(); fin(); } }, 'Fermer'))] },
    ].filter(Boolean);

    AV.put(barres, slides.map(() => h('span', {}, h('i'))));
    let i = 0, timer = null;
    const DUREE = 5200;
    function compter(el) {
      const n = +el.dataset.n, t0 = performance.now();
      if (reduceMotion || !n) { el.textContent = n; return; }
      (function step(t) { const k = Math.min(1, (t - t0) / 1100); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1 && ov.isConnected) requestAnimationFrame(step); })(t0);
    }
    function aller(k) {
      i = Math.max(0, Math.min(slides.length - 1, k));
      const sl = slides[i];
      ov.className = 'resume fond-' + sl.fond;
      const box = h('div', { class: 'resume-slide' + (reduceMotion ? '' : ' entre') }, sl.el());
      AV.put(scene, box);
      box.querySelectorAll('[data-n]').forEach(compter);
      [...barres.children].forEach((b, j) => { b.className = j < i ? 'vu' : j === i ? 'actif' : ''; b.firstChild.style.animationDuration = DUREE + 'ms'; });
      clearTimeout(timer);
      if (sl.fin) { Son.grandCarillon(); if (!reduceMotion) setTimeout(poussiereDor, 300); }
      else timer = setTimeout(() => aller(i + 1), DUREE);
      if (i === 0) Son.carillon();
    }
    function fin() { clearTimeout(timer); ov.remove(); if (!document.querySelector('.voile')) document.body.classList.remove('fige'); renderCalendar(false); majBadge(); }
    ov.addEventListener('click', e => {
      if (e.target === fermer) return fin();
      if (e.target.closest('.resume-actions')) return;
      aller(e.clientX / innerWidth < .3 ? i - 1 : i + 1);
    });
    document.addEventListener('keydown', function k(e) {
      if (!ov.isConnected) { document.removeEventListener('keydown', k); return; }
      if (e.key === 'Escape') fin(); else if (e.key === 'ArrowRight') aller(i + 1); else if (e.key === 'ArrowLeft') aller(i - 1);
    });
    aller(0);
  }

  // ---------------------------------------------------------------- l'écrin secret (2e code sur l'écran verrouillé)
  async function openSecret(k2, onClose) {
    const { body } = openSheet({ cls: 'feuille-secret', onClose });
    const list = h('div', { class: 'contenus' }, h('p', { class: 'attente' }, 'J\'ouvre l\'écrin secret…'));
    AV.add(body,
      h('div', { class: 'feuille-tete' },
        h('div', { class: 'secret-serrure', 'aria-hidden': 'true' }, svg(ICO.serrure)),
        h('p', { class: 'secret-sur' }, 'Tu as trouvé'),
        h('h2', { class: 'metal' }, 'L\'écrin secret'),
        h('p', { class: 'date' }, 'Celui-ci ne figure sur aucun calendrier.')),
      list);
    if (!reduceMotion) setTimeout(poussiereDor, 300);
    let data = null;
    try {
      const b = await AV.fetchBytes('data/secret.bin?t=' + Date.now());
      if (b) data = await AV.decryptJSON(k2, b);
    } catch {
      AV.put(list, h('p', { class: 'attente' }, 'L\'écrin secret ne s\'ouvre pas pour l\'instant. Vérifie ta connexion et réessaie.'));
      return;
    }
    const items = (data && data.items) || [];
    if (!items.length) { AV.put(list, h('div', { class: 'mot' }, h('p', {}, 'Bien trouvé… mais l\'écrin est encore vide. Reviens un peu plus tard ❤️'))); return; }
    items.forEach(it => { it._cle = k2; });
    AV.put(list, items.map(it => renderItem(it, 'secret')));
  }

  // ---------------------------------------------------------------- lettres « Ouvre quand… »
  async function getLettre(l) {
    if (lettreCache.has(l.id)) return lettreCache.get(l.id);
    const b = await AV.fetchBytes(`data/l-${l.id}.bin?v=${l.rev || 0}`);
    if (!b) return null;
    const data = await AV.decryptJSON(key, b);
    lettreCache.set(l.id, data);
    return data;
  }
  function initiale() { return ((manifest.fromName || accueil.from || '').trim().charAt(0) || '♥').toUpperCase(); }
  function enveloppe(l, ouverte) {
    return h('div', { class: 'enveloppe' + (ouverte ? ' est-ouverte' : '') },
      h('div', { class: 'env-papier', 'aria-hidden': 'true' }),
      h('div', { class: 'env-dos', 'aria-hidden': 'true' }),
      h('div', { class: 'env-rabat', 'aria-hidden': 'true' }),
      h('div', { class: 'env-cachet', 'aria-hidden': 'true' }, h('span', {}, initiale())),
      h('div', { class: 'env-texte' }, h('span', { class: 'env-sur' }, 'Ouvre quand'), h('span', { class: 'env-titre' }, l.titre)));
  }
  function openLettres() {
    const lettres = manifest.lettres || [];
    const { body, close } = openSheet({ cls: 'feuille-lettres' });
    AV.add(body, h('div', { class: 'feuille-tete' },
      h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'),
      h('h2', {}, 'Ouvre quand…'),
      h('p', { class: 'date' }, 'Des lettres à ouvrir au bon moment. Pas avant.')));
    if (!lettres.length) { AV.add(body, h('p', { class: 'attente' }, 'Aucune lettre pour l\'instant.')); return; }
    const pile = h('div', { class: 'pile-lettres' });
    for (const l of lettres) {
      const lue = lettresOuvertes.has(l.id);
      const env = enveloppe(l, lue);
      const btn = h('button', { class: 'lettre', type: 'button', 'aria-label': `Ouvre quand ${l.titre}${lue ? ', déjà ouverte' : ''}` }, env, lue ? h('span', { class: 'lettre-relire' }, 'Relire') : null);
      const zone = h('div', { class: 'lettre-zone' }, btn);
      btn.addEventListener('click', () => {
        Son.ensure(); Son.clic();
        if (lettresOuvertes.has(l.id)) { lireLettre(l, false); return; }
        if (zone.querySelector('.lettre-confirme')) return;
        const conf = h('div', { class: 'lettre-confirme', role: 'group', 'aria-label': 'Confirmer' },
          h('p', {}, `Cette lettre est pour quand ${l.titre}. C'est le moment ?`),
          h('div', { class: 'rangee' },
            h('button', { class: 'bon-btn plein', type: 'button', onclick: async () => {
              conf.remove();
              Son.carillon();
              if (!reduceMotion) { env.classList.add('ouvre'); await AV.sleep(1100); }
              if (!preview) { lettresOuvertes.add(l.id); store.set('lettresOuvertes', [...lettresOuvertes]); }
              env.classList.remove('ouvre'); env.classList.add('est-ouverte');
              if (!btn.querySelector('.lettre-relire')) AV.add(btn, h('span', { class: 'lettre-relire' }, 'Relire'));
              lireLettre(l, true);
              majBadge();
            } }, 'Oui, je l\'ouvre'),
            h('button', { class: 'bon-annuler', type: 'button', onclick: () => conf.remove() }, 'Pas encore')));
        AV.add(zone, conf);
      });
      AV.add(pile, zone);
    }
    AV.add(body, pile);
    return close;
  }
  async function lireLettre(l, premiere) {
    const { body } = openSheet({ cls: 'feuille-lettre' });
    const list = h('div', { class: 'contenus' }, h('p', { class: 'attente' }, 'Je déplie la lettre…'));
    AV.add(body,
      h('div', { class: 'feuille-tete' },
        h('div', { class: 'cachet-brise', 'aria-hidden': 'true' }, h('span', {}, initiale())),
        h('p', { class: 'secret-sur' }, 'Ouvre quand'),
        h('h2', {}, l.titre)),
      list);
    if (premiere && !reduceMotion) setTimeout(poussiereDor, 250);
    let data = null;
    try { data = await getLettre(l); } catch {
      AV.put(list, h('p', { class: 'attente' }, 'Cette lettre ne s\'ouvre pas pour l\'instant. Vérifie ta connexion et réessaie.'));
      return;
    }
    const items = (data && data.items) || [];
    AV.put(list, items.length ? items.map(it => renderItem(it, 'l-' + l.id)) : h('div', { class: 'mot' }, h('p', {}, 'Cette lettre est encore en train de s\'écrire ❤️')));
  }

  // ---------------------------------------------------------------- mes bons
  async function openCoupons() {
    const { body } = openSheet();
    const list = h('div', { class: 'contenus' }, h('p', { class: 'attente' }, 'Je rassemble tes bons…'));
    AV.add(body, h('div', { class: 'feuille-tete' }, h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'), h('h2', {}, 'Mes bons'), h('p', { class: 'date' }, 'Tous ceux que tu as trouvés dans tes écrins')), list);
    const found = await bonsTrouves();
    AV.put(list, found.length
      ? found.map(([it, d, label]) => couponCard(it, d, label))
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
  const pushPossible = () => isStandalone && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!accueil.vapid;
  const b64u = u8 => AV.toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64u = s => AV.fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  async function activerPush(onCode) {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Notifications refusées. Tu peux les réactiver dans Réglages → Notifications.'); return; }
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(accueil.vapid) });
    const code = b64u(AV.te.encode(JSON.stringify(sub.toJSON())));
    store.set('pushCode', code);
    onCode(code);
  }
  function boutonEnvoiCode(code, onSent) {
    const who = manifest.fromName || 'lui';
    const text = `🔔 Mon code de notifications : ${code}`;
    const phone = (manifest.fromPhone || '').replace(/[^\d+]/g, '');
    const done = () => { store.set('pushEnvoye', true); onSent && setTimeout(onSent, 600); };
    return phone
      ? h('a', { class: 'btn-or', href: `sms:${phone}${isIOS ? '&' : '?'}body=${encodeURIComponent(text)}`, onclick: done }, `Envoyer le code à ${who}`)
      : h('button', { class: 'btn-or', type: 'button', onclick: () => { (navigator.share ? navigator.share({ text }) : navigator.clipboard.writeText(text)).then(done, () => {}); } }, `Envoyer le code à ${who}`);
  }
  function encartPush() {
    const card = h('section', { class: 'encart' });
    const close = () => card.remove();
    const etape2 = code => AV.put(card,
      h('h2', {}, 'Dernière étape'),
      h('p', {}, `Envoie ce code à ${manifest.fromName || 'lui'} : il l'ajoute de son côté, et tu reçois tes notifications chaque matin.`),
      h('div', { class: 'rangee' }, boutonEnvoiCode(code, close)));
    const code = store.get('pushCode');
    if (code && Notification.permission === 'granted') { etape2(code); return card; }
    AV.add(card,
      h('h2', {}, 'Mes petits messages en notification\u00a0?'),
      h('p', {}, 'Chaque matin, une vraie notification de ma part pour t\'annoncer ton écrin du jour.'),
      h('div', { class: 'rangee' },
        h('button', { class: 'btn-or', type: 'button', onclick: () => activerPush(etape2).catch(() => toast('Activation impossible pour l\'instant. Réessaie plus tard.')) }, 'Activer'),
        h('button', { class: 'lien-discret', type: 'button', onclick: () => { store.set('pushVu', true); close(); } }, 'Plus tard')));
    return card;
  }
  function encart() {
    if (preview) return null;
    if (pushPossible() && !store.get('pushEnvoye') && !store.get('pushVu') && Notification.permission !== 'denied') return encartPush();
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
    const blocPush = pushPossible() ? h('div', { class: 'bloc-push' }) : null;
    if (blocPush) {
      const etape2 = code => AV.put(blocPush,
        h('p', { style: 'margin:0;line-height:1.5;text-align:center' }, `Dernière étape : envoie ce code à ${manifest.fromName || 'lui'}.`),
        h('div', { style: 'display:flex;justify-content:center' }, boutonEnvoiCode(code)));
      if (Notification.permission === 'granted' && store.get('pushCode')) {
        if (store.get('pushEnvoye')) AV.put(blocPush, h('p', { style: 'margin:0;text-align:center' }, '✓ Les notifications sont activées sur ce téléphone.'),
          h('div', { style: 'display:flex;justify-content:center' }, h('button', { class: 'bon-annuler', type: 'button', onclick: () => etape2(store.get('pushCode')) }, 'Renvoyer le code')));
        else etape2(store.get('pushCode'));
      } else {
        AV.put(blocPush,
          h('p', { style: 'margin:0;line-height:1.5;text-align:center' }, 'Le plus simple : de vraies notifications de ma part, chaque matin.'),
          h('div', { style: 'display:flex;justify-content:center' }, h('button', { class: 'bon-btn plein', type: 'button', onclick: () => activerPush(etape2).catch(() => toast('Activation impossible pour l\'instant.')) }, 'Activer les notifications')));
      }
    }
    AV.add(body,
      h('div', { class: 'feuille-tete' }, h('span', { class: 'ornement', 'aria-hidden': 'true' }, '✦ ✦ ✦'), h('h2', {}, 'Le rappel de 10h'), h('p', { class: 'date' }, 'Une notification chaque matin jusqu\'au 24')),
      h('div', { class: 'contenus' },
        blocPush,
        h('p', { style: 'margin:0;line-height:1.5;text-align:center' }, blocPush ? 'Ou bien un rappel dans ton agenda :' : 'Choisis ton agenda. Sur iPhone, touche « Tout ajouter » quand il te le propose.'),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center' }, reminderButtons(close, 'bon-btn plein', 'bon-btn'))));
  }


  // ---------------------------------------------------------------- feuille, toast, poussière d'or
  function openSheet({ gift = false, cls = '', onClose = null } = {}) {
    const closeBtn = h('button', { class: 'feuille-fermer', type: 'button', 'aria-label': 'Fermer' }, '×');
    const body = h('div', { class: 'feuille-corps' });
    const sheet = h('div', { class: 'feuille' + (gift ? ' feuille-cadeau' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }, closeBtn, body);
    const veil = h('div', { class: 'voile' }, sheet);
    const prev = document.activeElement;
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.visionneuse')) close(); };
    function close() {
      players.forEach(p => p.pause());
      veil.classList.remove('visible');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => { veil.remove(); if (!document.querySelector('.voile')) document.body.classList.remove('fige'); prev?.focus?.(); if (onClose) onClose(); }, 320);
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
