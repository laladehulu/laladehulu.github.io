/* Drawing. A top-down chart of the action: the sea is the paper, ships are drawn to scale (and
 * enlarged when the camera pulls back so they never vanish), anything in the air is lifted up the
 * screen by its height and drops a shadow where it really is. Nothing here feeds back into the
 * simulation, so it is free to use Math.random and floating-point shortcuts. */
(function () {
  'use strict';
  var T = window.TAB, SH = T.SHIPS, G = T.GUNS, PL = T.PLANES, TP = T.TORPS;
  var PI = Math.PI, TAU = PI * 2, HK = 0.42;
  var COL = { sea: '#113041', sea2: '#16394c', grid: 'rgba(170,205,215,0.10)', grid2: 'rgba(170,205,215,0.2)', ink: '#132430', mag: '#d0458c',
    team: ['#7fd6f0', '#ff7461'], teamDim: ['rgba(127,214,240,0.16)', 'rgba(255,116,97,0.16)'] };
  T.COL = COL;

  function sprite(size, stops) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
  }

  function Renderer(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.cam = { x: 3000, y: 2000, z: 0.15 };
    this.W = 0; this.H = 0; this.dpr = 1;
    this.fx = []; this.glow = []; this.rings = []; this.lines = []; this.wakes = {}; this.slicks = [];
    this.simT = 0; this.lastSimT = 0; this.smokeCv = null; this.smokeTick = -1;
    this.labels = true; this.sel = -1; this.hover = -1;
    this.sp = {
      smokeW: sprite(64, [[0, 'rgba(232,236,236,0.9)'], [0.5, 'rgba(215,222,224,0.45)'], [1, 'rgba(215,222,224,0)']]),
      smokeG: sprite(64, [[0, 'rgba(120,124,128,0.85)'], [0.5, 'rgba(110,114,118,0.4)'], [1, 'rgba(110,114,118,0)']]),
      smokeD: sprite(64, [[0, 'rgba(28,28,30,0.9)'], [0.5, 'rgba(34,34,36,0.45)'], [1, 'rgba(34,34,36,0)']]),
      fire: sprite(64, [[0, 'rgba(255,244,190,1)'], [0.3, 'rgba(255,176,60,0.85)'], [0.7, 'rgba(230,80,20,0.3)'], [1, 'rgba(200,40,0,0)']]),
      flash: sprite(64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,240,170,0.9)'], [0.6, 'rgba(255,170,60,0.3)'], [1, 'rgba(255,150,40,0)']]),
      foam: sprite(64, [[0, 'rgba(255,255,255,0.95)'], [0.6, 'rgba(235,246,250,0.5)'], [1, 'rgba(235,246,250,0)']]),
      flak: sprite(32, [[0, 'rgba(20,20,22,0.95)'], [0.6, 'rgba(40,40,44,0.5)'], [1, 'rgba(40,40,44,0)']])
    };
    this.resize();
  }
  var R = Renderer.prototype;

  R.resize = function () {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (!w || !h) return;
    this.dpr = dpr; this.W = w; this.H = h; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
  };
  R.sx = function (x) { return (x - this.cam.x) * this.cam.z + this.W / 2; };
  R.sy = function (y) { return (y - this.cam.y) * this.cam.z + this.H / 2; };
  R.wx = function (px) { return (px - this.W / 2) / this.cam.z + this.cam.x; };
  R.wy = function (py) { return (py - this.H / 2) / this.cam.z + this.cam.y; };
  R.fit = function (x0, y0, x1, y1, pad, inset) {
    inset = inset || { l: 0, r: 0, t: 0, b: 0 };
    var w = Math.max(50, x1 - x0), h = Math.max(50, y1 - y0), aw = this.W - inset.l - inset.r, ah = this.H - inset.t - inset.b;
    var z = Math.min(aw / (w * (1 + pad)), ah / (h * (1 + pad)));
    return { x: (x0 + x1) / 2 - ((inset.l - inset.r) / 2) / z, y: (y0 + y1) / 2 - ((inset.t - inset.b) / 2) / z, z: z };
  };
  R.reset = function () { this.fx.length = 0; this.glow.length = 0; this.rings.length = 0; this.lines.length = 0; this.wakes = {}; this.slicks.length = 0; this.smokeTick = -1; this.lastSimT = 0; this.sel = -1; };
  R.shipScale = function (d) { var m = (13 + 0.07 * d.L) / d.L; return this.cam.z > m ? this.cam.z : m; };

  /* ---------------- effects fed by simulation events ---------------- */
  function rr(a, b) { return a + Math.random() * (b - a); }
  R.puff = function (list, sp, x, y, z, vx, vy, vz, life, s0, s1, a, minPx) {
    if (list.length > 2600) list.splice(0, 200);
    list.push({ sp: sp, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, t: 0, life: life, s0: s0, s1: s1, a: a, m: minPx || 1.5 });
  };
  R.consume = function (S) {
    var ev = S.ev, i, e, n, k, wx = S.wind.x * S.wind.s, wy = S.wind.y * S.wind.s, budget = 500;
    for (i = 0; i < ev.length && budget > 0; i++) {
      e = ev[i];
      switch (e[0]) {
        case 'f': // muzzle: x y brg cal bp n batteryLen heading
          var cal = e[4], big = cal / 100, c = Math.cos(e[3]), s = Math.sin(e[3]), len = e[7];
          n = len ? Math.min(7, Math.ceil(e[6] / 3)) : 1;
          for (k = 0; k < n; k++) {
            var ox = e[1], oy = e[2];
            if (len) { var al = (k / Math.max(1, n - 1) - 0.5) * len * 0.75; ox += Math.cos(e[8]) * al; oy += Math.sin(e[8]) * al; }
            this.puff(this.glow, 'flash', ox + c * big * 4, oy + s * big * 4, 4, 0, 0, 0, 0.16, big * 5, big * 9, 1, 3);
            if (e[5]) this.puff(this.fx, 'smokeW', ox + c * 8, oy + s * 8, 3, c * 9 + wx * 0.6, s * 9 + wy * 0.6, 0, rr(14, 26), big * 5, big * 26, 0.6, 2);
            else if (cal > 100) this.puff(this.fx, 'smokeG', ox + c * big * 5, oy + s * big * 5, 5, c * 6 + wx * 0.5, s * 6 + wy * 0.5, 0, rr(3, 6), big * 4, big * 14, 0.45, 2);
            budget--;
          }
          break;
        case 's': // splash x y cal
          var q = e[3] / 100;
          this.rings.push({ x: e[1], y: e[2], t: 0, life: 1.2 + q * 0.5, r0: q * 2, r1: q * 9 + 3, a: 0.75, w: 1 });
          this.puff(this.fx, 'foam', e[1], e[2], 0, 0, 0, 0, 1.4 + q * 0.6, q * 3, q * 8 + 2, 0.9, 2.5);
          budget--; break;
        case 'h': // hit x y cal pen
          var hq = e[3] / 100;
          this.puff(this.glow, 'flash', e[1], e[2], 4, 0, 0, 0, 0.22, hq * 6 + 2, hq * 12 + 4, 1, 4);
          this.puff(this.fx, e[4] ? 'smokeD' : 'smokeG', e[1], e[2], 6, wx * 0.6 + rr(-2, 2), wy * 0.6 + rr(-2, 2), 0, rr(4, 9), hq * 4 + 2, hq * 16 + 6, 0.6, 2);
          if (e[4]) this.puff(this.glow, 'fire', e[1], e[2], 4, 0, 0, 0, 0.6, hq * 5 + 2, hq * 9 + 3, 0.9, 3);
          budget--; break;
        case 'x': // magazine explosion x y L
          var L = e[3];
          this.puff(this.glow, 'flash', e[1], e[2], 10, 0, 0, 0, 0.5, L * 1.2, L * 3.2, 1, 30);
          for (k = 0; k < 16; k++) { var an = Math.random() * TAU, sp = rr(4, 30);
            this.puff(this.glow, 'fire', e[1] + Math.cos(an) * rr(0, L * 0.4), e[2] + Math.sin(an) * rr(0, L * 0.4), rr(5, 60), Math.cos(an) * sp, Math.sin(an) * sp, rr(5, 25), rr(1.5, 4), L * 0.3, L * 0.9, 0.95, 8);
            this.puff(this.fx, 'smokeD', e[1] + Math.cos(an) * rr(0, L * 0.5), e[2] + Math.sin(an) * rr(0, L * 0.5), rr(10, 120), Math.cos(an) * sp * 0.4 + wx * 0.5, Math.sin(an) * sp * 0.4 + wy * 0.5, rr(4, 14), rr(25, 70), L * 0.4, L * 2.2, 0.85, 10); }
          this.rings.push({ x: e[1], y: e[2], t: 0, life: 2.4, r0: L * 0.3, r1: L * 5, a: 0.8, w: 3 });
          this.shake = 14; break;
        case 't': // torpedo hit x y wh
          var tw = Math.sqrt(e[3]) * 1.6;
          this.puff(this.fx, 'foam', e[1], e[2], 10, 0, 0, 12, 4.5, tw * 0.8, tw * 2.2, 1, 8);
          this.puff(this.fx, 'foam', e[1], e[2], 40, 0, 0, 18, 3.5, tw * 0.5, tw * 1.4, 0.9, 6);
          this.puff(this.glow, 'flash', e[1], e[2], 2, 0, 0, 0, 0.25, tw, tw * 2, 0.9, 8);
          this.rings.push({ x: e[1], y: e[2], t: 0, life: 2.2, r0: tw * 0.5, r1: tw * 4, a: 0.8, w: 2 });
          this.shake = Math.max(this.shake || 0, 5); break;
        case 'd':
          this.puff(this.fx, 'foam', e[1], e[2], 4, 0, 0, 6, 3, 14, 40, 0.9, 6);
          this.rings.push({ x: e[1], y: e[2], t: 0, life: 2, r0: 10, r1: 70, a: 0.7, w: 2 }); break;
        case 'c':
          this.puff(this.fx, 'foam', e[1], e[2], 2, 0, 0, 0, 2, 8, 30, 0.8, 4); break;
        case 'l':
          this.puff(this.fx, 'foam', e[1], e[2], 0, 0, 0, 0, 1.5, 4, 14, 0.6, 3); break;
        case 'k': // plane down x y z h v
          var kc = Math.cos(e[4]), ks = Math.sin(e[4]);
          for (k = 0; k < 6; k++) this.puff(this.fx, 'smokeD', e[1] + kc * k * 14, e[2] + ks * k * 14, Math.max(0, e[3] - k * e[3] / 6), wx * 0.4, wy * 0.4, -3, rr(5, 11), 6, 30, 0.7, 3);
          this.puff(this.glow, 'fire', e[1], e[2], e[3], kc * e[5] * 0.6, ks * e[5] * 0.6, -e[3] / 3.5, 3.5, 12, 6, 1, 4);
          break;
        case 'a': // flak burst x y z
          this.puff(this.fx, 'flak', e[1] + rr(-90, 90), e[2] + rr(-90, 90), e[3] + rr(-60, 60), wx * 0.5, wy * 0.5, 0, rr(4, 8), 18, 55, 0.8, 3); budget--; break;
        case 'g': // tracer x y z x2 y2 z2
          this.lines.push({ x: e[1], y: e[2], z: e[3], x2: e[4] + rr(-25, 25), y2: e[5] + rr(-25, 25), z2: e[6], t: 0, life: 0.25 }); budget--; break;
      }
    }
  };

  R.stepFx = function (S, dt, live) {
    var i, p, k, a, wx = S.wind.x * S.wind.s, wy = S.wind.y * S.wind.s;
    function adv(list) {
      for (i = 0, k = 0; i < list.length; i++) { p = list[i]; p.t += dt; if (p.t >= p.life) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.z < 0) p.z = 0; list[k++] = p; }
      list.length = k;
    }
    adv(this.fx); adv(this.glow);
    for (i = 0, k = 0; i < this.rings.length; i++) { p = this.rings[i]; p.t += dt; if (p.t < p.life) this.rings[k++] = p; } this.rings.length = k;
    for (i = 0, k = 0; i < this.lines.length; i++) { p = this.lines[i]; p.t += dt; if (p.t < p.life) this.lines[k++] = p; } this.lines.length = k;
    if (this.shake) { this.shake *= 0.9; if (this.shake < 0.3) this.shake = 0; }
    if (!live || dt <= 0) return;
    // continuous emitters: funnels, fires, wakes
    var U = S.units, u, d, n = U.length, rate = Math.min(1, dt * 0.9);
    for (i = 0; i < n; i++) {
      u = U[i]; if (u.state === 3) continue; d = SH[u.k];
      if (u.state !== 2 && u.dep === 0) {
        var wk = this.wakes[u.id] || (this.wakes[u.id] = { p: [], t: 0 });
        wk.t += dt;
        if (wk.t > 1.2) { wk.t = 0; wk.p.push(u.x - u.ch * d.L * 0.45, u.y - u.shh * d.L * 0.45, u.v); if (wk.p.length > 72) wk.p.splice(0, 3); }
      }
      if (u.dep > 0) continue;
      if (u.fire > 0.03 && Math.random() < rate * (0.4 + u.fire)) {
        var fxp = u.x + u.ch * rr(-0.35, 0.35) * d.L, fyp = u.y + u.shh * rr(-0.35, 0.35) * d.L, fs = Math.max(4, d.B * (0.4 + u.fire));
        this.puff(this.glow, 'fire', fxp, fyp, d.H + 2, wx * 0.3, wy * 0.3, 3, rr(0.5, 1.2), fs * 0.6, fs * 1.3, 0.9, 2.5);
        this.puff(this.fx, 'smokeD', fxp, fyp, d.H + 6, wx * 0.8 + rr(-1, 1), wy * 0.8 + rr(-1, 1), 2.5, rr(14, 30) * (0.5 + u.fire), fs, fs * 6, 0.55 * (0.5 + u.fire * 0.5), 2);
      }
      if (u.state === 0 && d.sh.f && u.v > 1 && Math.random() < rate * 0.6) {
        var fi = d.sh.f[(Math.random() * d.sh.f.length) | 0], coal = d.prop === 'coal';
        this.puff(this.fx, coal ? 'smokeD' : 'smokeG', u.x + u.ch * fi * d.L, u.y + u.shh * fi * d.L, d.H + 8, wx * 0.85, wy * 0.85, 1, coal ? rr(12, 22) : rr(4, 8), d.B * 0.3, d.B * (coal ? 2.4 : 1.2), coal ? 0.4 : 0.2, 1.5);
      }
      if (u.state === 2 && Math.random() < rate) {
        this.puff(this.fx, 'foam', u.x + rr(-0.4, 0.4) * d.L * u.ch, u.y + rr(-0.4, 0.4) * d.L * u.shh, 0, 0, 0, 0, rr(2, 4), d.B * 0.5, d.B * 1.6, 0.6, 2);
        if (u.sinkT < 4 && !u._slick) { u._slick = 1; this.slicks.push({ x: u.x, y: u.y, r: d.L * 0.7 }); }
      }
    }
  };

  /* ---------------- ship drawing (local metres, +x toward the bow) ---------------- */
  function hullPath(c, L, B, kind) {
    var h = L / 2, b = B / 2;
    c.beginPath();
    if (kind === 'sail') {
      c.moveTo(h, 0); c.bezierCurveTo(h * 0.9, b * 0.9, h * 0.55, b, h * 0.2, b); c.lineTo(-h * 0.7, b * 0.95);
      c.quadraticCurveTo(-h, b * 0.85, -h, b * 0.5); c.lineTo(-h, -b * 0.5); c.quadraticCurveTo(-h, -b * 0.85, -h * 0.7, -b * 0.95);
      c.lineTo(h * 0.2, -b); c.bezierCurveTo(h * 0.55, -b, h * 0.9, -b * 0.9, h, 0);
    } else if (kind === 'cv') {
      c.moveTo(h, -b * 0.8); c.lineTo(h, b * 0.8); c.lineTo(h * 0.9, b); c.lineTo(-h * 0.92, b); c.lineTo(-h, b * 0.8); c.lineTo(-h, -b * 0.8); c.lineTo(-h * 0.92, -b); c.lineTo(h * 0.9, -b);
    } else if (kind === 'sub') {
      c.moveTo(h, 0); c.quadraticCurveTo(h * 0.6, b, h * 0.1, b); c.lineTo(-h * 0.5, b * 0.8); c.quadraticCurveTo(-h, b * 0.3, -h, 0);
      c.quadraticCurveTo(-h, -b * 0.3, -h * 0.5, -b * 0.8); c.lineTo(h * 0.1, -b); c.quadraticCurveTo(h * 0.6, -b, h, 0);
    } else if (kind === 'monitor') {
      c.moveTo(h, 0); c.quadraticCurveTo(h * 0.75, b, h * 0.4, b); c.lineTo(-h * 0.4, b); c.quadraticCurveTo(-h * 0.75, b, -h, 0);
      c.quadraticCurveTo(-h * 0.75, -b, -h * 0.4, -b); c.lineTo(h * 0.4, -b); c.quadraticCurveTo(h * 0.75, -b, h, 0);
    } else {
      c.moveTo(h, 0); c.quadraticCurveTo(h * 0.55, b * 0.95, h * 0.12, b); c.lineTo(-h * 0.72, b * 0.92);
      c.quadraticCurveTo(-h, b * 0.7, -h, 0); c.quadraticCurveTo(-h, -b * 0.7, -h * 0.72, -b * 0.92); c.lineTo(h * 0.12, -b); c.quadraticCurveTo(h * 0.55, -b * 0.95, h, 0);
    }
    c.closePath();
  }
  var MAST3 = [0.27, -0.02, -0.3], MAST2 = [0.18, -0.2], SAILW = [0.92, 1.08, 0.74];

  /* draws at the origin; caller has translated, rotated and scaled to metres */
  function drawShip(c, d, u, px, team, windRel, detail, time) {
    var sh = d.sh, L = d.L, B = d.B, i, lw = 1 / px, kind = sh.t === 'sail' ? 'sail' : sh.t === 'cv' ? 'cv' : sh.t === 'sub' ? 'sub' : sh.t === 'monitor' ? 'monitor' : 'steel';
    var struck = u && u.state === 1, wood = d.wood;
    hullPath(c, L, B, kind);
    c.fillStyle = kind === 'sail' ? '#5b4630' : (sh.hull || '#5d646a'); c.fill();
    c.lineWidth = Math.max(lw * 1.4, B * 0.07); c.strokeStyle = struck ? '#e9eef0' : COL.team[team]; c.stroke();
    if (!detail) {
      if (kind === 'sail') { c.fillStyle = 'rgba(240,232,208,0.9)'; var ms = sh.m === 3 ? MAST3 : MAST2; for (i = 0; i < ms.length; i++) c.fillRect(ms[i] * L - B * 0.12, -B * 0.7, B * 0.24, B * 1.4); }
      return;
    }
    // deck
    c.save(); c.scale(0.86, 0.72); hullPath(c, L, B, kind);
    c.fillStyle = kind === 'sail' ? '#b89868' : kind === 'cv' ? (sh.deck || '#7a735f') : kind === 'sub' ? '#3d4349' : (sh.deck || '#70767c'); c.fill(); c.restore();
    if (kind === 'sail') {
      // gun ports along both sides
      c.fillStyle = '#1c1611'; var np = Math.max(4, Math.round(L / 5));
      for (i = 0; i < np; i++) { var gx = (i / (np - 1) - 0.5) * L * 0.74; c.fillRect(gx - 0.5, B * 0.42, 1, B * 0.09); c.fillRect(gx - 0.5, -B * 0.51, 1, B * 0.09); }
      var masts = sh.m === 3 ? MAST3 : MAST2, up = u ? Math.ceil(masts.length * Math.min(1, u.prop + 0.15)) : masts.length;
      var brace = Math.max(-0.65, Math.min(0.65, Math.sin(windRel) * 0.75)), wc = Math.cos(windRel), ws = Math.sin(windRel);
      for (i = 0; i < masts.length; i++) {
        var mx = masts[i] * L, yh = B * (sh.m === 3 ? SAILW[i] : (i ? 0.8 : 1)) * 0.98;
        if (i >= up) { c.strokeStyle = '#3a2c1c'; c.lineWidth = B * 0.08; c.beginPath(); c.moveTo(mx, 0); c.lineTo(mx - B * 0.9, B * (i % 2 ? 0.9 : -0.9)); c.stroke(); continue; }
        // yard direction: athwartships, braced round toward the wind
        var ya = PI / 2 + brace, yx = Math.cos(ya) * yh, yy = Math.sin(ya) * yh, bl = struck ? 0.02 : yh * 0.45 * (0.4 + 0.6 * Math.abs(Math.cos(windRel - ya - PI / 2)));
        c.beginPath(); c.moveTo(mx - yx, -yy); c.quadraticCurveTo(mx + wc * bl * 2, ws * bl * 2, mx + yx, yy); c.closePath();
        c.fillStyle = struck ? 'rgba(240,232,208,0.4)' : 'rgba(243,236,214,0.93)'; c.fill();
        c.strokeStyle = '#4a3823'; c.lineWidth = Math.max(lw, B * 0.045); c.beginPath(); c.moveTo(mx - yx, -yy); c.lineTo(mx + yx, yy); c.stroke();
        c.fillStyle = '#2e2216'; c.beginPath(); c.arc(mx, 0, B * 0.07, 0, TAU); c.fill();
      }
      if (struck) { c.fillStyle = '#fff'; c.fillRect(-L * 0.5 - B * 0.5, -B * 0.25, B * 0.5, B * 0.35); }
      return;
    }
    if (kind === 'cv') {
      c.strokeStyle = 'rgba(240,235,210,0.7)'; c.lineWidth = B * 0.03; c.setLineDash([L * 0.03, L * 0.025]);
      c.beginPath(); c.moveTo(-L * 0.46, 0); c.lineTo(L * 0.46, 0); c.stroke(); c.setLineDash([]);
      c.fillStyle = 'rgba(40,44,48,0.35)'; c.fillRect(L * 0.12, -B * 0.16, L * 0.06, B * 0.32); c.fillRect(-L * 0.22, -B * 0.16, L * 0.06, B * 0.32);
      c.fillStyle = '#4b5258'; c.fillRect(L * 0.02, B * 0.32, L * 0.16, B * 0.2);
      c.fillStyle = '#2a2d30'; c.beginPath(); c.arc(L * 0.07, B * 0.42, B * 0.07, 0, TAU); c.fill();
      if (u && u.air && u._deck) {                         // aircraft spotted on deck
        c.fillStyle = COL.team[team];
        for (i = 0; i < u._deck && i < 30; i++) { var dx = -L * 0.42 + (i % 10) * L * 0.045, dy = (((i / 10) | 0) - 1) * B * 0.26; c.fillRect(dx, dy - B * 0.07, L * 0.012, B * 0.14); c.fillRect(dx - L * 0.012, dy - B * 0.015, L * 0.036, B * 0.03); }
      }
      return;
    }
    if (kind === 'sub') { c.fillStyle = '#2c3136'; c.beginPath(); c.ellipse(L * 0.03, 0, L * 0.07, B * 0.28, 0, 0, TAU); c.fill(); }
    if (sh.sup) { c.fillStyle = '#868d93'; c.fillRect(sh.sup[0] * L, -B * 0.24, (sh.sup[1] - sh.sup[0]) * L, B * 0.48); c.fillStyle = '#9aa1a7'; c.fillRect((sh.sup[1] - 0.07) * L, -B * 0.17, 0.05 * L, B * 0.34); }
    if (sh.masts) { c.fillStyle = '#2e2216'; for (i = 0; i < 3; i++) { c.beginPath(); c.arc(MAST3[i] * L * 1.1, 0, B * 0.06, 0, TAU); c.fill(); } }
    if (sh.f) { c.fillStyle = '#26292c'; for (i = 0; i < sh.f.length; i++) { c.beginPath(); c.ellipse(sh.f[i] * L, 0, Math.max(1.2, B * 0.17), Math.max(1, B * 0.13), 0, 0, TAU); c.fill(); } }
    // turrets and deck guns
    var M = d.mounts;
    for (i = 0; i < M.length; i++) {
      var md = M[i]; if (md.bat) continue;
      var g = G[md.g], ang = u ? u.m[i].ang : md.c * PI / 180, dead = u && u.m[i].a <= 0;
      var tw = md.t ? (g.cal / 406) * 10 + 2.2 : Math.max(1.2, g.cal / 60), bln = md.t ? g.cal * 0.04 + 2 : g.cal * 0.035 + 1.5;
      if (md.n === 3) tw *= 1.12; else if (md.n === 1 && md.t) tw *= 0.85;
      if (tw > B * 0.62) tw = B * 0.62;
      c.save(); c.translate(md.x * L, (md.y || 0) * B); c.rotate(ang);
      c.strokeStyle = dead ? '#3a3a3a' : '#1f2326'; c.lineWidth = Math.max(lw, g.cal / 900 + 0.25);
      var nb = md.n, j;
      for (j = 0; j < nb; j++) { var oy = nb > 1 ? (j / (nb - 1) - 0.5) * tw * 0.62 : 0; c.beginPath(); c.moveTo(tw * 0.3, oy); c.lineTo(tw * 0.5 + bln, oy); c.stroke(); }
      c.fillStyle = dead ? '#4a4a48' : (md.t ? '#a5acb2' : '#8e959b');
      if (md.t) { c.beginPath(); c.moveTo(tw * 0.55, -tw * 0.36); c.lineTo(tw * 0.55, tw * 0.36); c.lineTo(-tw * 0.3, tw * 0.5); c.lineTo(-tw * 0.55, tw * 0.3); c.lineTo(-tw * 0.55, -tw * 0.3); c.lineTo(-tw * 0.3, -tw * 0.5); c.closePath(); c.fill(); c.lineWidth = lw; c.strokeStyle = '#2a2e31'; c.stroke(); }
      else { c.beginPath(); c.arc(0, 0, tw * 0.5, 0, TAU); c.fill(); }
      c.restore();
    }
  }
  T.drawShipIcon = function (canvas, k) {      // small portrait for the roster
    var d = SH[k], c = canvas.getContext('2d'), w = canvas.width, h = canvas.height, s = Math.min((w - 8) / d.L, (h - 6) / (d.B * (d.prop === 'sail' ? 2.4 : 1.2)));
    c.clearRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); c.scale(s, s);
    drawShip(c, d, null, s, 0, PI * 0.72, true, 0); c.restore();
  };

  function planeShape(c, s, role) {
    c.beginPath(); c.moveTo(s, 0); c.lineTo(s * 0.1, s * 0.16); c.lineTo(-s * 0.05, s * 0.95); c.lineTo(-s * 0.35, s * 0.95); c.lineTo(-s * 0.2, s * 0.14);
    c.lineTo(-s * 0.85, s * 0.1); c.lineTo(-s, s * 0.38); c.lineTo(-s * 1.1, s * 0.38); c.lineTo(-s * 1.05, 0);
    c.lineTo(-s * 1.1, -s * 0.38); c.lineTo(-s, -s * 0.38); c.lineTo(-s * 0.85, -s * 0.1); c.lineTo(-s * 0.2, -s * 0.14); c.lineTo(-s * 0.35, -s * 0.95); c.lineTo(-s * 0.05, -s * 0.95); c.lineTo(s * 0.1, -s * 0.16); c.closePath();
  }

  /* ---------------- the frame ---------------- */
  R.draw = function (S, alpha, o) {
    o = o || {};
    var c = this.ctx, W = this.W, H = this.H, cam = this.cam, z = cam.z, self = this, i, u, d, x, y, h;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.shake) c.translate(rr(-1, 1) * this.shake, rr(-1, 1) * this.shake);
    // sea
    c.fillStyle = COL.sea; c.fillRect(-20, -20, W + 40, H + 40);
    var mx0 = this.sx(0), my0 = this.sy(0), mx1 = this.sx(S.map.w), my1 = this.sy(S.map.h);
    c.fillStyle = COL.sea2; c.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
    // graticule
    var steps = [100, 250, 500, 1000, 2500, 5000, 10000, 25000], st = steps[steps.length - 1];
    for (i = 0; i < steps.length; i++) if (steps[i] * z >= 70) { st = steps[i]; break; }
    c.lineWidth = 1; c.font = 'italic 11px "IM Fell DW Pica", Georgia, serif'; c.fillStyle = 'rgba(190,220,228,0.45)';
    var gx0 = Math.max(0, Math.floor(this.wx(0) / st) * st), gy0 = Math.max(0, Math.floor(this.wy(0) / st) * st), gx, gy, major;
    for (gx = gx0; gx <= S.map.w && this.sx(gx) < W; gx += st) { major = (gx / st) % 5 === 0; c.strokeStyle = major ? COL.grid2 : COL.grid; x = Math.round(this.sx(gx)) + 0.5; c.beginPath(); c.moveTo(x, Math.max(0, my0)); c.lineTo(x, Math.min(H, my1)); c.stroke(); if (major && gx > 0) c.fillText((gx / 1000) + ' km', x + 4, Math.max(0, my0) + 13 + (o.topInset || 0)); }
    for (gy = gy0; gy <= S.map.h && this.sy(gy) < H; gy += st) { major = (gy / st) % 5 === 0; c.strokeStyle = major ? COL.grid2 : COL.grid; y = Math.round(this.sy(gy)) + 0.5; c.beginPath(); c.moveTo(Math.max(0, mx0), y); c.lineTo(Math.min(W, mx1), y); c.stroke(); }
    c.strokeStyle = 'rgba(200,225,232,0.5)'; c.lineWidth = 1; c.strokeRect(mx0 + 0.5, my0 + 0.5, mx1 - mx0, my1 - my0);
    c.strokeStyle = 'rgba(200,225,232,0.22)'; c.strokeRect(mx0 - 4.5, my0 - 4.5, mx1 - mx0 + 10, my1 - my0 + 10);
    // deployment zones while placing
    if (o.zones) for (i = 0; i < 2; i++) {
      var zn = T.zone(S.map, i); if (o.zones[i] === 0) continue;
      c.fillStyle = COL.teamDim[i]; c.fillRect(this.sx(zn.x0), this.sy(zn.y0), (zn.x1 - zn.x0) * z, (zn.y1 - zn.y0) * z);
      c.strokeStyle = COL.team[i]; c.globalAlpha = o.zones[i] === 2 ? 0.9 : 0.35; c.setLineDash([6, 6]); c.strokeRect(this.sx(zn.x0) + 0.5, this.sy(zn.y0) + 0.5, (zn.x1 - zn.x0) * z, (zn.y1 - zn.y0) * z); c.setLineDash([]); c.globalAlpha = 1;
    }
    var U = S.units, n = U.length, live = !o.placing;
    // slicks and wakes
    for (i = 0; i < this.slicks.length; i++) { var sl = this.slicks[i]; c.fillStyle = 'rgba(8,18,24,0.35)'; c.beginPath(); c.ellipse(this.sx(sl.x), this.sy(sl.y), Math.max(4, sl.r * z), Math.max(3, sl.r * z * 0.7), 0.4, 0, TAU); c.fill(); }
    if (live) {
      c.lineCap = 'butt';
      for (i = 0; i < n; i++) {
        u = U[i]; var wk = this.wakes[u.id]; if (!wk || wk.p.length < 6 || u.state === 3) continue; d = SH[u.k];
        var P = wk.p, m = P.length / 3, j, ww = Math.max(1, d.B * this.shipScale(d) * 0.8);
        for (j = 1; j < m; j++) { var al = (j / m) * 0.22 * Math.min(1, P[j * 3 + 2] / 6); if (al < 0.01) continue; c.strokeStyle = 'rgba(225,240,245,' + al.toFixed(3) + ')'; c.lineWidth = ww * (1.6 - j / m); c.beginPath(); c.moveTo(this.sx(P[j * 3 - 3]), this.sy(P[j * 3 - 2])); c.lineTo(this.sx(P[j * 3]), this.sy(P[j * 3 + 1])); c.stroke(); }
      }
      c.lineCap = 'butt';
      // torpedo tracks
      var TT = S.torps;
      for (i = 0; i < TT.length; i++) {
        var t = TT[i], tx = t.px + (t.x - t.px) * alpha, ty = t.py + (t.y - t.py) * alpha, tl = Math.min(t.run, 260), faint = TP[t.k].wake < 500;
        c.strokeStyle = faint ? 'rgba(225,240,245,0.18)' : 'rgba(235,246,250,0.6)'; c.lineWidth = Math.max(1, 3 * z);
        c.beginPath(); c.moveTo(this.sx(tx - t.c * tl), this.sy(ty - t.s * tl)); c.lineTo(this.sx(tx), this.sy(ty)); c.stroke();
        c.fillStyle = COL.team[t.team]; c.beginPath(); c.arc(this.sx(tx), this.sy(ty), Math.max(1.6, 2.5 * z), 0, TAU); c.fill();
      }
    }
    // ships
    var sinkers = [], tops = [];
    for (i = 0; i < n; i++) { u = U[i]; if (u.state === 3) continue; if (o.hide && o.hide[u.team]) continue; (u.state === 2 || u.dep > 0 ? sinkers : tops).push(u); }
    function ship(u) {
      d = SH[u.k]; x = u.px + (u.x - u.px) * alpha; y = u.py + (u.y - u.py) * alpha;
      var dh = u.h - u.ph; if (dh > PI) dh -= TAU; else if (dh < -PI) dh += TAU; h = u.ph + dh * alpha;
      var sx = self.sx(x), sy = self.sy(y), s = self.shipScale(d), lenPx = d.L * s;
      if (sx < -lenPx || sx > W + lenPx || sy < -lenPx || sy > H + lenPx) return;
      if (u.air) { var dk = 0, pl = u.air.planes, P2 = S.planes, q; for (q = 0; q < pl.length; q++) { var st2 = P2[pl[q]].s; if (st2 === 1 || st2 === 7) dk++; } u._deck = dk; }
      c.save(); c.translate(sx, sy); c.rotate(h);
      if (u.state === 2) { var k = Math.max(0, Math.min(1, u.sinkT / (25 + d.L * 0.35))); c.globalAlpha = 0.25 + 0.7 * k; c.scale(s * (0.75 + 0.25 * k), s * (0.6 + 0.4 * k)); }
      else { c.scale(s, s); if (u.dep > 0) c.globalAlpha = u.dep === 1 ? 0.5 : 0.25; }
      drawShip(c, d, u, s, u.team, Math.atan2(S.wind.y, S.wind.x) - h, lenPx > 16, self.simT);
      c.restore(); c.globalAlpha = 1;
      if (u.id === self.sel || u.id === self.hover || (o.selSet && o.selSet[u.id])) {
        c.strokeStyle = u.id === self.hover && u.id !== self.sel && !(o.selSet && o.selSet[u.id]) ? 'rgba(255,255,255,0.5)' : COL.mag; c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(sx, sy, lenPx * 0.62 + 6, lenPx * 0.62 + 6, 0, 0, TAU); c.stroke();
      }
      if (live && self.labels && u.state < 2 && (u.hp < d.hpMax * 0.97 || u.flood > 0.02)) {
        var bw = Math.max(12, Math.min(46, lenPx * 0.6)), by = sy + Math.max(8, d.B * s * 0.5 + 6), f = Math.max(0, u.hp / d.hpMax), bh = d.disp < 1500 ? 2 : 3;
        c.fillStyle = 'rgba(6,16,22,0.7)'; c.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, bh + 2);
        c.fillStyle = u.state === 1 ? '#e9eef0' : COL.team[u.team]; c.fillRect(sx - bw / 2, by, bw * f, bh);
        if (u.flood > 0.02) { c.fillStyle = '#58b4f0'; c.fillRect(sx - bw / 2, by + bh, bw * Math.min(1, u.flood), 2); }
      }
    }
    for (i = 0; i < sinkers.length; i++) ship(sinkers[i]);
    for (i = 0; i < tops.length; i++) ship(tops[i]);
    if (o.overlay) o.overlay(c, this);
    if (!live) { this.compass(c, S, o); return; }
    // smoke banks from the simulation grid
    var k2 = S.smk;
    if (k2.any) {
      if (!this.smokeCv || this.smokeCv.width !== k2.nx || this.smokeCv.height !== k2.ny) { this.smokeCv = document.createElement('canvas'); this.smokeCv.width = k2.nx; this.smokeCv.height = k2.ny; this.smokeTick = -1; }
      if (this.smokeTick !== (S.tick / 20 | 0)) {
        this.smokeTick = S.tick / 20 | 0;
        var sc = this.smokeCv.getContext('2d'), im = sc.createImageData(k2.nx, k2.ny), dd = im.data, q2, v;
        for (q2 = 0; q2 < k2.d.length; q2++) { v = k2.d[q2]; dd[q2 * 4] = 214; dd[q2 * 4 + 1] = 220; dd[q2 * 4 + 2] = 222; dd[q2 * 4 + 3] = v > 0 ? Math.min(225, v * 210) : 0; }
        sc.putImageData(im, 0, 0);
      }
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(this.smokeCv, this.sx(0), this.sy(0), k2.nx * k2.c * z, k2.ny * k2.c * z);
    }
    // water rings, then smoke and foam particles
    for (i = 0; i < this.rings.length; i++) { var rg = this.rings[i], kk = rg.t / rg.life; c.strokeStyle = 'rgba(240,250,252,' + (rg.a * (1 - kk)).toFixed(3) + ')'; c.lineWidth = rg.w; c.beginPath(); c.arc(this.sx(rg.x), this.sy(rg.y), Math.max(2, (rg.r0 + (rg.r1 - rg.r0) * kk) * z), 0, TAU); c.stroke(); }
    this.particles(c, this.fx);
    // shells: shadow on the sea, the shell itself lifted by its height
    var PR = S.proj, p, pz, sx2, sy2, lx, ly;
    c.fillStyle = 'rgba(4,12,18,0.28)';
    for (i = 0; i < PR.length; i++) { p = PR[i]; pz = p.pz + (p.z - p.pz) * alpha; if (pz < 30) continue; x = this.sx(p.px + (p.x - p.px) * alpha); y = this.sy(p.py + (p.y - p.py) * alpha); if (x < 0 || x > W || y < 0 || y > H) continue; c.fillRect(x - 1, y - 0.5, 2, 1.5); }
    c.lineCap = 'round';
    for (i = 0; i < PR.length; i++) {
      p = PR[i]; var gun = p.g === 'bomb' ? T.BOMB : G[p.g], cur = alpha, prev = alpha - 0.6;
      sx2 = this.sx(p.px + (p.x - p.px) * cur); sy2 = this.sy(p.py + (p.y - p.py) * cur) - (p.pz + (p.z - p.pz) * cur) * z * HK;
      if (sx2 < -30 || sx2 > W + 30 || sy2 < -30 || sy2 > H + 30) continue;
      lx = this.sx(p.px + (p.x - p.px) * prev); ly = this.sy(p.py + (p.y - p.py) * prev) - (p.pz + (p.z - p.pz) * prev) * z * HK;
      var ball = gun.ty === 'ball' || gun.ty === 'bshell' || gun.ty === 'bomb', wpx = Math.max(ball ? 1.4 : 1.2, Math.min(4, gun.cal * 0.006 * Math.max(0.6, z * 6)));
      c.strokeStyle = ball ? '#16191c' : gun.cal >= 200 ? '#ffd27a' : '#ffb347'; c.lineWidth = wpx;
      c.beginPath(); c.moveTo(lx, ly); c.lineTo(sx2, sy2); c.stroke();
    }
    c.lineCap = 'butt';
    c.globalCompositeOperation = 'lighter'; this.particles(c, this.glow); c.globalCompositeOperation = 'source-over';
    // aircraft
    var PP = S.planes, ps = Math.max(5.5, 7 * z * 6);
    if (ps > 16) ps = 16;
    for (i = 0; i < PP.length; i++) {
      p = PP[i]; if (p.s === 0 || p.s === 1 || p.s === 7 || p.s === 8) continue;
      x = p.px + (p.x - p.px) * alpha; y = p.py + (p.y - p.py) * alpha; pz = p.pz + (p.z - p.pz) * alpha;
      sx2 = this.sx(x); sy2 = this.sy(y); if (sx2 < -40 || sx2 > W + 40 || sy2 < -40 || sy2 - pz * z * HK > H + 40) continue;
      var role = PL[p.k].role, sz = ps * (role === 'f' ? 0.8 : 1);
      c.save(); c.translate(sx2, sy2); c.rotate(p.h); c.fillStyle = 'rgba(4,12,18,0.3)'; planeShape(c, sz * 0.8, role); c.fill(); c.restore();
      c.save(); c.translate(sx2, sy2 - pz * z * HK); c.rotate(p.h);
      planeShape(c, sz, role); c.fillStyle = role === 'f' ? '#e8edf0' : role === 'db' ? '#c8d0d6' : '#aab4bb'; c.fill(); c.strokeStyle = COL.team[p.team]; c.lineWidth = 1.2; c.stroke();
      c.restore();
    }
    // tracers
    c.lineWidth = 1;
    for (i = 0; i < this.lines.length; i++) { var ln = this.lines[i], f2 = ln.t / ln.life, f3 = Math.min(1, f2 + 0.35); c.strokeStyle = 'rgba(255,214,120,' + (0.9 * (1 - f2)).toFixed(2) + ')';
      c.beginPath(); c.moveTo(this.sx(ln.x + (ln.x2 - ln.x) * f2), this.sy(ln.y + (ln.y2 - ln.y) * f2) - (ln.z + (ln.z2 - ln.z) * f2) * z * HK); c.lineTo(this.sx(ln.x + (ln.x2 - ln.x) * f3), this.sy(ln.y + (ln.y2 - ln.y) * f3) - (ln.z + (ln.z2 - ln.z) * f3) * z * HK); c.stroke(); }
    if (this.sel >= 0 && U[this.sel]) this.targetLine(c, S, U[this.sel], alpha);
    this.compass(c, S, o);
  };
  R.particles = function (c, list) {
    var i, p, k, s, a, z = this.cam.z, W = this.W, H = this.H, x, y, sp = this.sp;
    for (i = 0; i < list.length; i++) {
      p = list[i]; k = p.t / p.life; s = (p.s0 + (p.s1 - p.s0) * k) * z; if (s < p.m) s = p.m;
      x = this.sx(p.x); y = this.sy(p.y) - p.z * z * HK;
      if (x < -s || x > W + s || y < -s || y > H + s) continue;
      a = p.a * (1 - k) * (k < 0.08 ? k / 0.08 : 1); if (a <= 0.01) continue;
      c.globalAlpha = a > 1 ? 1 : a; c.drawImage(sp[p.sp], x - s, y - s, s * 2, s * 2);
    }
    c.globalAlpha = 1;
  };
  R.targetLine = function (c, S, u, alpha) {
    if (u.state !== 0) return;
    var ids = [u.tgt, u.tgt2], cols = ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.25)'], i, t;
    for (i = 0; i < 2; i++) { if (ids[i] < 0 || (i && ids[1] === ids[0])) continue; t = S.units[ids[i]]; c.strokeStyle = cols[i]; c.setLineDash([4, 5]); c.lineWidth = 1; c.beginPath(); c.moveTo(this.sx(u.x), this.sy(u.y)); c.lineTo(this.sx(t.x), this.sy(t.y)); c.stroke(); }
    c.setLineDash([]);
  };
  /* wind rose and scale bar, bottom left */
  R.compass = function (c, S, o) {
    var cx = (o.leftInset || 0) + 62, cy = this.H - (o.bottomInset || 0) - 66, r = 30, i, a;
    c.save(); c.translate(cx, cy);
    c.strokeStyle = 'rgba(208,69,140,0.85)'; c.fillStyle = 'rgba(208,69,140,0.9)'; c.lineWidth = 1;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, r - 5, 0, TAU); c.stroke();
    for (i = 0; i < 16; i++) { a = i * TAU / 16; var r0 = i % 4 === 0 ? r - 12 : r - 5; c.beginPath(); c.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); c.stroke(); }
    c.font = 'italic 12px "IM Fell DW Pica", Georgia, serif'; c.textAlign = 'center'; c.fillText('N', 0, -r - 5);
    // arrow shows where the wind is blowing to
    var wa = Math.atan2(S.wind.y, S.wind.x); c.rotate(wa);
    c.fillStyle = '#f2f6f7'; c.strokeStyle = '#f2f6f7'; c.lineWidth = 2; c.beginPath(); c.moveTo(-r + 9, 0); c.lineTo(r - 14, 0); c.stroke();
    c.beginPath(); c.moveTo(r - 7, 0); c.lineTo(r - 17, -5); c.lineTo(r - 17, 5); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = 'rgba(235,244,246,0.9)'; c.font = '13px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; c.textAlign = 'left';
    c.fillText('Wind ' + Math.round(S.wind.kn) + ' kn from ' + compassName(S.wind.from), cx + r + 12, cy - 6);
    // scale bar
    var steps = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000], m = steps[0];
    for (i = 0; i < steps.length; i++) if (steps[i] * this.cam.z <= 130) m = steps[i];
    var w = m * this.cam.z, bx = cx + r + 12, by = cy + 12;
    c.strokeStyle = 'rgba(235,244,246,0.9)'; c.lineWidth = 1; c.beginPath(); c.moveTo(bx, by - 4); c.lineTo(bx, by); c.lineTo(bx + w, by); c.lineTo(bx + w, by - 4); c.stroke();
    c.fillText(m >= 1000 ? (m / 1000) + ' km' : m + ' m', bx + w + 6, by + 3);
    c.textAlign = 'left';
  };
  function compassName(deg) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]; }
  T.compassName = compassName;

  R.ghost = function (k, team, x, y, h, ok) {
    var c = this.ctx, d = SH[k], s = this.shipScale(d);
    c.save(); c.globalAlpha = ok ? 0.8 : 0.3; c.translate(this.sx(x), this.sy(y)); c.rotate(h); c.scale(s, s);
    drawShip(c, d, null, s, team, 2.2, true, 0); c.restore();
  };
  R.ring = function (x, y, r, col, dash) {
    var c = this.ctx; c.save(); c.strokeStyle = col; c.lineWidth = 1; c.setLineDash(dash || []);
    c.beginPath(); c.arc(this.sx(x), this.sy(y), r * this.cam.z, 0, TAU); c.stroke(); c.restore();
  };
  /* which ship is under a screen point? */
  R.pick = function (S, px, py, team) {
    var best = -1, bd = 1e9, i, u, d, dx, dy, r, d2;
    for (i = 0; i < S.units.length; i++) {
      u = S.units[i]; if (u.state >= 2 || (team != null && u.team !== team)) continue; d = SH[u.k];
      dx = this.sx(u.x) - px; dy = this.sy(u.y) - py; r = d.L * this.shipScale(d) * 0.55 + 6; d2 = dx * dx + dy * dy;
      if (d2 < r * r && d2 < bd) { bd = d2; best = u.id; }
    }
    return best;
  };
  T.Renderer = Renderer;
})();
