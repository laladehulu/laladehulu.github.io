/* Captains. Once a second every ship picks its targets and decides where to steer according to
 * its stance (doctrine). Everything here is part of the deterministic simulation. */
(function () {
  'use strict';
  var T = window.TAB, M = T.M, SH = T.SHIPS, TP = T.TORPS;
  var DEG = M.DEG, PI = M.PI, KN = M.KN, sin = M.sin, cos = M.cos, atan2 = M.atan2, wrap = M.wrap, clamp = M.clamp, rnd = M.rnd, gauss = M.gauss, sqrt = Math.sqrt;

  var PREF = {
    cap: { cap: 1, cv: 1.1, cl: 0.75, dd: 0.4, tb: 0.2, sub: 0.3, aux: 0.3 },
    cl:  { cap: 0.55, cv: 1, cl: 1, dd: 0.9, tb: 0.6, sub: 0.8, aux: 0.5 },
    dd:  { cap: 0.35, cv: 0.8, cl: 0.6, dd: 1, tb: 1.1, sub: 1.1, aux: 0.6 },
    tb:  { cap: 0.5, cv: 0.8, cl: 0.6, dd: 0.8, tb: 1, sub: 1, aux: 0.8 },
    sub: { cap: 0.3, cv: 0.5, cl: 0.4, dd: 0.5, tb: 1, sub: 1, aux: 1 },
    cv:  { cap: 0.5, cv: 0.5, cl: 0.7, dd: 1, tb: 1.2, sub: 1, aux: 0.5 },
    aux: { cap: 1, cv: 1, cl: 0.8, dd: 0.6, tb: 0.5, sub: 0.5, aux: 0.5 }
  };
  var PREF2 = { tb: 1.5, dd: 1.2, sub: 1.2, cl: 0.7, cap: 0.5, cv: 0.6, aux: 0.8 };
  var PREFT = { cap: 1.6, cv: 1.6, cl: 1, dd: 0.35, tb: 0, sub: 0, aux: 0.2 };
  var cid = [], csc = [];

  function pickTargets(S, u, d) {
    var U = S.units, i, o, od, dx, dy, dist, pr = PREF[d.cat], n = 0, s, best2 = -1, bs2 = 0, bt = -1, bts = 0, navId = -1, navS = 0, asw = -1, aswD = 1e18;
    var special = u.st === 'ram' || u.st === 'board' || u.st === 'fire';
    for (i = 0; i < U.length; i++) {
      o = U[i]; if (o.team === u.team || o.state !== 0) continue;
      od = SH[o.k]; dx = o.x - u.x; dy = o.y - u.y; dist = sqrt(dx * dx + dy * dy);
      if (o.dep > 0) {
        if (o.det <= S.tick) {
          if (d.sonar && u.dep === 0 && dist < d.sonar * (o.dep === 2 ? 0.7 : 1) * (u.v > 13 ? 0.55 : 1)) o.det = S.tick + 300;
          else if (o.dep === 1 && u.dep === 0 && dist < od.subm.per * (S.night ? 0.3 : 1) * (o.v > 2.5 ? 1.3 : 0.8) && rnd(S) < 0.12) o.det = S.tick + 200;
        }
        if (o.det > S.tick && dist < aswD) { aswD = dist; asw = o.id; }
        continue;
      }
      s = pr[od.cat] / (dist + 0.25 * d.rm[0] + 200) * (dist < d.rm[0] ? 1.6 : 1) * (o.id === u.tgt ? 1.3 : 1);
      cid[n] = o.id; csc[n] = s; n++;
      if (dist < d.rm[1]) { s = PREF2[od.cat] / (dist + 300) * (o.id === u.tgt2 ? 1.2 : 1); if (s > bs2) { bs2 = s; best2 = o.id; } }
      if (d.tt && od.T >= 2) { s = PREFT[od.cat] / (dist + 1500) * (o.id === u.ttgt ? 1.3 : 1); if (s > bts) { bts = s; bt = o.id; } }
      if (special) s = (od.wood && u.st === 'fire' ? 3 : 1) * (od.cost + 100) / (dist + 400) * (o.id === u.nav ? 1.4 : 1);
      else s = csc[n - 1];
      if (s > navS) { navS = s; navId = o.id; }
    }
    u.nav = navId; u.ttgt = bt; u.asw = asw; u.aswD = aswD;
    // best visible target for the main battery: try the top few
    var tries = 0, k, bi, pick = -1;
    while (tries < 3 && n > 0) {
      bi = -1; s = 0;
      for (k = 0; k < n; k++) if (csc[k] > s) { s = csc[k]; bi = k; }
      if (bi < 0) break;
      if (T.canSee(S, u, U[cid[bi]])) { pick = cid[bi]; break; }
      csc[bi] = 0; tries++;
    }
    u.tgt = pick;
    u.tgt2 = best2 >= 0 && (best2 === pick || T.canSee(S, u, U[best2])) ? best2 : -1;
    if (u.dep > 0) { u.tgt = -1; u.tgt2 = -1; }
  }

  /* comb the tracks: turn parallel to an incoming torpedo */
  function evade(S, u, d) {
    if (S.torps.length === 0 || d.T < 2 || u.dep > 0 || d.fireship) return false;
    if (u.evT > S.tick) { u.dh = u.evH; u.thr = 1; return true; }
    var A = S.torps, i, t, tp, dx, dy, vx, vy, rvx, rvy, vv, tca, mx, my, md, w;
    for (i = 0; i < A.length; i++) {
      t = A[i]; if (t.own === u.id && t.run < 400) continue;
      dx = t.x - u.x; dy = t.y - u.y; tp = TP[t.k]; w = tp.wake * (S.night ? 0.5 : 1) + d.L;
      if (dx * dx + dy * dy > w * w) continue;
      vx = t.c * t.v; vy = t.s * t.v; rvx = vx - u.ch * u.v; rvy = vy - u.shh * u.v; vv = rvx * rvx + rvy * rvy; if (vv < 1) continue;
      tca = -(dx * rvx + dy * rvy) / vv; if (tca < 0 || tca > 100) continue;
      mx = dx + rvx * tca; my = dy + rvy * tca; md = d.L * 0.7 + 40;
      if (mx * mx + my * my > md * md) continue;
      if (rnd(S) > (d.cat === 'dd' || d.cat === 'tb' ? 0.92 : 0.55)) continue;      // lookouts are not perfect; destroyers keep a sharper watch
      var a = wrap(t.h - u.h), b = wrap(t.h + PI - u.h);
      u.evH = (a < 0 ? -a : a) < (b < 0 ? -b : b) ? t.h : wrap(t.h + PI);
      u.evT = S.tick + 120 + Math.floor(rnd(S) * 80); u.dh = u.evH; u.thr = 1;
      return true;
    }
    return false;
  }

  function sailFix(S, u, d, h) {
    if (d.prop !== 'sail') return h;
    var a = wrap(h - S.wind.up), ng = d.tack ? 1.08 : 1.16, aa = a < 0 ? -a : a;
    if (aa >= ng) return h;
    var sgn = aa < 0.12 ? (wrap(u.h - S.wind.up) >= 0 ? 1 : -1) : (a >= 0 ? 1 : -1);
    return wrap(S.wind.up + sgn * ng);
  }

  function pickSide(S, u, d, brg, off) {
    var h1 = wrap(brg - off), h2 = wrap(brg + off), c1 = wrap(h1 - u.h), c2 = wrap(h2 - u.h);
    c1 = c1 < 0 ? -c1 : c1; c2 = c2 < 0 ? -c2 : c2;
    if (d.prop === 'sail') {
      var a1 = wrap(h1 - S.wind.up), a2 = wrap(h2 - S.wind.up);
      if ((a1 < 0 ? -a1 : a1) < 1.1) c1 += 3; if ((a2 < 0 ? -a2 : a2) < 1.1) c2 += 3;
    }
    if (u.side === 1) c1 -= 0.9; else if (u.side === -1) c2 -= 0.9;      // do not dither
    return c1 <= c2 ? 1 : -1;
  }
  /* steer to hold range R with the target on the beam: closing when far, opening when close */
  function broadside(S, u, d, t, R) {
    var dx = t.x - u.x, dy = t.y - u.y, dist = sqrt(dx * dx + dy * dy), brg = atan2(dy, dx);
    var k = clamp((dist - R) / (R * 0.5 + 120), -1, 1), off = (90 - 58 * k) * DEG;
    if (dist > R * 2.2 + 400) off = 12 * DEG;
    u.side = pickSide(S, u, d, brg, off);
    return wrap(brg - u.side * off);
  }
  function gunRange(S, u, d, R) {
    if (!d.radar) { var v = S.vis * 0.75 * (S.night ? (d.night || 1) : 1); if (R > v) R = v; }
    return R;
  }

  function leader(S, u) {
    var sq = S.sq[u.sq], i, o;
    for (i = 0; i < sq.length; i++) { o = S.units[sq[i]]; if (o.state === 0 && o.team === u.team && o.st === 'line') return o; }
    return u;
  }
  function pred(S, u) {
    var sq = S.sq[u.sq], i, o, last = null;
    for (i = 0; i < sq.length; i++) { o = S.units[sq[i]]; if (o.id === u.id) return last; if (o.state === 0 && o.team === u.team && o.st === 'line') last = o; }
    return last;
  }
  function follow(S, u, d, p, lead) {
    var px = p.x - p.ch * d.spc, py = p.y - p.shh * d.spc, dx = px - u.x, dy = py - u.y, dist = sqrt(dx * dx + dy * dy);
    var gx = p.x - u.x, gy = p.y - u.y, gap = sqrt(gx * gx + gy * gy);
    u.dh = dist > d.spc * 0.3 ? atan2(dy, dx) : p.h;
    u.thr = clamp(lead.thr * (p.v / (SH[p.k].vms + 0.1)) / 0.85 * 0.9 + (gap - d.spc) / d.spc * 0.7, 0.2, 1);
    if (gap > d.spc * 3) u.thr = 1;
    u.exempt = p.id;
  }

  function torpReady(u) { return u.tn > 0 && u.tcd <= 0; }
  function tubesBear(u, d, brg) {
    var rel = wrap(brg - u.h), ar = rel < 0 ? -rel : rel, ga = d.tt.ga * DEG;
    if (d.tt.mode === 'bow') return ar < ga;
    return ar > PI / 2 - ga && ar < PI / 2 + ga;
  }
  function tryLaunch(S, u, d, t, maxR) {
    if (!torpReady(u) || !t || t.state !== 0 || t.dep > 0 || SH[t.k].T < 2) return 0;
    if (u.dep === 2) return 0;
    var tp = TP[d.tt.t], dx = t.x - u.x, dy = t.y - u.y, dist = sqrt(dx * dx + dy * dy);
    if (dist > maxR) return 0;
    var sol = T.torpSolve(u.x, u.y, t, tp.v, t.ch * t.v, t.shh * t.v);
    if (!sol.ok || sol.run > tp.rng * 0.88) return 0;
    if (!tubesBear(u, d, sol.brg)) return 1;                         // in range but tubes masked
    if (!torpPathClear(S, u, sol.brg, sol.run)) return 3;
    T.launchTorps(S, u, d, t, sol.brg);
    return 2;
  }

  /* torpedoes run 3 m down: shallow-draught friends are safe, anything deeper in the track is not */
  function torpPathClear(S, u, brg, run) {
    var c = cos(brg), s = sin(brg), i, o, od, dx, dy, f, lat;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team !== u.team || o.id === u.id || o.state > 1 || o.dep > 0) continue; od = SH[o.k]; if (od.T < 2) continue;
      dx = o.x - u.x; dy = o.y - u.y; f = dx * c + dy * s; if (f < 0 || f > run) continue;
      lat = -dx * s + dy * c; if (lat < 0) lat = -lat;
      if (lat < od.L * 0.5 + 20 + f * 0.03) return false;
    }
    return true;
  }

  function torpStance(S, u, d, nav) {
    var tt = d.tt, tp = TP[tt.t], t = u.ttgt >= 0 ? S.units[u.ttgt] : null;
    if (!t || !tt) return false;
    var dx = t.x - u.x, dy = t.y - u.y, dist = sqrt(dx * dx + dy * dy), brg = atan2(dy, dx);
    var launchR = tp.rng < 1200 ? tp.rng * 0.62 : tp.rng < 6000 ? tp.rng * 0.5 : tp.rng * 0.42;
    if (torpReady(u)) {
      var r = tryLaunch(S, u, d, t, launchR);
      if (r === 2) { u.side = 0; return true; }
      if (r === 1 || r === 3) {                                        // unmask the tubes, or shift for a clear track
        var sol = T.TSOL(); u.exempt = t.id;
        if (r === 3) sol.brg += (u.id & 1 ? 0.5 : -0.5);
        if (tt.mode === 'bow') u.dh = sol.brg;
        else { var a = wrap(sol.brg - 1.25 - u.h), b = wrap(sol.brg + 1.25 - u.h); u.dh = (a < 0 ? -a : a) < (b < 0 ? -b : b) ? sol.brg - 1.25 : sol.brg + 1.25; }
        u.thr = 1; return true;
      }
      // run in on a point ahead of the target, jinking while under the guns
      var lead = clamp(dist / (d.vms + 1), 0, 150) * 0.75, ax = t.x + t.ch * t.v * lead, ay = t.y + t.shh * t.v * lead;
      u.dh = atan2(ay - u.y, ax - u.x);
      if (dist > launchR * 1.25 && dist < 14000) u.dh += (((Math.floor(S.tick / 200) + u.team) & 1) ? 0.34 : -0.34);    // the whole flotilla jinks together
      u.thr = 1; u.exempt = -1;
      if (d.smoke && u.smkCd <= 0 && S.tick - u.hitT < 80 && dist < 12000) { u.smk = 120; u.smkCd = 500; }
      return true;
    }
    if (u.tn > 0 && u.tcd < 5000) {                                    // reloading: open out and wait
      var keep = launchR * 1.8 + 1500;
      if (dist < keep) { u.dh = wrap(brg + PI + (u.id & 1 ? 0.3 : -0.3)); u.thr = 1; }
      else { u.dh = broadside(S, u, d, t, keep * 1.1); u.thr = 0.7; }
      return true;
    }
    return false;                                                      // fish all gone: fall through to gun tactics
  }

  function subStance(S, u, d, nav) {
    var t = u.ttgt >= 0 ? S.units[u.ttgt] : nav, tp = TP[d.tt.t], i, o, od, dx, dy, dist, hunter = null, hd = 1e18, near = 1e18, reach = 0;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team === u.team || o.state !== 0) continue; od = SH[o.k];
      dx = o.x - u.x; dy = o.y - u.y; dist = dx * dx + dy * dy; if (dist < near) { near = dist; reach = od.reach; }
      if (od.dc && dist < hd) { hd = dist; hunter = o; }
    }
    near = sqrt(near); hd = sqrt(hd);
    var diveAt = S.tick - u.hitT < 600 ? 1e9 : S.night ? 2500 : clamp(reach * 0.5, 4500, 11000);      // run in on the surface, dive before their guns can reach (or at once if shot at)
    if (u.tn <= 0 && u.tcd > 5000) {                                   // out of torpedoes
      if (u.det > S.tick && hunter && hd < 2500) { u.depCmd = 2; u.dh = wrap(atan2(hunter.y - u.y, hunter.x - u.x) + PI); u.thr = 0.6; return true; }
      u.depCmd = 0; return false;                                      // nothing left in the tubes: surface and fight it out with the deck gun
    }
    if (u.det > S.tick && hunter && hd < 700 && !(u.tn > 0 && u.tcd <= 0)) {     // escort right on top and nothing in the tubes: go deep and turn away
      u.depCmd = 2; u.dh = wrap(atan2(hunter.y - u.y, hunter.x - u.x) + PI + (u.id & 1 ? 0.9 : -0.9)); u.thr = 0.45; return true;
    }
    u.depCmd = near < diveAt ? 1 : 0;
    if (!t) { u.thr = 0.3; return true; }
    dx = t.x - u.x; dy = t.y - u.y; dist = sqrt(dx * dx + dy * dy);
    if (hunter && hd < 2500 && u.tn > 0 && u.tcd <= 0) t = hunter;        // a destroyer coming for us is the first target
    var r = u.dep < 2 ? tryLaunch(S, u, d, t, tp.rng * 0.75) : 0;
    if (r === 2) { u.thr = 1; return true; }
    if (r === 1 || r === 3) { u.dh = T.TSOL().brg; u.thr = 0.6; return true; }
    // steer for where the target will be when we get there
    var sp = u.dep > 0 ? d.subm.vs * KN * 0.8 : d.vms, lead = clamp(dist / (sp + t.v + 1), 0, 900);
    u.dh = atan2(t.y + t.shh * t.v * lead - u.y, t.x + t.ch * t.v * lead - u.x);
    u.thr = 1;
    return true;
  }

  function pickWard(S, u) {
    var i, o, od, dx, dy, s, best = -1, bs = 0;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team !== u.team || o.state !== 0 || o.id === u.id) continue; od = SH[o.k];
      if (od.cat !== 'cap' && od.cat !== 'cv') continue;
      dx = o.x - u.x; dy = o.y - u.y; s = (od.cat === 'cv' ? 1.5 : 1) * od.cost / (sqrt(dx * dx + dy * dy) + 3000);
      if (s > bs) { bs = s; best = o.id; }
    }
    return best;
  }
  function screenStance(S, u, d, nav) {
    if (u.ward < 0 || S.units[u.ward].state !== 0 || S.units[u.ward].team !== u.team || S.tick % 300 < 10) u.ward = pickWard(S, u);
    if (u.ward < 0) return false;
    var w = S.units[u.ward], wd = SH[w.k], i, o, od, dx, dy, dist, thr = null, td = 1e18, any = null, ad = 1e18;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team === u.team || o.state !== 0 || o.dep > 0) continue; od = SH[o.k];
      dx = o.x - w.x; dy = o.y - w.y; dist = dx * dx + dy * dy;
      if (dist < ad) { ad = dist; any = o; }
      if ((od.cat === 'tb' || od.cat === 'dd' || od.fireship) && dist < td) { td = dist; thr = o; }
    }
    if (d.smoke && u.smkCd <= 0 && S.tick - w.hitT < 100 && !SH[w.k].radar) { u.smk = 150; u.smkCd = 600; }
    var icpt = Math.max(1500, Math.min(7000, d.reach * 0.7));
    if (thr && sqrt(td) < icpt) {                                      // go and meet them
      u.dh = broadside(S, u, d, thr, Math.max(d.L * 2, d.eng * 0.35)); u.thr = 1; return true;
    }
    var ref = any || nav, ang = ref ? atan2(ref.y - w.y, ref.x - w.x) : w.h;
    ang += ((u.id % 5) - 2) * 0.42;
    var sd = wd.L * 2 + d.L * 3 + (d.prop === 'sail' ? 150 : 900) + (u.id % 3) * (d.prop === 'sail' ? 60 : 300);
    var sx = w.x + cos(ang) * sd + w.ch * w.v * 20, sy = w.y + sin(ang) * sd + w.shh * w.v * 20;
    dx = sx - u.x; dy = sy - u.y; dist = sqrt(dx * dx + dy * dy);
    if (dist > d.L * 2 + 100) { u.dh = atan2(dy, dx); u.thr = clamp(dist / (d.vms * 60) + w.v / d.vms, 0.3, 1); }
    else { u.dh = w.h; u.thr = clamp(w.v / d.vms, 0.1, 1); }
    return true;
  }

  function aswHunt(S, u, d) {
    if (!d.dc || u.asw < 0) return false;
    var o = S.units[u.asw]; if (!o || o.state !== 0 || o.dep === 0) return false;
    if (u.aswD > (u.st === 'screen' ? 6000 : 2500)) return false;
    var lead = clamp(u.aswD / (u.v + 3), 0, 60), ax = o.x + o.ch * o.v * lead, ay = o.y + o.shh * o.v * lead, dx = ax - u.x, dy = ay - u.y, dist = sqrt(dx * dx + dy * dy);
    u.dh = atan2(dy, dx); u.thr = dist > 800 ? 1 : 0.65;
    if (u.aswD < 90 + u.v * 4 && u.dcCd <= 0) {
      var err = 110 - 85 * d.dc;
      for (var i = 0; i < 3; i++) S.dcs.push({ x: u.x - u.ch * (d.L * 0.5 + i * 35) + gauss(S) * err * 0.5, y: u.y - u.shh * (d.L * 0.5 + i * 35) + gauss(S) * err * 0.5, t: 6 + i * 1.5 + (o.dep === 2 ? 5 : 0), team: u.team });
      u.dcCd = 14; S.ev.push(['l', u.x, u.y, 0]);
    }
    return true;
  }

  /* Collision avoidance by closest point of approach: look where both ships will be over the next
   * minute and put the helm over, away from the other, if that is too close. */
  function avoid(S, u, d) {
    var U = S.units, acc = 0, urg = 0, i, o, od, rx, ry, vx, vy, vv, tca, cx, cy, cd, safe, k, sd, fy, lim, uvx = u.ch * u.v, uvy = u.shh * u.v;
    var TH = 35 + d.R / 12, reach = d.L + u.v * TH;
    for (i = 0; i < U.length; i++) {
      o = U[i]; if (o.id === u.id || o.state > 1 || o.dep === 2 || o.id === u.exempt || o.id === u.grap) continue;
      od = SH[o.k]; rx = o.x - u.x; ry = o.y - u.y; lim = reach + od.L + o.v * TH;
      if (rx > lim || rx < -lim || ry > lim || ry < -lim) continue;
      vx = o.ch * o.v - uvx; vy = o.shh * o.v - uvy; vv = vx * vx + vy * vy;
      tca = vv > 0.01 ? -(rx * vx + ry * vy) / vv : 0; if (tca < 0) tca = 0; if (tca > TH) continue;
      cx = rx + vx * tca; cy = ry + vy * tca; cd = sqrt(cx * cx + cy * cy);
      sd = o.shh * u.ch - o.ch * u.shh; if (sd < 0) sd = -sd;
      safe = (d.B + od.B) * 0.5 + 18 + ((d.L + od.L) * 0.5 - (d.B + od.B) * 0.5) * sd * 0.85;
      if (cd >= safe) continue;
      k = (1 - cd / safe) * (1 - tca / TH);
      // which side will she be on at the closest point? turn the other way; dead ahead, go to starboard
      fy = -(rx + o.ch * o.v * tca) * u.shh + (ry + o.shh * o.v * tca) * u.ch;
      var fx = (rx + o.ch * o.v * tca) * u.ch + (ry + o.shh * o.v * tca) * u.shh;
      if (fx < -d.L * 0.6 && tca < 1) continue;                       // already astern of us
      var dir, cosd = o.ch * u.ch + o.shh * u.shh, fy0 = -rx * u.shh + ry * u.ch;
      if (sd > 0.5) { var vl = -(o.ch * o.v) * u.shh + (o.shh * o.v) * u.ch; dir = vl < 0 ? 1 : -1; }      // crossing: go round her stern
      else if (cosd < -0.7 && fy0 < safe && fy0 > -safe) dir = 1;                                          // meeting end on: both go to starboard
      else dir = fy0 > 0 ? -1 : 1;                                                                         // running alongside: open the distance
      if (fy !== fy) dir = 1;
      acc += dir * k * 1.8; if (k > urg) urg = k;
    }
    if (urg > 0.02) { u.dh = wrap((urg > 0.4 ? u.h : u.dh) + clamp(acc, -1.4, 1.4)); if (urg > 0.7) u.thr *= 0.55; }
  }
  function bounds(S, u, d) {
    var m = Math.min(S.map.w, S.map.h) * 0.035 + d.R * 0.8, vx = cos(u.dh), vy = sin(u.dh), ch = false;
    if (u.x < m && vx < 0.25) { vx = 0.4; ch = true; } else if (u.x > S.map.w - m && vx > -0.25) { vx = -0.4; ch = true; }
    if (u.y < m && vy < 0.25) { vy = 0.4; ch = true; } else if (u.y > S.map.h - m && vy > -0.25) { vy = -0.4; ch = true; }
    if (ch) u.dh = atan2(vy, vx);
  }

  T.think = function (S, u, d) {
    u.exempt = -1;
    pickTargets(S, u, d);
    if (u.grap >= 0) return;
    if (d.fireship && u.lit) { u.thr = 1; return; }
    var nav = u.nav >= 0 ? S.units[u.nav] : null, st = u.st, done = false, dx, dy, dist, R;
    if (evade(S, u, d)) { bounds(S, u, d); return; }
    if (u.airT > S.tick && u.dep === 0 && d.prop !== 'sail') {          // aircraft diving: helm hard over
      u.dh = wrap(u.h + (u.id & 1 ? 1.1 : -1.1)); u.thr = 1; bounds(S, u, d); return;
    }
    u.thr = 1;
    if (st === 'hold' && !d.air) { u.thr = 0; u.dh = u.h; if (d.tt) tryLaunch(S, u, d, u.ttgt >= 0 ? S.units[u.ttgt] : null, TP[d.tt.t].rng * 0.45); return; }
    // line astern of the next ahead
    if (st === 'line') {
      var ld = leader(S, u);
      if (ld.id !== u.id) {
        var p = pred(S, u) || ld;
        follow(S, u, d, p, ld);
        if (d.tt && u.dep === 0) tryLaunch(S, u, d, u.ttgt >= 0 ? S.units[u.ttgt] : null, TP[d.tt.t].rng * 0.4);
        avoid(S, u, d); u.dh = sailFix(S, u, d, u.dh); bounds(S, u, d);
        return;
      }
    }
    // wide flanking approach first
    if (u.fl && !u.flDone) {
      dx = u.wpx - u.x; dy = u.wpy - u.y; dist = sqrt(dx * dx + dy * dy);
      var nd = nav ? M.hyp(nav.x - u.x, nav.y - u.y) : 1e9;
      if (dist < Math.max(500, S.map.w * 0.05) || nd < d.eng * 0.9 + 300 || (u.team === 0 ? u.x > u.wpx : u.x < u.wpx)) u.flDone = 1;
      else { u.dh = atan2(dy, dx); u.thr = st === 'line' ? 0.85 : 1; done = true; }
    }
    if (!done && aswHunt(S, u, d)) done = true;
    if (!done && d.air) { T.carrierThink(S, u, d, nav); done = true; }
    if (!done && st === 'ambush' && d.subm) done = subStance(S, u, d, nav);
    else if (d.subm && st !== 'ambush') u.depCmd = 0;
    if (!done && st === 'torp') done = torpStance(S, u, d, nav);
    if (!done && st === 'screen') done = screenStance(S, u, d, nav);
    if (!done && nav) {
      dx = nav.x - u.x; dy = nav.y - u.y; dist = sqrt(dx * dx + dy * dy);
      if (st === 'ram' || st === 'board' || st === 'fire') {
        var lead = clamp(dist / (u.v + 2), 0, 120) * 0.8;
        u.dh = atan2(nav.y + nav.shh * nav.v * lead - u.y, nav.x + nav.ch * nav.v * lead - u.x);
        u.exempt = nav.id; u.thr = 1;
        if (st === 'board' && dist < d.L * 2.5) u.thr = 0.55;
        if (st === 'fire' && dist < 170 && !u.lit) { u.lit = 1; u.fire = 1; S.ev.push(['m', u.id, 'lit']); }
      } else if (st === 'bombard') {
        R = d.rm[0] * 0.8;
        if (dist > R) u.dh = atan2(dy, dx); else { u.thr = 0; u.dh = u.h; }
      } else {
        R = st === 'kite' || st === 'torp' ? d.eng * 1.25 : st === 'charge' || st === 'screen' ? Math.max(d.L * 1.6 + 50, d.eng * 0.3) : d.eng;
        R = gunRange(S, u, d, R);
        if (!d.gm[0]) R = d.eng > 0 ? d.eng : 4000;
        if (d.prop === 'sail' && S.tick - u.hitT < 200 && dist < 800 && dist * 0.85 > R) R = dist * 0.85;      // under fire on the way in: haul round and answer with the broadside
        u.dh = broadside(S, u, d, nav, R);
        if (st === 'kite' && dist < R * 0.8) { u.dh = wrap(atan2(dy, dx) + PI - u.side * 0.5); u.thr = 1; }
        else if (st === 'line') u.thr = S.sq[u.sq].length > 1 ? 0.85 : 1;
        if (st === 'charge' && dist > R * 2) { u.dh = atan2(dy, dx); }
      }
    } else if (!done) { u.thr = 0.4; }
    // anyone with loaded tubes takes a shot that offers itself
    if (d.tt && st !== 'torp' && st !== 'ambush' && u.dep === 0) tryLaunch(S, u, d, u.ttgt >= 0 ? S.units[u.ttgt] : null, Math.min(TP[d.tt.t].rng * 0.42, 9000));
    if (d.smoke && st !== 'screen' && u.smkCd <= 0 && S.tick - u.hitT < 50 && u.hp < d.hpMax * 0.6 && !d.radar) { u.smk = 100; u.smkCd = 700; }
    avoid(S, u, d);
    u.dh = sailFix(S, u, d, u.dh);
    bounds(S, u, d);
  };
})();
