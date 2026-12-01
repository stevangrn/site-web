/* core.js — outils partagés entre le calendrier (index.html) et l'atelier (atelier.html) */
'use strict';

const AV = (() => {
  const te = new TextEncoder();
  const td = new TextDecoder();

  // Espace de stockage local propre à ce dossier (ex. "/avent/")
  const NS = 'avent:' + location.pathname.replace(/[^/]*$/, '');
  const store = {
    get(k, d = null) {
      try { const v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch { return d; }
    },
    set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
    del(k) { try { localStorage.removeItem(NS + k); } catch { /* rien */ } },
  };

  // ---------- Base64 / aléatoire ----------
  function toB64(bytes) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function fromB64(b64) {
    const s = atob(b64);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  const randBytes = n => crypto.getRandomValues(new Uint8Array(n));
  const randId = () => Array.from(randBytes(9), b => b.toString(16).padStart(2, '0')).join('');

  // ---------- Chiffrement (PBKDF2 + AES-GCM 256) ----------
  const normalizeCode = code => String(code).normalize('NFC').trim().toLowerCase();

  async function deriveKey(code, kdf) {
    const base = await crypto.subtle.importKey('raw', te.encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromB64(kdf.salt), iterations: kdf.iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  }
  const exportKey = async key => toB64(await crypto.subtle.exportKey('raw', key));
  const importKey = b64 => crypto.subtle.importKey('raw', fromB64(b64), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

  async function encrypt(key, bytes) {
    const iv = randBytes(12);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv); out.set(ct, 12);
    return out;
  }
  async function decrypt(key, data) {
    data = new Uint8Array(data);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12)));
  }
  const encryptJSON = (key, obj) => encrypt(key, te.encode(JSON.stringify(obj)));
  const decryptJSON = async (key, data) => JSON.parse(td.decode(await decrypt(key, data)));

  async function checkKey(key, config) {
    try { const v = await decryptJSON(key, fromB64(config.verifier)); return !!v && v.ok === 'avent'; } catch { return false; }
  }

  // ---------- Dates (heure de Paris) ----------
  function parisToday(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
    }).formatToParts(now);
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour };
  }
  // Dernier jour ouvrable (0 = rien d'ouvert, 24 = tout est ouvert)
  function unlockedUpTo(year, t = parisToday()) {
    if (t.y < year || (t.y === year && t.m < 12)) return 0;
    if (t.y > year) return 24;
    return Math.min(t.d, 24);
  }
  const pad2 = n => String(n).padStart(2, '0');
  function dateLabel(d, year, withWeekday = true) {
    const dt = new Date(Date.UTC(year, 11, d, 12));
    const wd = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' }).format(dt);
    return (withWeekday ? wd + ' ' : '') + (d === 1 ? '1er' : String(d)) + ' décembre';
  }

  // ---------- Chemins des fichiers (relatifs au dossier du calendrier) ----------
  const paths = {
    config: 'config.json',
    manifest: 'data/manifest.bin',
    day: d => `data/j${pad2(d)}.bin`,
    media: id => `data/m/${id}.bin`,
    ics: 'rappel.ics',
  };

  async function fetchBytes(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  async function fetchJSON(url) {
    const b = await fetchBytes(url);
    return b ? JSON.parse(td.decode(b)) : null;
  }

  // ---------- Rappel agenda (.ics) ----------
  function icsEscape(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function icsFold(line) {
    if (te.encode(line).length <= 75) return line;
    let out = '', cur = '', len = 0, limit = 75;
    for (const ch of line) {
      const l = te.encode(ch).length;
      if (len + l > limit) { out += cur + '\r\n '; cur = ''; len = 0; limit = 74; }
      cur += ch; len += l;
    }
    return out + cur;
  }
  // 10h à Paris en décembre = 09:00 UTC (heure d'hiver)
  function buildICS({ url, summary, year, host }) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calendrier de l Avent//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:rappel-avent-${year}@${host || 'avent'}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${year}1201T090000Z`,
      `DTEND:${year}1201T091000Z`,
      'RRULE:FREQ=DAILY;COUNT=24',
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape('Ta surprise du jour t\'attend : ' + url)}`,
      `URL:${url}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(summary)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ];
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  // ---------- Petit utilitaire DOM (le texte passe toujours par textContent) ----------
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (k === 'style') e.style.cssText = v;
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }
  function svg(markup) {
    // uniquement pour nos propres icônes statiques
    const t = document.createElement('template');
    t.innerHTML = markup.trim();
    return t.content.firstChild;
  }
  const icons = {
    play: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2.8l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.1l6.1-.7z" fill="currentColor"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="currentColor"/></svg>',
  };

  const clean = a => a.flat(Infinity).filter(x => x != null && x !== false);
  const put = (el, ...kids) => el.replaceChildren(...clean(kids));
  const add = (el, ...kids) => el.append(...clean(kids));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmtDuration = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + pad2(s % 60); };

  return {
    store, toB64, fromB64, randId, te, td,
    deriveKey, exportKey, importKey, encrypt, decrypt, encryptJSON, decryptJSON, checkKey,
    parisToday, unlockedUpTo, dateLabel, pad2, paths, fetchBytes, fetchJSON, buildICS,
    h, svg, icons, sleep, fmtDuration, put, add, cap,
  };
})();
