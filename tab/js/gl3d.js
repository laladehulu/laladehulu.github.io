/* The 3D view: a low-poly diorama drawn with plain WebGL 2 (no library).
 * Sim x runs east, sim y runs south; here that is world X and Z, with Y up. Models are flat-shaded
 * from per-face normals, drop planar shadows on the sea, and are enlarged when the camera is far
 * so a 50 m ship never shrinks to nothing. Nothing in this file feeds back into the simulation.
 */
(function () {
  'use strict';
  var T = window.TAB, SH = T.SHIPS, G = T.GUNS, PL = T.PLANES, TP = T.TORPS;
  var PI = Math.PI, TAU = PI * 2, FOV = 34 * PI / 180;
  var COL = { team: ['#2f7de1', '#e2452f'] }, TEAMF = [[0.16, 0.45, 0.92], [0.92, 0.24, 0.15]];
  T.COL = COL;
  T.compassName = function (deg) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg % 360) + 360) % 360 / 45) % 8]; };
  function rr(a, b) { return a + Math.random() * (b - a); }

  /* ---------- matrices (column-major) ---------- */
  function m4() { return new Float32Array(16); }
  function persp(o, fovy, asp, n, f) { var t = 1 / Math.tan(fovy / 2); o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function lookAt(o, ex, ey, ez, cx, cy, cz) {
    var zx = ex - cx, zy = ey - cy, zz = ez - cz, l = 1 / Math.hypot(zx, zy, zz); zx *= l; zy *= l; zz *= l;
    var xx = zz, xz = -zx; l = 1 / Math.hypot(xx, xz); xx *= l; xz *= l;
    var yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0; o[4] = 0; o[5] = yy; o[6] = zy; o[7] = 0; o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * ex + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1; return o;
  }
  function mul(o, a, b) {
    var i, j, t = TMP;
    for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) t[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    o.set(t); return o;
  }
  var TMP = new Float32Array(16);
  function inv(o, m) {
    var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7], a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    var b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!det) return null; det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }
  /* heading a (sim radians), uniform scale s: model +X is the bow, +Z starboard */
  function trs(o, x, y, z, a, s) { var c = Math.cos(a) * s, n = Math.sin(a) * s; o[0] = c; o[1] = 0; o[2] = n; o[3] = 0; o[4] = 0; o[5] = s; o[6] = 0; o[7] = 0; o[8] = -n; o[9] = 0; o[10] = c; o[11] = 0; o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o; }
  function rotX(o, a) { var c = Math.cos(a), s = Math.sin(a); o.fill(0); o[0] = 1; o[5] = c; o[6] = s; o[9] = -s; o[10] = c; o[15] = 1; return o; }
  function rotZ(o, a) { var c = Math.cos(a), s = Math.sin(a); o.fill(0); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; o[10] = 1; o[15] = 1; return o; }

  /* ---------- mesh builder: 10 floats a vertex (pos, face normal, rgb, team mix) ---------- */
  function MB() { this.a = []; this.ox = 0; this.oy = 0; this.oz = 0; this.rc = 1; this.rs = 0; }
  MB.prototype.at = function (x, y, z, ang) { this.ox = x || 0; this.oy = y || 0; this.oz = z || 0; this.rc = Math.cos(ang || 0); this.rs = Math.sin(ang || 0); return this; };
  MB.prototype.tri = function (ax, ay, az, bx, by, bz, cx, cy, cz, c) {
    var rc = this.rc, rs = this.rs, t;
    if (rs !== 0 || rc !== 1) { t = ax * rc - az * rs; az = ax * rs + az * rc; ax = t; t = bx * rc - bz * rs; bz = bx * rs + bz * rc; bx = t; t = cx * rc - cz * rs; cz = cx * rs + cz * rc; cx = t; }
    ax += this.ox; ay += this.oy; az += this.oz; bx += this.ox; by += this.oy; bz += this.oz; cx += this.ox; cy += this.oy; cz += this.oz;
    var ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l; var m = c[3] || 0;
    this.a.push(ax, ay, az, nx, ny, nz, c[0], c[1], c[2], m, bx, by, bz, nx, ny, nz, c[0], c[1], c[2], m, cx, cy, cz, nx, ny, nz, c[0], c[1], c[2], m);
  };
  MB.prototype.quad = function (a, b, c, d, col) { this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col); this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col); };
  MB.prototype.box = function (x0, y0, z0, x1, y1, z1, c, ct) {
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], c); this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c); this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], c);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], ct || c);
  };
  /* extrude a plan outline [[x,z],…] from y0 to y1; the top may be scaled about (cx,cz) and shifted */
  MB.prototype.prism = function (pts, y0, y1, cs, ct, k, dx, dz) {
    var n = pts.length, i, j, mx = 0, mz = 0, top = [];
    k = k == null ? 1 : k; dx = dx || 0; dz = dz || 0;
    for (i = 0; i < n; i++) { mx += pts[i][0]; mz += pts[i][1]; } mx /= n; mz /= n;
    for (i = 0; i < n; i++) top.push([mx + (pts[i][0] - mx) * k + dx, mz + (pts[i][1] - mz) * k + dz]);
    for (i = 0; i < n; i++) { j = (i + 1) % n; this.quad([pts[i][0], y0, pts[i][1]], [pts[j][0], y0, pts[j][1]], [top[j][0], y1, top[j][1]], [top[i][0], y1, top[i][1]], cs); }
    if (ct && k > 0.01) for (i = 0; i < n; i++) { j = (i + 1) % n; this.tri(mx + dx, y1, mz + dz, top[i][0], y1, top[i][1], top[j][0], y1, top[j][1], ct); }
  };
  MB.prototype.cyl = function (x, y0, z, r, h, n, cs, ct, k, dx, dz) { var p = [], i; for (i = 0; i < n; i++) p.push([x + Math.cos(i / n * TAU) * r, z + Math.sin(i / n * TAU) * r]); this.prism(p, y0, y0 + h, cs, ct || cs, k, dx, dz); };
  MB.prototype.cylX = function (x0, y, z, len, r, n, c) {
    var i, a0, a1;
    for (i = 0; i < n; i++) { a0 = i / n * TAU; a1 = (i + 1) / n * TAU; this.quad([x0, y + Math.cos(a0) * r, z + Math.sin(a0) * r], [x0 + len, y + Math.cos(a0) * r, z + Math.sin(a0) * r], [x0 + len, y + Math.cos(a1) * r, z + Math.sin(a1) * r], [x0, y + Math.cos(a1) * r, z + Math.sin(a1) * r], c);
      this.tri(x0 + len, y, z, x0 + len, y + Math.cos(a0) * r, z + Math.sin(a0) * r, x0 + len, y + Math.cos(a1) * r, z + Math.sin(a1) * r, c); }
  };

  /* ---------- palette ---------- */
  function hex(h, t) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255, t || 0]; }
  var C = { teamc: [1, 1, 1, 1], oak: hex('#4a3423'), oak2: hex('#6b4a2e'), ochre: hex('#d2a548'), deckW: hex('#d8b67c'), sail: hex('#f6efd9'), mast: hex('#5a4028'), black: hex('#2b2d31'), white: hex('#ebe7da'),
    buff: hex('#dcb768'), grey: hex('#8b949c'), grey2: hex('#a4adb5'), greyD: hex('#5d656d'), steelDeck: hex('#6f7880'), gun: hex('#3b4046'), red: hex('#b5392c'), sand: hex('#f6e58e'), sand2: hex('#efd77c'), wall: hex('#d9b26a'),
    wall2: hex('#c79c55'), roof: hex('#dc5f40'), palm: hex('#74c44c'), palm2: hex('#5aa63c'), trunk: hex('#7b5433'), crate: hex('#c98445'), crate2: hex('#e0a25c'), cvDeck: hex('#cdb27a'), line: hex('#f4f1e6') };
  var ERA = [
    { hull: C.oak, band: C.ochre, deck: C.deckW, sup: C.oak2, fun: C.black, tur: C.oak2 },
    { hull: C.black, band: C.black, deck: C.deckW, sup: C.white, fun: C.buff, tur: C.greyD },
    { hull: C.black, band: C.white, deck: C.deckW, sup: C.white, fun: C.buff, tur: C.white },
    { hull: C.grey, band: C.grey, deck: C.deckW, sup: C.grey2, fun: C.grey, tur: C.grey2 },
    { hull: hex('#7d8b98'), band: hex('#7d8b98'), deck: C.steelDeck, sup: hex('#98a5b1'), fun: hex('#6d7a86'), tur: hex('#a7b3be') }
  ];
  function outline(L, B, kind) {
    var s, o = [], i, h = L / 2, b = B / 2;
    if (kind === 'sail') s = [[1, 0], [0.93, 0.5], [0.76, 0.88], [0.45, 1], [-0.7, 1], [-0.94, 0.88], [-1, 0.62]];
    else if (kind === 'sub') s = [[1, 0], [0.8, 0.6], [0.4, 1], [-0.4, 0.95], [-0.8, 0.6], [-1, 0.2]];
    else if (kind === 'monitor') s = [[1, 0], [0.86, 0.6], [0.55, 1], [-0.55, 1], [-0.86, 0.6], [-1, 0.2]];
    else s = [[1, 0], [0.8, 0.42], [0.52, 0.8], [0.18, 1], [-0.62, 1], [-0.88, 0.82], [-1, 0.45]];
    for (i = 0; i < s.length; i++) o.push([s[i][0] * h, s[i][1] * b]);
    for (i = s.length - 1; i >= 0; i--) if (s[i][1] !== 0) o.push([s[i][0] * h, -s[i][1] * b]);
    return o;
  }
  var MAST3 = [0.27, -0.02, -0.3], MAST2 = [0.18, -0.2];

  function turretPart(mb, d, md, deckY) {
    var g = G[md.g], tw = md.t ? (g.cal / 406) * 10 + 2.6 : Math.max(1.6, g.cal / 55), bl = g.cal * 0.042 + 2.5, br = Math.max(0.28, g.cal / 1000 * 0.75), e = ERA[d.era], th = md.t ? tw * 0.42 : tw * 0.5, i;
    if (md.n === 3) tw *= 1.12; else if (md.n === 1 && md.t) tw *= 0.85;
    if (tw > d.B * 0.62) tw = d.B * 0.62;
    if (d.sh.t === 'monitor') { mb.cyl(0, 0, 0, tw * 0.62, th * 1.6, 10, e.tur, C.greyD); for (i = 0; i < md.n; i++) mb.cylX(tw * 0.4, th * 0.8, (i - (md.n - 1) / 2) * tw * 0.4, bl * 0.6, br * 1.3, 5, C.gun); return; }
    if (md.t) mb.prism([[tw * 0.55, -tw * 0.36], [tw * 0.55, tw * 0.36], [-tw * 0.3, tw * 0.5], [-tw * 0.55, tw * 0.3], [-tw * 0.55, -tw * 0.3], [-tw * 0.3, -tw * 0.5]], 0, th, e.tur, e.tur, 0.9);
    else mb.box(-tw * 0.4, 0, -tw * 0.45, tw * 0.3, th, tw * 0.45, e.tur);
    for (i = 0; i < md.n; i++) mb.cylX(tw * 0.3, th * 0.6, md.n > 1 ? (i / (md.n - 1) - 0.5) * tw * 0.6 : 0, bl, br, 5, C.gun);
  }
  function mastPart(mb, d, i, n, brace) {
    var L = d.L, B = d.B, hm = L * (n === 3 ? [0.62, 0.72, 0.5][i] : [0.62, 0.5][i]) + 6, yw = B * (n === 3 ? [0.92, 1.08, 0.74][i] : [1, 0.8][i]), r = Math.max(0.35, B * 0.035), lv, y0, y1, w, bel;
    mb.cyl(0, 0, 0, r, hm, 5, C.mast);
    for (lv = 0; lv < 3; lv++) {
      y0 = hm * (0.16 + lv * 0.27); y1 = y0 + hm * 0.24; w = yw * (1 - lv * 0.2); bel = w * 0.22;
      var c = Math.cos(brace || 0), s = Math.sin(brace || 0);
      var P = function (x, y, z) { return [x * c - z * s, y, x * s + z * c]; };
      mb.quad(P(0.4, y1, -w), P(bel, (y0 + y1) / 2 + hm * 0.02, 0), P(bel, y0, 0), P(0.4, y0, -w * 0.96), C.sail);
      mb.quad(P(0.4, y1, w), P(bel, (y0 + y1) / 2 + hm * 0.02, 0), P(bel, y0, 0), P(0.4, y0, w * 0.96), C.sail);
      mb.quad(P(0.4, y1, -w), P(0.4, y1, w), P(bel, (y0 + y1) / 2 + hm * 0.02, 0), P(bel, (y0 + y1) / 2 + hm * 0.02, 0), C.sail);
      mb.quad(P(0, y1, -w * 1.04), P(0, y1, w * 1.04), P(0, y1 + r, w * 1.04), P(0, y1 + r, -w * 1.04), C.mast);
    }
    mb.box(-B * 0.02, hm, -0.2, B * 0.55, hm + B * 0.2, 0.2, C.teamc);         // pennant in fleet colour
  }
  function planeMesh(k) {
    var pd = PL[k], mb = new MB(), bi = pd.slow, body = hex('#d9dee2'), wing = C.teamc, sp = pd.role === 'f' ? 5 : 6.5;
    mb.box(-4.5, -0.6, -0.6, 3.5, 0.6, 0.6, body); mb.prism([[3.5, -0.6], [5, 0], [3.5, 0.6]], -0.5, 0.5, hex('#444a50'), hex('#444a50'));
    mb.box(-0.6, -0.15, -sp, 1.6, 0.05, sp, wing); if (bi) mb.box(-0.3, 1.2, -sp * 0.95, 1.7, 1.4, sp * 0.95, wing);
    mb.box(-4.6, 0, -2, -3.5, 0.15, 2, wing); mb.box(-4.6, 0, -0.1, -3.4, 1.7, 0.1, body);
    if (pd.role !== 'f') mb.cylX(-2, -1, 0, 3.6, 0.28, 5, C.gun);
    return mb;
  }

  /* ---------- a ship: static body, rotating turrets, braced masts, and a merged far-away version ---------- */
  function shipModel(d) {
    var sh = d.sh, L = d.L, B = d.B, kind = sh.t === 'steel' ? 'steel' : sh.t, e = ERA[d.era], H = d.H, i, j, md;
    var body = new MB(), parts = [], rig = [], deckY = H, hullB = kind === 'cv' ? B * 0.72 : B;
    var pts = outline(L, hullB, kind === 'cv' || kind === 'boat' ? 'steel' : kind);
    if (kind === 'sail') {
      body.prism(pts, -2, H * 0.45, e.hull, null, 1.02); body.prism(pts, H * 0.45, H * 0.8, e.band, null, 1.03); body.prism(pts, H * 0.8, H, C.teamc, e.deck, 1.01);
      body.box(-L * 0.5, H, -B * 0.42, -L * 0.26, H + B * 0.22, B * 0.42, e.hull, e.deck);                             
      for (i = 0; i < Math.round(L / 5); i++) { var gx = (i / (Math.round(L / 5) - 1) - 0.5) * L * 0.72; body.box(gx - 0.5, H * 0.5, B * 0.5, gx + 0.5, H * 0.7, B * 0.53, C.black); body.box(gx - 0.5, H * 0.5, -B * 0.53, gx + 0.5, H * 0.7, -B * 0.5, C.black); }
      body.cylX(L * 0.48, H * 0.9, 0, L * 0.2, 0.3, 4, C.mast);                      // bowsprit
      body.box(-L * 0.5 - 0.3, H, -0.15, -L * 0.5, H + B * 0.75, 0.15, C.mast); body.box(-L * 0.5 - B * 0.5, H + B * 0.4, -0.1, -L * 0.5 - 0.3, H + B * 0.75, 0.1, C.teamc);
      var ms = sh.m === 3 ? MAST3 : MAST2;
      for (i = 0; i < ms.length; i++) rig.push({ x: ms[i] * L, n: ms.length, i: i });
    } else if (kind === 'sub') {
      body.prism(pts, -2, 1.4, hex('#4d555c'), hex('#5c656d'), 0.8); body.box(-L * 0.06, 1.4, -B * 0.16, L * 0.08, 5, B * 0.16, hex('#3f464c')); body.box(L * 0.0, 5, -0.15, L * 0.01, 8, 0.15, C.gun);
      body.box(-L * 0.06, 4.2, -B * 0.17, L * 0.08, 5, B * 0.17, C.teamc); deckY = 1.4;
    } else {
      var lowH = kind === 'monitor' ? H : H * 0.55;
      body.prism(pts, -2, lowH, kind === 'monitor' ? e.hull : C.red, null, 1); if (kind !== 'monitor') body.prism(pts, lowH * 0.35, lowH, e.hull, null, 1.005);
      if (kind !== 'monitor') { body.prism(pts, lowH, H * 0.82, e.band, null, 1); body.prism(pts, H * 0.82, H, C.teamc, kind === 'cv' ? e.hull : e.deck, 1.01); } else body.prism(pts, H, H + 0.25, C.teamc, e.deck, 0.97);
      if (kind === 'cv') {
        var fd = [[L * 0.5, -B * 0.4], [L * 0.5, B * 0.4], [L * 0.44, B * 0.5], [-L * 0.47, B * 0.5], [-L * 0.5, B * 0.4], [-L * 0.5, -B * 0.4], [-L * 0.47, -B * 0.5], [L * 0.44, -B * 0.5]];
        body.box(-L * 0.42, H, -hullB * 0.42, L * 0.4, H + (d.H > 12 ? 5 : 3), hullB * 0.42, e.sup); deckY = H + (d.H > 12 ? 5 : 3);
        body.prism(fd, deckY, deckY + 1.2, C.teamc, sh.deck ? hex(sh.deck) : C.cvDeck);
        for (i = 0; i < 9; i++) body.box(-L * 0.43 + i * L * 0.1, deckY + 1.2, -0.5, -L * 0.43 + i * L * 0.1 + L * 0.055, deckY + 1.3, 0.5, C.line);
        body.box(L * 0.02, deckY + 1.2, B * 0.3, L * 0.16, deckY + 1.2 + B * 0.4, B * 0.48, e.sup); body.cyl(L * 0.07, deckY + 1.2 + B * 0.4, B * 0.39, B * 0.07, B * 0.22, 6, e.fun, C.black);
        body.box(L * 0.12, deckY + 1.2, B * 0.37, L * 0.125, deckY + B * 0.9, B * 0.39, C.gun); deckY += 1.2;
      } else {
        if (sh.sup) { var sw = B * 0.26, shh = Math.min(B * 0.42, 9) + 1.5; body.box(sh.sup[0] * L, H, -sw, sh.sup[1] * L, H + shh, sw, e.sup); body.box((sh.sup[1] - 0.09) * L, H + shh, -sw * 0.75, (sh.sup[1] - 0.02) * L, H + shh * 2, sw * 0.75, e.sup); }
        else if (kind !== 'monitor' && kind !== 'boat') body.box(L * 0.14, H, -B * 0.22, L * 0.24, H + B * 0.5, B * 0.22, e.sup);
        if (kind === 'boat' && !d.spar) body.box(L * 0.05, H, -B * 0.22, L * 0.25, H + B * 0.38, B * 0.22, e.sup);
        if (d.spar && d.era < 4) body.cylX(L * 0.4, H * 0.8, 0, L * 0.55, 0.12, 4, C.mast);
        if (sh.f) for (i = 0; i < sh.f.length; i++) body.cyl(sh.f[i] * L, H, 0, Math.max(0.8, B * 0.15), Math.min(B * 0.75, 13) + (sh.sup ? 4 : 1), 7, e.fun, C.black);
        if (kind !== 'boat' && kind !== 'monitor') { var mh = Math.min(B * 1.3, 30) + 8; body.cyl(L * 0.2, H, 0, 0.35, mh, 4, C.gun); body.cyl(-L * 0.17, H, 0, 0.3, mh * 0.85, 4, C.gun); body.box(-L * 0.17 - B * 0.35, H + mh * 0.7, -0.12, -L * 0.17, H + mh * 0.85, 0.12, C.teamc); }
        else body.box(-L * 0.42, H, -0.1, -L * 0.41, H + B * 0.9, 0.1, C.gun), body.box(-L * 0.42 - B * 0.6, H + B * 0.55, -0.08, -L * 0.42, H + B * 0.9, 0.08, C.teamc);
        if (sh.masts) for (i = 0; i < 3; i++) rig.push({ x: MAST3[i] * L * 1.1, n: 3, i: i });
      }
    }
    // side batteries and casemates: short barrels through the hull
    for (i = 0; i < d.mounts.length; i++) {
      md = d.mounts[i]; var g = G[md.g];
      if (md.bat) {
        if (kind === 'sail' || !md.c) continue;
        var side = md.c > 0 ? 1 : -1, n2 = Math.min(md.n, 6);
        for (j = 0; j < n2; j++) { body.at((n2 > 1 ? j / (n2 - 1) - 0.5 : 0) * L * 0.5, H * 0.75, side * B * 0.36, side * PI / 2).cylX(0, 0, 0, B * 0.2 + 1.5, Math.max(0.2, g.cal / 1000), 4, C.gun); body.at(); }
        continue;
      }
      var raised = 0;
      for (j = 0; j < d.mounts.length; j++) { var o2 = d.mounts[j]; if (j !== i && !o2.bat && o2.t && md.t && !(md.y || o2.y) && Math.abs(o2.x - md.x) < 0.125 && Math.abs(o2.x) > Math.abs(md.x)) raised = 1; }
      parts.push({ i: i, x: md.x * L, y: deckY + raised * ((g.cal / 406) * 10 + 2.6) * 0.45, z: (md.y || 0) * B, md: md });
    }
    var full = new MB(); full.a = body.a.slice();
    parts.forEach(function (p) { p.mb = new MB(); turretPart(p.mb, d, p.md, deckY); full.at(p.x, p.y, p.z, p.md.c * PI / 180); turretPart(full, d, p.md, deckY); full.at(); });
    rig.forEach(function (r) { full.at(r.x, deckY, 0, 0); mastPart(full, d, r.i, r.n, 0); full.at(); });
    return { body: body, full: full, parts: parts, rig: rig, deckY: deckY };
  }

  /* ---------- scenery: a sandy shore with a fort and palms beyond the northern edge, islets to the south ---------- */
  function scenery(map) {
    var land = new MB(), props = new MB(), w = map.w, h = map.h, k = Math.pow(Math.max(1, Math.min(12, h / 4000)), 0.9) * 1.7, seed = 7 + Math.round(w), i, j;
    function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
    var top = 3 * k, n = 44, x0 = -w * 0.9, x1 = w * 1.9, zc = -h * 0.05 - 40 * k, zf = -h * 2.2, prev = null;
    for (i = 0; i <= n; i++) {
      var x = x0 + (x1 - x0) * i / n, z = zc - (Math.sin(i * 0.9) * 0.5 + 0.5 + rnd() * 0.7) * 70 * k, cur = [x, z];
      if (prev) { var c = i % 2 ? C.sand : C.sand2, zm = Math.min(prev[1], z) - 260 * k;
        land.quad([prev[0], top, prev[1]], [x, top, z], [x, top, zm], [prev[0], top, zm], c); land.quad([prev[0], top, zm], [x, top, zm], [x, top, zf], [prev[0], top, zf], C.sand);
        land.quad([prev[0], -3, prev[1] + 14 * k], [x, -3, z + 14 * k], [x, top, z], [prev[0], top, prev[1]], C.sand2); }
      prev = cur;
    }
    function palm(px, pz, s, y) {
      var th = (34 + rnd() * 16) * s, lean = (rnd() - 0.5) * 16 * s, a0 = rnd() * TAU, b, r = 17 * s;
      props.cyl(px, y, pz, 1.6 * s, th, 5, C.trunk, C.trunk, 0.7, lean, lean * 0.4);
      for (b = 0; b < 6; b++) { var a = a0 + b * TAU / 6, cx = px + lean, cz = pz + lean * 0.4, ca = Math.cos(a), sa = Math.sin(a), wv = 2.6 * s, col = b % 2 ? C.palm : C.palm2;
        props.quad([cx - sa * wv, y + th, cz + ca * wv], [cx + sa * wv, y + th, cz - ca * wv], [cx + ca * r * 0.6 + sa * wv, y + th + r * 0.2, cz + sa * r * 0.6 - ca * wv], [cx + ca * r * 0.6 - sa * wv, y + th + r * 0.2, cz + sa * r * 0.6 + ca * wv], col);
        props.tri(cx + ca * r * 0.6 + sa * wv, y + th + r * 0.2, cz + sa * r * 0.6 - ca * wv, cx + ca * r * 0.6 - sa * wv, y + th + r * 0.2, cz + sa * r * 0.6 + ca * wv, cx + ca * r * 1.15, y + th - r * 0.28, cz + sa * r * 1.15, col); }
    }
    function flag(px, pz, s, y) {
      props.box(px - 0.8 * s, y, pz - 0.8 * s, px + 0.8 * s, y + 46 * s, pz + 0.8 * s, C.gun);
      for (var f = 0; f < 5; f++) props.box(px + 0.8 * s, y + (32 + f * 2.6) * s, pz - 0.4 * s, px + 22 * s, y + (34.6 + f * 2.6) * s, pz + 0.4 * s, f % 2 ? C.white : hex('#c8372d'));
    }
    function wall(ax, az, bx, bz, s, y) {
      var t = 9 * s, hh = 26 * s, len = Math.hypot(bx - ax, bz - az), m = Math.round(len / (9 * s)), q, horiz = Math.abs(bx - ax) > Math.abs(bz - az);
      props.box(Math.min(ax, bx) - (horiz ? 0 : t / 2), y, Math.min(az, bz) - (horiz ? t / 2 : 0), Math.max(ax, bx) + (horiz ? 0 : t / 2), y + hh, Math.max(az, bz) + (horiz ? t / 2 : 0), C.wall, C.wall2);
      for (q = 0; q < m; q += 2) { var fx = ax + (bx - ax) * (q + 0.5) / m, fz = az + (bz - az) * (q + 0.5) / m; props.box(fx - 3 * s, y + hh, fz - 3 * s, fx + 3 * s, y + hh + 6 * s, fz + 3 * s, C.wall); }
    }
    function house(px, pz, wx, wz, s, y) {
      var hh = 30 * s; props.box(px, y, pz, px + wx, y + hh, pz + wz, hex('#efe2b8'));
      props.quad([px - 4 * s, y + hh, pz - 4 * s], [px + wx + 4 * s, y + hh, pz - 4 * s], [px + wx + 4 * s, y + hh + 22 * s, pz + wz / 2], [px - 4 * s, y + hh + 22 * s, pz + wz / 2], C.roof);
      props.quad([px - 4 * s, y + hh, pz + wz + 4 * s], [px + wx + 4 * s, y + hh, pz + wz + 4 * s], [px + wx + 4 * s, y + hh + 22 * s, pz + wz / 2], [px - 4 * s, y + hh + 22 * s, pz + wz / 2], hex('#c24f33'));
      props.tri(px, y + hh, pz, px, y + hh, pz + wz, px, y + hh + 22 * s, pz + wz / 2, hex('#efe2b8')); props.tri(px + wx, y + hh, pz, px + wx, y + hh, pz + wz, px + wx, y + hh + 22 * s, pz + wz / 2, hex('#efe2b8'));
      for (var q = 0; q < 4; q++) props.box(px + wx * (0.12 + q * 0.2), y + 6 * s, pz + wz, px + wx * (0.2 + q * 0.2), y + 20 * s, pz + wz + 0.6 * s, C.black);
    }
    // the fort
    var fx = w * 0.22, fz = zc - 330 * k, fw = 420 * k, fdp = 250 * k;
    wall(fx, fz + fdp, fx + fw, fz + fdp, k, top); wall(fx, fz, fx + fw, fz, k, top); wall(fx, fz, fx, fz + fdp, k, top); wall(fx + fw, fz, fx + fw, fz + fdp, k, top);
    [[fx, fz], [fx + fw, fz], [fx, fz + fdp], [fx + fw, fz + fdp]].forEach(function (p) { props.box(p[0] - 16 * k, top, p[1] - 16 * k, p[0] + 16 * k, top + 38 * k, p[1] + 16 * k, C.wall, C.wall2); for (var a = 0; a < 4; a++) props.box(p[0] + (a % 2 ? 9 : -15) * k, top + 38 * k, p[1] + (a > 1 ? 9 : -15) * k, p[0] + (a % 2 ? 15 : -9) * k, top + 45 * k, p[1] + (a > 1 ? 15 : -9) * k, C.wall); });
    house(fx + 60 * k, fz + 50 * k, 150 * k, 70 * k, k, top); house(fx + 240 * k, fz + 110 * k, 120 * k, 64 * k, k, top);
    flag(fx + fw, fz + fdp, k, top + 38 * k); flag(fx, fz + fdp, k, top + 38 * k);
    for (i = 0; i < 46; i++) { var px = x0 + rnd() * (x1 - x0), pz = zc - (120 + rnd() * 700) * k; if (px > fx - 40 * k && px < fx + fw + 40 * k && pz > fz - 40 * k && pz < fz + fdp + 40 * k) continue; palm(px, pz, k * (0.8 + rnd() * 0.5), top); }
    for (i = 0; i < 7; i++) { var cx = w * (0.55 + rnd() * 0.5), cz = zc - (150 + rnd() * 240) * k, cs = 16 * k; for (j = 0; j < 4; j++) props.box(cx + (j % 2) * cs, top + (j > 1 ? cs : 0), cz, cx + (j % 2) * cs + cs * 0.96, top + (j > 1 ? cs : 0) + cs * 0.96, cz + cs * 2, j % 2 ? C.crate : C.crate2); }
    // moored hulks along the shore
    for (i = 0; i < 4; i++) { var sx = w * (0.02 + i * 0.3) + rnd() * w * 0.08, sz = zc + 95 * k, sl = (110 + rnd() * 50) * k;
      props.box(sx, -2, sz - 14 * k, sx + sl, 12 * k, sz + 14 * k, C.oak2, hex('#8a6038')); props.box(sx, 12 * k, sz - 14 * k, sx + sl * 0.22, 20 * k, sz + 14 * k, C.oak2);
      for (j = 0; j < 3; j++) props.box(sx + sl * (0.3 + j * 0.25) - k, 12 * k, sz - k, sx + sl * (0.3 + j * 0.25) + k, (60 + j * 8) * k, sz + k, C.black); }
    // islets off the southern edge
    var isl = [];
    for (i = 0; i < 4; i++) {
      var ix = w * (-0.1 + i * 0.4 + rnd() * 0.12), iz = h + h * 0.07 + (140 + rnd() * 260) * k, ir = (130 + rnd() * 150) * k, pts = [], m = 9;
      for (j = 0; j < m; j++) { var a2 = j / m * TAU, rad = ir * (0.7 + rnd() * 0.5); pts.push([ix + Math.cos(a2) * rad * 1.5, iz + Math.sin(a2) * rad]); }
      land.prism(pts, -3, top, C.sand2, i % 2 ? C.sand : C.sand2, 0.88); isl.push([ix, iz, ir]);
      for (j = 0; j < 4; j++) palm(ix + (rnd() - 0.5) * ir * 1.2, iz + (rnd() - 0.5) * ir * 0.7, k * (0.8 + rnd() * 0.5), top);
    }
    return { land: land, props: props, top: top };
  }

  /* ---------- shaders ---------- */
  var VS_M = '#version 300 es\nlayout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol;\nuniform mat4 uVP, uM; uniform vec3 uTeam; out vec3 vCol; out vec3 vNor; out vec3 vW;\nvoid main(){ vec4 w = uM*vec4(aPos,1.); vW = w.xyz; vNor = mat3(uM)*aNor; vCol = mix(aCol.rgb, uTeam, aCol.a); gl_Position = uVP*w; }';
  var FS_M = '#version 300 es\nprecision highp float; in vec3 vCol; in vec3 vNor; in vec3 vW; uniform vec3 uLight, uFog, uEye; uniform vec4 uFlat; uniform float uMode, uAlpha, uClip, uFogD, uFlash; out vec4 o;\nvoid main(){ if (uMode > 0.5) { o = uFlat; return; } if (vW.y < uClip) discard; vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n;\n float d = max(dot(n, uLight), 0.); vec3 c = vCol * (0.5 + 0.2*(0.5+0.5*n.y) + 0.5*d) + uFlash; float f = clamp(length(vW-uEye)/uFogD, 0., 1.); f *= f; o = vec4(mix(c, uFog, f*0.9), uAlpha); }';
  var VS_S = '#version 300 es\nlayout(location=0) in vec3 aPos; uniform mat4 uVP; out vec3 vW; void main(){ vW = aPos; gl_Position = uVP*vec4(aPos,1.); }';
  var FS_S = '#version 300 es\nprecision highp float; in vec3 vW; out vec4 o; uniform vec3 uEye, uFog; uniform float uFogD, uTime, uGrid, uSc; uniform vec2 uMap;\n' +
    'float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }\n' +
    'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }\n' +
    'void main(){ vec2 p = vW.xz; float n = noise(p/uSc + vec2(uTime*0.015, 0.))*0.6 + noise(p/(uSc*0.37) - vec2(0., uTime*0.02))*0.4;\n' +
    ' vec3 c = mix(vec3(0.39,0.59,0.72), vec3(0.355,0.55,0.685), smoothstep(0.4, 0.46, n)); c = mix(c, vec3(0.44,0.64,0.76), smoothstep(0.64,0.69,n));\n' +
    ' float ins = step(0.,p.x)*step(p.x,uMap.x)*step(0.,p.y)*step(p.y,uMap.y); c *= mix(0.94, 1.0, ins);\n' +
    ' vec2 q = p/uGrid; vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(1e-6)); float line = 1. - min(min(g.x,g.y), 1.); c = mix(c, vec3(0.86,0.94,0.97), line*0.16*ins);\n' +
    ' float f = clamp(length(vW-uEye)/uFogD, 0., 1.); f *= f; o = vec4(mix(c, uFog, f), 1.); }';
  var VS_D = '#version 300 es\nlayout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; uniform mat4 uVP; out vec4 vCol; void main(){ vCol = aCol; gl_Position = uVP*vec4(aPos,1.); }';
  var FS_D = '#version 300 es\nprecision mediump float; in vec4 vCol; out vec4 o; void main(){ o = vCol; }';
  var VS_T = '#version 300 es\nlayout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; uniform mat4 uVP; out vec2 vUV; void main(){ vUV = aUV; gl_Position = uVP*vec4(aPos,1.); }';
  var FS_T = '#version 300 es\nprecision mediump float; in vec2 vUV; uniform sampler2D uTex; uniform float uAlpha; out vec4 o; void main(){ vec4 t = texture(uTex, vUV); o = vec4(t.rgb, t.a*uAlpha); }';

  function Renderer(canvas) {
    this.cv = canvas; this.W = 0; this.H = 0; this.dpr = 1; this.ok = false;
    var gl = this.gl = canvas.getContext('webgl2', { antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
    this.cam = { tx: 3000, ty: 2000, dist: 9000, yaw: 0, pitch: 0.72 };
    this.fx = []; this.sh = []; this.vis = {}; this.rdt = 0.016; this.rings = []; this.lines = []; this.cols = []; this.wakes = {}; this.slicks = []; this.simT = 0; this.lastSimT = 0; this.labels = true; this.sel = -1; this.hover = -1;
    this.models = {}; this.planes = {}; this.scn = {}; this.tex = {}; this.V = m4(); this.P = m4(); this.VP = m4(); this.IVP = m4(); this.eye = [0, 0, 0]; this.M = m4(); this.M2 = m4(); this.M3 = m4(); this.SHM = m4();
    this.light = [0.42, 0.78, 0.46]; var ll = Math.hypot(this.light[0], this.light[1], this.light[2]); this.light = this.light.map(function (v) { return v / ll; });
    this.fog = [0.80, 0.89, 0.93];
    this.hud = document.createElement('canvas'); this.hud.id = 'hud2d'; canvas.parentNode.insertBefore(this.hud, canvas.nextSibling); this.hc = this.hud.getContext('2d');
    if (!gl) return;
    this.ok = true;
    this.pM = this.prog(VS_M, FS_M, ['uVP', 'uM', 'uTeam', 'uLight', 'uFog', 'uEye', 'uFlat', 'uMode', 'uAlpha', 'uClip', 'uFogD', 'uFlash']);
    this.pS = this.prog(VS_S, FS_S, ['uVP', 'uEye', 'uFog', 'uFogD', 'uTime', 'uGrid', 'uSc', 'uMap']);
    this.pD = this.prog(VS_D, FS_D, ['uVP']); this.pT = this.prog(VS_T, FS_T, ['uVP', 'uTex', 'uAlpha']);
    this.seaBuf = gl.createBuffer(); this.seaVao = gl.createVertexArray(); gl.bindVertexArray(this.seaVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.seaBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    this.dynBuf = gl.createBuffer(); this.dynVao = gl.createVertexArray(); gl.bindVertexArray(this.dynVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    this.texBuf = gl.createBuffer(); this.texVao = gl.createVertexArray(); gl.bindVertexArray(this.texVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    this.bG = { a: new Float32Array(7 * 3 * 40000), n: 0 }; this.bA = { a: new Float32Array(7 * 3 * 60000), n: 0 }; this.bL = { a: new Float32Array(7 * 3 * 30000), n: 0 };
    this.resize();
  }
  var R = Renderer.prototype;
  R.prog = function (vs, fs, names) {
    var gl = this.gl, p = gl.createProgram(), u = {};
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    names.forEach(function (n) { u[n] = gl.getUniformLocation(p, n); }); return { p: p, u: u };
  };
  R.mesh = function (mb) {
    var gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mb.a), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null); return { vao: vao, n: mb.a.length / 10 };
  };
  R.model = function (k) {
    var m = this.models[k]; if (m) return m;
    var d = SH[k], s = shipModel(d), self = this;
    m = this.models[k] = { body: this.mesh(s.body), full: this.mesh(s.full), parts: s.parts.map(function (p) { return { i: p.i, x: p.x, y: p.y, z: p.z, mesh: self.mesh(p.mb) }; }), rig: s.rig.map(function (r) { var mb = new MB(); mastPart(mb, d, r.i, r.n, 0); return { x: r.x, mesh: self.mesh(mb) }; }), deckY: s.deckY };
    return m;
  };
  R.resize = function () {
    var dpr = Math.min(1.5, window.devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    this.dpr = dpr; this.W = w; this.H = h; this.cv.width = this.hud.width = Math.round(w * dpr); this.cv.height = this.hud.height = Math.round(h * dpr);
  };
  R.reset = function () { this.pops = []; this.sh.length = 0; this.vis = {}; this.fx.length = 0; this.rings.length = 0; this.lines.length = 0; this.cols.length = 0; this.wakes = {}; this.slicks.length = 0; this.lastSimT = 0; this.sel = -1; this.hover = -1; };

  /* ---------- camera ---------- */
  R.updateCam = function () {
    var c = this.cam, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    this.eye[0] = c.tx - fx * c.dist * cp; this.eye[1] = c.dist * sp; this.eye[2] = c.ty - fz * c.dist * cp;
    lookAt(this.V, this.eye[0], this.eye[1], this.eye[2], c.tx, 0, c.ty);
    persp(this.P, FOV, this.W / this.H, Math.max(2, c.dist * 0.04), c.dist * 60 + 30000);
    mul(this.VP, this.P, this.V); inv(this.IVP, this.VP);
    this.wpp = 2 * c.dist * Math.tan(FOV / 2) / this.H;            // metres per pixel at the point we are looking at
  };
  R.project = function (x, y, h) {
    var m = this.VP, X = x, Y = h || 0, Z = y, w = m[3] * X + m[7] * Y + m[11] * Z + m[15];
    if (w <= 0.0001) return null;
    return { x: ((m[0] * X + m[4] * Y + m[8] * Z + m[12]) / w * 0.5 + 0.5) * this.W, y: (0.5 - (m[1] * X + m[5] * Y + m[9] * Z + m[13]) / w * 0.5) * this.H, w: w };
  };
  R.unproject = function (px, py) {
    var m = this.IVP, nx = px / this.W * 2 - 1, ny = 1 - py / this.H * 2, a = [0, 0, 0], b = [0, 0, 0], i, w;
    for (i = 0; i < 2; i++) { var z = i ? 1 : -1, o = i ? b : a; w = m[3] * nx + m[7] * ny + m[11] * z + m[15]; o[0] = (m[0] * nx + m[4] * ny + m[8] * z + m[12]) / w; o[1] = (m[1] * nx + m[5] * ny + m[9] * z + m[13]) / w; o[2] = (m[2] * nx + m[6] * ny + m[10] * z + m[14]) / w; }
    var dy = b[1] - a[1]; if (dy > -1e-6) return null;
    var t = -a[1] / dy; if (t < 0 || t > 1.0001) return null;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[2] + (b[2] - a[2]) * t };
  };
  R.fitBox = function (x0, y0, x1, y1, pad, ins) {
    ins = ins || { l: 0, r: 0, t: 0, b: 0 };
    var c = this.cam, aw = Math.max(80, this.W - ins.l - ins.r), ah = Math.max(80, this.H - ins.t - ins.b), w = Math.max(60, x1 - x0), h = Math.max(60, y1 - y0);
    var tf = Math.tan(FOV / 2), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), ew = Math.abs(w * cy) + Math.abs(h * sy), eh = Math.abs(w * sy) + Math.abs(h * cy);
    var dW = ew / (2 * tf * (aw / this.H)), dH = eh * Math.sin(c.pitch) / (2 * tf * (ah / this.H)) * 1.18 + eh * Math.cos(c.pitch) * 0.5;
    var d = Math.max(dW, dH) * (1 + pad), wpp = 2 * d * tf / this.H, sxp = (ins.l - ins.r) / 2 * wpp, syp = (ins.t - ins.b) / 2 * wpp / Math.sin(c.pitch) + eh * 0.04;
    return { tx: (x0 + x1) / 2 - (sxp * cy - syp * sy), ty: (y0 + y1) / 2 - (sxp * sy + syp * cy), dist: d };
  };
  R.setView = function (v) { this.cam.tx = v.tx; this.cam.ty = v.ty; this.cam.dist = v.dist; this.updateCam(); };
  R.lerpView = function (v, k) { var c = this.cam; c.tx += (v.tx - c.tx) * k; c.ty += (v.ty - c.ty) * k; c.dist *= Math.pow(v.dist / c.dist, k); };
  R.grab = function (w, px, py) { this.updateCam(); var n = this.unproject(px, py); if (!n || !w) return; this.cam.tx += w.x - n.x; this.cam.ty += w.y - n.y; this.updateCam(); };
  R.zoomAt = function (px, py, f, dmin, dmax) { this.updateCam(); var w = this.unproject(px, py); this.cam.dist = Math.max(dmin, Math.min(dmax, this.cam.dist / f)); if (w) this.grab(w, px, py); };
  R.orbit = function (dyaw, dpitch) { var c = this.cam; c.yaw += dyaw; c.pitch = Math.max(0.2, Math.min(1.5, c.pitch + dpitch)); this.updateCam(); };
  R.shipScale = function (d, x, y) {
    var dx = x - this.eye[0], dz = y - this.eye[2], dist = Math.sqrt(dx * dx + dz * dz + this.eye[1] * this.eye[1]), ppm = this.H / (2 * dist * Math.tan(FOV / 2)), m = (40 + 0.13 * d.L) / (d.L * ppm);
    return m > 1 ? m : 1;
  };
  R.pick = function (S, px, py, team) {
    var best = -1, bd = 1e9, i, u, d, p, r, d2, s;
    this.updateCam();
    for (i = 0; i < S.units.length; i++) {
      u = S.units[i]; if (u.state >= 2 || (team != null && u.team !== team)) continue; d = SH[u.k];
      p = this.project(u.x, u.y, d.H); if (!p) continue; s = this.shipScale(d, u.x, u.y);
      r = d.L * s * 0.5 * this.H / (2 * p.w * Math.tan(FOV / 2)) + 8; d2 = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
      if (d2 < r * r && d2 < bd) { bd = d2; best = u.id; }
    }
    return best;
  };

  /* ---------- effects ---------- */
  var PCOL = { smokeW: [0.94, 0.95, 0.94], smokeG: [0.6, 0.61, 0.63], smokeD: [0.14, 0.14, 0.15], fire: [1, 0.6, 0.16], flash: [1, 0.92, 0.55], foam: [1, 1, 1], flak: [0.13, 0.13, 0.14] };
  R.puff = function (sp, x, y, z, vx, vy, vz, life, s0, s1, a, m) { if (this.fx.length > 2400) this.fx.splice(0, 200); this.fx.push({ sp: sp, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, t: 0, life: life, s0: s0, s1: s1, a: a, m: m || 2, add: sp === 'fire' || sp === 'flash' }); };
  R.v = function (id) { return this.vis[id] || (this.vis[id] = { r: 0, rv: 0, fl: 0, m: -1 }); };
  /* wreckage: flat shards thrown on a ballistic arc */
  R.debris = function (x, y, z, n, col, speed, size) {
    var i, a, sp; if (this.sh.length > 700) return;
    for (i = 0; i < n; i++) { a = Math.random() * TAU; sp = speed * (0.3 + Math.random());
      this.sh.push({ x: x, y: y, z: z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: speed * (0.6 + Math.random() * 1.3), a: Math.random() * TAU, w: rr(-9, 9), s: size * (0.5 + Math.random()), c: col[(Math.random() * col.length) | 0], t: 0 }); }
  };
  var CREWC = [[0.95, 0.95, 0.92], [0.16, 0.22, 0.42], [0.93, 0.76, 0.6]];      // sailors, flung clear
  var WOODC = [[0.42, 0.29, 0.18], [0.62, 0.45, 0.27], [0.85, 0.72, 0.5], [0.96, 0.94, 0.85]], STEELC = [[0.45, 0.49, 0.53], [0.62, 0.66, 0.7], [0.25, 0.27, 0.3], [0.7, 0.25, 0.2]];
  R.consume = function (S) {
    var ev = S.ev, i, e, n, k, uu, dd, vv, wx = S.wind.x * S.wind.s, wy = S.wind.y * S.wind.s, budget = 400, q;
    for (i = 0; i < ev.length && budget > 0; i++) {
      e = ev[i];
      switch (e[0]) {
        case 'f':
          var cal = e[4], big = cal / 100, c = Math.cos(e[3]), s = Math.sin(e[3]), len = e[7]; n = len ? Math.min(6, Math.ceil(e[6] / 4)) : 1;
          for (k = 0; k < n; k++) { var ox = e[1], oy = e[2]; if (len) { var al = (k / Math.max(1, n - 1) - 0.5) * len * 0.75; ox += Math.cos(e[8]) * al; oy += Math.sin(e[8]) * al; }
            this.puff('flash', ox + c * big * 6, oy + s * big * 6, 5, 0, 0, 0, 0.22, big * 6, big * 13, 1, 6); this.puff('fire', ox + c * big * 9, oy + s * big * 9, 5, c * 30, s * 30, 0, 0.25, big * 3, big * 7, 0.9, 4);
            if (e[5]) this.puff('smokeW', ox + c * 9, oy + s * 9, 4, c * 9 + wx * 0.6, s * 9 + wy * 0.6, 1.2, rr(12, 22), big * 4, big * 20, 0.75, 3);
            else if (cal > 100) this.puff('smokeG', ox + c * big * 6, oy + s * big * 6, 6, c * 6 + wx * 0.5, s * 6 + wy * 0.5, 1, rr(3, 5), big * 3, big * 10, 0.55, 3); budget--; }
          if (e[9] != null && (uu = S.units[e[9]])) { dd = SH[uu.k]; this.v(uu.id).rv -= Math.sin(e[3] - e[8]) * Math.min(1.6, cal * e[6] * 0.06 / Math.sqrt(dd.disp) + 0.15); }   // she heels away from her own broadside
          break;
        case 's': q = e[3] / 100; this.cols.push({ x: e[1], y: e[2], t: 0, life: 1.6 + q * 0.5, r: q * 2.2 + 1.5, h: q * 16 + 6 }); this.rings.push({ x: e[1], y: e[2], t: 0, life: 1.6 + q * 0.4, r0: q * 2, r1: q * 10 + 4 }); budget--; break;
        case 'h': q = e[3] / 100; this.puff('flash', e[1], e[2], 8, 0, 0, 0, 0.25, q * 5 + 2, q * 10 + 4, 1, 5);
          if (e[5] != null && (uu = S.units[e[5]])) { dd = SH[uu.k]; vv = this.v(uu.id); vv.fl = 1; vv.rv += (Math.random() < 0.5 ? -1 : 1) * Math.min(1.8, e[3] * 0.5 / Math.sqrt(dd.disp) + 0.2); this.debris(e[1], e[2], dd.H + 2, Math.min(7, 2 + (q | 0)), dd.wood ? WOODC : STEELC, 9 + q * 3, 1.2 + q * 0.5); }
          this.puff(e[4] ? 'smokeD' : 'smokeG', e[1], e[2], 9, wx * 0.6 + rr(-2, 2), wy * 0.6 + rr(-2, 2), 3, rr(4, 8), q * 4 + 2, q * 14 + 6, 0.7, 3); if (e[4]) this.puff('fire', e[1], e[2], 7, 0, 0, 2, 0.7, q * 4 + 2, q * 8 + 3, 0.95, 4); budget--; break;
        case 'x': var L = e[3]; this.puff('flash', e[1], e[2], 20, 0, 0, 0, 0.6, L * 1.0, L * 2.6, 1, 40); this.debris(e[1], e[2], 8, 70, WOODC.concat(STEELC), 34, L * 0.07 + 1.5); this.debris(e[1], e[2], 10, 26, CREWC, 30, 1.4);
          for (k = 0; k < S.units.length; k++) { uu = S.units[k]; if (uu.state < 2 && Math.abs(uu.x - e[1]) < 500 && Math.abs(uu.y - e[2]) < 500) this.v(uu.id).rv += rr(-2.5, 2.5); }
          for (k = 0; k < 14; k++) { var an = Math.random() * TAU, sp = rr(4, 26); this.puff('fire', e[1] + Math.cos(an) * rr(0, L * 0.4), e[2] + Math.sin(an) * rr(0, L * 0.4), rr(5, 50), Math.cos(an) * sp, Math.sin(an) * sp, rr(10, 40), rr(1.5, 3.5), L * 0.25, L * 0.7, 0.95, 8);
            this.puff('smokeD', e[1] + Math.cos(an) * rr(0, L * 0.5), e[2] + Math.sin(an) * rr(0, L * 0.5), rr(10, 80), Math.cos(an) * sp * 0.4 + wx * 0.5, Math.sin(an) * sp * 0.4 + wy * 0.5, rr(8, 22), rr(20, 55), L * 0.3, L * 1.6, 0.9, 10); }
          this.rings.push({ x: e[1], y: e[2], t: 0, life: 2.6, r0: L * 0.3, r1: L * 5 }); break;
        case 't': var tw = Math.sqrt(e[3]) * 1.5; this.cols.push({ x: e[1], y: e[2], t: 0, life: 4.5, r: tw * 0.7, h: tw * 7 }); this.puff('flash', e[1], e[2], 3, 0, 0, 0, 0.3, tw, tw * 2, 0.9, 8); this.rings.push({ x: e[1], y: e[2], t: 0, life: 2.4, r0: tw * 0.5, r1: tw * 4 }); this.debris(e[1], e[2], 4, 14, STEELC, 22, 2.2); break;
        case 'm': uu = S.units[e[1]]; if (!uu || e[2] === 'struck' || e[2] === 'taken' || e[2] === 'grapple' || e[2] === 'lit' || e[2] === 'blew') break; dd = SH[uu.k];
          this.debris(uu.x, uu.y, dd.H + 3, Math.max(14, Math.min(46, dd.L / 3)), dd.wood ? WOODC : STEELC, 16 + dd.L * 0.04, 1.6 + dd.L * 0.012); this.debris(uu.x, uu.y, dd.H + 3, Math.min(14, 3 + dd.crew / 60), CREWC, 14, 1.2); this.v(uu.id).rv += rr(-1.5, 1.5);
          for (k = 0; k < 5; k++) { this.puff('fire', uu.x + rr(-0.3, 0.3) * dd.L * uu.ch, uu.y + rr(-0.3, 0.3) * dd.L * uu.shh, dd.H + 4, rr(-3, 3), rr(-3, 3), rr(6, 14), rr(1, 2.2), dd.B * 0.6, dd.B * 1.6, 0.95, 6); this.puff('smokeD', uu.x + rr(-0.3, 0.3) * dd.L * uu.ch, uu.y + rr(-0.3, 0.3) * dd.L * uu.shh, dd.H + 10, wx * 0.6, wy * 0.6, rr(5, 10), rr(14, 30), dd.B, dd.B * 4, 0.8, 5); }
          this.cols.push({ x: uu.x, y: uu.y, t: 0, life: 2.5, r: dd.B * 0.5, h: dd.B * 2 + 14 }); this.rings.push({ x: uu.x, y: uu.y, t: 0, life: 2.4, r0: dd.L * 0.3, r1: dd.L * 1.6 }); break;
        case 'd': this.cols.push({ x: e[1], y: e[2], t: 0, life: 3, r: 14, h: 60 }); this.rings.push({ x: e[1], y: e[2], t: 0, life: 2, r0: 10, r1: 70 }); break;
        case 'c': this.cols.push({ x: e[1], y: e[2], t: 0, life: 1.6, r: 8, h: 18 }); break;
        case 'l': this.rings.push({ x: e[1], y: e[2], t: 0, life: 1.2, r0: 4, r1: 16 }); break;
        case 'k': var kc = Math.cos(e[4]), ks = Math.sin(e[4]); for (k = 0; k < 5; k++) this.puff('smokeD', e[1] + kc * k * 16, e[2] + ks * k * 16, Math.max(0, e[3] - k * e[3] / 5), wx * 0.4, wy * 0.4, -4, rr(5, 10), 6, 26, 0.75, 3);
          this.puff('fire', e[1], e[2], e[3], kc * e[5] * 0.6, ks * e[5] * 0.6, -e[3] / 3.5, 3.5, 12, 6, 1, 5); break;
        case 'a': this.puff('flak', e[1] + rr(-90, 90), e[2] + rr(-90, 90), e[3] + rr(-60, 60), wx * 0.5, wy * 0.5, 0, rr(4, 7), 16, 46, 0.85, 3); budget--; break;
        case 'g': this.lines.push({ x: e[1], y: e[2], z: e[3], x2: e[4] + rr(-25, 25), y2: e[5] + rr(-25, 25), z2: e[6], t: 0, life: 0.3 }); budget--; break;
      }
    }
  };
  R.stepFx = function (S, dt, live) {
    var i, p, k;
    for (i = 0, k = 0; i < this.fx.length; i++) { p = this.fx[i]; p.t += dt; if (p.t >= p.life) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.z < 0) p.z = 0; this.fx[k++] = p; } this.fx.length = k;
    [this.rings, this.lines, this.cols].forEach(function (l) { for (i = 0, k = 0; i < l.length; i++) { p = l[i]; p.t += dt; if (p.t < p.life) l[k++] = p; } l.length = k; });
    var sd = Math.min(dt, 0.25), q2;
    for (i = 0, k = 0; i < this.sh.length; i++) { p = this.sh[i]; p.t += sd; p.vz -= 9.8 * 2.2 * sd; p.x += p.vx * sd; p.y += p.vy * sd; p.z += p.vz * sd; p.a += p.w * sd;
      if (p.z <= 0) { if (Math.random() < 0.35) this.rings.push({ x: p.x, y: p.y, t: 0, life: 0.9, r0: p.s, r1: p.s * 4 + 3 }); continue; } if (p.t < 12) this.sh[k++] = p; } this.sh.length = k;
    var rd = Math.min(0.05, this.rdt);
    for (q2 in this.vis) { p = this.vis[q2]; p.rv += (-16 * p.r - 2.6 * p.rv) * rd; p.r += p.rv * rd; if (p.r > 0.55) p.r = 0.55; else if (p.r < -0.55) p.r = -0.55; if (p.fl > 0) p.fl -= rd * 6; }
    if (!live || dt <= 0) return;
    var U = S.units, u, d, n = U.length, rate = Math.min(1, dt * 0.9), wx = S.wind.x * S.wind.s, wy = S.wind.y * S.wind.s;
    for (i = 0; i < n; i++) {
      u = U[i]; if (u.state === 3) continue; d = SH[u.k];
      if (u.state !== 2 && u.dep === 0) { var wk = this.wakes[u.id] || (this.wakes[u.id] = { p: [], t: 0 }); wk.t += dt; if (wk.t > 1.5) { wk.t = 0; wk.p.push(u.x - u.ch * d.L * 0.45, u.y - u.shh * d.L * 0.45, u.v); if (wk.p.length > 60) wk.p.splice(0, 3); } }
      if (u.dep > 0) continue;
      if (u.fire > 0.03 && Math.random() < rate * (0.4 + u.fire)) {
        var fxp = u.x + u.ch * rr(-0.35, 0.35) * d.L, fyp = u.y + u.shh * rr(-0.35, 0.35) * d.L, fs = Math.max(4, d.B * (0.4 + u.fire));
        this.puff('fire', fxp, fyp, d.H + 3, wx * 0.3, wy * 0.3, 4, rr(0.6, 1.3), fs * 0.5, fs * 1.1, 0.95, 3); this.puff('smokeD', fxp, fyp, d.H + 8, wx * 0.8 + rr(-1, 1), wy * 0.8 + rr(-1, 1), 5, rr(12, 26) * (0.5 + u.fire), fs, fs * 5, 0.7 * (0.5 + u.fire * 0.5), 3);
      }
      if (u.state === 0 && d.sh.f && u.v > 1 && Math.random() < rate * 0.5) { var fi = d.sh.f[(Math.random() * d.sh.f.length) | 0], coal = d.prop === 'coal';
        this.puff(coal ? 'smokeD' : 'smokeG', u.x + u.ch * fi * d.L, u.y + u.shh * fi * d.L, d.H + Math.min(d.B * 0.75, 13) + 4, wx * 0.85, wy * 0.85, 2.5, coal ? rr(10, 18) : rr(4, 7), d.B * 0.3, d.B * (coal ? 2 : 1.1), coal ? 0.5 : 0.25, 2); }
      if (u.state === 2 && u.sinkT < 4 && !u._slick) { u._slick = 1; this.slicks.push({ x: u.x, y: u.y, r: d.L * 0.7 }); }
    }
  };

  /* ---------- dynamic geometry ---------- */
  function tri(b, ax, ay, az, bx, by, bz, cx, cy, cz, r, g, bl, a) {
    var o = b.n * 7, A = b.a; if (o + 21 > A.length) return;
    A[o] = ax; A[o + 1] = ay; A[o + 2] = az; A[o + 3] = r; A[o + 4] = g; A[o + 5] = bl; A[o + 6] = a; A[o + 7] = bx; A[o + 8] = by; A[o + 9] = bz; A[o + 10] = r; A[o + 11] = g; A[o + 12] = bl; A[o + 13] = a;
    A[o + 14] = cx; A[o + 15] = cy; A[o + 16] = cz; A[o + 17] = r; A[o + 18] = g; A[o + 19] = bl; A[o + 20] = a; b.n += 3;
  }
  R.gline = function (b, x0, z0, x1, z1, w, c, a, y) { var dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2; y = y || 0.4;
    tri(b, x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, c[0], c[1], c[2], a); tri(b, x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz, c[0], c[1], c[2], a); };
  R.gdisc = function (b, x, z, r, c, a, y, n) { var i, a0, a1; n = n || 10; y = y || 0.3; for (i = 0; i < n; i++) { a0 = i / n * TAU; a1 = (i + 1) / n * TAU; tri(b, x, y, z, x + Math.cos(a0) * r, y, z + Math.sin(a0) * r * (b.ry || 1), x + Math.cos(a1) * r, y, z + Math.sin(a1) * r * (b.ry || 1), c[0], c[1], c[2], a); } };
  R.gring = function (b, x, z, r0, r1, c, a, n) { var i, a0, a1, y = 0.5; n = n || 20; for (i = 0; i < n; i++) { a0 = i / n * TAU; a1 = (i + 1) / n * TAU; var c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    tri(b, x + c0 * r0, y, z + s0 * r0, x + c0 * r1, y, z + s0 * r1, x + c1 * r1, y, z + s1 * r1, c[0], c[1], c[2], a); tri(b, x + c0 * r0, y, z + s0 * r0, x + c1 * r1, y, z + s1 * r1, x + c1 * r0, y, z + s1 * r0, c[0], c[1], c[2], a); } };
  R.bill = function (b, x, y, z, r, c, a) {            // camera-facing hexagon
    var V = this.V, rx = V[0] * r, ry = V[4] * r, rz = V[8] * r, ux = V[1] * r, uy = V[5] * r, uz = V[9] * r, i, a0, a1;
    for (i = 0; i < 6; i++) { a0 = i / 6 * TAU; a1 = (i + 1) / 6 * TAU; var c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      tri(b, x, y, z, x + rx * c0 + ux * s0, y + ry * c0 + uy * s0, z + rz * c0 + uz * s0, x + rx * c1 + ux * s1, y + ry * c1 + uy * s1, z + rz * c1 + uz * s1, c[0], c[1], c[2], a); }
  };
  R.ribbon = function (b, ax, ay, az, bx, by, bz, w, c, a) {
    var dx = bx - ax, dy = by - ay, dz = bz - az, vx = this.eye[0] - ax, vy = this.eye[1] - ay, vz = this.eye[2] - az, sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx, l = Math.hypot(sx, sy, sz) || 1;
    sx = sx / l * w / 2; sy = sy / l * w / 2; sz = sz / l * w / 2;
    tri(b, ax + sx, ay + sy, az + sz, bx + sx, by + sy, bz + sz, bx - sx, by - sy, bz - sz, c[0], c[1], c[2], a); tri(b, ax + sx, ay + sy, az + sz, bx - sx, by - sy, bz - sz, ax - sx, ay - sy, az - sz, c[0], c[1], c[2], a);
  };
  R.flush = function (b, add) {
    var gl = this.gl; if (!b.n) return;
    gl.useProgram(this.pD.p); gl.uniformMatrix4fv(this.pD.u.uVP, false, this.VP); gl.bindVertexArray(this.dynVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, b.a.subarray(0, b.n * 7), gl.DYNAMIC_DRAW); gl.blendFunc(gl.SRC_ALPHA, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, b.n); b.n = 0;
  };
  R.label = function (key, text, sub) {
    var t = this.tex[key]; if (t) return t;
    var gl = this.gl, c = document.createElement('canvas'), x; c.width = 1024; c.height = 256; x = c.getContext('2d');
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '400 150px "Lilita One", "Archivo Black", "Arial Black", sans-serif'; x.fillText(text, 512, sub ? 96 : 128);
    if (sub) { x.font = '600 54px "Fredoka", "Montserrat", Arial, sans-serif'; x.fillText(sub, 512, 212); }
    t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    (this._lk = this._lk || []).push(key); return (this.tex[key] = t);
  };
  R.relabel = function () { var gl = this.gl, k = this._lk || [], i; for (i = 0; i < k.length; i++) if (this.tex[k[i]]) { gl.deleteTexture(this.tex[k[i]]); delete this.tex[k[i]]; } this._lk = []; };   // web fonts arrived: redraw the painted labels
  R.texQuad = function (t, x0, z0, x1, z1, alpha) {     // text reads west to east, its top toward the north
    var gl = this.gl, y = 0.6; gl.useProgram(this.pT.p); gl.uniformMatrix4fv(this.pT.u.uVP, false, this.VP); gl.uniform1f(this.pT.u.uAlpha, alpha); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.pT.u.uTex, 0);
    gl.bindVertexArray(this.texVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y, z0, 0, 0, x1, y, z0, 1, 0, x1, y, z1, 1, 1, x0, y, z0, 0, 0, x1, y, z1, 1, 1, x0, y, z1, 0, 1]), gl.DYNAMIC_DRAW); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  /* ---------- model drawing ---------- */
  R.drawMesh = function (m, M, team, alpha, clip) {
    var gl = this.gl, u = this.pM.u; gl.uniformMatrix4fv(u.uM, false, M); gl.uniform3fv(u.uTeam, team); gl.uniform1f(u.uAlpha, alpha); gl.uniform1f(u.uClip, clip);
    gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
  };
  R.shadowM = function (o, M, plane) {
    var L = this.light, s = this.SHM, kx = L[0] / L[1], kz = L[2] / L[1]; s.fill(0); s[0] = 1; s[4] = -kx; s[12] = kx * plane; s[13] = plane + 0.2; s[6] = 0; s[8] = 0; s[10] = 1; s[4 + 2] = -kz; s[14] = kz * plane; s[15] = 1;
    return mul(o, s, M);
  };
  var WHITE = [0.95, 0.95, 0.93];
  R.shipList = function (S, alpha, o) {
    var U = S.units, out = [], i, u, d, x, y, h, s, dh, p;
    for (i = 0; i < U.length; i++) {
      u = U[i]; if (u.state === 3) continue; d = SH[u.k];
      x = u.px + (u.x - u.px) * alpha; y = u.py + (u.y - u.py) * alpha; dh = u.h - u.ph; if (dh > PI) dh -= TAU; else if (dh < -PI) dh += TAU; h = u.ph + dh * alpha;
      p = this.project(x, y, 0); if (!p || p.x < -300 || p.x > this.W + 300 || p.y < -300 || p.y > this.H + 300) continue;
      s = this.shipScale(d, x, y);
      out.push({ u: u, d: d, x: x, y: y, h: h, s: s, px: p.x, py: p.y, len: d.L * s * this.H / (2 * p.w * Math.tan(FOV / 2)), m: this.model(u.k) });
    }
    return out;
  };

  R.draw = function (S, alpha, o) {
    if (!this.ok) return;
    o = o || {};
    var gl = this.gl, self = this, cam = this.cam, i, j, it, u, d, live = !o.placing, uM = this.pM.u, bG = this.bG, bA = this.bA, bL = this.bL, wpp, t;
    this.updateCam(); wpp = this.wpp;
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(this.fog[0], this.fog[1], this.fog[2], 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    var fogD = cam.dist * 9 + 9000;
    // sea
    var e = this.eye, Rr = cam.dist * 40 + 40000;
    gl.useProgram(this.pS.p); gl.uniformMatrix4fv(this.pS.u.uVP, false, this.VP); gl.uniform3fv(this.pS.u.uEye, e); gl.uniform3fv(this.pS.u.uFog, this.fog); gl.uniform1f(this.pS.u.uFogD, fogD); gl.uniform1f(this.pS.u.uTime, this.simT);
    var steps = [100, 250, 500, 1000, 2500, 5000, 10000, 25000], g = steps[steps.length - 1]; for (i = 0; i < steps.length; i++) if (steps[i] / wpp >= 90) { g = steps[i]; break; }
    gl.uniform1f(this.pS.u.uGrid, g); gl.uniform1f(this.pS.u.uSc, Math.pow(2, Math.round(Math.log2(cam.dist * 0.16)))); gl.uniform2f(this.pS.u.uMap, S.map.w, S.map.h);
    gl.bindVertexArray(this.seaVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.seaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([cam.tx - Rr, 0, cam.ty - Rr, cam.tx + Rr, 0, cam.ty - Rr, cam.tx + Rr, 0, cam.ty + Rr, cam.tx - Rr, 0, cam.ty - Rr, cam.tx + Rr, 0, cam.ty + Rr, cam.tx - Rr, 0, cam.ty + Rr]), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, 6);
    // land
    var key = S.map.w + 'x' + S.map.h, sc = this.scn[key]; if (!sc) { var raw = scenery(S.map); sc = this.scn[key] = { land: this.mesh(raw.land), props: this.mesh(raw.props), top: raw.top }; }
    gl.useProgram(this.pM.p); gl.uniformMatrix4fv(uM.uVP, false, this.VP); gl.uniform3fv(uM.uLight, this.light); gl.uniform3fv(uM.uFog, this.fog); gl.uniform3fv(uM.uEye, e); gl.uniform1f(uM.uFogD, fogD); gl.uniform1f(uM.uMode, 0);
    var ID = this.M3; trs(ID, 0, 0, 0, 0, 1); this.drawMesh(sc.land, ID, WHITE, 1, -1e9);

    // ---- ground decals ----
    bG.n = 0; bA.n = 0; bL.n = 0; bG.ry = 1;
    var lw = wpp * 2.2, mw = S.map.w, mh = S.map.h, edge = [0.93, 0.97, 0.98];
    this.gline(bG, 0, 0, mw, 0, lw, edge, 0.55); this.gline(bG, mw, 0, mw, mh, lw, edge, 0.55); this.gline(bG, mw, mh, 0, mh, lw, edge, 0.55); this.gline(bG, 0, mh, 0, 0, lw, edge, 0.55);
    if (o.zones) for (i = 0; i < 2; i++) {
      if (!o.zones[i]) continue; var zn = T.zone(S.map, i), tc = TEAMF[i], on = o.zones[i] === 2, dash = wpp * 14, per, q, a0, a1, zx, zz;
      tri(bG, zn.x0, 0.2, zn.y0, zn.x1, 0.2, zn.y0, zn.x1, 0.2, zn.y1, tc[0], tc[1], tc[2], on ? 0.2 : 0.11); tri(bG, zn.x0, 0.2, zn.y0, zn.x1, 0.2, zn.y1, zn.x0, 0.2, zn.y1, tc[0], tc[1], tc[2], on ? 0.2 : 0.11);
      var cs = [[zn.x0, zn.y0], [zn.x1, zn.y0], [zn.x1, zn.y1], [zn.x0, zn.y1]];
      for (j = 0; j < 4; j++) { a0 = cs[j]; a1 = cs[(j + 1) % 4]; per = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]); for (q = 0; q < per; q += dash * 2) { zx = (a1[0] - a0[0]) / per; zz = (a1[1] - a0[1]) / per; this.gline(bG, a0[0] + zx * q, a0[1] + zz * q, a0[0] + zx * Math.min(per, q + dash), a0[1] + zz * Math.min(per, q + dash), lw * (on ? 1.3 : 0.9), tc, on ? 0.95 : 0.5); } }
    }
    for (i = 0; i < this.slicks.length; i++) { t = this.slicks[i]; this.gdisc(bG, t.x, t.y, Math.max(t.r, wpp * 5), [0.1, 0.17, 0.22], 0.3, 0.25, 12); }
    var ships = this.shipList(S, alpha, o);
    if (live) {
      for (i = 0; i < S.units.length; i++) {
        u = S.units[i]; var wk = this.wakes[u.id]; if (!wk || wk.p.length < 6 || u.state === 3) continue; d = SH[u.k];
        var P = wk.p, m = P.length / 3, ww = Math.max(d.B * this.shipScale(d, u.x, u.y) * 0.7, wpp * 1.5);
        for (j = 1; j < m; j++) { var al = (j / m) * 0.4 * Math.min(1, P[j * 3 + 2] / 6); if (al > 0.01) this.gline(bG, P[j * 3 - 3], P[j * 3 - 2], P[j * 3], P[j * 3 + 1], ww * (1.7 - j / m), [1, 1, 1], al, 0.3); }
        if (u.state < 2 && u.dep === 0 && m > 0) this.gline(bG, P[m * 3 - 3], P[m * 3 - 2], u.x - u.ch * d.L * 0.4, u.y - u.shh * d.L * 0.4, ww * 0.7, [1, 1, 1], 0.4 * Math.min(1, u.v / 6), 0.3);
      }
      for (i = 0; i < S.torps.length; i++) { t = S.torps[i]; var tx = t.px + (t.x - t.px) * alpha, ty = t.py + (t.y - t.py) * alpha, tl = Math.min(t.run, Math.max(260, wpp * 30)), faint = TP[t.k].wake < 500;
        this.gline(bG, tx - t.c * tl, ty - t.s * tl, tx, ty, Math.max(3, wpp * 2), [1, 1, 1], faint ? 0.22 : 0.7, 0.35); this.gdisc(bG, tx, ty, Math.max(3, wpp * 3), TEAMF[t.team], 1, 0.45, 6); }
      for (i = 0; i < this.rings.length; i++) { t = this.rings[i]; var kk = t.t / t.life, rad = Math.max(t.r0 + (t.r1 - t.r0) * kk, wpp * 3); this.gring(bG, t.x, t.y, rad * 0.8, rad, [1, 1, 1], 0.7 * (1 - kk), 14); }
      if (this.sel >= 0 && S.units[this.sel] && S.units[this.sel].state === 0) { u = S.units[this.sel]; [u.tgt, u.tgt2].forEach(function (id, n) { if (id >= 0 && !(n && id === u.tgt)) self.gline(bG, u.x, u.y, S.units[id].x, S.units[id].y, lw, [1, 1, 1], n ? 0.25 : 0.55); }); }
    }
    for (i = 0; i < ships.length; i++) {
      it = ships[i]; u = it.u; d = it.d; var rad2 = d.L * it.s * 0.62 + wpp * 4, tcc = u.state === 1 ? WHITE : TEAMF[u.team];
      if (it.len < 46 && u.state < 2 && u.dep === 0) { bG.ry = 0.55; this.gdisc(bG, it.x, it.y, d.L * it.s * 0.75, tcc, 0.3, 0.22, 12); bG.ry = 1; }
      if (u.id === this.sel || (o.selSet && o.selSet[u.id])) this.gring(bG, it.x, it.y, rad2 - lw * 1.8, rad2, [1, 0.85, 0.3], 1, 24);
      else if (u.id === this.hover) this.gring(bG, it.x, it.y, rad2 - lw, rad2, [1, 1, 1], 0.6, 24);
    }
    if (o.links && o.links.length > 1) for (i = 1; i < o.links.length; i++) this.gline(bG, o.links[i - 1][0], o.links[i - 1][1], o.links[i][0], o.links[i][1], lw, [1, 0.85, 0.3], 0.6);
    if (o.rings) o.rings.forEach(function (r) { self.gring(bG, r.x, r.y, r.r - lw * 0.7, r.r + lw * 0.7, r.c, r.a, 64); });
    if (o.arrow) { var ax = o.arrow.x, az = o.arrow.y, al2 = wpp * 60, c2 = Math.cos(o.arrow.h), s2 = Math.sin(o.arrow.h); this.gline(bG, ax, az, ax + c2 * al2, az + s2 * al2, lw * 1.5, [1, 1, 1], 0.9); tri(bG, ax + c2 * al2 * 1.25, 0.4, az + s2 * al2 * 1.25, ax + c2 * al2 - s2 * lw * 4, 0.4, az + s2 * al2 + c2 * lw * 4, ax + c2 * al2 + s2 * lw * 4, 0.4, az + s2 * al2 - c2 * lw * 4, 1, 1, 1, 0.9); }
    gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    this.flush(bG, false);
    if (o.zones) for (i = 0; i < 2; i++) { if (!o.zones[i]) continue; var z2 = T.zone(S.map, i), zw = (z2.x1 - z2.x0) * 0.86, zh2 = zw / 4, zc2 = (z2.x0 + z2.x1) / 2, zb = z2.y1 - (z2.y1 - z2.y0) * 0.04;
      this.texQuad(this.label('z' + i + (o.hint === i ? 'h' : ''), (i ? 'RED' : 'BLUE') + ' FLEET', o.hint === i ? 'pick a ship, then click the water here' : null), zc2 - zw / 2, zb - zh2, zc2 + zw / 2, zb, o.zones[i] === 2 ? 0.55 : 0.3); }

    // ---- shadows on the sea (stencil keeps overlaps from doubling) ----
    gl.useProgram(this.pM.p); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(uM.uMode, 1); gl.uniform4f(uM.uFlat, 0.06, 0.14, 0.22, 0.3);
    for (i = 0; i < ships.length; i++) { it = ships[i]; u = it.u; if (u.dep > 0 || u.state === 2) continue; trs(this.M, it.x, 0, it.y, it.h, it.s); this.shadowM(this.M2, this.M, 0); gl.uniformMatrix4fv(uM.uM, false, this.M2); gl.bindVertexArray(it.m.full.vao); gl.drawArrays(gl.TRIANGLES, 0, it.m.full.n); }
    var planes = [], PP = S.planes, p, pm;
    if (live) for (i = 0; i < PP.length; i++) { p = PP[i]; if (p.s === 0 || p.s === 1 || p.s === 7 || p.s === 8) continue; var ppx = p.px + (p.x - p.px) * alpha, ppy = p.py + (p.y - p.py) * alpha, ppz = p.pz + (p.z - p.pz) * alpha, pr = this.project(ppx, ppy, ppz); if (!pr) continue;
      pm = this.planes[p.k] || (this.planes[p.k] = this.mesh(planeMesh(p.k))); var psc = Math.max(1.6, 2.4 * wpp * pr.w / cam.dist); planes.push({ p: p, x: ppx, y: ppy, z: ppz, s: psc, m: pm });
      trs(this.M, ppx, ppz, ppy, p.h, psc); this.shadowM(this.M2, this.M, 0); gl.uniformMatrix4fv(uM.uM, false, this.M2); gl.bindVertexArray(pm.vao); gl.drawArrays(gl.TRIANGLES, 0, pm.n); }
    gl.clear(gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    trs(this.M, 0, 0, 0, 0, 1); this.shadowM(this.M2, this.M, sc.top); gl.uniformMatrix4fv(uM.uM, false, this.M2); gl.uniform4f(uM.uFlat, 0.45, 0.33, 0.12, 0.3); gl.bindVertexArray(sc.props.vao); gl.drawArrays(gl.TRIANGLES, 0, sc.props.n);
    gl.disable(gl.STENCIL_TEST);
    // submerged boats show as a dark shape under the surface
    gl.disable(gl.DEPTH_TEST);
    for (i = 0; i < ships.length; i++) { it = ships[i]; if (it.u.dep === 0 || it.u.state === 2) continue; trs(this.M, it.x, 0.1, it.y, it.h, it.s); this.M[5] = 0.001; gl.uniform4f(uM.uFlat, 0.05, 0.12, 0.2, it.u.dep === 1 ? 0.45 : 0.22); gl.uniformMatrix4fv(uM.uM, false, this.M); gl.bindVertexArray(it.m.full.vao); gl.drawArrays(gl.TRIANGLES, 0, it.m.full.n); }

    // ---- lit models ----
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(uM.uMode, 0);
    this.drawMesh(sc.props, ID, WHITE, 1, -1e9);
    var wdir = Math.atan2(S.wind.y, S.wind.x);
    for (i = 0; i < ships.length; i++) {
      it = ships[i]; u = it.u; d = it.d; if (u.dep > 0 && u.state !== 2) continue;
      var team = u.state === 1 ? WHITE : TEAMF[u.team], yoff = 0;
      trs(this.M, it.x, 0, it.y, it.h, it.s);
      if (u.state === 2) { var k2 = Math.max(0, Math.min(1, u.sinkT / (25 + d.L * 0.35))); this.M[13] = -(1 - k2) * (d.H + (d.prop === 'sail' ? 6 : 10)) * it.s; mul(this.M, this.M, rotX(this.M2, (1 - k2) * 0.75 * (u.id % 2 ? 1 : -1))); mul(this.M, this.M, rotZ(this.M2, (1 - k2) * 0.25)); }
      else if (u.flood > 0.05) { this.M[13] = -u.flood * d.H * 0.6 * it.s; mul(this.M, this.M, rotX(this.M2, u.flood * 0.22 * (u.id % 2 ? 1 : -1))); }
      else if (live && it.len > 26) { var bob = d.L < 70 ? 0.045 : d.L < 140 ? 0.022 : 0.01; mul(this.M, this.M, rotX(this.M2, Math.sin(this.simT * (d.L < 70 ? 1.3 : 0.7) + u.id * 1.7) * bob)); mul(this.M, this.M, rotZ(this.M2, Math.sin(this.simT * 0.9 + u.id) * bob * 0.5)); }
      var vs = this.vis[u.id]; if (vs) { if (vs.r > 0.004 || vs.r < -0.004) mul(this.M, this.M, rotX(this.M2, vs.r)); gl.uniform1f(uM.uFlash, vs.fl > 0 ? vs.fl * 0.55 : 0); } else gl.uniform1f(uM.uFlash, 0);
      if (it.len < 60 || u.state === 2) { this.drawMesh(it.m.full, this.M, team, 1, 0); continue; }
      this.drawMesh(it.m.body, this.M, team, 1, 0);
      for (j = 0; j < it.m.parts.length; j++) { var pt = it.m.parts[j], ms = u.m[pt.i]; if (ms.a <= 0 && !d.mounts[pt.i].t) continue; trs(this.M2, pt.x, pt.y, pt.z, ms.ang, 1); mul(this.M2, this.M, this.M2); this.drawMesh(pt.mesh, this.M2, team, 1, 0); }
      if (it.m.rig.length) { var rel = wdir - it.h, brace = Math.max(-0.65, Math.min(0.65, Math.sin(rel) * 0.75)), up = d.prop === 'sail' ? Math.ceil(it.m.rig.length * Math.min(1, u.prop + 0.15)) : it.m.rig.length;
        if (d.prop === 'sail' && live) { var vm = this.v(u.id); if (vm.m > up) { this.debris(it.x + u.ch * it.m.rig[up].x, it.y + u.shh * it.m.rig[up].x, d.H + d.L * 0.3, 16, WOODC, 12, 3); this.cols.push({ x: it.x - u.shh * d.B, y: it.y + u.ch * d.B, t: 0, life: 1.8, r: 4, h: 16 }); } vm.m = up; }
        for (j = 0; j < up; j++) { trs(this.M2, it.m.rig[j].x, it.m.deckY, 0, brace, 1); if (u.state === 1) this.M2[5] = 0.55; mul(this.M2, this.M, this.M2); this.drawMesh(it.m.rig[j].mesh, this.M2, team, 1, 0); } }
      if (u.air && u._deck) { pm = this.planes[d.air.strike[0][0]] || (this.planes[d.air.strike[0][0]] = this.mesh(planeMesh(d.air.strike[0][0])));
        for (j = 0; j < Math.min(u._deck, 14); j++) { trs(this.M2, -d.L * 0.42 + (j % 7) * d.L * 0.07, it.m.deckY + 1.5, ((j / 7 | 0) - 0.5) * d.B * 0.4, 0, 1); mul(this.M2, this.M, this.M2); this.drawMesh(pm, this.M2, team, 1, -1e9); } }
    }
    for (i = 0; i < S.units.length; i++) { u = S.units[i]; if (u.air) { var dk = 0, pl = u.air.planes; for (j = 0; j < pl.length; j++) { var st2 = PP[pl[j]].s; if (st2 === 1 || st2 === 7) dk++; } u._deck = dk; } }
    gl.uniform1f(uM.uFlash, 0);
    for (i = 0; i < planes.length; i++) { it = planes[i]; p = it.p; trs(this.M, it.x, it.z, it.y, p.h, it.s); var pitch = Math.atan2(p.vz || 0, Math.max(20, p.v)); if (pitch < -0.15 || pitch > 0.15) mul(this.M, this.M, rotZ(this.M2, pitch)); this.drawMesh(it.m, this.M, TEAMF[p.team], 1, -1e9); }
    this._q = [];
    if (o.shadows && o.shadows.length) {                       // the other player's ships while placing: where, but not what
      if (!this.mystery) { var mm = new MB(); mm.prism(outline(64, 15, 'steel'), -2, 7, C.black, C.black, 1); mm.box(-8, 7, -4, 10, 14, 4, C.black); mm.cyl(4, 14, 0, 0.9, 20, 5, C.black); mm.box(-20, 7, -2.5, -12, 11, 2.5, C.black); this.mystery = this.mesh(mm); }
      gl.uniform1f(uM.uMode, 1); gl.uniform4f(uM.uFlat, 0.07, 0.07, 0.09, 1);
      for (i = 0; i < o.shadows.length; i++) { var sh2 = o.shadows[i], ss = this.shipScale({ L: 64 }, sh2[0], sh2[1]); trs(this.M, sh2[0], 0, sh2[1], o.shadowH || 0, ss); this.drawMesh(this.mystery, this.M, WHITE, 1, 0); this._q.push([sh2[0], sh2[1], 40 * ss]); }
      gl.uniform1f(uM.uMode, 0);
    }
    if (o.ghost) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); var gd = SH[o.ghost.k]; trs(this.M, o.ghost.x, 0, o.ghost.y, o.ghost.h, this.shipScale(gd, o.ghost.x, o.ghost.y)); this.drawMesh(this.model(o.ghost.k).full, this.M, o.ghost.ok ? TEAMF[o.ghost.team] : [0.3, 0.3, 0.3], o.ghost.ok ? 0.75 : 0.35, 0); gl.disable(gl.BLEND); }

    // ---- things in the air: shells, splashes, smoke, fire ----
    if (live) {
      var PR = S.proj, gun, cur, vx, vy, vz, vl, tail, wsh;
      for (i = 0; i < PR.length; i++) {
        p = PR[i]; gun = p.g === 'bomb' ? T.BOMB : G[p.g];
        var sx = p.px + (p.x - p.px) * alpha, sy = p.py + (p.y - p.py) * alpha, sz = p.pz + (p.z - p.pz) * alpha; vx = p.vx; vy = p.vy; vz = p.vz; vl = Math.hypot(vx, vy, vz) || 1;
        tail = Math.max(vl * 0.09, wpp * 22); wsh = Math.max(gun.cal / 1000 * 4, wpp * (gun.cal >= 200 ? 4 : 3));
        var ball = !gun.rk && (gun.ty === 'ball' || gun.ty === 'bshell' || gun.ty === 'bomb'), col = ball ? [0.1, 0.1, 0.11] : gun.rk ? [1, 0.55, 0.15] : gun.cal >= 200 ? [1, 0.9, 0.45] : [1, 0.78, 0.3];
        if (gun.rk && Math.random() < 0.5) this.puff('smokeW', sx, sy, sz, 0, 0, 0, 2.2, 3, 9, 0.6, 2);
        this.ribbon(bA, sx - vx / vl * tail, sz - vz / vl * tail, sy - vy / vl * tail, sx, sz, sy, wsh, col, 1);
        if (sz > 25) this.gdisc(bA, sx - this.light[0] / this.light[1] * sz, sy - this.light[2] / this.light[1] * sz, Math.max(wsh * 1.2, wpp * 2), [0.05, 0.12, 0.2], 0.28, 0.5, 6);
      }
      for (i = 0; i < this.cols.length; i++) { t = this.cols[i]; var kq = t.t / t.life, hh = t.h * Math.sin(Math.min(1, kq * 1.4) * PI * 0.5) * (1 - kq * kq), rq = Math.max(t.r * (0.6 + kq), wpp * 2.2), hq = Math.max(hh, wpp * 8 * (1 - kq));
        this.ribbon(bA, t.x, 0, t.y, t.x, hq, t.y, rq * 2, [1, 1, 1], 0.92 * (1 - kq * kq)); this.bill(bA, t.x, hq, t.y, rq * 1.25, [1, 1, 1], 0.92 * (1 - kq * kq)); }
      var k3 = S.smk;
      if (k3.any) for (j = 0; j < k3.ny; j++) for (i = 0; i < k3.nx; i++) { var dv = k3.d[j * k3.nx + i]; if (dv > 0.05) this.bill(bA, (i + 0.5) * k3.c, 18 + k3.c * 0.25, (j + 0.5) * k3.c, k3.c * 0.82, [0.9, 0.91, 0.9], Math.min(0.8, dv * 0.55)); }
      for (i = 0; i < this.lines.length; i++) { t = this.lines[i]; var f2 = t.t / t.life, f3 = Math.min(1, f2 + 0.3); this.ribbon(bA, t.x + (t.x2 - t.x) * f2, t.z + (t.z2 - t.z) * f2, t.y + (t.y2 - t.y) * f2, t.x + (t.x2 - t.x) * f3, t.z + (t.z2 - t.z) * f3, t.y + (t.y2 - t.y) * f3, wpp * 1.6, [1, 0.85, 0.4], 0.9 * (1 - f2)); }
    }
    for (i = 0; i < this.sh.length; i++) { p = this.sh[i]; var ss2 = Math.max(p.s, wpp * 2.4), ca = Math.cos(p.a) * ss2, sa = Math.sin(p.a) * ss2, cb = Math.cos(p.a * 0.7) * ss2, c3 = p.c;
      tri(bA, p.x - ca, p.z - sa, p.y - cb * 0.6, p.x + ca, p.z + sa, p.y + cb * 0.6, p.x + sa * 0.5, p.z + cb, p.y - ca * 0.5, c3[0], c3[1], c3[2], 1); tri(bA, p.x - ca, p.z - sa, p.y - cb * 0.6, p.x + ca, p.z + sa, p.y + cb * 0.6, p.x - sa * 0.5, p.z - cb, p.y + ca * 0.5, c3[0] * 0.8, c3[1] * 0.8, c3[2] * 0.8, 1); }
    for (i = 0; i < this.fx.length; i++) { p = this.fx[i]; var kf = p.t / p.life, ps = Math.max(p.s0 + (p.s1 - p.s0) * kf, p.m * wpp), pa = p.a * (1 - kf) * (kf < 0.08 ? kf / 0.08 : 1); if (pa > 0.02) this.bill(p.add ? bL : bA, p.x, p.z + ps * 0.4, p.y, ps, PCOL[p.sp], pa > 1 ? 1 : pa); }
    gl.enable(gl.BLEND); gl.depthMask(false);
    this.flush(bA, false); this.flush(bL, true);
    gl.depthMask(true); gl.bindVertexArray(null);
    this.drawHud(S, ships, o, live);
  };

  R.drawHud = function (S, ships, o, live) {
    var c = this.hc, i, it, u, d; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.W, this.H);
    if (live && this.labels) for (i = 0; i < ships.length; i++) {
      it = ships[i]; u = it.u; d = it.d; if (u.state >= 2 || !(u.hp < d.hpMax * 0.97 || u.flood > 0.02)) continue;
      var top = this.project(it.x, it.y, (d.H + (d.prop === 'sail' ? d.L * 0.7 : 14)) * it.s); if (!top) continue;
      var bw = Math.max(16, Math.min(54, it.len * 0.6)), f = Math.max(0, u.hp / d.hpMax), bh = d.disp < 1500 ? 3 : 4, x = top.x - bw / 2, y = top.y - 8;
      c.fillStyle = 'rgba(12,24,32,0.75)'; c.fillRect(x - 1, y - 1, bw + 2, bh + 2 + (u.flood > 0.02 ? 3 : 0));
      c.fillStyle = u.state === 1 ? '#f2f2ee' : COL.team[u.team]; c.fillRect(x, y, bw * f, bh);
      if (u.flood > 0.02) { c.fillStyle = '#7fd0ff'; c.fillRect(x, y + bh + 1, bw * Math.min(1, u.flood), 2); }
    }
    if (this._q && this._q.length) {
      c.font = '400 24px "Lilita One", "Archivo Black", "Arial Black", sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#3a2a08'; c.fillStyle = '#f4b62b';
      for (i = 0; i < this._q.length; i++) { var qp = this.project(this._q[i][0], this._q[i][1], this._q[i][2]); if (qp) { c.strokeText('?', qp.x, qp.y); c.fillText('?', qp.x, qp.y); } }
      c.textAlign = 'left';
    }
    if (this.pops && this.pops.length) {
      var now = performance.now(), keep = [];
      c.textAlign = 'center'; c.font = '400 21px "Lilita One", "Archivo Black", "Arial Black", sans-serif'; c.lineWidth = 6; c.lineJoin = 'round';
      for (i = 0; i < this.pops.length; i++) { var pp = this.pops[i], age = (now - pp.t0) / 2600; if (age >= 1) continue; keep.push(pp); var pq = this.project(pp.x, pp.y, 30); if (!pq) continue;
        c.globalAlpha = age < 0.7 ? 1 : (1 - age) / 0.3; c.strokeStyle = '#14324d'; c.fillStyle = pp.c; c.strokeText(pp.s, pq.x, pq.y - 30 - (pp.dy || 0) - age * 46); c.fillText(pp.s, pq.x, pq.y - 30 - (pp.dy || 0) - age * 46); }
      c.globalAlpha = 1; c.textAlign = 'left'; this.pops = keep;
    }
    // wind rose: turns with the camera so N always points north on screen
    var cx = (o.leftInset || 0) + 62, cy = this.H - (o.bottomInset || 0) - 62, r = 30, a;
    c.save(); c.translate(cx, cy); c.rotate(-this.cam.yaw);
    c.fillStyle = 'rgba(20,40,54,0.55)'; c.beginPath(); c.arc(0, 0, r + 6, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
    for (i = 0; i < 8; i++) { a = i * TAU / 8; c.beginPath(); c.moveTo(Math.sin(a) * (r - (i % 2 ? 4 : 9)), -Math.cos(a) * (r - (i % 2 ? 4 : 9))); c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); c.stroke(); }
    c.fillStyle = '#fff'; c.font = '600 12px "Fredoka", "Montserrat", Arial, sans-serif'; c.textAlign = 'center'; c.fillText('N', 0, -r - 9);
    c.rotate(Math.atan2(S.wind.y, S.wind.x)); c.strokeStyle = '#ffd23f'; c.fillStyle = '#ffd23f'; c.lineWidth = 3; c.beginPath(); c.moveTo(-r + 9, 0); c.lineTo(r - 15, 0); c.stroke();
    c.beginPath(); c.moveTo(r - 6, 0); c.lineTo(r - 18, -6); c.lineTo(r - 18, 6); c.closePath(); c.fill(); c.restore();
    c.fillStyle = '#fff'; c.font = '600 14px "Fredoka", "Montserrat", Arial, sans-serif'; c.textAlign = 'left'; c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 4;
    c.fillText('Wind ' + Math.round(S.wind.kn) + ' kn from ' + T.compassName(S.wind.from), cx + r + 14, cy + 5); c.shadowBlur = 0;
  };

  /* small 3D portrait for the yard list */
  R.thumb = function (canvas, k) {
    if (!this.ok) return;
    var gl = this.gl, d = SH[k], w = canvas.width, h = canvas.height, V = m4(), P = m4(), VP = m4(), u = this.pM.u, m = this.model(k);
    if (this.cv.width < w || this.cv.height < h) return;
    var tall = d.prop === 'sail' ? d.L * 0.78 : d.H + 16, dist = Math.max(d.L * 1.12 / (2 * Math.tan(0.3) * (w / h)), tall * 1.25 / (2 * Math.tan(0.3))) * 1.05, yaw = 0.62, pitch = 0.42;
    lookAt(V, Math.sin(yaw) * dist * Math.cos(pitch), dist * Math.sin(pitch) + tall * 0.3, Math.cos(yaw) * dist * Math.cos(pitch), 0, tall * 0.3, 0); persp(P, 0.6, w / h, 1, dist * 10); mul(VP, P, V);
    gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.clearColor(0.39, 0.59, 0.72, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    gl.useProgram(this.pM.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uLight, this.light); gl.uniform3fv(u.uFog, this.fog); gl.uniform3f(u.uEye, 0, 0, 0); gl.uniform1f(u.uFogD, 1e9); gl.uniform1f(u.uMode, 0);
    trs(this.M, 0, 0, 0, 0, 1); this.drawMesh(m.full, this.M, TEAMF[0], 1, 0); gl.bindVertexArray(null);
    var c = canvas.getContext('2d'); c.clearRect(0, 0, w, h); c.drawImage(this.cv, 0, this.cv.height - h, w, h, 0, 0, w, h);
  };
  T.Renderer = Renderer;
})();
