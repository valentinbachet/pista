/* Padel en Sevilla — deux téléphones.
   Appairage par un code de 4 caractères dans la base Firebase du site du mariage (dossier « pista », effacé en fin de partie),
   puis lien direct WebRTC entre les deux téléphones (deux canaux : sûr et ordonné pour les événements, rapide pour l'état).
   Si le lien direct ne s'établit pas (certains réseaux 4G), les messages passent par Firebase : plus lent, mais ça joue.
   Tests : ?net=local (deux onglets du même navigateur, sans Firebase), ?lag=80 (retard simulé en ms, aller simple), ?relay (sans lien direct). */
(() => {
'use strict';
const qs = new URLSearchParams(location.search);
const LOCAL = qs.get('net') === 'local';
const LAG = Math.max(0, +qs.get('lag') || 0);
const FORCE_RELAY = qs.has('relay');
const ALPHA = 'ACDEFHJKMNPRTUVWXY34679';          // pas de 0/O, 1/I/L, 2/Z, 5/S, 8/B : faciles à dicter
const ICE = LOCAL ? [] : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const FB_VER = '10.12.2', ROOT_TRY = ['pista', 'live/pista'];
const P2P_WAIT = 9000;                              // au-delà, on bascule sur le relais
const now = () => performance.now();
const rid = n => Array.from({ length: n }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
const myId = (() => { try { let v = sessionStorage.getItem('pista.nid'); if (!v) { v = rid(10); sessionStorage.setItem('pista.nid', v); } return v; } catch (e) { return rid(10); } })();
const log = (...a) => { if (qs.has('netlog')) console.log('[net]', ...a); };

// ---------- Base partagée : Firebase (site du mariage) ou démo locale ----------
function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
async function firebaseDb() {
  if (!window.SOIREE_CONFIG) await loadScript('../mariage/soiree-config.js');
  const conf = window.SOIREE_CONFIG && window.SOIREE_CONFIG.firebase;
  if (!conf || !conf.databaseURL) throw new Error('config');
  if (!window.firebase || !firebase.database) {
    await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-database-compat.js`);
  }
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(conf);
  const db = firebase.database(app); db.goOnline();
  const R = p => db.ref(p);
  return {
    kind: 'firebase',
    set: (p, v) => R(p).set(v), update: (p, v) => R(p).update(v), remove: p => R(p).remove(),
    get: async p => (await R(p).once('value')).val(),
    push: (p, v) => R(p).push(v),
    watch(p, cb) { const r = R(p), f = s => cb(s.val()); r.on('value', f); return () => r.off('value', f); },
    onChild(p, cb) { const r = R(p), f = s => cb(s.key, s.val()); r.on('child_added', f); return () => r.off('child_added', f); },
    async tx(p, fn) { const r = await R(p).transaction(fn); return r.committed; },
    onDisc: p => R(p).onDisconnect().remove(),
    close: () => db.goOffline()
  };
}
function localDb() {   // même interface, entre onglets du même navigateur (tests) : chaque onglet garde une copie, les écritures sont diffusées
  const bc = new BroadcastChannel('pista.net'); let T = {}, W = [], seq = 0, got = null;
  const parts = p => p.split('/').filter(Boolean);
  const getAt = (t, p) => { let o = t; for (const k of parts(p)) { if (o == null || typeof o !== 'object') return null; o = o[k]; } return o === undefined ? null : o; };
  const setAt = (t, p, v) => { const ks = parts(p); let o = t; for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; } const k = ks[ks.length - 1]; if (v == null) delete o[k]; else o[k] = v; };
  const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
  const notify = () => { for (const w of W.slice()) w.f(T); };
  const apply = o => { setAt(T, o.p, clone(o.v)); notify(); };
  const op = (p, v) => { const o = { op: 'set', p, v: clone(v) }; apply(o); bc.postMessage(o); };
  bc.onmessage = e => { const o = e.data;
    if (o.op !== 'set') log('localdb', o.op, o.t ? JSON.stringify(o.t).slice(0, 80) : '');
    if (o.op === 'hello') bc.postMessage({ op: 'state', t: T });
    else if (o.op === 'state') { if (got) { got(o.t); got = null; } }
    else if (o.op === 'set') apply(o); };
  const reg = f => { const w = { f }; W.push(w); setTimeout(() => { if (W.includes(w)) f(T); }, 0); return () => { W = W.filter(x => x !== w); }; };
  const ready = new Promise(ok => { got = t => { T = Object.assign(t || {}, T); ok(); }; bc.postMessage({ op: 'hello' }); setTimeout(() => { if (got) { got = null; ok(); } }, 4000); });
  return {
    kind: 'local', ready,
    set: async (p, v) => op(p, v),
    update: async (p, o) => { for (const k in o) op(p + '/' + k, o[k]); },
    remove: async p => op(p, null),
    get: async p => clone(getAt(T, p)),
    push: async (p, v) => op(p + '/' + Date.now().toString(36) + String(++seq).padStart(6, '0') + myId.slice(0, 3), v),   // clés croissantes, comme Firebase
    watch(p, cb) { let last; return reg(t => { const v = getAt(t, p), s = JSON.stringify(v); if (s !== last) { last = s; cb(clone(v)); } }); },
    onChild(p, cb) { const seen = new Set(); return reg(t => { const o = getAt(t, p) || {}; for (const k of Object.keys(o).sort()) if (!seen.has(k)) { seen.add(k); cb(k, clone(o[k])); } }); },
    async tx(p, fn) { const v = fn(clone(getAt(T, p))); if (v === undefined) return false; op(p, v); return true; },
    onDisc: () => {}, close: () => {}
  };
}
let DB = null;
async function db() { if (!DB) { DB = LOCAL ? localDb() : await firebaseDb(); if (DB.ready) await DB.ready; } return DB; }
const denied = e => /permission/i.test(String(e && (e.code || e.message || e)));

// ---------- Une liaison (hôte ou invité) ----------
// cb : { msg(m, age), state(s, info) } ; états : 'wait' (code affiché), 'link' (connexion en cours), 'p2p', 'relay', 'lost', 'left', 'closed'
function Link(role, cb) {
  const L = { role, code: null, root: null, mode: null, rtt: 0, off: 0, peer: null, lastRx: 0, closed: false };
  let pc = null, dcR = null, dcU = null, sess = 0, offs = [], relayOff = null, sigOff = null, p2pT = 0, pingT = 0, d = null;
  const base = () => L.root + '/rooms/' + L.code;
  const me = role === 'host' ? 'h' : 'g', them = role === 'host' ? 'g' : 'h';
  function setMode(m, info) { if (L.mode === m) return; L.mode = m; log(role, m, info || ''); cb.state(m, info); }
  // --- réception commune ---
  function rx(raw) {
    let m; try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    L.lastRx = now();
    if (m.t === 'ping') return send({ t: 'pong', c: m.c, h: now() });
    if (m.t === 'pong') {   // horloge de l'autre téléphone : on garde la mesure la plus rapide parmi les dernières
      const r = now() - m.c; offs.push({ r, o: m.h + r / 2 - now() }); if (offs.length > 8) offs.shift();
      const best = offs.reduce((a, b) => (b.r < a.r ? b : a)); L.rtt = r * 0.3 + L.rtt * 0.7; L.off = best.o; return;
    }
    if (m.t === 'bye') { setMode('left'); return; }
    const age = m.ts !== undefined ? Math.max(0, (now() + L.off - m.ts) / 1000) : 0;
    cb.msg(m, age);
  }
  // --- envoi : canal rapide (pertes acceptées) pour l'état, canal sûr pour le reste ---
  function send(m, fast) {
    if (L.closed) return;
    if (m.t !== 'ping' && m.t !== 'pong') m.ts = now();
    const s = JSON.stringify(m);
    const go = () => {
      if (L.mode === 'p2p') { const ch = fast && dcU && dcU.readyState === 'open' ? dcU : dcR; if (ch && ch.readyState === 'open') try { ch.send(s); } catch (e) {} }
      else if (L.mode === 'relay' && DB) { if (fast && (L.relayFast = (L.relayFast || 0) + 1) % 3) return; DB.push(base() + '/m/' + me, s).catch(() => {}); }
    };
    if (LAG) setTimeout(go, LAG * (0.9 + Math.random() * 0.2)); else go();
  }
  L.send = send;
  // --- lien direct ---
  function closePeer() {
    clearTimeout(p2pT);
    if (sigOff) { sigOff(); sigOff = null; }
    try { dcR && dcR.close(); dcU && dcU.close(); pc && pc.close(); } catch (e) {}
    pc = dcR = dcU = null;
  }
  function wire(ch) {
    ch.onmessage = e => rx(e.data);
    ch.onopen = () => { if (dcR && dcR.readyState === 'open') { clearTimeout(p2pT); stopRelay(); setMode('p2p'); } };
    ch.onclose = () => { if (ch === dcR && !L.closed && L.mode === 'p2p') { setMode('lost'); if (role === 'guest') setTimeout(() => !L.closed && L.mode === 'lost' && rejoin(), 1500); } };
  }
  async function peer(n) {   // n : numéro de session (change à chaque (re)connexion de l'invité)
    closePeer(); sess = n;
    if (FORCE_RELAY) return startRelay();
    pc = new RTCPeerConnection({ iceServers: ICE });
    const sig = (k, v) => DB.push(base() + '/s/' + me, { k, v: JSON.stringify(v), n });
    pc.onicecandidate = e => { if (e.candidate) sig('ice', e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => { log(role, 'pc', pc && pc.connectionState); if (pc && pc.connectionState === 'failed' && L.mode !== 'p2p') startRelay(); };
    if (role === 'host') {
      dcR = pc.createDataChannel('r', { ordered: true }); dcU = pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 });
      wire(dcR); wire(dcU);
    } else pc.ondatachannel = e => { if (e.channel.label === 'r') dcR = e.channel; else dcU = e.channel; wire(e.channel); };
    const pend = [];
    sigOff = DB.onChild(base() + '/s/' + them, async (k, m) => {
      if (!m || m.n !== n || !pc) return;
      const v = JSON.parse(m.v);
      try {
        if (m.k === 'offer' && role === 'guest') {
          await pc.setRemoteDescription(v); for (const c of pend.splice(0)) await pc.addIceCandidate(c).catch(() => {});
          const a = await pc.createAnswer(); await pc.setLocalDescription(a); sig('answer', pc.localDescription.toJSON());
        } else if (m.k === 'answer' && role === 'host') { await pc.setRemoteDescription(v); for (const c of pend.splice(0)) await pc.addIceCandidate(c).catch(() => {}); }
        else if (m.k === 'ice') { if (pc.remoteDescription) await pc.addIceCandidate(v).catch(() => {}); else pend.push(v); }
      } catch (e) { log('sig err', e); }
    });
    if (role === 'host') { const o = await pc.createOffer(); await pc.setLocalDescription(o); sig('offer', pc.localDescription.toJSON()); }
    p2pT = setTimeout(() => { if (L.mode !== 'p2p') startRelay(); }, P2P_WAIT);
  }
  // --- relais Firebase (plan B) ---
  function startRelay() {
    if (L.closed || L.mode === 'relay') return;
    clearTimeout(p2pT);
    if (relayOff) relayOff();
    const path = base() + '/m/' + them;
    relayOff = DB.onChild(path, (k, v) => { if (k > (L.relayLast || '')) { L.relayLast = k; rx(v); } DB.remove(path + '/' + k).catch(() => {}); });
    setMode('relay');
  }
  function stopRelay() { if (relayOff) { relayOff(); relayOff = null; } }
  // --- horloge et présence ---
  pingT = setInterval(() => { if (L.mode === 'p2p' || L.mode === 'relay') send({ t: 'ping', c: now() }); }, 1000);
  // --- hôte ---
  L.open = async (info) => {
    DB = await db(); setMode('link', 'db');
    for (const root of ROOT_TRY) {
      L.root = root;
      try {
        for (let k = 0; k < 6; k++) {
          L.code = qs.get('code') || rid(4);
          const ok = await DB.tx(base(), cur => (cur && cur.at && Date.now() - cur.at < 3 * 3600e3 && !qs.has('code')) ? undefined : { h: info, at: Date.now() });
          if (ok) break;
          L.code = null;
        }
        if (L.code) break;
      } catch (e) { L.code = null; if (!denied(e)) throw e; }
    }
    if (!L.code) throw new Error('code');
    offs.length = 0; setMode('wait');
    d = DB.watch(base() + '/g', g => {
      if (!g) return;
      if (g.left) { L.peer = null; setMode('left'); return; }
      L.peer = g;
      if (g.n !== sess) { setMode('link', 'peer'); cb.state('peer', g); stopRelay(); L.relayLast = ''; DB.remove(base() + '/s').then(() => peer(g.n)); }
    });
    return L.code;
  };
  // --- invité ---
  let info0 = null;
  async function rejoin() {
    const n = Date.now();
    setMode('link', 'rejoin');
    await DB.set(base() + '/g', Object.assign({}, info0, { id: myId, n }));
    peer(n);
  }
  L.join = async (code, info) => {
    DB = await db(); info0 = info; L.code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (L.code.length !== 4) throw new Error('unknown');
    let room = null;
    for (const root of ROOT_TRY) {
      L.root = root;
      try { room = await DB.get(base()); } catch (e) { if (!denied(e)) throw e; }
      if (room) break;
    }
    if (!room || !room.h) throw new Error('unknown');
    if (room.g && room.g.id !== myId && !room.g.left && Date.now() - (room.g.n || 0) < 15000) throw new Error('full');
    L.peer = room.h;
    await rejoin();
    d = DB.watch(base() + '/h', h => { if (!h && !L.closed) setMode('closed'); });
  };
  L.reconnect = () => { if (role === 'guest' && !L.closed) rejoin(); };
  L.drop = () => closePeer();   // diagnostic et tests : coupe le lien direct comme une perte de réseau
  L.close = async () => {
    if (L.closed) return;
    try { send({ t: 'bye' }); } catch (e) {}
    L.closed = true; clearInterval(pingT); closePeer(); stopRelay(); if (d) d();
    if (DB && L.code) {
      try { if (role === 'host') await DB.remove(base()); else await DB.update(base() + '/g', { left: true }); } catch (e) {}
    }
  };
  return L;
}

window.PISTA_NET = {
  host: (info, cb) => { const L = Link('host', cb); return L.open(info).then(() => L); },
  join: (code, info, cb) => { const L = Link('guest', cb); return L.join(code, info).then(() => L); },
  local: LOCAL, lag: LAG, id: myId
};
})();
