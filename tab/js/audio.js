/* Sound and music, synthesised with Web Audio (no audio files to download).
 * Effects are driven by the same simulation events the renderer uses: gunfire pitched by calibre,
 * splashes, hits, magazine explosions, torpedo strikes. Music is a small generative tune with a calm
 * mood for the yard and a drum-driven one for battle. Browsers only allow sound after a click or
 * key press, so the context is created on the first one.
 */
(function () {
  'use strict';
  var T = window.TAB, ctx = null, master, sfx, mus, noise, last = {}, timer = null, nextT = 0, step = 0, mood = 'calm';
  var A = { sound: true, music: true, ready: false };
  try { var sv = JSON.parse(localStorage.getItem('ctt-audio')); if (sv) { A.sound = sv.s !== false; A.music = sv.m !== false; } } catch (e) { /* defaults */ }
  function save() { try { localStorage.setItem('ctt-audio', JSON.stringify({ s: A.sound, m: A.music })); } catch (e) { /* fine */ } }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createDynamicsCompressor(); master.threshold.value = -14; master.ratio.value = 6; master.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = A.sound ? 0.9 : 0; sfx.connect(master);
    mus = ctx.createGain(); mus.gain.value = A.music ? 0.32 : 0; mus.connect(master);
    var n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), i; for (i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; noise = buf;
    // the sea: filtered noise that swells slowly
    var src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    src.buffer = noise; src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 520; g.gain.value = 0.05; lfo.frequency.value = 0.13; lg.gain.value = 0.03;
    lfo.connect(lg); lg.connect(g.gain); src.connect(lp); lp.connect(g); g.connect(sfx); src.start(); lfo.start();
    A.ready = true; nextT = ctx.currentTime + 0.1; timer = setInterval(schedule, 90);
  }
  function env(g, t, peak, attack, decay) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); }
  function out(node, pan, dest) { if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); node.connect(p); p.connect(dest || sfx); } else node.connect(dest || sfx); }
  function burst(t, freq, q, peak, attack, decay, pan, type) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q || 0.7;
    env(g, t, peak, attack, decay); s.connect(f); f.connect(g); out(g, pan); s.start(t, Math.random() * 1.5); s.stop(t + attack + decay + 0.05);
  }
  function tone(t, f0, f1, peak, attack, decay, pan, type, dest) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + decay);
    env(g, t, peak, attack, decay); o.connect(g); out(g, pan, dest); o.start(t); o.stop(t + attack + decay + 0.05);
  }
  function ok(key, gap) { var now = performance.now(); if (now - (last[key] || 0) < gap) return false; last[key] = now; return true; }

  /* ---- effects ---- */
  A.gun = function (cal, n, vol, pan) {
    if (!A.ready || vol < 0.03) return; var t = ctx.currentTime, big = Math.min(1, cal / 406), i, shots = Math.min(4, n > 5 ? 3 + (n > 14 ? 1 : 0) : 1);
    if (!ok('g' + (cal > 250 ? 2 : cal > 110 ? 1 : 0), cal > 250 ? 90 : 55)) return;
    for (i = 0; i < shots; i++) {
      var tt = t + i * (0.05 + Math.random() * 0.06), v = vol * (0.35 + 0.65 * big) * (i ? 0.6 : 1);
      burst(tt, 2400 - 2100 * big, 0.6, v, 0.004, 0.12 + big * 1.1, pan);
      tone(tt, 150 - 80 * big, 38, v * (0.5 + 0.7 * big), 0.004, 0.14 + big * 0.7, pan);
    }
  };
  A.splash = function (cal, vol, pan) { if (!A.ready || vol < 0.05 || !ok('s', 70)) return; burst(ctx.currentTime, 1500 - Math.min(900, cal * 2), 0.8, vol * 0.3, 0.03, 0.35 + cal / 900, pan, 'bandpass'); };
  A.hit = function (cal, pen, wood, vol, pan) {
    if (!A.ready || vol < 0.04 || !ok('h', 60)) return; var t = ctx.currentTime;
    burst(t, wood ? 900 : 1800, 1, vol * 0.5, 0.003, 0.18 + cal / 1500, pan);
    if (wood) tone(t, 240, 90, vol * 0.3, 0.002, 0.12, pan, 'triangle'); else tone(t, 520 + Math.random() * 300, 380, vol * (pen ? 0.18 : 0.3), 0.002, 0.3, pan, 'square');
  };
  A.boom = function (size, vol, pan) {
    if (!A.ready || !ok('x', 150)) return; var t = ctx.currentTime, v = Math.max(0.25, vol) * size;
    burst(t, 420, 0.5, v * 1.2, 0.01, 2.6, pan); burst(t + 0.05, 2600, 0.6, v * 0.5, 0.005, 0.5, pan); tone(t, 90, 26, v * 1.3, 0.01, 1.8, pan);
  };
  A.thump = function (vol, pan) { if (!A.ready || vol < 0.04 || !ok('t', 120)) return; var t = ctx.currentTime; tone(t, 70, 30, vol * 0.9, 0.01, 0.9, pan); burst(t + 0.08, 900, 0.7, vol * 0.5, 0.15, 1.3, pan, 'bandpass'); };
  A.ui = function (kind) {
    if (!A.ready || !A.sound) return; var t = ctx.currentTime;
    if (kind === 'place') { tone(t, 220, 140, 0.25, 0.005, 0.12, 0, 'triangle'); burst(t + 0.02, 1400, 0.8, 0.12, 0.02, 0.25, 0, 'bandpass'); }
    else if (kind === 'remove') tone(t, 300, 520, 0.12, 0.005, 0.1, 0, 'sine');
    else if (kind === 'pick') tone(t, 520, 780, 0.1, 0.004, 0.07, 0, 'triangle');
    else if (kind === 'start') { [0, 0.42].forEach(function (d) { tone(t + d, 880, 870, 0.3, 0.004, 1.3, 0, 'sine'); tone(t + d, 2210, 2190, 0.1, 0.004, 0.7, 0, 'sine'); }); }   // two strokes of the ship's bell
    else if (kind === 'win') [392, 494, 587, 784].forEach(function (f, i) { tone(t + i * 0.16, f, f, 0.22, 0.01, 0.5, 0, 'triangle'); });
    else if (kind === 'lose') [392, 349, 294, 220].forEach(function (f, i) { tone(t + i * 0.22, f, f, 0.2, 0.01, 0.6, 0, 'triangle'); });
  };
  /* feed one tick's simulation events; R gives the camera so distant guns are quieter and panned */
  A.events = function (S, R) {
    if (!A.ready || !A.sound) return;
    var ev = S.ev, i, e, n = Math.min(ev.length, 60), reach = R.cam.dist * 1.6 + 300;
    function vol(x, y) { var dx = x - R.cam.tx, dy = y - R.cam.ty; return 1 / (1 + (dx * dx + dy * dy) / (reach * reach)); }
    function pan(x, y) { var p = R.project(x, y, 0); return p ? (p.x / R.W - 0.5) * 1.6 : 0; }
    for (i = 0; i < n; i++) {
      e = ev[i];
      switch (e[0]) {
        case 'f': A.gun(e[4], e[6], vol(e[1], e[2]), pan(e[1], e[2])); break;
        case 's': A.splash(e[3], vol(e[1], e[2]), pan(e[1], e[2])); break;
        case 'h': A.hit(e[3], e[4], e[3] < 210 && S.map.w < 7000, vol(e[1], e[2]), pan(e[1], e[2])); break;
        case 'x': A.boom(1, vol(e[1], e[2]), pan(e[1], e[2])); break;
        case 't': case 'd': A.thump(vol(e[1], e[2]) * (e[0] === 't' ? 1 : 0.6), pan(e[1], e[2])); break;
        case 'c': if (ok('c', 200)) burst(ctx.currentTime, 500, 1.2, vol(e[1], e[2]) * 0.4, 0.01, 0.5, pan(e[1], e[2])); break;
        case 'k': if (ok('k', 200)) tone(ctx.currentTime, 700, 120, vol(e[1], e[2]) * 0.25, 0.02, 1.2, pan(e[1], e[2]), 'sawtooth'); break;
      }
    }
  };

  /* ---- music: an original modal tune, sequenced in sixteenths ---- */
  var SCALE = [0, 2, 3, 5, 7, 9, 10];                                  // D dorian
  function hz(deg, oct) { var o = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7; return 146.83 * Math.pow(2, (SCALE[d] + 12 * (o + (oct || 0))) / 12); }
  var CALM = [4, -1, 5, 4, 2, -1, 4, -1, 7, -1, 6, 4, 5, -1, -1, -1, 4, -1, 2, 1, 0, -1, 1, 2, 4, -1, 2, -1, 0, -1, -1, -1,
              4, -1, 5, 7, 8, -1, 7, -1, 6, -1, 4, 6, 5, -1, -1, -1, 7, -1, 6, 4, 2, -1, 4, 5, 4, -1, 1, -1, 0, -1, -1, -1];
  var WAR = [0, -1, 0, 2, 4, -1, 2, 0, 3, -1, 3, 4, 2, -1, -1, -1, 0, -1, 0, 2, 4, -1, 6, 4, 7, -1, 6, 4, 5, -1, -1, -1,
             7, -1, 7, 8, 9, -1, 7, 6, 4, -1, 4, 6, 7, -1, -1, -1, 9, -1, 8, 7, 6, -1, 4, 2, 1, -1, 2, 1, 0, -1, -1, -1];
  var BASS = [0, 0, 3, 3, 0, 0, 4, 4, 5, 5, 3, 3, 4, 4, 0, 0];
  function voice(t, f, dur, peak, type, cut) {
    var o = ctx.createOscillator(), o2 = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o2.type = type; o.frequency.value = f; o2.frequency.value = f * 1.004; fl.type = 'lowpass'; fl.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.02); g.gain.setValueAtTime(peak, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(mus); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function drum(t, kind) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = kind ? 'highpass' : 'lowpass'; f.frequency.value = kind ? 1800 : 160;
    env(g, t, kind ? 0.22 : 0.9, 0.003, kind ? 0.09 : 0.22); s.connect(f); f.connect(g); g.connect(mus); s.start(t, Math.random()); s.stop(t + 0.4);
    if (!kind) tone(t, 110, 45, 0.7, 0.003, 0.2, 0, 'sine', mus);
  }
  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.25) {
      var war = mood === 'war', s16 = war ? 0.118 : 0.19, tune = war ? WAR : CALM, i = step % 64, n = tune[i];
      if (A.music) {
        if (n >= 0) { var len = 1; while (len < 4 && tune[(i + len) % 64] < 0) len++; voice(nextT, hz(n, 1), s16 * len * 0.95, war ? 0.16 : 0.13, war ? 'sawtooth' : 'triangle', war ? 1900 : 2600); }
        if (i % 4 === 0) voice(nextT, hz(BASS[(i / 4) | 0], -1), s16 * (war ? 1.8 : 3.6), war ? 0.2 : 0.14, 'triangle', 700);
        if (war) { if (i % 8 === 0) drum(nextT, 0); if (i % 8 === 4 || i % 16 === 14) drum(nextT, 1); if (i % 2 === 1 && (step >> 6) % 2) drum(nextT, 1); }
        else if (i % 16 === 8) voice(nextT, hz(BASS[(i / 4) | 0] + 4, 0), s16 * 6, 0.05, 'sine', 1200);
      }
      nextT += s16; step++;
    }
  }
  A.mood = function (m) { if (m !== mood) { mood = m; step = 0; } };
  A.set = function (kind, on) {
    A[kind] = on; save(); if (!ctx) return;
    if (kind === 'sound') sfx.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); else mus.gain.setTargetAtTime(on ? 0.32 : 0, ctx.currentTime, 0.1);
  };
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { window.addEventListener(ev, init, { passive: true }); });
  document.addEventListener('visibilitychange', function () { if (ctx) { if (document.hidden) ctx.suspend(); else ctx.resume(); } });
  T.Audio = A;
})();
