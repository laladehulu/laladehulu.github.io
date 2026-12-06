/* Peer-to-peer link (WebRTC data channel, brokered by the public PeerJS server).
 *
 * The link only has to carry a few kilobytes: settings, each side's fleet, a seed, then periodic
 * state hashes. The battle itself runs separately on both machines from identical inputs, so lag,
 * jitter or a dropped connection mid-battle cannot desynchronise or stall it. What this file adds
 * on top of a bare data channel:
 *   - STUN and TURN candidates so two players behind home routers can still reach each other
 *   - a heartbeat that notices a dead link within eight seconds
 *   - automatic reconnection (to the broker and to the other player) with the session resumed
 *   - chunking for the rare large message (a full-state resync)
 */
(function () {
  'use strict';
  var T = window.TAB;
  var PREFIX = 'crossing-the-t-v6-';
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var ICE = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
    ],
    sdpSemantics: 'unified-plan'
  };
  var LIBS = ['https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'];

  function makeCode() { var s = '', i; for (i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
  function loadLib(cb) {
    if (window.Peer) return cb(null);
    var i = 0;
    (function next() {
      if (i >= LIBS.length) return cb(new Error('Could not load the networking library. Check your connection and try again.'));
      var s = document.createElement('script'); s.src = LIBS[i++]; s.async = true;
      s.onload = function () { window.Peer ? cb(null) : next(); }; s.onerror = next;
      document.head.appendChild(s);
    })();
  }

  var Net = {
    role: null, code: '', status: 'off', detail: '', onStatus: null, onMessage: null,
    peer: null, conn: null, local: null, lastRx: 0, hb: null, retry: null, tries: 0, closed: true, rx: {}, rtt: 0, useLocal: false
  };

  function setStatus(s, detail) { Net.status = s; Net.detail = detail || ''; if (Net.onStatus) Net.onStatus(s, Net.detail); }
  function deliver(m) {
    Net.lastRx = Date.now();
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') { rawSend({ t: 'pong', ts: m.ts }); return; }
    if (m.t === 'pong') { Net.rtt = Date.now() - m.ts; return; }
    if (m.t === 'chunk') {                                  // reassemble a large message
      var b = Net.rx[m.id] || (Net.rx[m.id] = { n: m.n, got: 0, parts: [] });
      if (b.parts[m.i] == null) { b.parts[m.i] = m.d; b.got++; }
      if (b.got === b.n) { delete Net.rx[m.id]; try { deliver(JSON.parse(b.parts.join(''))); } catch (e) { /* drop a corrupt bundle */ } }
      return;
    }
    if (Net.onMessage) Net.onMessage(m);
  }
  function rawSend(m) {
    try {
      if (Net.local) { Net.local.postMessage({ from: Net.role, m: m }); return true; }
      if (Net.conn && Net.conn.open) { Net.conn.send(m); return true; }
    } catch (e) { /* the heartbeat will notice */ }
    return false;
  }
  Net.send = function (m) {
    var s = JSON.stringify(m);
    if (s.length < 14000) return rawSend(m);
    var id = Math.random().toString(36).slice(2), n = Math.ceil(s.length / 12000), i, ok = true;
    for (i = 0; i < n; i++) ok = rawSend({ t: 'chunk', id: id, i: i, n: n, d: s.substr(i * 12000, 12000) }) && ok;
    return ok;
  };
  Net.connected = function () { return Net.status === 'connected'; };

  function startHeartbeat() {
    stopHeartbeat(); Net.lastRx = Date.now();
    Net.hb = setInterval(function () {
      if (Net.status !== 'connected') return;
      rawSend({ t: 'ping', ts: Date.now() });
      if (Date.now() - Net.lastRx > 8000) linkLost('No reply from the other player');
    }, 2000);
  }
  function stopHeartbeat() { if (Net.hb) { clearInterval(Net.hb); Net.hb = null; } }

  function linkUp() { Net.tries = 0; clearTimeout(Net.retry); setStatus('connected'); startHeartbeat(); if (Net.onMessage) Net.onMessage({ t: '_up' }); }
  function linkLost(why) {
    if (Net.closed) return;
    stopHeartbeat();
    var c = Net.conn; Net.conn = null;
    if (c) { try { c.close(); } catch (e) { /* already gone */ } }
    if (Net.status === 'connected' && Net.onMessage) Net.onMessage({ t: '_down' });
    setStatus('lost', why || 'Connection lost');
    scheduleRetry();
  }
  function scheduleRetry() {
    if (Net.closed || Net.local) return;
    clearTimeout(Net.retry);
    var wait = Math.min(8000, 1200 + Net.tries * 900); Net.tries++;
    Net.retry = setTimeout(function () {
      if (Net.closed || Net.status === 'connected') return;
      if (!Net.peer || Net.peer.destroyed) { openPeer(); return; }
      if (Net.peer.disconnected) { try { Net.peer.reconnect(); } catch (e) { openPeer(); return; } }
      if (Net.role === 'guest') dial(); else scheduleRetry();     // the host just keeps listening
    }, wait);
  }

  function wire(conn) {
    Net.conn = conn;
    var opened = false, giveUp = setTimeout(function () { if (!opened && Net.conn === conn) linkLost('Could not reach the other player'); }, 15000);
    conn.on('open', function () { opened = true; clearTimeout(giveUp); if (Net.conn !== conn) return; linkUp(); });
    conn.on('data', function (d) { if (Net.conn === conn) deliver(d); });
    conn.on('close', function () { clearTimeout(giveUp); if (Net.conn === conn) linkLost('The other player disconnected'); });
    conn.on('error', function () { clearTimeout(giveUp); if (Net.conn === conn) linkLost('Connection error'); });
  }
  function dial() {
    if (Net.closed || !Net.peer || Net.peer.destroyed) return;
    setStatus('connecting', 'Calling ' + Net.code + '…');
    try { wire(Net.peer.connect(PREFIX + Net.code, { reliable: true, serialization: 'json' })); }
    catch (e) { linkLost('Could not start the call'); }
  }
  function openPeer() {
    if (Net.closed) return;
    if (Net.peer && !Net.peer.destroyed) { try { Net.peer.destroy(); } catch (e) { /* fine */ } }
    setStatus('opening', 'Reaching the matchmaking server…');
    var p = Net.role === 'host' ? new window.Peer(PREFIX + Net.code, { debug: 1, config: ICE }) : new window.Peer({ debug: 1, config: ICE });
    Net.peer = p;
    p.on('open', function () {
      if (Net.peer !== p) return;
      if (Net.role === 'host') { if (Net.status !== 'connected') setStatus('waiting', 'Waiting for the other player'); } else dial();
    });
    p.on('connection', function (conn) {
      if (Net.peer !== p || Net.role !== 'host') return;
      if (Net.conn && Net.conn.open && Net.status === 'connected' && Date.now() - Net.lastRx < 5000) {      // a third party: turn them away
        conn.on('open', function () { try { conn.send({ t: 'full' }); } catch (e) { /* ignore */ } setTimeout(function () { try { conn.close(); } catch (e) { /* ignore */ } }, 400); });
        return;
      }
      if (Net.conn) { var old = Net.conn; Net.conn = null; try { old.close(); } catch (e) { /* ignore */ } }
      stopHeartbeat(); wire(conn);
    });
    p.on('disconnected', function () {                          // broker socket dropped; the data channel may be fine
      if (Net.peer !== p || Net.closed) return;
      setTimeout(function () { if (Net.peer === p && !p.destroyed && p.disconnected && !Net.closed) { try { p.reconnect(); } catch (e) { /* retry loop handles it */ } } }, 1500);
    });
    p.on('error', function (err) {
      if (Net.peer !== p || Net.closed) return;
      var type = err && err.type;
      if (type === 'unavailable-id' && Net.role === 'host') {
        if (Net.everOpen) { setStatus('lost', 'Reconnecting…'); scheduleRetry(); }
        else { Net.code = makeCode(); openPeer(); }
      } else if (type === 'peer-unavailable') {
        if (Net.status !== 'connected') { Net.conn = null; setStatus('lost', Net.tries > 2 ? 'No battle found with code ' + Net.code + '. Still trying…' : 'Looking for ' + Net.code + '…'); scheduleRetry(); }
      } else if (type === 'browser-incompatible') { setStatus('failed', 'This browser does not support WebRTC data channels.'); }
      else if (type === 'invalid-id') { setStatus('failed', 'That code is not valid.'); }
      else if (Net.status !== 'connected') { setStatus('lost', 'Matchmaking server unreachable. Retrying…'); scheduleRetry(); }
    });
    p.on('open', function () { Net.everOpen = true; });
  }

  /* Same-machine transport for trying multiplayer in two tabs (add ?net=local to the address). */
  function openLocal() {
    var ch = new BroadcastChannel(PREFIX + Net.code); Net.local = ch;
    ch.onmessage = function (e) {
      var d = e.data; if (!d || d.from === Net.role) return;
      if (d.m && d.m.t === '_hello') { if (Net.role === 'host') { ch.postMessage({ from: 'host', m: { t: '_hello' } }); } if (Net.status !== 'connected') linkUp(); return; }
      if (d.m && d.m.t === '_bye') { stopHeartbeat(); if (Net.onMessage) Net.onMessage({ t: '_down' }); setStatus('lost', 'The other tab closed'); return; }
      deliver(d.m);
    };
    if (Net.role === 'host') setStatus('waiting', 'Waiting for the other tab');
    else { setStatus('connecting', 'Calling ' + Net.code + '…'); ch.postMessage({ from: 'guest', m: { t: '_hello' } }); Net.retry = setInterval(function () { if (Net.status !== 'connected' && Net.local === ch) ch.postMessage({ from: 'guest', m: { t: '_hello' } }); }, 1000); }
  }

  function begin(role, code) {
    Net.close(); Net.closed = false; Net.role = role; Net.code = code; Net.tries = 0; Net.everOpen = false; Net.rx = {};
    if (Net.useLocal) { openLocal(); return; }
    setStatus('opening', 'Loading…');
    loadLib(function (err) { if (Net.closed) return; if (err) { setStatus('failed', err.message); return; } openPeer(); });
  }
  Net.host = function () { begin('host', makeCode()); return Net.code; };
  Net.join = function (code) { begin('guest', String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')); };
  Net.close = function () {
    Net.closed = true; stopHeartbeat(); clearTimeout(Net.retry); clearInterval(Net.retry);
    if (Net.local) { try { Net.local.postMessage({ from: Net.role, m: { t: '_bye' } }); Net.local.close(); } catch (e) { /* ignore */ } Net.local = null; }
    if (Net.conn) { try { Net.conn.close(); } catch (e) { /* ignore */ } Net.conn = null; }
    if (Net.peer) { try { Net.peer.destroy(); } catch (e) { /* ignore */ } Net.peer = null; }
    Net.role = null; Net.status = 'off';
  };
  window.addEventListener('beforeunload', function () { if (!Net.closed) Net.close(); });
  // phones and laptops drop sockets when they sleep: check the link the moment the tab is visible again
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || Net.closed || Net.local) return;
    if (Net.status === 'connected') { rawSend({ t: 'ping', ts: Date.now() }); if (Date.now() - Net.lastRx > 8000) linkLost('Connection lost while the tab was asleep'); }
    else if (Net.status === 'lost') { Net.tries = 0; scheduleRetry(); }
  });
  T.Net = Net;
})();
