/* Naval aviation: flight decks, strikes, dive bombing, torpedo runs, fighters and anti-aircraft fire.
 *
 * A carrier has to steer into the wind to fly aircraft off or take them back. A strike forms up over
 * the ship, flies out, attacks, comes home, lands one at a time and spends minutes on deck being
 * rearmed, which is exactly when the ship is most likely to burn.
 */
(function () {
  'use strict';
  var T = window.TAB, M = T.M, SH = T.SHIPS, TP = T.TORPS, PL = T.PLANES;
  var DT = 0.1, DEG = M.DEG, PI = M.PI, sin = M.sin, cos = M.cos, atan2 = M.atan2, wrap = M.wrap, clamp = M.clamp, rnd = M.rnd, gauss = M.gauss, sqrt = Math.sqrt;
  // plane states
  var READY = 0, QUEUED = 1, FORM = 2, INGRESS = 3, ATTACK = 4, RTB = 5, PATTERN = 6, REARM = 7, DEAD = 8, CAP = 9, ICPT = 10, ESCORT = 11, EGRESS = 12;
  T.PSTATE = { READY: READY, QUEUED: QUEUED, REARM: REARM, DEAD: DEAD };
  function airborne(p) { return p.s !== READY && p.s !== QUEUED && p.s !== REARM && p.s !== DEAD; }
  T.airborne = airborne;

  T.armedAloft = function (S) {
    for (var i = 0; i < S.planes.length; i++) { var p = S.planes[i]; if (PL[p.k].role !== 'f' && (p.ord || p.s === QUEUED || p.s === REARM) && p.s !== READY && p.s !== DEAD) return true; }
    return false;
  };
  T.airInit = function (S, u, d) {
    var a = { planes: [], q: [], lcd: 8, rcd: 0, deckOut: 0, last: -99999, run: 0 }, i;
    function add(k, n) {
      for (var c = 0; c < n; c++) {
        var pd = PL[k], id = S.planes.length;
        S.planes.push({ id: id, k: k, team: u.team, cv: u.id, s: READY, x: u.x, y: u.y, z: 0, h: u.h, v: 0, vz: 0, hp: pd.hp, px: u.x, py: u.y, pz: 0, ph: u.h,
          ord: pd.role === 'f' ? 0 : 1, ammo: pd.ammo || 0, tgt: -1, sk: -1, t: 0, slot: c, side: c % 2 ? 1 : -1, fuel: 7200, home: CAP, vh: 0, lz: u.id, ex: 0, ey: 0 });
        a.planes.push(id);
      }
    }
    add(d.air.f[0], d.air.f[1]);
    for (i = 0; i < d.air.strike.length; i++) add(d.air.strike[i][0], d.air.strike[i][1]);
    u.air = a;
  };

  function enemyHasAir(S, team) {
    var i, o;
    for (i = 0; i < S.units.length; i++) { o = S.units[i]; if (o.team !== team && o.state === 0 && o.air) return true; }
    for (i = 0; i < S.planes.length; i++) { o = S.planes[i]; if (o.team !== team && airborne(o)) return true; }
    return false;
  }
  function strikeTarget(S, u) {
    var i, o, od, best = -1, bs = 0, s, dx, dy;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team === u.team || o.state !== 0 || o.dep > 0) continue; od = SH[o.k];
      dx = o.x - u.x; dy = o.y - u.y;
      s = od.cost * (od.cat === 'cv' ? 3 : od.cat === 'cap' ? 1.5 : 1) / (1 + sqrt(dx * dx + dy * dy) / 60000);
      if (s > bs) { bs = s; best = o.id; }
    }
    return best;
  }

  T.carrierThink = function (S, u, d, nav) {
    var a = u.air, P = S.planes, i, p, nReadyF = 0, nReadyS = 0, nAliveS = 0, nCap = 0, nF = 0, nWait = 0, nStrikeUp = 0, nBack = 0;
    var deckOk = S.tick >= a.deckOut && u.fire < 0.35 && u.flood < 0.5 && !S.night;
    for (i = 0; i < a.planes.length; i++) {
      p = P[a.planes[i]]; if (p.s === DEAD) continue;
      var f = PL[p.k].role === 'f';
      if (f) { nF++; if (p.s === READY) nReadyF++; if (p.s === CAP || p.s === ICPT) nCap++; }
      else { nAliveS++; if (p.s === READY) nReadyS++; else if (p.s === FORM || p.s === INGRESS || p.s === ATTACK) nStrikeUp++; else nBack++; }
    }
    for (i = 0; i < P.length; i++) if (P[i].s === PATTERN && P[i].lz === u.id) nWait++;
    if (deckOk && a.q.length === 0) {
      var wantCap = enemyHasAir(S, u.team) ? Math.min(nF, Math.max(2, Math.ceil(nF * 0.34))) : 0, tg = strikeTarget(S, u);
      var go = tg >= 0 && nReadyS > 0 && (nReadyS >= nAliveS * 0.6 || (nStrikeUp === 0 && nBack === 0));    // wait for a full deck load
      var capNeed = wantCap - nCap; if (capNeed < 0) capNeed = 0;
      if (go) {
        var sk = S.strikes.length; S.strikes.push({ id: sk, team: u.team, cv: u.id, tgt: tg, go: 0, t0: S.tick, lead: -1 });
        var esc = Math.max(0, nReadyF - capNeed);
        for (i = 0; i < a.planes.length; i++) {            // fighters first: they need the least deck run
          p = P[a.planes[i]]; if (p.s !== READY || PL[p.k].role !== 'f') continue;
          if (capNeed > 0) { capNeed--; p.home = CAP; p.sk = -1; } else if (esc > 0) { esc--; p.home = ESCORT; p.sk = sk; } else continue;
          p.s = QUEUED; a.q.push(p.id);
        }
        var slot = 0;
        for (i = 0; i < a.planes.length; i++) {
          p = P[a.planes[i]]; if (p.s !== READY || PL[p.k].role === 'f') continue;
          p.s = QUEUED; p.sk = sk; p.tgt = tg; p.slot = slot++; p.side = slot % 2 ? 1 : -1; a.q.push(p.id);
        }
        a.last = S.tick;
      } else if (capNeed > 0 && nReadyF > 0) {
        for (i = 0; i < a.planes.length && capNeed > 0; i++) {
          p = P[a.planes[i]]; if (p.s !== READY || PL[p.k].role !== 'f') continue;
          p.s = QUEUED; p.home = CAP; p.sk = -1; a.q.push(p.id); capNeed--;
        }
      }
    }
    var needWind = deckOk && (a.q.length > 0 || nWait > 0), off = wrap(u.h - S.wind.up), aligned;
    aligned = (off < 0 ? -off : off) < 0.3 && u.v > d.vms * 0.42;
    if (needWind) {
      /* Flying off a deck load takes a long straight run to windward. If the edge of the sea is too
       * close in that direction, run downwind first to make room, as carriers really did. */
      var ux = -S.wind.x, uy = -S.wind.y, mg = Math.min(S.map.w, S.map.h) * 0.05 + d.R, room = 1e9, r1;
      if (ux > 0.05) { r1 = (S.map.w - mg - u.x) / ux; if (r1 < room) room = r1; } else if (ux < -0.05) { r1 = (u.x - mg) / -ux; if (r1 < room) room = r1; }
      if (uy > 0.05) { r1 = (S.map.h - mg - u.y) / uy; if (r1 < room) room = r1; } else if (uy < -0.05) { r1 = (u.y - mg) / -uy; if (r1 < room) room = r1; }
      var need = Math.min((a.q.length * d.air.li * 0.85 + nWait * 20 + 90) * d.vms * 0.6, Math.min(S.map.w, S.map.h) * 0.45);
      if (a.run && room < 250) a.run = 0; else if (!a.run && room >= need) a.run = 1;
      if (a.run) { u.dh = S.wind.up; u.thr = aligned ? 0.62 : 0.8; }
      else { u.dh = wrap(S.wind.up + PI); u.thr = 1; }
    }
    else if (u.st === 'hold') { u.thr = 0; u.dh = u.h; }
    else {
      var dx, dy, dist = 1e9;
      if (nav) { dx = nav.x - u.x; dy = nav.y - u.y; dist = sqrt(dx * dx + dy * dy); }
      var safe = Math.min(32000, M.hyp(S.map.w, S.map.h) * 0.45);
      if (nav && dist < safe) { u.dh = wrap(atan2(dy, dx) + PI); u.thr = 1; } else { u.dh = S.wind.up; u.thr = 0.45; }
    }
    if (a.q.length > 0 && deckOk) {
      if (aligned) {
        a.lcd -= 1;
        if (a.lcd <= 0) {
          p = P[a.q.shift()];
          var pd = PL[p.k];
          p.x = u.x + u.ch * d.L * 0.42; p.y = u.y + u.shh * d.L * 0.42; p.z = d.H + 2; p.h = u.h; p.v = 32 + u.v; p.vz = 2; p.px = p.x; p.py = p.y; p.pz = p.z; p.ph = p.h;
          p.t = 0; p.fuel = 7200; p.lz = u.id;
          p.s = pd.role === 'f' ? (p.home === ESCORT ? ESCORT : CAP) : FORM;
          a.lcd = pd.role === 'f' ? d.air.li * 0.6 : d.air.li;
        }
      }
    } else if (nWait > 0 && aligned && deckOk) {
      a.rcd -= 1;
      if (a.rcd <= 0) {
        var best = null, bd = 2200 * 2200, d2;
        for (i = 0; i < P.length; i++) { p = P[i]; if (p.s !== PATTERN || p.lz !== u.id) continue; d2 = (p.x - u.x) * (p.x - u.x) + (p.y - u.y) * (p.y - u.y); if (d2 < bd) { bd = d2; best = p; } }
        if (best) {
          best.s = REARM; best.t = d.air.rearm; best.cv = u.id; best.z = 0; best.v = 0;
          if (a.planes.indexOf(best.id) < 0) a.planes.push(best.id);
          a.rcd = 20;
        }
      }
    }
    // rearming on deck
    for (i = 0; i < a.planes.length; i++) {
      p = P[a.planes[i]];
      if (p.s === REARM && p.cv === u.id) { if (deckOk) p.t -= 1; if (p.t <= 0) { var q = PL[p.k]; p.s = READY; p.hp = q.hp; p.ord = q.role === 'f' ? 0 : 1; p.ammo = q.ammo || 0; p.sk = -1; p.tgt = -1; } }
    }
  };

  /* a bomb through the flight deck: aircraft and fuel on deck feed the fire */
  T.deckHit = function (S, u, d, dmg) {
    var a = u.air, P = S.planes, i, p, onDeck = 0, tot = 0;
    for (i = 0; i < a.planes.length; i++) {
      p = P[a.planes[i]]; if (p.s === DEAD || p.cv !== u.id) continue; tot++;
      if (p.s === REARM || p.s === QUEUED) { onDeck++; if (rnd(S) < 0.3) { p.s = DEAD; S.stats[p.team].plost++; var qi = a.q.indexOf(p.id); if (qi >= 0) a.q.splice(qi, 1); } }
    }
    a.deckOut = S.tick + 2400 + Math.floor(dmg * 20);
    if (tot > 0) u.fire = clamp(u.fire + 0.3 * onDeck / (tot + 4), 0, 1);
  };

  function pdead(S, p, splash) {
    if (p.s === DEAD) return;
    p.s = DEAD; S.stats[p.team].plost++;
    if (splash) S.ev.push(['k', p.x, p.y, p.z, p.h, p.v]);
  }
  function homeFor(S, p) {
    var u = S.units[p.cv], i, o, best = -1, bd = 1e18, d2;
    if (u && u.state === 0 && u.team === p.team) return u;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team !== p.team || o.state !== 0 || !o.air) continue;
      d2 = (o.x - p.x) * (o.x - p.x) + (o.y - p.y) * (o.y - p.y); if (d2 < bd) { bd = d2; best = i; }
    }
    return best >= 0 ? S.units[best] : null;
  }
  function retarget(S, p) {
    var i, o, od, best = -1, bs = 0, s, dx, dy;
    for (i = 0; i < S.units.length; i++) {
      o = S.units[i]; if (o.team === p.team || o.state !== 0 || o.dep > 0) continue; od = SH[o.k];
      if (PL[p.k].role === 'tb' && od.T < 2) continue;
      dx = o.x - p.x; dy = o.y - p.y; s = od.cost * (od.cat === 'cv' ? 3 : od.cat === 'cap' ? 1.5 : 1) / (4000 + sqrt(dx * dx + dy * dy));
      if (s > bs) { bs = s; best = o.id; }
    }
    p.tgt = best; return best;
  }

  function fly(S, p, pd, dh, dz, dv) {
    var tm = 9.81 * sqrt(pd.g * pd.g - 1) / (p.v > 30 ? p.v : 30), e = wrap(dh - p.h);
    p.h = wrap(p.h + clamp(e * 2, -tm, tm) * DT);
    var vzT = clamp((dz - p.z) * 0.15, -pd.climb * 2.5, pd.climb);
    p.vz += (vzT - p.vz) * DT * 1.5;
    if (p.vz > 0) { var lim = pd.vmax * (1 - 0.25 * p.vz / pd.climb); if (dv > lim) dv = lim; }
    p.v += clamp(dv - p.v, -6 * DT, 4 * DT);
    p.x += (cos(p.h) * p.v + S.wind.x * S.wind.s) * DT; p.y += (sin(p.h) * p.v + S.wind.y * S.wind.s) * DT; p.z += p.vz * DT;
    if (p.z < 8) { p.z = 8; if (p.vz < 0) p.vz = 0; }
  }
  function orbit(S, p, pd, cx, cy, r, alt, spd) {
    var dx = p.x - cx, dy = p.y - cy, dist = sqrt(dx * dx + dy * dy), ang = atan2(dy, dx);
    var want = ang + PI / 2 + clamp((dist - r) / r, -1, 1) * 1.1;      // tangent, leaning in or out to hold the radius
    fly(S, p, pd, want, alt, spd);
  }

  function fighterThink(S, p, pd) {
    var P = S.planes, i, o, od, dx, dy, d2, best = -1, bd, isCap = p.home === CAP, cv = S.units[p.cv];
    // somebody on my tail?
    if (p.s === ICPT && p.tgt >= 0 && PL[P[p.tgt].k].role === 'f') return;
    bd = isCap ? 20000 : 6000; bd *= bd;
    var cx = isCap && cv ? cv.x : p.x, cy = isCap && cv ? cv.y : p.y;
    for (i = 0; i < P.length; i++) {
      o = P[i]; if (o.team === p.team || !airborne(o)) continue; od = PL[o.k];
      dx = o.x - cx; dy = o.y - cy; d2 = dx * dx + dy * dy;
      if (o.tgt === p.id && o.s === ICPT) d2 *= 0.05;                   // deal with the one shooting at me
      else if (isCap ? od.role === 'f' : od.role !== 'f') d2 *= 4;       // patrols go for bombers, escorts for fighters
      if (!isCap && od.role !== 'f' && !o.ord) continue;
      if (d2 < bd) { bd = d2; best = o.id; }
    }
    if (best >= 0 && p.ammo > 0.5) { p.s = ICPT; p.tgt = best; }
    else if (p.s === ICPT) { p.tgt = -1; p.s = p.ammo > 3 ? p.home : RTB; }
  }

  function stepPlane(S, p) {
    var pd = PL[p.k], U = S.units, t, dx, dy, dist, cv, tvx, tvy, think = (S.tick + p.id) % 5 === 0;
    p.px = p.x; p.py = p.y; p.pz = p.z; p.ph = p.h;
    p.fuel -= DT; p.t += DT;
    if (p.fuel <= 0) { pdead(S, p, 1); return; }
    switch (p.s) {
      case FORM:
        cv = U[p.cv];
        orbit(S, p, pd, cv.x, cv.y, 1500 + (p.slot % 4) * 150, 700, pd.vc);
        var sk = S.strikes[p.sk];
        if (sk && sk.go) { p.s = INGRESS; p.t = 0; }
        break;
      case INGRESS:
        t = p.tgt >= 0 ? U[p.tgt] : null;
        if (!t || t.state !== 0 || t.dep > 0) { if (retarget(S, p) < 0) { p.s = RTB; break; } t = U[p.tgt]; }
        dx = t.x - p.x; dy = t.y - p.y; dist = sqrt(dx * dx + dy * dy); tvx = t.ch * t.v; tvy = t.shh * t.v;
        if (pd.role === 'db') {
          var tg = dist / (p.v + 1), ax = t.x + tvx * tg + ((p.slot % 5) - 2) * (dist > 6000 ? 150 : 0) * -sin(p.h), ay = t.y + tvy * tg + ((p.slot % 5) - 2) * (dist > 6000 ? 150 : 0) * cos(p.h);
          fly(S, p, pd, atan2(ay - p.y, ax - p.x), 3600, pd.vc);
          if (dist < p.z * 0.4 + 150 + (p.slot % 6) * 25) { p.s = ATTACK; p.t = 0; p.vh = p.v; p.ex = gauss(S); p.ey = gauss(S); t.airT = S.tick + 300; }
        } else {
          if (dist > 8000) fly(S, p, pd, atan2(dy, dx) + ((p.slot % 5) - 2) * 0.03, 800, pd.vc);
          else {
            var tgo = dist / (p.v + 1), fx = t.x + tvx * tgo, fy = t.y + tvy * tgo;
            var ang = t.v > 1 ? t.h + p.side * 1.0 : atan2(p.y - t.y, p.x - t.x);
            var rx = fx + cos(ang) * 1000, ry = fy + sin(ang) * 1000, dr = M.hyp(rx - p.x, ry - p.y);
            fly(S, p, pd, atan2(ry - p.y, rx - p.x), dist < 5000 ? 35 : 300, dist < 3500 ? Math.min(pd.drop, pd.vc) : pd.vc);
            if (dr < 260 || dist < 950) { p.s = ATTACK; p.t = 0; t.airT = S.tick + 200; }
          }
        }
        break;
      case ATTACK:
        t = p.tgt >= 0 ? U[p.tgt] : null;
        if (!t || t.state > 1) { p.s = EGRESS; p.t = 0; break; }
        tvx = t.ch * t.v; tvy = t.shh * t.v;
        if (pd.role === 'db') {
          // 70° dive, steering to keep the ship under the nose; release at 550 m
          /* the pilot's aim wanders by ~16 m, and far more against a ship with her helm hard over */
          var perr = 15 + 1300 * (t.w < 0 ? -t.w : t.w);
          var vz = p.vz, trel = (p.z - 550) / (vz < -20 ? -vz : 100), tfall = 4.2, tt = trel + tfall, aimx = t.x + tvx * tt + p.ex * perr, aimy = t.y + tvy * tt + p.ey * perr;
          dx = aimx - p.x; dy = aimy - p.y; dist = sqrt(dx * dx + dy * dy);
          var e = wrap(atan2(dy, dx) - p.h); p.h = wrap(p.h + clamp(e * 2.5, -0.6, 0.6) * DT);
          p.v += clamp(pd.vdive - p.v, -8 * DT, 9 * DT);
          var vhWant = trel > 0.5 ? (dist - p.vh * tfall * 0.92) / trel : p.vh;
          vhWant = clamp(vhWant, p.v * 0.12, p.v * 0.62);
          p.vh += clamp(vhWant - p.vh, -14 * DT, 14 * DT);
          p.vz = -sqrt(p.v * p.v - p.vh * p.vh);
          p.x += (cos(p.h) * p.vh + S.wind.x * S.wind.s) * DT; p.y += (sin(p.h) * p.vh + S.wind.y * S.wind.s) * DT; p.z += p.vz * DT;
          if (p.z <= 550) {
            var bh = p.h + gauss(S) * 0.035, bv = p.vh * (1 + gauss(S) * 0.07);
            S.proj.push({ x: p.x, y: p.y, z: p.z, vx: cos(bh) * bv, vy: sin(bh) * bv, vz: p.vz, g: 'bomb', team: p.team, own: -1, age: 20, b: 9, px: p.x, py: p.y, pz: p.z });
            S.stats[p.team].bombs++; p.ord = 0; p.s = EGRESS; p.t = 0;
          }
        } else {
          var tp = TP[pd.torp], sol = T.torpSolve(p.x, p.y, t, tp.v, tvx, tvy);
          dx = t.x - p.x; dy = t.y - p.y; dist = sqrt(dx * dx + dy * dy);
          var want = sol.ok ? sol.brg : atan2(dy, dx), err = wrap(want - p.h);
          fly(S, p, pd, want, 30, pd.drop);
          if (sol.ok && (err < 0 ? -err : err) < 0.09 && sol.run < tp.rng * 0.8 && p.z < 70 && dist > 350) {
            T.spawnTorp(S, p.x, p.y, sol.brg + gauss(S) * 0.02, pd.torp, p.team, -1, 1); p.ord = 0; p.s = EGRESS; p.t = 0;
          } else if (dist < 330 || p.t > 40) { if (p.t > 40) p.ord = 0; p.s = EGRESS; p.t = 0; }
        }
        break;
      case EGRESS:
        fly(S, p, pd, p.h + (pd.role === 'tb' && p.t < 6 ? p.side * 0.5 : 0), pd.role === 'db' ? 200 : 40, pd.vmax);
        if (p.t > 28) { if (p.ord && retarget(S, p) >= 0) { p.s = INGRESS; } else p.s = RTB; p.t = 0; }
        break;
      case RTB:
        cv = homeFor(S, p);
        if (!cv) { orbit(S, p, pd, p.x + 800, p.y, 900, 400, pd.vc * 0.8); if (p.fuel > 900) p.fuel = 900; break; }
        p.lz = cv.id; dx = cv.x - p.x; dy = cv.y - p.y; dist = sqrt(dx * dx + dy * dy);
        fly(S, p, pd, atan2(dy, dx), 700, pd.vc);
        if (dist < 2200) { p.s = PATTERN; p.t = 0; }
        break;
      case PATTERN:
        cv = U[p.lz];
        if (!cv || cv.state !== 0 || cv.team !== p.team) { p.s = RTB; break; }
        orbit(S, p, pd, cv.x, cv.y, 1300, 300, pd.vc * 0.85);
        break;
      case CAP:
        cv = U[p.cv];
        if (!cv || cv.state !== 0) { cv = homeFor(S, p); if (!cv) { p.s = RTB; break; } p.cv = cv.id; }
        orbit(S, p, pd, cv.x, cv.y, 2600, 3200, pd.vc);
        if (think) { fighterThink(S, p, pd); if (p.fuel < 1500) p.s = RTB; }
        break;
      case ESCORT:
        var sk2 = S.strikes[p.sk], ld = sk2 && sk2.lead >= 0 ? S.planes[sk2.lead] : null;
        if (!sk2 || (sk2.go && sk2.done)) { p.s = RTB; break; }
        if (!sk2.go || !ld) { cv = U[p.cv]; orbit(S, p, pd, cv.x, cv.y, 1900, 1200, pd.vc); }
        else {
          var tu = sk2.tgt >= 0 ? U[sk2.tgt] : null;
          if (tu && M.hyp(tu.x - p.x, tu.y - p.y) < 7500 && M.hyp(tu.x - ld.x, tu.y - ld.y) < 7500) orbit(S, p, pd, tu.x, tu.y, 8000, 3000, pd.vc);   // wait outside the flak
          else { dx = ld.x - p.x; dy = ld.y - p.y; dist = sqrt(dx * dx + dy * dy); fly(S, p, pd, dist > 400 ? atan2(dy, dx) : ld.h, ld.z + 500, dist > 900 ? pd.vmax : ld.v + 4); }
        }
        if (think) fighterThink(S, p, pd);
        break;
      case ICPT:
        var o = p.tgt >= 0 ? S.planes[p.tgt] : null;
        if (!o || !airborne(o)) { p.tgt = -1; fighterThink(S, p, pd); if (p.s === ICPT) p.s = p.ammo > 3 ? p.home : RTB; fly(S, p, pd, p.h, p.z, pd.vc); break; }
        dx = o.x - p.x; dy = o.y - p.y; var dzz = o.z - p.z; dist = sqrt(dx * dx + dy * dy + dzz * dzz);
        var lt = clamp(dist / (p.v + 60), 0, 6), lx = o.x + cos(o.h) * o.v * lt, ly = o.y + sin(o.h) * o.v * lt, wh = atan2(ly - p.y, lx - p.x);
        fly(S, p, pd, wh, o.z, dist > 500 ? pd.vmax : Math.max(o.v + 8, pd.vc * 0.8));
        var offn = wrap(wh - p.h); if (offn < 0) offn = -offn;
        if (dist < 330 && offn < 0.3 && p.ammo > 0) {
          o.hp -= pd.fp * (PL[o.k].role === 'f' ? 0.22 : 0.26) * DT * (0.3 + 1.4 * rnd(S)); p.ammo -= DT;
          if ((S.tick + p.id) % 3 === 0) S.ev.push(['g', p.x, p.y, p.z, o.x, o.y, o.z]);
          if (o.hp <= 0) { pdead(S, o, 1); p.tgt = -1; }
        }
        var od = PL[o.k];
        if (od.rear && dist < 350 && airborne(o)) { p.hp -= od.rear * 0.3 * DT * (0.5 + rnd(S)); if (p.hp <= 0) { pdead(S, p, 1); return; } }
        if (think) { if (p.ammo <= 0) { p.s = RTB; p.tgt = -1; } else if (od.role !== 'f') fighterThink(S, p, pd); }
        break;
    }
  }

  /* Anti-aircraft fire, resolved every half second. Each ship engages one aircraft per battery:
   * heavy (time-fuzed, out to 9 km), medium (40 mm class, 3.8 km), light (20 mm class, 1.4 km). */
  function aaStep(S) {
    var U = S.units, P = S.planes, i, j, u, d, p, pd, dx, dy, sl, k, bh, bm, bl, dh, dm, dl;
    for (i = 0; i < U.length; i++) {
      u = U[i]; if (u.state !== 0 || u.dep > 0) continue; d = SH[u.k];
      if (d.aa[0] + d.aa[1] + d.aa[2] <= 0) continue;
      bh = bm = bl = null; dh = 9000 * 9000; dm = 3800 * 3800; dl = 1400 * 1400;
      for (j = 0; j < P.length; j++) {
        p = P[j]; if (p.team === u.team || !airborne(p)) continue;
        dx = p.x - u.x; dy = p.y - u.y; if (dx > 9000 || dx < -9000 || dy > 9000 || dy < -9000) continue;
        sl = dx * dx + dy * dy + p.z * p.z;
        var w = p.ord ? 0.6 : 1.3;                           // loaded aircraft first
        if (sl * w < dh && sl > 1500 * 1500) { dh = sl * w; bh = p; }
        if (sl * w < dm) { dm = sl * w; bm = p; }
        if (sl * w < dl) { dl = sl * w; bl = p; }
      }
      k = u.aaK * (0.5 + 0.5 * u.crew) * 0.5 * 0.2;
      if (bh && d.aa[0] > 0) aaHit(S, u, bh, d.aa[0] * k * (bh.s === ATTACK && PL[bh.k].role === 'db' ? 0.35 : 1) * (PL[bh.k].slow ? 0.75 : 1) * (S.night && !d.radar ? 0.3 : 1), 1);
      if (bm && d.aa[1] > 0) aaHit(S, u, bm, d.aa[1] * k * (bm.z < 200 ? 1.2 : 1) * (bm.s === ATTACK && PL[bm.k].role === 'db' ? 0.75 : 1), 0);
      if (bl && d.aa[2] > 0) aaHit(S, u, bl, d.aa[2] * k, 0);
    }
  }
  function aaHit(S, u, p, dmg, heavy) {
    p.hp -= dmg * (0.3 + 1.4 * rnd(S));
    if ((S.tick / 5 + u.id) % 3 < 1) S.ev.push([heavy ? 'a' : 'g', heavy ? p.x : u.x, heavy ? p.y : u.y, heavy ? p.z : 10, p.x, p.y, p.z]);
    if (p.hp <= 0) pdead(S, p, 1);
  }

  T.airStep = function (S) {
    var P = S.planes, n = P.length, i, p, any = false;
    if (n === 0) return;
    for (i = 0; i < n; i++) { p = P[i]; if (airborne(p)) { any = true; stepPlane(S, p); } }
    if (S.tick % 10 === 0) {
      // strike bookkeeping: leave when everyone is up (or after seven minutes), note the leader
      for (i = 0; i < S.strikes.length; i++) {
        var sk = S.strikes[i]; if (sk.done) continue;
        var waiting = 0, up = 0, lead = -1, j;
        for (j = 0; j < n; j++) {
          p = P[j]; if (p.sk !== sk.id || p.s === DEAD || PL[p.k].role === 'f') continue;
          if (p.s === QUEUED) waiting++; else if (p.s === FORM || p.s === INGRESS || p.s === ATTACK) { up++; if (lead < 0 && p.s !== FORM) lead = p.id; }
        }
        sk.lead = lead;
        if (!sk.go && up > 0 && (waiting === 0 || S.tick - sk.t0 > 9000)) sk.go = 1;
        if (sk.go && up === 0 && waiting === 0) sk.done = 1;
        if (!sk.go && up === 0 && waiting === 0 && S.tick - sk.t0 > 600) sk.done = 1;
      }
    }
    if (any && S.tick % 5 === 0) aaStep(S);
  };
})();
