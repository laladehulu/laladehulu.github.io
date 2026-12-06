/* The battle itself: a fixed-step, fully deterministic simulation.
 * State is plain data (ids, numbers, arrays), so JSON is a complete snapshot and two machines that
 * start from the same seed and fleets stay identical tick for tick.
 *
 * Units: metres, seconds, radians, kilograms. x runs east, y runs south, heading 0 = east.
 */
(function () {
  'use strict';
  var T = window.TAB, M = T.M, G = T.GUNS, SH = T.SHIPS, TP = T.TORPS;
  var DT = 0.1, GRAV = 9.80665, KN = M.KN, DEG = M.DEG, PI = M.PI;
  var sin = M.sin, cos = M.cos, atan2 = M.atan2, wrap = M.wrap, clamp = M.clamp, rnd = M.rnd, gauss = M.gauss, sqrt = Math.sqrt;
  T.DT = DT;

  /* ============================== ballistics ================================================= */
  /* Drag coefficient multiplier against Mach number: flat subsonic, a transonic rise, then a
   * supersonic plateau. Round shot is a sphere (Cd doubles past Mach 1); shells are ogival. */
  function dragMult(g, v) {
    var m = v / 340;
    if (g.sph) return m < 0.6 ? 1 : m < 1.2 ? 1 + (m - 0.6) * 1.6667 : 2;
    return m < 0.8 ? 1 : m < 1.15 ? 1 + (m - 0.8) * 4.5714 : m < 3 ? 2.6 - (m - 1.15) * 0.4324 : 1.8;
  }
  /* air density ratio with height (scale height 8.5 km), matters for shells that climb to 8 km */
  function rho(z) { if (z <= 0) return 1; var x = z / 8500; return 1 / (1 + x * (1 + x * (0.5 + x * 0.16666667))); }
  function stepP(p, g) {
    var v = sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
    var k = g.k * dragMult(g, v) * rho(p.z) * v * DT;
    if (k > 0.5) k = 0.5;
    p.vx -= p.vx * k; p.vy -= p.vy * k; p.vz -= p.vz * k + GRAV * DT;
    p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT;
  }

  /* Range table: fire the gun on paper at each elevation and note where the shell lands. Gunnery
   * officers did exactly this; the fire-control code then interpolates range -> elevation. */
  function buildTable(g) {
    var els = [], e, i;
    if (g.elMin) { for (e = g.el; e >= g.elMin - 0.01; e -= 1) els.push(e); }
    else {
      for (e = -6; e < -1; e += 1) els.push(e);
      for (e = -1; e < 5; e += 0.25) els.push(e);
      for (e = 5; e < 15; e += 0.5) els.push(e);
      for (e = 15; e <= g.el + 0.001; e += 1) els.push(e);
      if (els[els.length - 1] < g.el - 0.01) els.push(g.el);
    }
    var tb = { el: [], R: [], tof: [], v: [], ft: [], zm: [] }, last = -1;
    for (i = 0; i < els.length; i++) {
      if (!g.elMin && els[i] > g.el + 0.01) break;
      var a = els[i] * DEG, p = { x: 0, y: 0, z: g.h0, vx: g.mv * cos(a), vy: 0, vz: g.mv * sin(a) }, t = 0, zm = g.h0, x0, z0;
      do { x0 = p.x; z0 = p.z; stepP(p, g); t += DT; if (p.z > zm) zm = p.z; } while (p.z > 0 && t < 400);
      var f = z0 / (z0 - p.z), R = x0 + (p.x - x0) * f;
      if (R <= last) { if (g.elMin) continue; else break; }
      last = R;
      tb.el.push(a); tb.R.push(R); tb.tof.push(t - DT + DT * f); tb.v.push(sqrt(p.vx * p.vx + p.vz * p.vz));
      tb.ft.push(-p.vz / (p.vx > 1 ? p.vx : 1)); tb.zm.push(zm);
    }
    g.tab = tb; g.rmax = last; g.rmin = g.elMin ? tb.R[0] : 0;
  }
  var SOL = { el: 0, tof: 0, v: 0, ft: 0, zm: 0 };
  function lookup(g, R) {
    var tb = g.tab, a = tb.R, lo = 0, hi = a.length - 1, mid, f;
    if (R <= a[0]) { lo = 0; f = 0; }
    else if (R >= a[hi]) { lo = hi - 1; f = 1; }
    else { while (hi - lo > 1) { mid = (lo + hi) >> 1; if (a[mid] <= R) lo = mid; else hi = mid; } f = (R - a[lo]) / (a[lo + 1] - a[lo]); }
    SOL.el = tb.el[lo] + (tb.el[lo + 1] - tb.el[lo]) * f; SOL.tof = tb.tof[lo] + (tb.tof[lo + 1] - tb.tof[lo]) * f;
    SOL.v = tb.v[lo] + (tb.v[lo + 1] - tb.v[lo]) * f; SOL.ft = tb.ft[lo] + (tb.ft[lo + 1] - tb.ft[lo]) * f;
    SOL.zm = tb.zm[lo] + (tb.zm[lo + 1] - tb.zm[lo]) * f;
    return SOL;
  }
  T.lookup = lookup;

  /* ============================== one-time derived data ======================================= */
  var DMGK = { ball: 1.2, bshell: 2.8, he: 5.2, sap: 4.6, ap: 4.2, bomb: 8 };
  var FIREK = { ball: 0.012, bshell: 0.33, he: 0.2, sap: 0.12, ap: 0.08, bomb: 0.55 };
  function initGun(g) {
    var A = PI * (g.cal / 2000) * (g.cal / 2000);
    g.k = 0.5 * 1.225 * (g.sph ? 0.47 : (g.cd || 0.2)) * A / g.m;
    /* de Marre: m·v² = K²·d^1.5·t^1.4 with K calibrated so a 16-inch/50 pierces 829 mm at the muzzle */
    var q = g.q != null ? g.q : (g.ty === 'ball' ? 0.5 : 0.5);
    g.penC = q * 100 * M.pow(g.m, 0.7143) / (56540 * M.pow(g.cal / 100, 1.0714));
    g.dmg = DMGK[g.ty] * sqrt(g.m) * (g.br || 1) * (g.dk || 1);
    g.fire = FIREK[g.ty];
  }
  var ready = false;
  T.init = function () {
    if (ready) return; ready = true;
    var k, i, d, md;
    for (k in G) { initGun(G[k]); G[k].key = k; buildTable(G[k]); }
    initGun(T.BOMB);
    for (k in TP) { TP[k].v = TP[k].spd * KN; TP[k].key = k; }
    for (k in SH) {
      d = SH[k];
      d.vms = d.v * KN; d.hpMax = Math.max(4, M.pow(d.disp, 0.6667)); d.fcap = 0.28 * d.disp / (d.sub || 1);
      d.sz = d.cat === 'sub' ? 0.4 : clamp(0.3 + d.L / 260 + (d.prop === 'sail' ? 0.2 : 0), 0.35, 1.1);
      d.br = d.L / 2 + 4;
      if (d.prop === 'sail') { d.hs = 30; d.sp = 0.22; }
      else if (d.sh.t === 'boat' || d.sh.t === 'sub' || d.sh.t === 'monitor') { d.hs = 2.5; d.sp = 0.6; }
      else if (d.sh.t === 'cv') { d.hs = 6; d.sp = 0.4; }
      else { d.hs = clamp(4 + d.B * 0.5, 5, 22); d.sp = 0.8; }
      d.fcq = T.FC[d.fc != null ? d.fc : Math.min(d.era, 3)];
      d.gm = [null, null]; d.rm = [0, 0]; d.magX = [];
      for (i = 0; i < d.mounts.length; i++) {
        md = d.mounts[i];
        var s = md.r === 'm' ? 0 : 1, g = G[md.g];
        if (!d.gm[s] || g.cal > G[d.gm[s]].cal) { d.gm[s] = md.g; }
        if (g.rmax > d.rm[s]) d.rm[s] = g.rmax;
        if (md.t && md.r === 'm' && !d.wood) d.magX.push(md.x * d.L);
      }
      if (!d.gm[0] && d.gm[1]) { d.gm[0] = d.gm[1]; d.rm[0] = d.rm[1]; }
      d.reach = Math.max(d.rm[0], d.rm[1]);
      d.strike = d.era === 0 || d.wood ? 1 : 0;
      d.aa = d.aa || [0, 0, 0];
      d.spc = d.prop === 'sail' ? d.L * 2.3 + 30 : d.L * 2.6 + 80;   // station-keeping distance in line ahead
    }
  };

  /* ============================== battle setup =============================================== */
  function newFC() { return { id: -1, ok: 0, re: 0, be: 0, evx: 0, evy: 0, pend: -1, ax: 0, ay: 0, th: 2, R: 0, op: 0 }; }
  function newStats() { return { shots: 0, hits: 0, torps: 0, thits: 0, plost: 0, sunk: 0, lost: 0, bombs: 0, bhits: 0, struck: 0 }; }

  T.newBattle = function (cfg) {
    T.init();
    var S = { tick: 0, rs: cfg.seed | 0, map: { w: cfg.map.w, h: cfg.map.h }, units: [], proj: [], torps: [], planes: [], dcs: [], strikes: [],
      ev: [], over: false, winner: -1, overT: 0, stats: [newStats(), newStats()], lastDmg: 0, maxTick: (cfg.maxTime || 5400) * 10,
      total: [0, 0], alive: [0, 0], nsq: 0 };
    var wd = (cfg.wind ? cfg.wind[0] : 270) * DEG, ws = (cfg.wind ? cfg.wind[1] : 12) * KN;
    S.wind = { from: cfg.wind ? cfg.wind[0] : 270, kn: cfg.wind ? cfg.wind[1] : 12, s: ws, x: -sin(wd), y: cos(wd) };
    S.wind.up = atan2(-S.wind.y, -S.wind.x);            // heading that points straight into the wind
    var vis = T.VIS[cfg.vis || 'day']; S.visK = cfg.vis || 'day'; S.vis = vis.v; S.night = cfg.vis === 'night' ? 1 : 0;
    var cell = Math.max(S.map.w, S.map.h) / 96;
    S.smk = { c: cell, nx: Math.ceil(S.map.w / cell), ny: Math.ceil(S.map.h / cell), d: [], any: 0 };
    for (var i = 0; i < S.smk.nx * S.smk.ny; i++) S.smk.d.push(0);
    var sqBase = 0;
    for (var t = 0; t < 2; t++) {
      var fl = cfg.fleets[t], mx = 0;
      for (i = 0; i < fl.length; i++) { if (!SH[fl[i].k]) continue; mkUnit(S, fl[i], t, sqBase); if ((fl[i].sq | 0) > mx) mx = fl[i].sq | 0; }
      sqBase += mx + 1;
    }
    S.nsq = sqBase;
    S.sq = []; for (i = 0; i < sqBase; i++) S.sq.push([]);
    for (i = 0; i < S.units.length; i++) S.sq[S.units[i].sq].push(i);
    for (i = 0; i < S.units.length; i++) {
      var u = S.units[i], d = SH[u.k];
      S.total[u.team] += d.cost; S.alive[u.team]++;
      if (u.fl) { u.wpx = S.map.w * 0.5; u.wpy = S.map.h * (u.fl < 0 ? 0.1 : 0.9); }
      if (d.air) T.airInit(S, u, d);
    }
    return S;
  };

  function mkUnit(S, e, team, sqBase) {
    var d = SH[e.k], id = S.units.length, i, ms = [];
    for (i = 0; i < d.mounts.length; i++) {
      var md = d.mounts[i];
      ms.push({ a: md.n, ang: md.c * DEG, cd: G[md.g].rl * 0.15 * rnd(S) });
    }
    var st = e.st && d.st.indexOf(e.st) >= 0 ? e.st : d.dst;
    var u = { id: id, k: e.k, team: team, sq: sqBase + (e.sq | 0), x: +e.x, y: +e.y, h: +e.h, v: d.vms * (d.prop === 'sail' ? 0.3 : 0.5), w: 0,
      px: +e.x, py: +e.y, ph: +e.h, dh: +e.h, thr: 0.8, ch: cos(+e.h), shh: sin(+e.h),
      hp: d.hpMax, flood: 0, leak: 0, fire: 0, crew: 1, prop: 1, rud: 0, rudT: 0, fcOk: 1, aaK: 1,
      st: st, fl: e.fl | 0, flDone: 0, wpx: 0, wpy: 0, state: 0, sinkT: 0, tgt: -1, tgt2: -1, ttgt: -1, nav: -1,
      fc: [newFC(), newFC()], m: ms, tn: d.tt ? d.tt.salvos : 0, tcd: 0, evT: 0, evH: 0, hitT: -9999, fireT: -9999, side: 0,
      dep: 0, depCmd: 0, depT: 0, batt: 1, det: -1, smk: 0, smkCd: 0, grap: -1, colT: -999, spar: d.spar ? 1 : 0, lit: 0, ward: -1,
      nm: (id * 7 + team * 3 + (S.rs & 31)) % T.NAMES.length, air: null, dcCd: 0, asw: -1, aswD: 0, exempt: -1, airT: 0 };
    S.units.push(u);
    return u;
  }

  /* ============================== smoke ====================================================== */
  function addSmoke(S, x, y, amt) {
    var k = S.smk, i = Math.floor(x / k.c), j = Math.floor(y / k.c);
    if (i < 0 || j < 0 || i >= k.nx || j >= k.ny) return;
    k.d[j * k.nx + i] += amt; k.any = 1;
  }
  T.addSmoke = addSmoke;
  function stepSmoke(S) {
    var k = S.smk; if (!k.any) return;
    var nx = k.nx, ny = k.ny, d = k.d, o = [], sx = S.wind.x * S.wind.s * 2 / k.c, sy = S.wind.y * S.wind.s * 2 / k.c, i, j, any = 0;
    for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var fx = i - sx, fy = j - sy, i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0, v = 0;
      if (i0 >= 0 && j0 >= 0 && i0 < nx && j0 < ny) v += d[j0 * nx + i0] * (1 - ax) * (1 - ay);
      if (i0 + 1 >= 0 && j0 >= 0 && i0 + 1 < nx && j0 < ny) v += d[j0 * nx + i0 + 1] * ax * (1 - ay);
      if (i0 >= 0 && j0 + 1 >= 0 && i0 < nx && j0 + 1 < ny) v += d[(j0 + 1) * nx + i0] * (1 - ax) * ay;
      if (i0 + 1 >= 0 && j0 + 1 >= 0 && i0 + 1 < nx && j0 + 1 < ny) v += d[(j0 + 1) * nx + i0 + 1] * ax * ay;
      v *= 0.988; if (v < 0.003) v = 0; else any = 1;
      o.push(v);
    }
    k.d = o; k.any = any;
  }
  /* optical thickness of smoke along a sight line; 1 or more = cannot see through */
  function smokeLOS(S, x0, y0, x1, y1) {
    var k = S.smk; if (!k.any) return 0;
    var dx = x1 - x0, dy = y1 - y0, L = sqrt(dx * dx + dy * dy), n = Math.floor(L / k.c) + 1, s = 0, i;
    if (n > 40) n = 40;
    for (i = 1; i < n; i++) {
      var f = i / n, ci = Math.floor((x0 + dx * f) / k.c), cj = Math.floor((y0 + dy * f) / k.c);
      if (ci >= 0 && cj >= 0 && ci < k.nx && cj < k.ny) s += k.d[cj * k.nx + ci];
    }
    return s;
  }

  /* ============================== seeing ===================================================== */
  var lastOp = 0;
  function canSee(S, u, t) {
    var ud = SH[u.k], td = SH[t.k], dx = t.x - u.x, dy = t.y - u.y, d2 = dx * dx + dy * dy, r;
    lastOp = 0;
    if (t.dep > 0) return false;
    r = S.vis * td.sz;
    if (S.vis < 20000) {
      if (S.night) r *= (ud.night || 1);
      r *= 1 + 1.5 * t.fire + (S.tick - t.fireT < 150 ? 0.9 : 0);    // fires and gun flashes give you away
    }
    if (d2 < r * r) { lastOp = smokeLOS(S, u.x, u.y, t.x, t.y); if (lastOp < 1) return true; }
    if (ud.radar) {
      r = td.cat === 'tb' || td.cat === 'sub' ? 9000 : td.cat === 'dd' ? 22000 : 34000;
      if (d2 < r * r) { lastOp = 0; return true; }
    }
    return false;
  }
  T.canSee = canSee;

  /* ============================== movement =================================================== */
  /* Square-rigger polar: fraction of best speed against angle off the wind (0 = head to wind). */
  function sailPolar(a) {
    a = a < 0 ? -a : a;
    if (a < 0.87) return 0.02;                    // inside ~50°: in irons
    if (a < 1.05) return 0.02 + (a - 0.87) * 2.4; // pinching up to 60°
    if (a < 1.57) return 0.45 + (a - 1.05) * 0.77;
    if (a < 2.36) return 0.85 + (a - 1.57) * 0.19;
    return 1 - (a - 2.36) * 0.2;
  }
  T.sailPolar = sailPolar;
  function moveUnit(S, u, d) {
    u.px = u.x; u.py = u.y; u.ph = u.h;
    if (u.state === 3) return;
    var vmax = d.vms * (1 - 0.65 * u.flood), thr = u.thr, dh = u.dh, sail = d.prop === 'sail';
    if (sail) {
      var off = wrap(u.h - S.wind.up);
      vmax *= sailPolar(off) * clamp(S.wind.kn / 15, 0.35, 1.3) * (0.2 + 0.8 * u.prop) * (0.5 + 0.5 * u.crew);
    } else vmax *= u.prop;
    if (u.dep > 0) {
      var sv = d.subm.vs * KN * (u.dep === 2 ? 0.7 : 1) * (u.batt > 0 ? 1 : 0.25);
      if (vmax > sv) vmax = sv;
      var fr = u.v / (d.subm.vs * KN); u.batt -= DT * fr * fr * fr / 3600; if (u.batt < 0) u.batt = 0;
    } else if (d.subm && u.batt < 1) u.batt += DT / 7200;
    if (u.depCmd !== u.dep) { u.depT += DT; if (u.depT > (u.depCmd > u.dep ? 30 : 18)) { u.dep = u.depCmd; u.depT = 0; } } else u.depT = 0;
    if (u.state !== 0 || u.grap >= 0) { thr = 0; }
    if (u.state === 2) vmax *= 0.3;
    var vt = thr * vmax;
    u.v += (vt - u.v) * DT / (vt < u.v ? d.acc * 0.6 : d.acc);
    if (u.v < 0) u.v = 0;
    // helm
    var vturn = u.v > d.vms * 0.25 ? u.v : d.vms * 0.25, wmax = vturn / d.R, wc;
    if (u.state !== 0) wc = 0;
    else if (u.rud !== 0) { wc = u.rud * wmax * 0.55; if (u.rudT > 0 && S.tick > u.rudT) u.rud = 0; }
    else {
      var e = wrap(dh - u.h);
      if (sail && !d.tack) {                       // ships of the line wear round rather than tack
        var a = wrap(u.h - S.wind.up), b = wrap(dh - S.wind.up);
        if (a * b < 0 && (a < 0 ? -a : a) + (b < 0 ? -b : b) < PI && (a < 0 ? -a : a) < 2.4) e = a > 0 ? 1 : -1;
      }
      wc = clamp(e * 0.6, -wmax, wmax);
    }
    u.w += (wc - u.w) * DT / d.rud;
    u.h = wrap(u.h + u.w * DT);
    var tf = u.w / wmax; if (tf < 0) tf = -tf;
    if (tf > 0.3) u.v -= u.v * 0.012 * tf * DT * (d.acc < 40 ? 1.5 : 60 / d.acc);   // speed bleeds off in a hard turn
    u.ch = cos(u.h); u.shh = sin(u.h);
    u.x += u.ch * u.v * DT; u.y += u.shh * u.v * DT;
    if (sail) { u.x += S.wind.x * S.wind.s * 0.025 * DT; u.y += S.wind.y * S.wind.s * 0.025 * DT; }   // leeway
    if (u.x < 0) u.x = 0; else if (u.x > S.map.w) u.x = S.map.w;
    if (u.y < 0) u.y = 0; else if (u.y > S.map.h) u.y = S.map.h;
    if (u.smk > 0 && u.state === 0) { u.smk -= DT; addSmoke(S, u.x - u.ch * d.L * 0.6, u.y - u.shh * d.L * 0.6, 0.075 * DT * (u.v / 12)); }
    if (u.smkCd > 0) u.smkCd -= DT;
    if (u.tcd > 0) u.tcd -= DT * (0.4 + 0.6 * u.crew);
    if (u.dcCd > 0) u.dcCd -= DT;
  }

  /* ============================== fire control =============================================== */
  function solveFC(S, u, d, slot) {
    var fc = u.fc[slot], id = slot === 0 ? u.tgt : u.tgt2, gk = d.gm[slot];
    if (id < 0 || !gk) { fc.id = -1; fc.ok = 0; return; }
    var t = S.units[id], q = d.fcq, g = G[gk], dx = t.x - u.x, dy = t.y - u.y, dist = sqrt(dx * dx + dy * dy);
    var tvx = t.ch * t.v, tvy = t.shh * t.v;
    if (fc.id !== id) {
      fc.id = id; fc.re = gauss(S) * q.i0 * dist; fc.be = gauss(S) * q.i0 * 0.12 * dist;
      fc.evx = tvx * (1 + gauss(S) * 0.25); fc.evy = tvy * (1 + gauss(S) * 0.25); fc.pend = -1;
    }
    fc.ok = canSee(S, u, t) ? 1 : 0; fc.op = lastOp;
    var tau = q.tau; if (slot === 1 || dist < 3500) { var tq = 3 + dist / 800; if (tq < tau) tau = tq; }      // close in, the layers track a jinking boat by eye
    var a = 0.5 / tau; if (a > 1) a = 1;
    fc.evx += (tvx - fc.evx) * a; fc.evy += (tvy - fc.evy) * a;
    if (fc.pend >= 0 && S.tick >= fc.pend) {          // fall of shot observed: walk the salvoes on
      fc.re = fc.re * 0.45 + gauss(S) * q.fl * dist; fc.be = fc.be * 0.45 + gauss(S) * q.fl * 0.15 * dist; fc.pend = -1;
    }
    var man = (u.w < 0 ? -u.w : u.w) + (t.w < 0 ? -t.w : t.w);
    if (man > 0.004) fc.re += gauss(S) * man * dist * 0.12;   // helm over on either ship upsets the plot
    var R = dist > g.rmax ? g.rmax : dist, tof = lookup(g, R).tof, px = t.x + fc.evx * tof, py = t.y + fc.evy * tof;
    dx = px - u.x; dy = py - u.y; dist = sqrt(dx * dx + dy * dy);
    tof = lookup(g, dist > g.rmax ? g.rmax : dist).tof; px = t.x + fc.evx * tof; py = t.y + fc.evy * tof;
    dx = px - u.x; dy = py - u.y; dist = sqrt(dx * dx + dy * dy); if (dist < 1) dist = 1;
    var ux = dx / dist, uy = dy / dist;
    fc.ax = px + ux * fc.re - uy * fc.be; fc.ay = py + uy * fc.re + ux * fc.be; fc.R = dist;
    var th = SH[t.k].H * 0.5; fc.th = th > 4 ? 4 : th < 0.4 ? 0.4 : th;
  }

  function lineOfFireClear(S, u, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy, i, o, f, px, py, r;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team !== u.team || o.id === u.id || o.state > 1 || o.dep > 0) continue;
      f = ((o.x - x0) * dx + (o.y - y0) * dy) / L2; if (f < 0.03 || f > 0.97) continue;
      px = x0 + dx * f - o.x; py = y0 + dy * f - o.y; r = SH[o.k].L * 0.5 + 8;
      if (px * px + py * py < r * r) return false;
    }
    return true;
  }

  T.lofClear = lineOfFireClear;

  function fireMount(S, u, d, md, ms, g, fc, mx, my, brg, R) {
    var s = lookup(g, R), ft = s.ft < 0.02 ? 0.02 : s.ft, ex = fc.th / ft, i, n, j;
    if (ex > 400) ex = 400;
    if (!g.elMin) s = lookup(g, R + ex > g.rmax ? g.rmax : R + ex);
    if (s.zm < 40 && !lineOfFireClear(S, u, mx, my, fc.ax, fc.ay)) { ms.cd = 2 + rnd(S) * 3; return; }
    var el = s.el, tof = s.tof, disp = g.sg * 0.001 * (1 + 2 * u.flood) * (u.fcOk ? 1 : 1.7) * (1.5 - 0.5 * u.crew) * (1 + 1.5 * fc.op);
    var wr = u.w < 0 ? -u.w : u.w; disp *= 1 + wr * 25;
    if (g.cal < 160 && fc.id >= 0 && SH[S.units[fc.id].k].cat === 'tb') disp *= d.cat === 'dd' ? 0.55 : 0.7;      // quick-firers are the anti-torpedo-boat battery; destroyers exist for it
    n = md.bat ? ms.a : (ms.a < md.n ? ms.a : md.n);
    var side = md.c > 0 ? 1 : md.c < 0 ? -1 : 0;
    for (j = 0; j < n; j++) {
      var ox = mx, oy = my;
      if (md.bat) { var along = ((n > 1 ? j / (n - 1) : 0.5) - 0.5) * 0.78 * d.L; ox = u.x + u.ch * along - u.shh * side * d.B * 0.5; oy = u.y + u.shh * along + u.ch * side * d.B * 0.5; }
      var az = brg + gauss(S) * disp, e2 = el + gauss(S) * disp * 0.7, v = g.mv * (1 + gauss(S) * 0.003), vh = v * cos(e2);
      S.proj.push({ x: ox, y: oy, z: g.h0, vx: vh * cos(az), vy: vh * sin(az), vz: v * sin(e2), g: g.key, team: u.team, own: u.id, age: 0, b: 0, px: ox, py: oy, pz: g.h0 });
    }
    ms.cd = g.rl * (0.94 + 0.12 * rnd(S));
    u.fireT = S.tick;
    S.stats[u.team].shots += n;
    if (fc.pend < 0) fc.pend = S.tick + Math.floor(tof * 10) + 15;
    S.ev.push(['f', mx, my, brg, g.cal, g.bp ? 1 : 0, n, md.bat ? d.L : 0, u.h, u.id]);
    if (g.bp) addSmoke(S, mx, my, 0.022 * n * (g.cal / 150) * (62 / S.smk.c) * (62 / S.smk.c));
  }

  function weapons(S, u, d) {
    if (u.dep > 0 || d.mounts.length === 0) return;
    if ((S.tick + u.id) % 5 === 0) { solveFC(S, u, d, 0); solveFC(S, u, d, 1); }
    var f0 = u.fc[0], f1 = u.fc[1], any = (f0.id >= 0 && f0.ok) || (f1.id >= 0 && f1.ok), i, md, ms, g, fc;
    var rate = DT * (0.35 + 0.65 * u.crew) * (u.fire > 0.6 ? 0.6 : 1) * (0.55 + 0.45 * clamp(u.hp / d.hpMax, 0, 1));
    for (i = 0; i < d.mounts.length; i++) {
      ms = u.m[i]; if (ms.a <= 0) continue;
      if (ms.cd > 0) ms.cd -= rate;
      md = d.mounts[i];
      if (!any) { if (md.tr > 0) { var back = wrap(md.c * DEG - ms.ang), st0 = md.tr * DEG * DT * 0.5; ms.ang += clamp(back, -st0, st0); } continue; }
      fc = md.r === 'm' ? f0 : f1;
      if (fc.id < 0 || !fc.ok) { fc = md.r === 'm' ? f1 : f0; if (fc.id < 0 || !fc.ok) continue; }
      g = G[md.g];
      var mx = u.x + u.ch * md.x * d.L - u.shh * (md.y || 0) * d.B, my = u.y + u.shh * md.x * d.L + u.ch * (md.y || 0) * d.B;
      var dx = fc.ax - mx, dy = fc.ay - my, R = sqrt(dx * dx + dy * dy), brg = atan2(dy, dx), rel = wrap(brg - u.h), inArc, da;
      if (md.both) { da = (rel < 0 ? -rel : rel) - md.c * DEG; inArc = (da < 0 ? -da : da) <= md.w * DEG; }
      else { da = wrap(rel - md.c * DEG); inArc = (da < 0 ? -da : da) <= md.w * DEG; }
      var aligned = inArc;
      if (md.tr > 0) {
        var want = inArc ? rel : md.c * DEG, dl = wrap(want - ms.ang), stp = md.tr * DEG * DT;
        ms.ang = wrap(ms.ang + clamp(dl, -stp, stp));
        aligned = inArc && (dl < 0 ? -dl : dl) < 0.03;
      }
      if (aligned && ms.cd <= 0 && R <= g.rmax && R >= g.rmin) {
        // secondaries and small guns do not waste shells on armour they cannot mark at long range
        fireMount(S, u, d, md, ms, g, fc, mx, my, brg, R);
      }
    }
  }

  /* ============================== projectiles and hits ======================================= */
  var hT = 0, hFace = 0;
  function slab(px, py, pz, dx, dy, dz, hx, hy, z0, z1) {
    var tmin = 0, tmax = 1, face = -1, inv, t1, t2, tt;
    if (dx > 1e-9 || dx < -1e-9) { inv = 1 / dx; t1 = (-hx - px) * inv; t2 = (hx - px) * inv; if (t1 > t2) { tt = t1; t1 = t2; t2 = tt; } if (t1 > tmin) { tmin = t1; face = 0; } if (t2 < tmax) tmax = t2; }
    else if (px < -hx || px > hx) return false;
    if (dy > 1e-9 || dy < -1e-9) { inv = 1 / dy; t1 = (-hy - py) * inv; t2 = (hy - py) * inv; if (t1 > t2) { tt = t1; t1 = t2; t2 = tt; } if (t1 > tmin) { tmin = t1; face = 1; } if (t2 < tmax) tmax = t2; }
    else if (py < -hy || py > hy) return false;
    if (dz > 1e-9 || dz < -1e-9) { inv = 1 / dz; t1 = (z0 - pz) * inv; t2 = (z1 - pz) * inv; if (t1 > t2) { tt = t1; t1 = t2; t2 = tt; } if (t1 > tmin) { tmin = t1; face = 2; } if (t2 < tmax) tmax = t2; }
    else if (pz < z0 || pz > z1) return false;
    if (tmin > tmax || face < 0) return false;
    hT = tmin; hFace = face; return true;
  }

  function kill(S, u, why) {
    if (u.state >= 2) return;
    var d = SH[u.k], was = u.state;
    u.state = 2; u.sinkT = 25 + d.L * 0.35; u.grap = -1;
    if (was === 0) { S.alive[u.team]--; }
    S.stats[u.team].sunk++; if (was === 0) S.stats[u.team].lost += d.cost;
    S.ev.push(['m', u.id, why]);
  }
  T.kill = kill;
  function strike(S, u) {
    if (u.state !== 0) return;
    var d = SH[u.k];
    u.state = 1; S.alive[u.team]--; S.stats[u.team].struck++; S.stats[u.team].lost += d.cost; u.grap = -1;
    S.ev.push(['m', u.id, 'struck']);
  }
  function explode(S, u) {
    var d = SH[u.k], i, o, dx, dy, r, od;
    S.ev.push(['x', u.x, u.y, d.L]);
    u.hp = 0; kill(S, u, 'blew'); u.sinkT = 8;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.id === u.id || o.state > 1) continue;
      dx = o.x - u.x; dy = o.y - u.y; r = sqrt(dx * dx + dy * dy) - d.L * 0.5; if (r > 260) continue;
      od = SH[o.k]; if (r < 0) r = 0;
      o.hp -= od.hpMax * 0.22 * (1 - r / 260) * (od.wood ? 1 : 0.3); if (od.wood) o.fire = clamp(o.fire + 0.35 * (1 - r / 260), 0, 1);
      o.hitT = S.tick; if (o.hp <= 0) kill(S, o, 'sunk');
    }
  }
  T.explode = explode;

  /* Hits that do not get through the armour wreck upperworks and men but cannot sink the ship:
   * they stop counting once she is a gutted hulk at 40 % (steel) of her structure. */
  function scuff(u, d, dmg) {
    var floor = d.hpMax * (d.wood ? 0.12 : 0.4);
    if (u.hp > floor) { u.hp -= dmg; if (u.hp < floor) u.hp = floor; }
  }
  function hitShip(S, p, g, u, d, face, lx, hz, cosObl, v, team) {
    var st = S.stats[team], he = g.ty === 'he' || g.ty === 'bshell', arm, pen, dmg = g.dmg, r, i;
    if (g.cal < 130) { r = g.cal / (M.pow(d.disp, 0.3333) * 6); if (r < 1) dmg *= r < 0.12 ? 0.12 : r; }      // pop-guns do little to a big hull
    if (g.ty === 'bomb') st.bhits++; else st.hits++;
    u.hitT = S.tick; S.lastDmg = S.tick;
    if (face === 3) {                                    // masts and upperworks
      if (d.prop === 'sail') u.prop = clamp(u.prop - dmg / d.hpMax * 2.6, 0, 1);
      else {
        scuff(u, d, dmg * 0.25); if (rnd(S) < 0.07) u.fcOk = 0; u.aaK *= 0.96;
        if (rnd(S) < g.fire * 0.5) u.fire = clamp(u.fire + dmg / d.hpMax * 1.5 + 0.02, 0, 1);
        if (d.prop === 'coal' && rnd(S) < 0.1) u.prop = clamp(u.prop - 0.04, 0.3, 1);
      }
      u.crew = clamp(u.crew - dmg / d.hpMax * 0.12, 0, 1);
      S.ev.push(['h', p.x, p.y, g.cal, 0, u.id]);
      if (u.hp <= 0) kill(S, u, 'sunk');
      return;
    }
    if (face === 2) arm = d.deck; else if (face === 1) arm = hz < d.H * 0.55 ? d.belt : d.belt * 0.4; else arm = d.belt * (d.wood ? 0.45 : 0.35);
    var eff = arm / (cosObl < 0.15 ? 0.15 : cosObl), ric = cosObl < 0.26 && arm > g.cal * 0.05;
    pen = he ? g.cal / (g.ty === 'he' ? 6 : 8) : g.penC * M.pow(v, 1.4286);
    var through = !ric && pen > eff, flam = d.wood ? (he ? 1.6 : 1) : d.air ? 1.3 : 0.5;
    if (through) {
      var rake = 1;
      if (g.ty === 'ap' && eff < g.cal * 0.09) dmg *= 0.3;           // too little steel to trip the fuze: clean through
      if (g.ty === 'ball' && !d.wood) dmg *= 0.4;
      if (face === 0 && d.wood) { rake = 2.4; dmg *= rake; }          // raked: the shot travels the length of the gun deck
      u.hp -= dmg;
      u.crew = clamp(u.crew - dmg / d.hpMax * (d.wood ? 0.8 : 0.35), 0, 1);
      if (face !== 2 && (hz < 1.5 + d.H * 0.12 || rnd(S) < 0.2)) u.leak += dmg * 0.02;
      if (g.ty === 'bomb' && rnd(S) < 0.3) u.leak += dmg * 0.01;
      if (rnd(S) < g.fire * flam) u.fire = clamp(u.fire + dmg / d.hpMax * (d.wood && he ? 5 : 2.5) + 0.03, 0, 1);
      if (!d.wood || d.prop !== 'sail') { if ((lx < 0 ? -lx : lx) < d.L * 0.2 && rnd(S) < 0.13) u.prop = clamp(u.prop - clamp(dmg / d.hpMax * 4, 0.05, 0.5), 0, 1); }
      if (lx < -d.L * 0.4 && rnd(S) < 0.1 && d.prop !== 'sail') { u.rud = rnd(S) < 0.5 ? 1 : -1; u.rudT = rnd(S) < 0.3 ? 0 : S.tick + 600 + Math.floor(rnd(S) * 1800); }
      if (d.magX.length && g.cal >= 150 && g.ty !== 'he') {
        for (i = 0; i < d.magX.length; i++) if ((r = lx - d.magX[i], (r < 0 ? -r : r)) < d.L * 0.06) {
          if (rnd(S) < 0.07 * (d.mag || 1)) { S.ev.push(['h', p.x, p.y, g.cal, 1, u.id]); explode(S, u); return; } break;
        }
      }
      if (d.air && u.air && g.ty === 'bomb') T.deckHit(S, u, d, dmg);
    } else {
      r = he ? 0.35 : g.ty === 'ball' ? (d.wood ? 0.15 : 0.03) : 0.1;
      if (g.rack && !d.wood) { u.hp -= dmg * 0.22; if (rnd(S) < 0.25) u.leak += dmg * 0.006; }      // racking: heavy slow shot that cannot pierce still starts plates and bolts
      else scuff(u, d, dmg * r);
      u.crew = clamp(u.crew - dmg * r / d.hpMax * 0.3, 0, 1);
      if (he && rnd(S) < g.fire * 0.6 * flam) u.fire = clamp(u.fire + dmg / d.hpMax + 0.02, 0, 1);
      if (he) { if (rnd(S) < 0.05) u.fcOk = 0; u.aaK *= 0.97; }
      if (g.ty === 'bomb') { u.aaK *= 0.85; if (d.air && u.air) T.deckHit(S, u, d, dmg * 0.5); if (rnd(S) < 0.25) u.fcOk = 0; }
    }
    // guns knocked out
    if (d.mounts.length && rnd(S) < (through || he ? 0.22 : 0.05)) {
      var best = -1, bd = 1e9, md, side = p.sideY || 0;
      for (i = 0; i < d.mounts.length; i++) {
        md = d.mounts[i]; if (u.m[i].a <= 0) continue;
        if (md.bat && side !== 0 && (md.c > 0 ? 1 : -1) !== side) continue;
        r = md.bat ? rnd(S) * d.L * 0.2 : lx - md.x * d.L; if (r < 0) r = -r;
        if (r < bd) { bd = r; best = i; }
      }
      if (best >= 0 && bd < d.L * 0.22) {
        md = d.mounts[best];
        if (md.t && d.tur) { if (!he && pen > d.tur) u.m[best].a = 0; else u.m[best].cd += 25; }
        else if (md.bat) u.m[best].a -= 1; else u.m[best].a = 0;
      }
    }
    S.ev.push(['h', p.x, p.y, g.cal, through ? 1 : 0, u.id]);
    if (u.hp <= 0) kill(S, u, 'sunk');
  }

  function boxHit(S, p, g, u, d, x0, y0, z0) {
    var c = u.ch, s = u.shh, ax = x0 - u.x, ay = y0 - u.y, bx = p.x - u.x, by = p.y - u.y;
    var lx0 = ax * c + ay * s, ly0 = -ax * s + ay * c, lx1 = bx * c + by * s, ly1 = -bx * s + by * c;
    var dx = lx1 - lx0, dy = ly1 - ly0, dz = p.z - z0, v, lx, hz, cosO, f;
    if (slab(lx0, ly0, z0, dx, dy, dz, d.L * 0.47, d.B * 0.45, -1, d.H)) {
      v = sqrt(dx * dx + dy * dy + dz * dz) / DT; lx = lx0 + dx * hT; hz = z0 + dz * hT;
      f = hFace === 0 ? dx : hFace === 1 ? dy : dz; if (f < 0) f = -f; cosO = f / (v * DT);
      p.sideY = (ly0 + dy * hT) > 0 ? 1 : -1;
      p.x = x0 + (p.x - x0) * hT; p.y = y0 + (p.y - y0) * hT;
      hitShip(S, p, g, u, d, hFace, lx, hz, cosO, v, p.team);
      return true;
    }
    if (d.hs > 0 && slab(lx0, ly0, z0, dx, dy, dz, d.L * 0.32, d.B * 0.42, d.H, d.H + d.hs)) {
      if (rnd(S) > d.sp) return false;
      v = sqrt(dx * dx + dy * dy + dz * dz) / DT;
      p.x = x0 + (p.x - x0) * hT; p.y = y0 + (p.y - y0) * hT;
      hitShip(S, p, g, u, d, 3, lx0 + dx * hT, z0 + dz * hT, 1, v, p.team);
      return true;
    }
    return false;
  }

  function stepProjectiles(S) {
    var P = S.proj, U = S.units, n = P.length, nu = U.length, i, j, p, g, u, d, k = 0, x0, y0, z0, dx, dy, rr, dead, v;
    for (i = 0; i < n; i++) {
      p = P[i]; g = p.g === 'bomb' ? T.BOMB : G[p.g];
      x0 = p.x; y0 = p.y; z0 = p.z; p.px = x0; p.py = y0; p.pz = z0;
      v = sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
      var kk = g.k * dragMult(g, v) * rho(p.z) * v * DT; if (kk > 0.5) kk = 0.5;
      p.vx -= p.vx * kk; p.vy -= p.vy * kk; p.vz -= p.vz * kk + GRAV * DT;
      p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT; p.age++;
      dead = false;
      if (p.z < 60 || z0 < 60) {
        for (j = 0; j < nu; j++) {
          u = U[j]; if (u.state > 1 || u.dep > 0) continue;
          if (u.id === p.own && p.age < 10) continue;
          dx = p.x - u.x; dy = p.y - u.y; d = SH[u.k]; rr = d.br + v * DT;
          if (dx * dx + dy * dy > rr * rr) continue;
          if (boxHit(S, p, g, u, d, x0, y0, z0)) { dead = true; break; }
        }
      }
      if (!dead && p.z <= 0) {
        var f = z0 / (z0 - p.z), ix = x0 + (p.x - x0) * f, iy = y0 + (p.y - y0) * f, vh = sqrt(p.vx * p.vx + p.vy * p.vy);
        if (g.sph && g.ty === 'ball' && p.b < 2 && -p.vz < vh * 0.13 && vh > 110) {   // round shot skips off the sea at a grazing angle
          p.z = 0.05; p.vz = -p.vz * 0.45; p.vx *= 0.7; p.vy *= 0.7; p.b++;
          S.ev.push(['s', ix, iy, g.cal * 0.5]);
        } else {
          S.ev.push(['s', ix, iy, g.cal]);
          if (g.ty === 'bomb') {                                                     // near miss: the mining effect
            for (j = 0; j < nu; j++) {
              u = U[j]; if (u.state > 1 || u.dep === 2) continue; d = SH[u.k];
              dx = ix - u.x; dy = iy - u.y; rr = d.L * 0.5 + 25;
              if (dx * dx + dy * dy < rr * rr) { var lyy = -dx * u.shh + dy * u.ch; if ((lyy < 0 ? -lyy : lyy) < d.B * 0.5 + 18) { u.leak += 0.6 * (1 - (d.tds || 0)); u.hp -= 6; u.hitT = S.tick; S.lastDmg = S.tick; if (u.hp <= 0) kill(S, u, 'sunk'); } }
            }
          }
          dead = true;
        }
      }
      if (p.age > 2500) dead = true;
      if (!dead) P[k++] = p;
    }
    P.length = k;
  }

  /* ============================== torpedoes ================================================== */
  /* Torpedo triangle: where to point a straight-runner of speed vt so it meets a target holding course. */
  var TS = { brg: 0, run: 0, t: 0, ok: false };
  function torpSolve(ux, uy, t, vt, evx, evy) {
    var px = t.x - ux, py = t.y - uy, vx = evx, vy = evy, a = vx * vx + vy * vy - vt * vt, b = 2 * (px * vx + py * vy), c = px * px + py * py, tt;
    TS.ok = false;
    if (a > -1e-6 && a < 1e-6) { if (b >= 0) return TS; tt = -c / b; }
    else { var disc = b * b - 4 * a * c; if (disc < 0) return TS; var sq = sqrt(disc), t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a); tt = t1 > 0 && (t1 < t2 || t2 <= 0) ? t1 : t2; if (tt <= 0) return TS; }
    TS.t = tt; TS.run = vt * tt; TS.brg = atan2(py + vy * tt, px + vx * tt); TS.ok = true;
    return TS;
  }
  T.torpSolve = torpSolve;
  T.TSOL = function () { return TS; };
  function spawnTorp(S, x, y, h, key, team, own, air) {
    var tp = TP[key];
    S.torps.push({ x: x, y: y, px: x, py: y, h: h, c: cos(h), s: sin(h), v: tp.v, run: 0, max: tp.rng, k: key, team: team, own: own, air: air ? 1 : 0 });
    S.stats[team].torps++;
  }
  T.spawnTorp = spawnTorp;
  T.launchTorps = function (S, u, d, t, brg) {
    var tt = d.tt, tp = TP[tt.t], n = tt.n, dx = t.x - u.x, dy = t.y - u.y, R = sqrt(dx * dx + dy * dy), i;
    var sp = n > 1 ? clamp(1.6 * SH[t.k].L / (R * (n - 1)), 0.012, 0.05) : 0;
    for (i = 0; i < n; i++) {
      var h = brg + (i - (n - 1) / 2) * sp + gauss(S) * 0.006;
      spawnTorp(S, u.x + u.ch * d.L * 0.3, u.y + u.shh * d.L * 0.3, h, tt.t, u.team, u.id, 0);
    }
    u.tn--; u.tcd = tt.rl > 0 ? tt.rl : 1e9;
    if (u.tn <= 0) u.tcd = 1e9;
    if (u.dep > 0 && tp.wake > 500) u.det = S.tick + 600;
    S.ev.push(['l', u.x, u.y, n]);
  };
  function torpHit(S, u, d, wh, lx, team) {
    var eff = wh * (1 - (d.tds || 0));
    u.flood += eff * 5 / d.fcap; u.leak += eff * 0.06; u.hp -= eff * 0.12;
    u.crew = clamp(u.crew - 0.05, 0, 1);
    if (lx < -d.L * 0.36 && rnd(S) < 0.4) { u.rud = rnd(S) < 0.5 ? 1 : -1; u.rudT = 0; u.prop = clamp(u.prop - 0.35, 0, 1); }
    else if ((lx < 0 ? -lx : lx) < d.L * 0.2 && rnd(S) < 0.3) u.prop = clamp(u.prop - 0.3, 0, 1);
    u.hitT = S.tick; S.lastDmg = S.tick; S.stats[team].thits++;
    if (d.magX.length && rnd(S) < 0.05 * (d.mag || 1) * (1 - (d.tds || 0))) { explode(S, u); return; }
    if (d.wood && rnd(S) < 0.25) { explode(S, u); return; }
    if (u.hp <= 0 || u.flood >= 1) kill(S, u, 'torp');
  }
  T.torpHit = torpHit;
  function stepTorps(S) {
    var A = S.torps, U = S.units, n = A.length, k = 0, i, j, t, u, d, tp, dx, dy, lx, ly, dead;
    for (i = 0; i < n; i++) {
      t = A[i]; t.px = t.x; t.py = t.y;
      t.x += t.c * t.v * DT; t.y += t.s * t.v * DT; t.run += t.v * DT; dead = t.run > t.max;
      if (!dead && t.run > 110) {
        for (j = 0; j < U.length; j++) {
          u = U[j]; if (u.state > 1 || u.dep > 0) continue; d = SH[u.k]; if (d.T < 2) continue;
          dx = t.x - u.x; dy = t.y - u.y; if (dx * dx + dy * dy > d.br * d.br) continue;
          lx = dx * u.ch + dy * u.shh; ly = -dx * u.shh + dy * u.ch;
          if (lx > -d.L * 0.48 && lx < d.L * 0.48 && ly > -d.B * 0.5 && ly < d.B * 0.5) {
            tp = TP[t.k];
            if (rnd(S) < tp.dud) S.ev.push(['s', t.x, t.y, 120]);
            else { S.ev.push(['t', t.x, t.y, tp.wh]); torpHit(S, u, d, tp.wh, lx, t.team); }
            dead = true; break;
          }
        }
      }
      if (!dead) A[k++] = t;
    }
    A.length = k;
  }

  /* depth charges */
  function stepDCs(S) {
    var A = S.dcs, k = 0, i, j, c, u, d, dx, dy, r;
    for (i = 0; i < A.length; i++) {
      c = A[i]; c.t -= DT;
      if (c.t > 0) { A[k++] = c; continue; }
      S.ev.push(['d', c.x, c.y]);
      for (j = 0; j < S.units.length; j++) {
        u = S.units[j]; if (u.team === c.team || u.state > 1 || u.dep === 0) continue;
        dx = u.x - c.x; dy = u.y - c.y; r = sqrt(dx * dx + dy * dy); if (r > 95) continue;
        d = SH[u.k];
        if (r < 28) u.hp -= d.hpMax * (0.45 + rnd(S) * 0.7); else if (r < 60) { u.hp -= d.hpMax * (0.12 + rnd(S) * 0.2); u.leak += 0.5; } else u.hp -= d.hpMax * 0.04;
        u.hitT = S.tick; S.lastDmg = S.tick; u.det = S.tick + 400;
        if (u.hp <= 0) kill(S, u, 'dc');
      }
    }
    A.length = k;
  }

  /* ============================== collisions, ramming, boarding ============================== */
  var cpx = 0, cpy = 0, cqx = 0, cqy = 0, cta = 0, ctb = 0;
  function ptSeg(px, py, ax, ay, bx, by) {     // closest point on segment a-b to p; returns squared distance, param in cta
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t; cta = t;
    var qx = ax + dx * t - px, qy = ay + dy * t - py; cqx = ax + dx * t; cqy = ay + dy * t;
    return qx * qx + qy * qy;
  }
  function collide(S) {
    var U = S.units, n = U.length, i, j, a, b, da, db, dx, dy, rr;
    for (i = 0; i < n; i++) {
      a = U[i]; if (a.state > 1 || a.dep === 2) continue; da = SH[a.k];
      for (j = i + 1; j < n; j++) {
        b = U[j]; if (b.state > 1 || b.dep === 2) continue; db = SH[b.k];
        dx = b.x - a.x; dy = b.y - a.y; rr = da.br + db.br;
        if (dx * dx + dy * dy > rr * rr) continue;
        var ha = da.L * 0.5 - da.B * 0.5, hb = db.L * 0.5 - db.B * 0.5;
        var a0x = a.x - a.ch * ha, a0y = a.y - a.shh * ha, a1x = a.x + a.ch * ha, a1y = a.y + a.shh * ha;
        var b0x = b.x - b.ch * hb, b0y = b.y - b.shh * hb, b1x = b.x + b.ch * hb, b1y = b.y + b.shh * hb;
        // closest approach of the two keel lines: test the four endpoints against the other segment
        var best = 1e18, d2, pax = 0, pay = 0, pbx = 0, pby = 0, ta = 0, tb = 0;
        d2 = ptSeg(a0x, a0y, b0x, b0y, b1x, b1y); if (d2 < best) { best = d2; pax = a0x; pay = a0y; pbx = cqx; pby = cqy; ta = 0; tb = cta; }
        d2 = ptSeg(a1x, a1y, b0x, b0y, b1x, b1y); if (d2 < best) { best = d2; pax = a1x; pay = a1y; pbx = cqx; pby = cqy; ta = 1; tb = cta; }
        d2 = ptSeg(b0x, b0y, a0x, a0y, a1x, a1y); if (d2 < best) { best = d2; pbx = b0x; pby = b0y; pax = cqx; pay = cqy; tb = 0; ta = cta; }
        d2 = ptSeg(b1x, b1y, a0x, a0y, a1x, a1y); if (d2 < best) { best = d2; pbx = b1x; pby = b1y; pax = cqx; pay = cqy; tb = 1; ta = cta; }
        var rsum = da.B * 0.5 + db.B * 0.5;
        if (best >= rsum * rsum) continue;
        var dist = sqrt(best), nx, ny;
        if (dist > 0.01) { nx = (pbx - pax) / dist; ny = (pby - pay) / dist; } else { nx = -a.shh; ny = a.ch; }
        contact(S, a, b, da, db, nx, ny, rsum - dist, ta, tb);
      }
    }
  }
  function contact(S, a, b, da, db, nx, ny, depth, ta, tb) {
    var ma = da.disp, mb = db.disp, fa = mb / (ma + mb), fb = ma / (ma + mb);
    a.x -= nx * depth * fa; a.y -= ny * depth * fa; b.x += nx * depth * fb; b.y += ny * depth * fb;
    var vax = a.ch * a.v, vay = a.shh * a.v, vbx = b.ch * b.v, vby = b.shh * b.v, vn = (vax - vbx) * nx + (vay - vby) * ny;
    var enemy = a.team !== b.team && a.state === 0 && b.state === 0;
    if (enemy) {
      // spar torpedoes and fire ships do their work on contact
      if (a.spar) sparHit(S, a, b, db); else if (b.spar) sparHit(S, b, a, da);
      if (da.fireship && a.lit) foul(S, a, b, db); else if (db.fireship && b.lit) foul(S, b, a, da);
      if (a.grap < 0 && b.grap < 0 && (a.st === 'board' || b.st === 'board') && da.era <= 1 && db.era <= 1 && !da.fireship && !db.fireship && vn < 4 && a.dep === 0 && b.dep === 0) {
        a.grap = b.id; b.grap = a.id; S.ev.push(['m', a.st === 'board' ? a.id : b.id, 'grapple']);
      }
    }
    if (a.fire > 0.5 && db.wood && b.fire < a.fire * 0.5 && rnd(S) < 0.01) b.fire += 0.1;
    if (b.fire > 0.5 && da.wood && a.fire < b.fire * 0.5 && rnd(S) < 0.01) a.fire += 0.1;
    if (vn > 2 && S.tick - a.colT > 40 && S.tick - b.colT > 40) {
      a.colT = S.tick; b.colT = S.tick;
      var E = 0.5 * (ma * mb / (ma + mb)) * 1000 * vn * vn / 1e6;      // MJ in the crunch
      if (a.team === b.team) E *= 0.3;                                  // consorts see it coming and take it as a glancing blow
      // whose stem is doing the hitting?
      var aBow = ta > 0.92 && (a.ch * nx + a.shh * ny) > 0.5, bBow = tb > 0.92 && (b.ch * -nx + b.shh * -ny) > 0.5;
      ramDamage(S, a, b, da, db, E, aBow && !(bBow && db.ramBow && !da.ramBow), tb);
      ramDamage(S, b, a, db, da, E, bBow && !(aBow && da.ramBow && !db.ramBow), ta);
      S.ev.push(['c', (a.x + b.x) / 2, (a.y + b.y) / 2, E]);
      a.v *= aBow ? 0.45 : 0.8; b.v *= bBow ? 0.45 : 0.8;
    } else if (vn > 0) { a.v *= 0.995; b.v *= 0.995; }
  }
  /* r rams v if isBow; otherwise r merely takes its share of a glancing blow */
  function ramDamage(S, r, v, rd, vd, E, isBow, tv) {
    var ratio = clamp(rd.disp / vd.disp, 0.05, 1), k = isBow ? (rd.ramBow ? 1.6 : 0.5) : 0.06;
    var subK = v.dep === 1 ? 3 : 1;
    var fl = E * 40 * k * ratio * subK / vd.fcap;
    if (fl > 0.002) {
      v.flood += fl * 0.5; v.leak += fl * 0.5 * vd.fcap / 100; v.hp -= vd.hpMax * fl * 0.3; v.hitT = S.tick; S.lastDmg = S.tick;
      if (isBow) { var self = E * 40 * (rd.ramBow ? 0.07 : 0.3) * clamp(vd.disp / rd.disp, 0.05, 1) / rd.fcap; r.flood += self * 0.6; r.hp -= rd.hpMax * self * 0.3; if (rd.wood) r.prop = clamp(r.prop - 0.1, 0, 1); }
      if (v.hp <= 0 || v.flood >= 1) kill(S, v, 'ram');
      if (r.hp <= 0 || r.flood >= 1) kill(S, r, 'ram');
    }
  }
  function sparHit(S, a, b, db) {
    var wh = SH[a.k].sparWh || TP.spar.wh;
    a.spar = 0;
    if (rnd(S) < TP.spar.dud) { S.ev.push(['s', a.x, a.y, 100]); }
    else { S.ev.push(['t', a.x, a.y, wh]); S.stats[a.team].torps++; torpHit(S, b, db, wh, 0, a.team); }
    if (wh > 100 || rnd(S) < 0.6) kill(S, a, 'sunk');
  }
  function foul(S, a, b, db) {
    if (b.fire < 0.9) b.fire = clamp(b.fire + (db.wood ? 0.04 : 0.002), 0, 1);
    b.hitT = S.tick; S.lastDmg = S.tick; a.v *= 0.9;
  }
  function boarding(S, u, d) {
    var o = S.units[u.grap];
    if (!o || o.state !== 0 || o.grap !== u.id) { u.grap = -1; return; }
    if (u.id > o.id) return;                       // each pair fights once per second
    var od = SH[o.k], A = u.crew * d.crew, B = o.crew * od.crew;
    var la = B * 0.011 * (0.5 + rnd(S)), lb = A * 0.011 * (0.5 + rnd(S));
    u.crew = clamp(u.crew - la / d.crew, 0, 1); o.crew = clamp(o.crew - lb / od.crew, 0, 1);
    S.lastDmg = S.tick;
    A = u.crew * d.crew; B = o.crew * od.crew;
    if (A < B * 0.3 || u.crew < 0.12) capture(S, u, o, od);
    else if (B < A * 0.3 || o.crew < 0.12) capture(S, o, u, d);
  }
  function capture(S, prize, captor, cd) {
    var pd = SH[prize.k];
    S.alive[prize.team]--; S.stats[prize.team].struck++; S.stats[prize.team].lost += pd.cost;
    prize.team = captor.team; S.alive[prize.team]++;
    var men = Math.min(captor.crew * cd.crew * 0.35, pd.crew * 0.4);
    captor.crew = clamp(captor.crew - men / cd.crew, 0, 1); prize.crew = clamp(men / pd.crew, 0.1, 1);
    prize.grap = -1; captor.grap = -1; prize.tgt = -1; prize.tgt2 = -1; prize.nav = -1; prize.fc[0].id = -1; prize.fc[1].id = -1;
    prize.st = 'charge'; prize.fl = 0;
    S.sq.push([prize.id]); prize.sq = S.sq.length - 1;
    S.ev.push(['m', prize.id, 'taken']);
  }

  /* ============================== fire, flooding, morale ===================================== */
  function upkeep(S, u, d) {       // once a second
    if (u.state === 2) { u.sinkT -= 1; if (u.sinkT <= 0) u.state = 3; return; }
    if (u.state === 1) { u.strT = (u.strT || 0) + 1; if (u.strT > 22) { kill(S, u, 'scuttled'); return; } }      // a ship that has struck is abandoned and goes down
    if (u.state === 3) return;
    if (u.fire > 0) {
      var wood = d.wood ? 1 : 0;
      if (wood) u.hp -= u.fire * d.hpMax * 0.0045; else scuff(u, d, u.fire * d.hpMax * 0.0012);
      u.crew = clamp(u.crew - u.fire * 0.0007, 0, 1);
      u.fire += u.fire * (wood ? 0.013 : 0.004) * (d.air ? 2.5 : 1);
      u.fire -= (wood ? 0.0055 : 0.0075) * (u.state === 0 ? u.crew : 0.05) * (d.fireship ? 0 : 1);
      if (u.fire > 1) u.fire = 1; if (u.fire < 0) u.fire = 0;
      if (u.fire > 0.7 && rnd(S) < (wood ? 0.02 : d.magX.length ? 0.004 * (d.mag || 1) : 0)) { explode(S, u); return; }
      if (d.fireship && u.lit && u.fire > 0.95 && rnd(S) < 0.01) { explode(S, u); return; }
      if (u.fire > 0.05) S.lastDmg = S.tick;
    }
    if (u.leak > 0) {
      u.flood += u.leak / d.fcap;
      u.leak -= u.leak * 0.009 * (u.state === 0 ? u.crew : 0.1);
      if (u.leak < 0.002) u.leak = 0;
    } else if (u.flood > 0 && u.state === 0) u.flood = clamp(u.flood - 0.0004 * u.crew, 0, 1);
    if (u.grap >= 0 && u.state === 0) boarding(S, u, d);
    if (u.flood >= 1) { kill(S, u, 'founder'); return; }
    if (u.hp <= 0) { kill(S, u, u.fire > 0.5 ? 'burnt' : 'sunk'); return; }
    if (u.state === 0 && d.strike && !d.fireship && u.grap < 0) {
      if (u.crew < 0.5 || u.hp < d.hpMax * 0.25 || (u.prop < 0.15 && u.hp < d.hpMax * 0.6)) strike(S, u);
    }
    if (u.state === 0 && u.crew < 0.05) strike(S, u);
  }

  /* ============================== the tick =================================================== */
  T.step = function (S) {
    var U = S.units, n = U.length, i, u, d;
    S.tick++;
    for (i = 0; i < n; i++) { u = U[i]; if (u.state === 0 && (S.tick + u.id * 3) % 10 === 0) T.think(S, u, SH[u.k]); }
    for (i = 0; i < n; i++) { u = U[i]; moveUnit(S, u, SH[u.k]); }
    if (S.tick % 2 === 0) collide(S);
    for (i = 0; i < n; i++) { u = U[i]; if (u.state === 0) weapons(S, u, SH[u.k]); }
    if (S.proj.length) stepProjectiles(S);
    if (S.torps.length) stepTorps(S);
    if (S.dcs.length) stepDCs(S);
    T.airStep(S);
    if (S.tick % 10 === 0) {
      for (i = 0; i < n; i++) upkeep(S, U[i], SH[U[i].k]);
      if (!S.over) checkEnd(S);
    }
    if (S.tick % 20 === 0) stepSmoke(S);
  };
  function fleetLeft(S, t) {
    var v = 0, i, u;
    for (i = 0; i < S.units.length; i++) { u = S.units[i]; if (u.team === t && u.state === 0) v += SH[u.k].cost * (0.4 + 0.6 * clamp(u.hp / SH[u.k].hpMax, 0, 1)); }
    return v;
  }
  T.fleetLeft = fleetLeft;
  function checkEnd(S) {
    var a = S.alive[0], b = S.alive[1];
    if (a <= 0 || b <= 0) { S.over = true; S.winner = a > 0 ? 0 : b > 0 ? 1 : -1; S.overT = S.tick; S.why = 'destroyed'; return; }
    // "quiet": ten minutes with nothing hit, nothing in the air and nothing in the water
    if (S.proj.length || S.torps.length || T.armedAloft(S)) S.lastDmg = S.tick;
    var lurk = 0, li, lu; for (li = 0; li < S.units.length; li++) { lu = S.units[li]; if (lu.state === 0 && lu.dep > 0 && lu.tn > 0) { lurk = 1; break; } }
    var quiet = S.tick - S.lastDmg > (lurk ? 18000 : 6000) && S.tick > 9000;       // a submerged boat still stalking keeps the battle open
    if (S.tick >= S.maxTick || quiet) {
      var fa = fleetLeft(S, 0) / (S.total[0] || 1), fb = fleetLeft(S, 1) / (S.total[1] || 1);
      S.over = true; S.overT = S.tick; S.why = quiet ? 'quiet' : 'time';
      S.winner = fa > fb * 1.08 ? 0 : fb > fa * 1.08 ? 1 : -1;
    }
  }

  /* ============================== hashing and snapshots ====================================== */
  var F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer);
  T.hash = function (S) {
    var h = 2166136261 >>> 0, i, u, p;
    function mix(v) { F64[0] = v; h = Math.imul(h ^ U32[0], 16777619); h = Math.imul(h ^ U32[1], 16777619); }
    mix(S.tick); mix(S.rs);
    for (i = 0; i < S.units.length; i++) { u = S.units[i]; mix(u.x); mix(u.y); mix(u.h); mix(u.hp); mix(u.flood); mix(u.state); mix(u.team); }
    mix(S.proj.length); mix(S.torps.length);
    for (i = 0; i < S.planes.length; i++) { p = S.planes[i]; mix(p.x); mix(p.y); mix(p.z); mix(p.hp); mix(p.s); }
    return h >>> 0;
  };
  T.snapshot = function (S) { var ev = S.ev; S.ev = []; var s = JSON.stringify(S); S.ev = ev; return s; };
  T.restore = function (json) { T.init(); var S = JSON.parse(json); S.ev = []; return S; };
})();
