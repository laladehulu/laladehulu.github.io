/* Screens, fleet placement, the frame loop and the multiplayer handshake. */
(function () {
  'use strict';
  var T = window.TAB, SH = T.SHIPS, G = T.GUNS, TP = T.TORPS, PL = T.PLANES, Net = T.Net, M = T.M, DT = T.DT;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }

  T.init();
  var cv = $('sea'), R = new T.Renderer(cv);
  var BUDGETS = [1000, 2000, 4000, 8000, 16000, 32000, 64000], MAXU = 400, MAXMOD = 90;      // old ships are limited only by budget (400 is a technical ceiling); WW2 ships by 90 a side
  function modern(fl) { var n = 0; fl.forEach(function (e) { if (SH[e.k].era === 4) n++; }); return n; }
  var WINDS = [[-1, 'anywhere'], [0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  var TEAM = ['Blue', 'Red'];
  var App = {
    mode: 'menu', kind: 'demo', cfg: { map: 'coast', vis: 'day', wind: -1, kn: 14, budget: 4000, eras: null }, sc: null,
    fleets: [[], []], edit: 0, me: 0, S: null, speed: 32, warp: true, paused: false, acc: 0, alpha: 1, auto: true, tool: null, sel: [], dirty: false,
    shown: false, overAt: 0, picked: -1, back: 'menu', seed: 1, hudT: 0,
    mp: { on: false, my: null, their: null, theirFleet: null, theirSalt: '', sent: false, shadow: [], hashes: {}, peer: {}, peerTick: 0, peerAt: 0, snapWait: false }
  };
  T.App = App;
  var sp0 = store('ctt-speed2'); if (sp0 === 1 || sp0 === 8 || sp0 === 32 || sp0 === 128) App.speed = sp0;

  /* ---------------- small UI helpers ---------------- */
  function bump(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function fly(wx, wy, text) {               // a number that pops out of the water where something was bought or sold
    var p = R.project(wx, wy, 0), layer = document.body, el; if (!p || document.querySelectorAll('.fly').length > 24) return;
    el = document.createElement('span'); el.className = 'fly'; el.textContent = text; el.style.left = p.x + 'px'; el.style.top = (p.y - 26) + 'px';
    layer.appendChild(el); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 900);
  }
  var CONF = ['#ffd84d', '#2f7de1', '#e2452f', '#ffffff', '#2fa866', '#ff9ecb'];
  function confetti(n) {
    var c = $('confetti'), h = '', i; if (!c) return;
    for (i = 0; i < n; i++) h += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + CONF[i % CONF.length] + ';animation-duration:' + (1.6 + Math.random() * 1.8).toFixed(2) + 's;animation-delay:' + (Math.random() * 0.7).toFixed(2) + 's;--dx:' + Math.round(Math.random() * 240 - 120) + 'px;--rot:' + Math.round(Math.random() * 1400 - 700) + 'deg"></i>';
    c.innerHTML = h;
  }
  var toastT = 0;
  function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, ms || 2600); }
  function screen(id) { ['menu', 'challenges', 'mp', 'help', 'result'].forEach(function (s) { $(s).hidden = s !== id; }); if (id && id !== 'result') $('toast').classList.remove('on'); }
  function chrome() {
    var place = App.mode === 'place', battle = App.mode === 'battle';
    $('topbar').hidden = !place; $('yard').hidden = !place; $('orders').hidden = !(place && App.sel.length); $('hud').hidden = !battle;
    cv.classList.toggle('placing', place && !!App.tool);
  }
  function opts(sel, list, cur) { sel.innerHTML = list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function map() { return T.MAPS[App.cfg.map]; }
  function windDir(seed) { return App.cfg.wind >= 0 ? App.cfg.wind : ((seed >>> 0) % 72) * 5; }
  function battleCfg(seed, fleets) { return { seed: seed | 0, map: map(), vis: App.cfg.vis, wind: [windDir(seed), App.cfg.kn], fleets: fleets || App.fleets }; }
  function fitAll(snap) {
    var m = map(), ins = App.mode === 'place' ? { l: 20, r: App.sel.length && R.W >= 860 ? 290 : 20, t: 64, b: 170 } : { l: 20, r: 20, t: 70, b: 70 };
    var c = R.fitBox(0, 0, m.w, m.h, 0.03, ins); App.camT = c; if (snap) R.setView(c);
  }

  /* ---------------- title-screen demo battle ---------------- */
  var DEMOS = [['line1805', 'nelson', 'sail', 2400, [315, 15], 'day'], ['mahan', 'jeune', 'coast', 3600, [200, 12], 'day'], ['ironrams', 'frigates', 'sail', 2000, [80, 12], 'day'], ['grand', 'flotilla', 'coast', 6000, [250, 14], 'haze']];
  function startDemo() {
    var d = DEMOS[Math.floor(Math.random() * DEMOS.length)], m = T.MAPS[d[2]], seed = (Math.random() * 1e9) | 0;
    App.cfg = { map: d[2], vis: d[5], wind: d[4][0], kn: d[4][1], budget: d[3], eras: null };
    App.fleets = [T.buildFleet(T.DOCTRINES[d[0]].g, d[3], 0, m, seed), T.buildFleet(T.DOCTRINES[d[1]].g, d[3], 1, m, seed + 1)];
    App.S = T.newBattle(battleCfg(seed)); App.kind = 'demo'; App.mode = 'menu'; App.acc = 0; App.paused = false; App.auto = true; App.shown = false; App.overAt = 0; App.sel = [];
    R.reset(); R.labels = false; R.cam.yaw = -0.5; R.cam.pitch = 0.6; fitAll(true); chrome();
  }

  /* ---------------- placement ---------------- */
  function budgetFor(t) { return App.kind === 'challenge' && t === 1 ? 1e9 : App.cfg.budget; }
  function erasFor(t) { return App.kind === 'challenge' && t === 1 ? null : App.cfg.eras; }
  function canEdit() { return !(App.kind === 'mp' && App.mp.my) && !(App.kind === 'challenge' && App.edit === 1); }
  function nextSq(t) { var m = -1; App.fleets[t].forEach(function (e) { if (e.sq > m) m = e.sq; }); return m + 1; }
  function faceEnemy(t) { return t === 0 ? 0 : 3.1416; }
  function r4(v) { return Math.round(v * 10000) / 10000; }
  function inZone(t, x, y) { var z = T.zone(map(), t); return x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1; }
  function sanitize(fl, t) {
    var z = T.zone(map(), t);
    return (Array.isArray(fl) ? fl : []).filter(function (e) { return e && SH[e.k] && isFinite(e.x) && isFinite(e.y) && isFinite(e.h); }).slice(0, MAXU).map(function (e) {
      return { k: e.k, x: Math.round(M.clamp(+e.x, z.x0, z.x1)), y: Math.round(M.clamp(+e.y, z.y0, z.y1)), h: r4(+e.h), st: SH[e.k].st.indexOf(e.st) >= 0 ? e.st : SH[e.k].dst, fl: e.fl > 0 ? 1 : e.fl < 0 ? -1 : 0, sq: Math.max(0, Math.min(999, e.sq | 0)) };
    });
  }
  function validFleet(fl, t) {
    if (!Array.isArray(fl) || fl.length < 1 || fl.length > MAXU) return false;
    var s = sanitize(fl, t), er = erasFor(t);
    if (s.length !== fl.length || JSON.stringify(s) !== JSON.stringify(fl) || modern(s) > MAXMOD) return false;
    if (T.fleetCost(s) > budgetFor(t)) return false;
    for (var i = 0; i < s.length; i++) if (er && er.indexOf(SH[s[i].k].era) < 0) return false;
    return true;
  }
  function rebuild() {
    var show = App.kind === 'mp' ? (App.me === 0 ? [App.fleets[0], []] : [[], App.fleets[1]]) : App.fleets;
    App.S = T.newBattle(battleCfg(1, show)); App.dirty = false; App.base = [0, show[0].length];
  }
  function selIds() { var o = {}, b = App.base ? App.base[App.edit] : 0; App.sel.forEach(function (i) { o[b + i] = true; }); return o; }

  function enterPlace(kind, o) {
    o = o || {};
    T.Audio.mood('calm'); App.kind = kind; App.mode = 'place'; App.sel = []; App.tool = null; App.paused = false; App.shown = false; App.picked = -1; R.sel = -1; R.labels = true;
    if (kind === 'sandbox' && !o.keep) {
      var sv = store('ctt-sandbox2');
      if (sv && sv.cfg && T.MAPS[sv.cfg.map] && T.VIS[sv.cfg.vis]) { App.cfg = { map: sv.cfg.map, vis: sv.cfg.vis, wind: +sv.cfg.wind >= -1 ? +sv.cfg.wind : -1, kn: 14, budget: BUDGETS.indexOf(sv.cfg.budget) >= 0 ? sv.cfg.budget : 4000, eras: null }; App.fleets = [sanitize(sv.fleets && sv.fleets[0], 0), sanitize(sv.fleets && sv.fleets[1], 1)]; }
      else {                                                       // first visit: a small sea and an enemy already waiting
        App.cfg = { map: 'cove', vis: 'day', wind: -1, kn: 14, budget: 2000, eras: null };
        App.fleets = [[], sanitize(T.buildFleet(T.DOCTRINES.line1805.g, 1500, 1, T.MAPS.cove, 11, MAXU), 1)];
      }
      App.edit = 0;
    } else if (kind === 'challenge' && !o.keep) {
      var sc = o.sc; App.sc = sc;
      App.cfg = { map: sc.map, vis: sc.vis, wind: sc.wind[0], kn: sc.wind[1], budget: sc.budget, eras: sc.eras };
      var mine = store('ctt-ch-' + sc.id);
      App.fleets = [[], T.buildFleet(sc.foe, 1e9, 1, map(), M.hashStr(sc.id))];
      App.fleets[0] = sanitize(mine, 0).filter(function (e) { return sc.eras.indexOf(SH[e.k].era) >= 0; });
      if (T.fleetCost(App.fleets[0]) > sc.budget) App.fleets[0] = [];
      App.edit = 0;
    } else if (kind === 'mp' && !o.keep) { App.fleets = [[], []]; App.edit = App.me; }
    if (kind === 'mp') { App.edit = App.me; App.mp.my = null; App.mp.their = null; App.mp.theirFleet = null; App.mp.sent = false; sendPos(); }
    R.reset(); R.labels = true; R.cam.yaw = 0; R.cam.pitch = 0.74; rebuild(); screen(null);
    if (!App.fleets[App.edit].length && canEdit()) {            // hand the player a ship straight away: the first click on the water places it
      var er0 = erasFor(App.edit), first = kind === 'sandbox' ? 'sol74' : T.ROSTER.filter(function (k) { return !er0 || er0.indexOf(SH[k].era) >= 0; })[0];
      if (first) { App.tool = first; App.tab = SH[first].era; toast('You are Blue. Click the water in the blue box to place a ' + SH[first].n.toLowerCase() + ', or drag to lay down a line. Then hit Fight!', 8000); }
    }
    chrome(); buildRoster(); refreshTop(); refreshOrders(); blurb(null); fitAll(true);
    opts($('doctrine'), [['', 'Load a doctrine…']].concat(Object.keys(T.DOCTRINES).filter(function (k) { var er = erasFor(App.edit); return !er || er.indexOf(T.DOCTRINES[k].era) >= 0; }).map(function (k) { return [k, T.DOCTRINES[k].n]; })), '');
  }
  function save() {
    if (App.kind === 'sandbox') store('ctt-sandbox2', { cfg: App.cfg, fleets: App.fleets });
    else if (App.kind === 'challenge' && App.sc) store('ctt-ch-' + App.sc.id, App.fleets[0]);
  }

  function buildRoster() {
    var er = erasFor(App.edit);
    if (App.tab == null || (er && er.indexOf(App.tab) < 0)) App.tab = er ? er[0] : 0;
    $('tabs').innerHTML = T.ERAS.map(function (e, i) { return '<button role="tab" data-era="' + i + '"' + (er && er.indexOf(i) < 0 ? ' disabled' : '') + (i === App.tab ? ' class="on" aria-selected="true"' : '') + ' title="' + e.y + '">' + esc(e.n) + '</button>'; }).join('');
    $('roster').innerHTML = T.ROSTER.filter(function (k) { return SH[k].era === App.tab; }).map(function (k, i) {
      var d = SH[k]; return '<button class="unit" style="--i:' + i + '" data-k="' + k + '" title="' + esc(d.sub1) + '"><canvas width="208" height="116"></canvas><span class="nm">' + esc(d.n) + '</span><span class="cost">' + d.cost + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('roster').querySelectorAll('.unit'), function (b) { R.thumb(b.querySelector('canvas'), b.dataset.k); });
    blurb(null);
  }
  function gunList(d, role) {
    var by = {}, out = [];
    d.mounts.forEach(function (m) { if (m.r === role) by[m.g] = (by[m.g] || 0) + m.n; });
    Object.keys(by).sort(function (a, b) { return G[b].cal - G[a].cal; }).forEach(function (g) { out.push(by[g] + ' × ' + G[g].n); });
    return out;
  }
  function specRows(d) {
    var rows = [], mg = gunList(d, 'm'), sg = gunList(d, 's');
    rows.push(['Speed', d.v + ' kn' + (d.prop === 'sail' ? ' under sail' : '') + (d.subm ? ', ' + d.subm.vs + ' submerged' : '')]);
    if (mg.length) rows.push(['Guns', mg.join(', ') + (d.gm[0] ? ' (reach ' + (G[d.gm[0]].rmax / 1000).toFixed(1) + ' km)' : '')]);
    if (sg.length) rows.push(['Also', sg.join(', ')]);
    rows.push(['Protection', d.wood ? Math.round(d.belt * 60) + ' mm of oak' : d.belt ? 'belt ' + d.belt + ' mm, deck ' + d.deck + ' mm' : 'none']);
    if (d.tt) rows.push(['Torpedoes', d.tt.n + ' per salvo, ' + d.tt.salvos + (d.tt.salvos > 1 ? ' salvoes' : ' salvo') + ': ' + TP[d.tt.t].n + ', ' + (TP[d.tt.t].rng / 1000).toFixed(1) + ' km at ' + TP[d.tt.t].spd + ' kn']);
    if (d.air) rows.push(['Aircraft', [d.air.f[1] + ' ' + PL[d.air.f[0]].n + 's'].concat(d.air.strike.map(function (s) { return s[1] + ' ' + PL[s[0]].n + 's'; })).join(', ')]);
    var x = []; if (d.radar) x.push('radar'); if (d.sonar) x.push('sonar'); if (d.dc) x.push('depth charges'); if (d.smoke) x.push('smoke'); if (d.ramBow) x.push('ram bow'); if (d.night) x.push('night optics');
    if (x.length) rows.push(['Fitted with', x.join(', ')]);
    rows.push(['Size', Math.round(d.L) + ' m, ' + fmt(d.disp) + ' t, crew ' + fmt(d.crew)]);
    return rows;
  }
  function blurb(k) {
    k = k || App.tool; var b = $('blurb'); b.hidden = !k; if (!k) return;
    var d = SH[k], r = specRows(d);
    b.innerHTML = '<b>' + esc(d.n) + '</b>' + esc(d.d) + '<div class="st">' + esc(r[0][1]) + (r[1] && r[1][0] === 'Guns' ? '; ' + esc(r[1][1]) : '') + '</div>';
  }
  function refreshTop() {
    var t = App.edit, cost = T.fleetCost(App.fleets[t]), bud = budgetFor(t), left = bud - cost, sandbox = App.kind === 'sandbox';
    var room = App.kind === 'mp';
    $('tbsettings').hidden = !(sandbox || room); $('tbsides').hidden = !sandbox; $('seral').hidden = !room;
    $('tbtitle').parentNode.hidden = sandbox;
    $('tbtitle').textContent = App.kind === 'challenge' ? App.sc.n : App.kind === 'mp' ? 'You are ' + TEAM[App.me] : 'Sandbox';
    $('tbsub').textContent = App.kind === 'challenge' ? App.sc.hint : App.kind === 'mp' ? T.MAPS[App.cfg.map].n + ', ' + T.VIS[App.cfg.vis].n.toLowerCase() + (App.cfg.eras ? ', ' + T.ERAS[App.cfg.eras[0]].n.toLowerCase() + ' only' : '') : App.fleets[0].length + ' Blue, ' + App.fleets[1].length + ' Red';
    $('tbsub').title = $('tbsub').textContent;
    $('tbleft').textContent = bud > 1e8 ? fmt(cost) : fmt(left); $('tbof').textContent = bud > 1e8 ? 'points fielded' : 'of ' + fmt(bud) + ' left';
    $('tbmeter').style.width = (bud > 1e8 ? 100 : M.clamp(cost / bud * 100, 0, 100)) + '%'; $('tbbudget').classList.toggle('over', left < 0);
    Array.prototype.forEach.call($('tbsides').children, function (b) { b.classList.toggle('on', +b.dataset.team === t); });
    Array.prototype.forEach.call($('roster').querySelectorAll('.unit'), function (b) { b.classList.toggle('on', b.dataset.k === App.tool); b.classList.toggle('dear', SH[b.dataset.k].cost > left); });
    var st = $('tbstart'), foe = $('tbfoe');
    if (App.kind === 'mp') {
      st.textContent = App.mp.my ? 'Change fleet' : 'Ready'; st.disabled = !App.mp.my && (App.fleets[App.me].length === 0 || left < 0);
      foe.hidden = false; foe.textContent = !Net.connected() ? 'Link lost, reconnecting…' : App.mp.their ? 'Opponent is ready' : 'Opponent is placing ships'; foe.classList.toggle('ready', !!App.mp.their && Net.connected());
    } else { st.textContent = 'Fight!'; st.disabled = App.fleets[0].length === 0 || T.fleetCost(App.fleets[0]) > budgetFor(0); foe.hidden = true; }
    st.classList.toggle('ready', !st.disabled && !(App.kind === 'mp' && App.mp.my));
    var bk = t + ':' + cost; if (App.budK !== bk) { if (App.budK != null) bump($('tbbudget'), 'bump'); App.budK = bk; }
    if (sandbox || room) { $('smap').value = App.cfg.map; $('sbudget').value = App.cfg.budget; $('svis').value = App.cfg.vis; $('swind').value = App.cfg.wind; $('sera').value = App.cfg.eras ? App.cfg.eras[0] : ''; }
  }
  function refreshOrders() {
    var o = $('orders'), fl = App.fleets[App.edit], sel = App.sel.filter(function (i) { return fl[i]; });
    App.sel = sel; o.hidden = !(App.mode === 'place' && sel.length);
    if (!sel.length) return;
    var first = fl[sel[0]], d = SH[first.k], same = sel.every(function (i) { return fl[i].k === first.k; }), stances = d.st.slice(), lock = !canEdit();
    sel.forEach(function (i) { stances = stances.filter(function (s) { return SH[fl[i].k].st.indexOf(s) >= 0; }); });
    var cur = sel.every(function (i) { return fl[i].st === first.st; }) ? first.st : null, cfl = sel.every(function (i) { return fl[i].fl === first.fl; }) ? first.fl : null;
    var h = '<h3>' + (sel.length > 1 ? sel.length + ' × ' : '') + esc(same ? d.n : 'ships') + '</h3><div class="sub">' + (same ? esc(d.sub1) + ', ' : '') + fmt(sel.reduce(function (a, i) { return a + SH[fl[i].k].cost; }, 0)) + ' points</div>';
    h += '<h5>Doctrine</h5><div class="stances">' + stances.map(function (s) { return '<button data-st="' + s + '"' + (s === cur ? ' class="on"' : '') + (lock ? ' disabled' : '') + '>' + esc(T.STANCES[s].n) + '</button>'; }).join('') + '</div>';
    h += '<p class="note">' + (cur ? esc(T.STANCES[cur].d) : 'Mixed doctrines.') + '</p>';
    h += '<h5>Approach</h5><div class="rowbtn">' + [[0, 'Direct'], [-1, 'Flank north'], [1, 'Flank south']].map(function (a) { return '<button data-fl="' + a[0] + '"' + (a[0] === cfl ? ' class="on"' : '') + (lock ? ' disabled' : '') + '>' + a[1] + '</button>'; }).join('') + '</div>';
    h += '<h5>Station</h5><div class="rowbtn"><button data-form="col"' + (lock || sel.length < 2 ? ' disabled' : '') + '>Column</button><button data-form="abr"' + (lock || sel.length < 2 ? ' disabled' : '') + '>Line abreast</button><button data-rot="-1"' + (lock ? ' disabled' : '') + ' aria-label="Turn to port">Turn ↺</button><button data-rot="1"' + (lock ? ' disabled' : '') + ' aria-label="Turn to starboard">Turn ↻</button></div>';
    h += '<div class="rowbtn" style="margin-top:12px"><button data-del="1"' + (lock ? ' disabled' : '') + '>Remove</button></div>';
    if (same) h += '<dl class="spec">' + specRows(d).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>';
    var sc = o.firstChild && o.firstChild.scrollTop || 0; o.innerHTML = '<div class="scroll">' + h + '</div>'; o.firstChild.scrollTop = sc;
  }
  var posT = 0;
  function sendPos() { if (App.kind !== 'mp') return; clearTimeout(posT); posT = setTimeout(function () { if (App.kind === 'mp' && App.mode === 'place') Net.send({ t: 'pos', p: App.fleets[App.me].map(function (e) { return [e.x, e.y]; }) }); }, 150); }
  function changed() { App.dirty = true; save(); refreshTop(); sendPos(); }
  function tryPlace(k, wx, wy, sq, quiet) {
    var t = App.edit, d = SH[k], fl = App.fleets[t], er = erasFor(t), i, e, dx, dy, r;
    if (!canEdit()) { if (!quiet) toast(App.kind === 'mp' ? 'You are marked ready. Press “Change fleet” to edit.' : 'The enemy fleet is fixed in a challenge.'); return false; }
    if (er && er.indexOf(d.era) < 0) return false;
    if (!inZone(t, wx, wy)) { if (!quiet) toast('Place ships inside the ' + TEAM[t].toLowerCase() + ' box.'); return false; }
    if (fl.length >= MAXU || (d.era === 4 && modern(fl) >= MAXMOD)) { if (!quiet) toast(d.era === 4 ? 'A fleet can hold ' + MAXMOD + ' Second World War ships. Older ships are limited only by budget.' : 'That is ' + MAXU + ' ships, as many as a browser can keep afloat.'); return false; }
    if (T.fleetCost(fl) + d.cost > budgetFor(t)) { if (!quiet) toast('Not enough budget for a ' + d.n.toLowerCase() + ' (' + d.cost + ').'); return false; }
    for (i = 0; i < fl.length; i++) { e = fl[i]; dx = e.x - wx; dy = e.y - wy; r = (SH[e.k].L + d.L) * 0.32 + 10; if (dx * dx + dy * dy < r * r) return false; }
    fl.push({ k: k, x: Math.round(wx), y: Math.round(wy), h: faceEnemy(t), st: d.dst, fl: 0, sq: sq });
    changed(); T.Audio.ui('place'); fly(wx, wy, '−' + d.cost); return true;
  }
  function removeIdx(list) {
    if (!canEdit()) return;
    var fl = App.fleets[App.edit], set = {}; list.forEach(function (i) { set[i] = 1; });
    App.fleets[App.edit] = fl.filter(function (e, i) { return !set[i]; }); App.sel = []; changed(); refreshOrders(); chrome(); T.Audio.ui('remove');
  }
  function pickEntry(px, py) {
    if (App.dirty) rebuild();
    var id = R.pick(App.S, px, py, App.edit); if (id < 0) return -1;
    return id - App.base[App.edit];
  }
  function loadDoctrine(key) {
    if (!key || !canEdit()) return;
    var t = App.edit, doc = T.DOCTRINES[key];
    App.fleets[t] = sanitize(T.buildFleet(doc.g, budgetFor(t) > 1e8 ? 4000 : budgetFor(t), t, map(), (Math.random() * 1e9) | 0, MAXU), t);
    App.sel = []; changed(); refreshOrders(); chrome(); toast(TEAM[t] + ' fields: ' + doc.n + '. ' + doc.d, 4200);
  }
  function reform(kind) {
    var fl = App.fleets[App.edit], sel = App.sel, z = T.zone(map(), App.edit), n = sel.length, i, e, cx = 0, cy = 0, gap = 0;
    if (n < 2 || !canEdit()) return;
    sel.forEach(function (ix) { e = fl[ix]; cx += e.x; cy += e.y; gap = Math.max(gap, Math.max(SH[e.k].L * 2.4, SH[e.k].L + 70)); });
    cx /= n; cy /= n;
    var h = fl[sel[0]].h, c = Math.cos(h), s = Math.sin(h), ax = kind === 'col' ? -c : -s, ay = kind === 'col' ? -s : c;
    var span = kind === 'col' ? Math.abs(ax) * (z.x1 - z.x0) + Math.abs(ay) * (z.y1 - z.y0) : Math.abs(ax) * (z.x1 - z.x0) + Math.abs(ay) * (z.y1 - z.y0);
    gap = Math.min(gap, span * 0.96 / (n - 1));
    var ox = cx - ax * gap * (n - 1) / 2, oy = cy - ay * gap * (n - 1) / 2;
    // slide the whole formation back inside the box
    var minx = Math.min(ox, ox + ax * gap * (n - 1)), maxx = Math.max(ox, ox + ax * gap * (n - 1)), miny = Math.min(oy, oy + ay * gap * (n - 1)), maxy = Math.max(oy, oy + ay * gap * (n - 1));
    if (minx < z.x0) ox += z.x0 - minx; if (maxx > z.x1) ox -= maxx - z.x1; if (miny < z.y0) oy += z.y0 - miny; if (maxy > z.y1) oy -= maxy - z.y1;
    var sq = fl[sel[0]].sq;
    for (i = 0; i < n; i++) { e = fl[sel[i]]; e.x = Math.round(M.clamp(ox + ax * gap * i, z.x0, z.x1)); e.y = Math.round(M.clamp(oy + ay * gap * i, z.y0, z.y1)); e.sq = sq; }
    changed();
  }

  /* ---------------- battle ---------------- */
  function begin(seed) {
    App.seed = seed | 0; App.S = T.newBattle(battleCfg(seed)); App.mode = 'battle'; App.acc = 0; App.alpha = 1; App.paused = false; App.shown = false; App.overAt = 0; App.auto = false; App.camT = null; App.picked = -1;
    App.mp.hashes = {}; App.mp.peer = {}; App.mp.peerTick = 0; App.mp.snapWait = false;
    R.reset(); R.labels = $('bars').classList.contains('on'); R.cam.yaw = 0; R.cam.pitch = 0.74; screen(null); chrome(); $('log').innerHTML = ''; $('card').hidden = true;
    $('hname0').textContent = App.kind === 'mp' ? (App.me === 0 ? 'You' : 'Opponent') : 'Blue'; $('hname1').textContent = App.kind === 'mp' ? (App.me === 1 ? 'You' : 'Opponent') : 'Red';
    $('hquit').textContent = App.kind === 'mp' ? 'Leave match' : 'Back to fleets';
    setSpeed(App.speed, false, true); $('autocam').classList.remove('on'); fitAll(true); App.camT = null; hud(true); T.Audio.mood('war'); T.Audio.ui('start');
    $('linkstate').hidden = App.kind !== 'mp';
    $('toast').classList.remove('on');
    var bn = $('banner'); bn.classList.remove('go'); void bn.offsetWidth; bn.classList.add('go');
  }
  function setSpeed(v, paused, silent) {
    if (v > 0) { App.speed = v; store('ctt-speed2', v); }
    App.paused = !!paused;
    Array.prototype.forEach.call($('speeds').children, function (b) { var s = +b.dataset.s; b.classList.toggle('on', App.paused ? s === 0 : s === App.speed); });
    if (!silent && App.kind === 'mp' && App.mode === 'battle') Net.send({ t: 'speed', v: App.speed, p: App.paused });
  }
  var WHY = { sunk: 'sunk by gunfire', struck: 'struck her colours', blew: 'blew up', torp: 'torpedoed and sunk', founder: 'foundered', burnt: 'burnt to the waterline', ram: 'rammed and sunk', scuttled: 'abandoned and sinking', dc: 'depth-charged', lit: 'set alight and aimed', grapple: 'grappled her enemy', taken: 'taken by boarding' };
  var POP = { sunk: 'sunk!', struck: 'strikes!', blew: 'blows up!', torp: 'torpedoed!', founder: 'founders!', burnt: 'burnt out!', ram: 'rammed!', scuttled: 'goes down', dc: 'depth-charged!', lit: 'alight!', grapple: 'boards!', taken: 'taken!' };
  function shipName(u) { return T.NAMES[u.nm] + ' (' + SH[u.k].n.toLowerCase() + ')'; }
  function logEvents(S) {
    var ev = S.ev, i, e, li, u, log = $('log');
    for (i = 0; i < ev.length; i++) {
      e = ev[i]; if (e[0] !== 'm' || App.mode !== 'battle') continue; u = S.units[e[1]];
      var lp = R.pops && R.pops[R.pops.length - 1], pdy = lp && lp.u === u.id && performance.now() - lp.t0 < 1500 ? (lp.dy || 0) + 26 : 0;
      if (R.pops && R.pops.length < 14) R.pops.push({ u: u.id, dy: pdy, x: u.x, y: u.y, s: T.NAMES[u.nm] + ' ' + (POP[e[2]] || e[2]), c: e[2] === 'taken' || e[2] === 'grapple' || e[2] === 'lit' ? '#ffe9a8' : u.team ? '#ffb3a6' : '#b9dcff', t0: performance.now() });
      li = document.createElement('li'); li.textContent = shipName(u) + ' ' + (WHY[e[2]] || e[2]);
      li.style.setProperty('--c', T.COL.team[e[2] === 'taken' ? 1 - u.team : u.team]);
      log.appendChild(li); while (log.children.length > 7) log.removeChild(log.firstChild);
      (function (el) { setTimeout(function () { el.classList.add('old'); }, 9000); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 10500); })(li);
    }
  }
  function hud(force) {
    var S = App.S, now = performance.now(); if (!force && now - App.hudT < 200) return; App.hudT = now;
    var left = [T.fleetLeft(S, 0), T.fleetLeft(S, 1)], el, n;
    $('hbar0').style.width = (left[0] + left[1] > 0 ? M.clamp(left[0] / (left[0] + left[1]) * 100, 3, 97) : 50) + '%';            // tug of war: whoever has more fleet left pushes the line across
    for (var t = 0; t < 2; t++) { el = $('hcount' + t); n = Math.max(0, S.alive[t]); if (el.textContent !== String(n)) { if (+el.textContent > n && !force) bump(el.parentNode, 'hit'); el.textContent = n; } }
    var sec = Math.floor(S.tick / 10); $('hclock').textContent = Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2);
    if (App.picked >= 0) card();
  }
  function gauge(cls, v) { return '<div class="gauge ' + cls + '"><i style="width:' + M.clamp(v * 100, 0, 100).toFixed(0) + '%"></i></div>'; }
  function card() {
    var S = App.S, u = S.units[App.picked], c = $('card'); if (!u) { c.hidden = true; return; }
    var d = SH[u.k], tags = [], st = u.state === 0 ? T.STANCES[u.st].n : u.state === 1 ? 'Struck' : 'Lost';
    if (u.rud) tags.push(['Rudder jammed', 1]); if (!u.fcOk) tags.push(['Fire control out', 1]); if (u.prop < 0.6) tags.push([d.prop === 'sail' ? 'Rigging cut up' : 'Engines damaged', 1]);
    if (u.dep) tags.push([u.dep === 1 ? 'Periscope depth' : 'Deep', 0]); if (u.smk > 0) tags.push(['Making smoke', 0]); if (u.grap >= 0) tags.push(['Boarding', 0]); if (u.lit) tags.push(['Alight', 1]);
    if (d.tt) tags.push([u.tn + (u.tn === 1 ? ' salvo' : ' salvoes') + ' of torpedoes', 0]);
    if (u.air) { var up = 0, on = 0, P = S.planes; u.air.planes.forEach(function (i) { var p = P[i]; if (p.s === 8) return; if (T.airborne(p)) up++; else on++; }); tags.push([up + ' aloft, ' + on + ' aboard', 0]); if (S.tick < u.air.deckOut) tags.push(['Flight deck out', 1]); }
    var guns = 0, tot = 0; d.mounts.forEach(function (m, i) { tot += m.n; guns += Math.max(0, Math.min(m.n, u.m[i].a)); });
    c.hidden = false;
    c.innerHTML = '<div class="scroll"><h3 style="color:' + (u.team ? 'var(--red)' : 'var(--blue)') + '">' + esc(T.NAMES[u.nm]) + '</h3><div class="sub">' + esc(d.n) + ', ' + esc(st.toLowerCase()) + ', ' + (u.v / M.KN).toFixed(0) + ' kn</div>' +
      'Hull' + gauge('hull', u.hp / d.hpMax) + 'Flooding' + gauge('flood', u.flood) + 'Fire' + gauge('fire', u.fire) + 'Crew' + gauge('', u.crew) + (tot ? 'Guns ' + guns + ' of ' + tot + gauge('', guns / tot) : '') +
      '<div class="tags">' + tags.map(function (t) { return '<span' + (t[1] ? ' class="bad"' : '') + '>' + esc(t[0]) + '</span>'; }).join('') + '</div>' + '</div>';
  }
  function showResult() {
    var S = App.S, w = S.winner, mp = App.kind === 'mp', h = $('rhead');
    App.shown = true;
    h.className = w === 0 ? 'blue' : w === 1 ? 'red' : '';
    h.textContent = w < 0 ? 'A drawn battle' : mp ? (w === App.me ? 'You win' : 'You lose') : App.kind === 'challenge' ? (w === 0 ? 'Challenge won' : 'Defeat') : TEAM[w] + ' wins';
    var min = Math.floor(S.tick / 600), sec = Math.floor(S.tick / 10) % 60, won = w >= 0 && (mp ? w === App.me : App.kind === 'challenge' ? w === 0 : true);
    var lostShare = w < 0 ? 0 : S.stats[w].lost / (S.total[w] || 1), TAGS = ['Rule the waves.', 'The sea has spoken.', 'Somebody call the Admiralty.', 'That went about as planned.', 'Splendid shooting.'];
    $('rtag').textContent = w < 0 ? 'Nobody is happy about this.' : !won ? (lostShare > 0.6 ? 'So close. Go again.' : 'Back to the drawing board.') : lostShare === 0 ? 'Not a scratch on the paintwork.' : lostShare > 0.7 ? 'Technically a win.' : S.tick < 1800 ? 'Over before the tea went cold.' : TAGS[(App.seed >>> 0) % TAGS.length];
    confetti(won ? 70 : 0);
    $('rwhy').textContent = (S.why === 'destroyed' ? 'The losing fleet was sunk, burnt or taken' : S.why === 'quiet' ? 'The fleets lost touch; decided on what was left afloat' : 'Night fell after ninety minutes; decided on what was left afloat') + ', ' + min + ' min ' + sec + ' s after first sighting.';
    var st = S.stats, n = [0, 0]; App.fleets.forEach(function (f, i) { n[i] = f.length; });
    function row(l, a, b) { return '<tr><th>' + l + '</th><td>' + a + '</td><td>' + b + '</td></tr>'; }
    function pc(h2, s) { return s ? fmt(h2) + ' of ' + fmt(s) + ' (' + (h2 / s * 100).toFixed(1) + '%)' : 'none'; }
    $('rtable').innerHTML = '<thead><tr><th></th><th>' + $('hname0').textContent + '</th><th>' + $('hname1').textContent + '</th></tr></thead><tbody>' +
      row('Ships engaged', n[0], n[1]) + row('Sunk or burnt', st[0].sunk, st[1].sunk) + row('Struck or taken', st[0].struck, st[1].struck) + row('Points lost', fmt(st[0].lost), fmt(st[1].lost)) +
      row('Shells on target', pc(st[0].hits, st[0].shots), pc(st[1].hits, st[1].shots)) + row('Torpedo hits', pc(st[0].thits, st[0].torps), pc(st[1].thits, st[1].torps)) +
      (st[0].bombs + st[1].bombs ? row('Bomb hits', pc(st[0].bhits, st[0].bombs), pc(st[1].bhits, st[1].bombs)) : '') + (st[0].plost + st[1].plost ? row('Aircraft lost', st[0].plost, st[1].plost) : '') + '</tbody>';
    $('ragain').textContent = mp ? 'Rematch' : 'Edit fleets'; $('rrerun').hidden = mp;
    var nx = $('rnext'); nx.hidden = true;
    if (App.kind === 'challenge' && w === 0) { var done = store('ctt-done') || {}; done[App.sc.id] = 1; store('ctt-done', done); var i = T.SCENARIOS.indexOf(App.sc); if (T.SCENARIOS[i + 1]) nx.hidden = false; }
    screen('result'); T.Audio.mood('calm'); T.Audio.ui(w < 0 ? 'lose' : (mp ? w === App.me : w === 0) ? 'win' : 'lose');
  }
  function leaveBattle(toPlace) {
    if (App.kind === 'mp' && !toPlace) { Net.send({ t: 'left' }); Net.close(); App.mp.on = false; }
    if (toPlace) enterPlace(App.kind, { keep: true }); else { screen('menu'); startDemo(); }
  }

  /* ---------------- canvas input ---------------- */
  var drag = null, pts = {}, pinch = null, mouse = { x: 0, y: 0, in: false };
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function stopAuto() { App.auto = false; App.camT = null; $('autocam').classList.remove('on'); }
  function zoomAt(px, py, f) { var m = map(); R.zoomAt(px, py, f, 80, Math.max(m.w, m.h) * 2.8); stopAuto(); }
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  cv.addEventListener('wheel', function (e) { e.preventDefault(); if (App.mode === 'menu') return; var p = pos(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  cv.addEventListener('pointerdown', function (e) {
    if (App.mode === 'menu') return;
    var p = pos(e); pts[e.pointerId] = p; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
    var ids = Object.keys(pts);
    if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; drag = null; return; }
    R.updateCam();
    var w = R.unproject(p.x, p.y), pan = { type: 'pan', x: p.x, y: p.y, grab: w, moved: false, btn: e.button }, orbit = { type: 'orbit', x: p.x, y: p.y, moved: false, btn: e.button };
    if (e.button === 1) { drag = orbit; return; }
    if (App.mode !== 'place') { drag = e.button === 2 ? orbit : pan; return; }
    var hit = pickEntry(p.x, p.y), fl = App.fleets[App.edit];
    if (e.button === 2) { if (hit >= 0) removeIdx([hit]); else drag = orbit; return; }
    if (hit >= 0 && w) {
      var sq = fl[hit].sq; App.sel = e.shiftKey ? [hit] : fl.map(function (en, i) { return en.sq === sq ? i : -1; }).filter(function (i) { return i >= 0; });
      drag = { type: 'move', wx: w.x, wy: w.y, orig: App.sel.map(function (i) { return [fl[i].x, fl[i].y]; }), moved: false, x: p.x, y: p.y };
      refreshOrders(); chrome(); return;
    }
    if (App.tool && w) { var nsq = nextSq(App.edit), ok = tryPlace(App.tool, w.x, w.y, nsq, false); drag = { type: 'paint', sq: nsq, lx: w.x, ly: w.y, any: ok }; if (ok) { App.sel = [App.fleets[App.edit].length - 1]; refreshOrders(); chrome(); } return; }
    drag = pan;
  });
  cv.addEventListener('pointermove', function (e) {
    var p = pos(e), w; mouse.x = p.x; mouse.y = p.y; mouse.in = true;
    if (pts[e.pointerId]) pts[e.pointerId] = p;
    var ids = Object.keys(pts);
    if (pinch && ids.length === 2) {
      var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      R.updateCam(); var w0 = R.unproject(pinch.mx, pinch.my);
      if (pinch.d > 0) zoomAt(mx, my, d / pinch.d);
      if (w0) R.grab(w0, mx, my);
      pinch = { d: d, mx: mx, my: my }; return;
    }
    if (!drag) { if (App.mode !== 'menu' && App.S) R.hover = R.pick(App.S, p.x, p.y, App.mode === 'place' ? App.edit : null); return; }
    if (drag.type === 'pan') {
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 5) return;
      drag.moved = true; if (drag.grab) R.grab(drag.grab, p.x, p.y); stopAuto();
    } else if (drag.type === 'orbit') {
      drag.moved = true; R.orbit((p.x - drag.x) * 0.006, (p.y - drag.y) * 0.005); drag.x = p.x; drag.y = p.y;
      if (App.mode === 'place') fitAll(false);
    } else if (drag.type === 'paint') {
      w = R.unproject(p.x, p.y); if (!w) return;
      var d2 = SH[App.tool], gap = d2.cat === 'tb' ? d2.L * 1.8 + 40 : Math.max(d2.L * 2.4, d2.L + 70);
      if (Math.hypot(w.x - drag.lx, w.y - drag.ly) >= gap) { if (tryPlace(App.tool, w.x, w.y, drag.sq, true)) { drag.lx = w.x; drag.ly = w.y; var fl = App.fleets[App.edit]; App.sel = fl.map(function (en, i) { return en.sq === drag.sq ? i : -1; }).filter(function (i) { return i >= 0; }); refreshOrders(); chrome(); } }
    } else if (drag.type === 'move' && canEdit()) {
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 5) return;
      w = R.unproject(p.x, p.y); if (!w) return;
      drag.moved = true;
      var dx = w.x - drag.wx, dy = w.y - drag.wy, z = T.zone(map(), App.edit), f2 = App.fleets[App.edit];
      drag.orig.forEach(function (o) { dx = M.clamp(dx, z.x0 - o[0], z.x1 - o[0]); dy = M.clamp(dy, z.y0 - o[1], z.y1 - o[1]); });
      App.sel.forEach(function (ix, j) { f2[ix].x = Math.round(drag.orig[j][0] + dx); f2[ix].y = Math.round(drag.orig[j][1] + dy); });
      App.dirty = true;
    }
  });
  function up(e) {
    delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null;
    var d = drag; drag = null; if (!d) return;
    if (d.type === 'move' && d.moved) { save(); sendPos(); return; }
    if (d.type === 'pan' && !d.moved && d.btn === 0) {
      var p = pos(e);
      if (App.mode === 'battle') { App.picked = R.pick(App.S, p.x, p.y, null); R.sel = App.picked; if (App.picked >= 0) card(); else $('card').hidden = true; }
      else if (App.mode === 'place') { App.sel = []; refreshOrders(); chrome(); }
    }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', function () { mouse.in = false; R.hover = -1; });
  window.addEventListener('resize', function () { R.resize(); });
  window.addEventListener('keydown', function (e) {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    var pk = { w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (pk && App.mode !== 'menu' && $('result').hidden) { var st = R.cam.dist * 0.07, cy = Math.cos(R.cam.yaw), sy = Math.sin(R.cam.yaw); R.cam.tx += (pk[0] * cy - pk[1] * sy) * st; R.cam.ty += (pk[0] * sy + pk[1] * cy) * st; stopAuto(); e.preventDefault(); return; }
    if (App.mode !== 'menu' && (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E')) { R.orbit(e.key === 'q' || e.key === 'Q' ? -0.2 : 0.2, 0); if (App.mode === 'place') fitAll(false); return; }
    if (App.mode === 'place') {
      var fl = App.fleets[App.edit];
      if (e.key === 'Escape') { App.tool = null; App.sel = []; refreshOrders(); refreshTop(); chrome(); blurb(null); }
      else if ((e.key === 'r' || e.key === 'R') && App.sel.length && canEdit()) { App.sel.forEach(function (i) { fl[i].h = r4(M.wrap(fl[i].h + (e.shiftKey ? -1 : 1) * Math.PI / 12)); }); changed(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && App.sel.length) { removeIdx(App.sel.slice()); e.preventDefault(); }
    } else if (App.mode === 'battle' && $('result').hidden) {
      if (e.key === ' ') { setSpeed(0, !App.paused); e.preventDefault(); }
      else if (e.key >= '1' && e.key <= '4') setSpeed([1, 8, 32, 128][+e.key - 1], false);
    }
  });

  /* ---------------- DOM wiring ---------------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]'); if (!b) return;
    var go = b.dataset.go;
    if (go === 'sandbox') enterPlace('sandbox');
    else if (go === 'challenges') { buildChallenges(); screen('challenges'); }
    else if (go === 'mp') { screen('mp'); $('mpchoose').hidden = false; $('mpwait').hidden = true; }
    else if (go === 'help') { App.back = App.mode === 'menu' ? 'menu' : null; screen('help'); }
    else if (go === 'back') screen(App.back);
    else if (go === 'menu') { if (App.mp.on && App.mode === 'menu') { Net.close(); App.mp.on = false; } screen('menu'); }
  });
  function buildChallenges() {
    var done = store('ctt-done') || {};
    $('chlist').innerHTML = T.SCENARIOS.map(function (sc, i) {
      return '<li' + (done[sc.id] ? ' class="done"' : '') + '><span class="n">' + (i + 1) + '</span><div><h3>' + esc(sc.n) + '</h3><p>' + esc(sc.d) + '</p><div class="meta">' + fmt(sc.budget) + ' points, ' + sc.eras.map(function (e) { return T.ERAS[e].n.toLowerCase(); }).join(' and ') + ' ships; ' + T.VIS[sc.vis].n.toLowerCase() + ', ' + T.MAPS[sc.map].d + '</div></div><button class="primary" data-ch="' + i + '">' + (done[sc.id] ? 'Play again' : 'Take it on') + '</button></li>';
    }).join('');
  }
  $('chlist').addEventListener('click', function (e) { var b = e.target.closest('[data-ch]'); if (b) enterPlace('challenge', { sc: T.SCENARIOS[+b.dataset.ch] }); });
  $('roster').addEventListener('click', function (e) { var b = e.target.closest('.unit'); if (!b || b.disabled) return; App.tool = App.tool === b.dataset.k ? null : b.dataset.k; T.Audio.ui('pick'); App.sel = []; refreshOrders(); refreshTop(); chrome(); blurb(null); });
  $('tabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; App.tab = +b.dataset.era; buildRoster(); refreshTop(); T.Audio.ui('pick'); });
  $('roster').addEventListener('mouseover', function (e) { var b = e.target.closest('.unit'); if (b) blurb(b.dataset.k); });
  $('roster').addEventListener('mouseleave', function () { blurb(null); });
  $('doctrine').addEventListener('change', function () { loadDoctrine(this.value); this.value = ''; });
  $('clear').addEventListener('click', function () { if (!canEdit()) return; App.fleets[App.edit] = []; App.sel = []; changed(); refreshOrders(); chrome(); });
  $('orders').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return; var fl = App.fleets[App.edit];
    if (b.dataset.st) App.sel.forEach(function (i) { fl[i].st = b.dataset.st; });
    else if (b.dataset.fl != null) App.sel.forEach(function (i) { fl[i].fl = +b.dataset.fl; });
    else if (b.dataset.form) reform(b.dataset.form);
    else if (b.dataset.rot) App.sel.forEach(function (i) { fl[i].h = r4(M.wrap(fl[i].h + (+b.dataset.rot) * Math.PI / 12)); });
    else if (b.dataset.del) { removeIdx(App.sel.slice()); return; }
    changed(); refreshOrders();
  });
  $('tbsides').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; App.edit = +b.dataset.team; App.sel = []; refreshTop(); refreshOrders(); chrome(); });
  $('tbback').addEventListener('click', function () { save(); if (App.kind === 'mp') { Net.send({ t: 'left' }); Net.close(); App.mp.on = false; } screen('menu'); startDemo(); });
  ['smap', 'sbudget', 'svis', 'swind', 'sera'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (App.kind === 'mp') {                                   // in a room either player may change the rules
        var c = JSON.parse(JSON.stringify(App.cfg));
        if (id === 'smap') c.map = this.value; else if (id === 'sbudget') c.budget = +this.value; else if (id === 'svis') c.vis = this.value; else if (id === 'swind') c.wind = +this.value; else c.eras = this.value === '' ? null : [+this.value];
        mpChange(c); return;
      }
      if (id === 'sera') return;
      var old = map();
      if (id === 'smap') { App.cfg.map = this.value; var m = map(); App.fleets.forEach(function (fl) { fl.forEach(function (e) { e.x = Math.round(e.x * m.w / old.w); e.y = Math.round(e.y * m.h / old.h); }); }); fitAll(true); }
      else if (id === 'sbudget') App.cfg.budget = +this.value; else if (id === 'svis') App.cfg.vis = this.value; else App.cfg.wind = +this.value;
      changed();
    });
  });
  $('tbstart').addEventListener('click', function () {
    if (App.kind === 'mp') { mpReady(); return; }
    if (!App.fleets[0].length) { toast('Blue has no ships. Pick one from the yard and click the sea.'); return; }
    if (!App.fleets[1].length) {
      var era = 0, keys; App.fleets[0].forEach(function (e) { era = Math.max(era, SH[e.k].era); });
      keys = Object.keys(T.DOCTRINES).filter(function (k) { return T.DOCTRINES[k].era === era; });
      var k = keys[Math.floor(Math.random() * keys.length)];
      App.fleets[1] = sanitize(T.buildFleet(T.DOCTRINES[k].g, Math.max(T.SHIPS[T.DOCTRINES[k].g[0].k].cost, T.fleetCost(App.fleets[0])), 1, map(), (Math.random() * 1e9) | 0, MAXU), 1);
      toast('Red had no ships, so it fields: ' + T.DOCTRINES[k].n + '.', 4000);
    }
    save(); begin((Math.random() * 2147483647) | 0);
  });
  $('speeds').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var s = +b.dataset.s; if (s === 0) setSpeed(0, !App.paused); else setSpeed(s, false); });
  function syncAudio() { Array.prototype.forEach.call(document.querySelectorAll('.aud button'), function (b) { b.classList.toggle('on', !!T.Audio[b.dataset.a]); }); }
  document.addEventListener('click', function (e) { var b = e.target.closest('.aud button'); if (!b) return; T.Audio.set(b.dataset.a, !T.Audio[b.dataset.a]); syncAudio(); });
  syncAudio();
  $('autocam').addEventListener('click', function () { App.auto = !App.auto; this.classList.toggle('on', App.auto); });
  $('warp').addEventListener('click', function () { App.warp = !App.warp; this.classList.toggle('on', App.warp); });
  $('bars').addEventListener('click', function () { R.labels = !R.labels; this.classList.toggle('on', R.labels); });
  $('hquit').addEventListener('click', function () { leaveBattle(App.kind !== 'mp'); });
  $('ragain').addEventListener('click', function () { if (App.kind === 'mp') { Net.send({ t: 'again' }); } enterPlace(App.kind, { keep: true }); });
  $('rrerun').addEventListener('click', function () { begin((Math.random() * 2147483647) | 0); });
  $('rnext').addEventListener('click', function () { enterPlace('challenge', { sc: T.SCENARIOS[T.SCENARIOS.indexOf(App.sc) + 1] }); });
  $('rmenu').addEventListener('click', function () { if (App.kind === 'mp') { Net.send({ t: 'left' }); Net.close(); App.mp.on = false; } screen('menu'); startDemo(); });
  opts($('smap'), Object.keys(T.MAPS).map(function (k) { return [k, T.MAPS[k].n + ' (' + T.MAPS[k].d + ')']; }), 'cove');
  opts($('sbudget'), BUDGETS.map(function (b) { return [b, fmt(b)]; }), 4000);
  opts($('svis'), Object.keys(T.VIS).map(function (k) { return [k, T.VIS[k].n]; }), 'day');
  opts($('swind'), WINDS, -1);
  opts($('sera'), [['', 'any era']].concat(T.ERAS.map(function (e, i) { return [i, e.n + ' only']; })), '');
  opts($('mpmap'), Object.keys(T.MAPS).map(function (k) { return [k, T.MAPS[k].n + ' (' + T.MAPS[k].d + ')']; }), 'coast');
  opts($('mpbudget'), BUDGETS.map(function (b) { return [b, fmt(b)]; }), 4000);
  opts($('mpvis'), Object.keys(T.VIS).map(function (k) { return [k, T.VIS[k].n]; }), 'day');
  opts($('mpera'), [['', 'Any era']].concat(T.ERAS.map(function (e, i) { return [i, e.n + ' only']; })), '');

  /* ---------------- multiplayer ---------------- */
  var mp = App.mp;
  function mpCfgOk(c) { return c && T.MAPS[c.map] && T.VIS[c.vis] && BUDGETS.indexOf(c.budget) >= 0 && WINDS.some(function (w) { return w[0] === c.wind; }) && c.kn === 14 && (c.eras === null || (Array.isArray(c.eras) && c.eras.length === 1 && T.ERAS[c.eras[0]])); }
  /* New room rules: keep my ships where the new sea, budget and era list allow, and nobody is ready any more. */
  function applyMpCfg(c, fromPeer) {
    var old = map(), me = App.me;
    App.cfg = { map: c.map, vis: c.vis, wind: c.wind, kn: 14, budget: c.budget, eras: c.eras ? [c.eras[0]] : null }; App.mpCfg = App.cfg;
    var m = map(); App.fleets[me].forEach(function (e) { e.x = e.x * m.w / old.w; e.y = e.y * m.h / old.h; });
    App.fleets[me] = sanitize(App.fleets[me], me).filter(function (e) { return !App.cfg.eras || App.cfg.eras.indexOf(SH[e.k].era) >= 0; });
    if (App.tool && App.cfg.eras && App.cfg.eras.indexOf(SH[App.tool].era) < 0) App.tool = null;
    mp.my = null; mp.their = null; mp.theirFleet = null; mp.sent = false; App.sel = [];
    rebuild(); chrome(); buildRoster(); refreshTop(); refreshOrders(); fitAll(true); mp.shadow = []; sendPos();
    if (fromPeer) toast('Your opponent changed the rules: ' + T.MAPS[c.map].n + ', ' + fmt(c.budget) + ' points, ' + T.VIS[c.vis].n.toLowerCase() + (c.eras ? ', ' + T.ERAS[c.eras[0]].n.toLowerCase() + ' only' : ', any era') + '.', 5000);
  }
  function mpChange(c) {
    if (!mpCfgOk(c) || App.mode !== 'place') return;
    if (mp.sent) { toast('Both fleets are locked in; the battle is about to start.'); refreshTop(); return; }
    applyMpCfg(c, false); Net.send({ t: Net.role === 'host' ? 'set' : 'req', cfg: App.cfg });
  }
  $('mphost').addEventListener('click', function () {
    var er = $('mpera').value;
    App.mpCfg = { map: $('mpmap').value, vis: $('mpvis').value, wind: -1, kn: 14, budget: +$('mpbudget').value, eras: er === '' ? null : [+er] };
    mp.on = true; App.me = 0; var code = Net.host(); $('mpshow').textContent = code; $('mpchoose').hidden = true; $('mpwait').hidden = false; $('mpcopy').hidden = false;
  });
  $('mpjoin').addEventListener('click', function () {
    var code = $('mpcode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) { toast('Codes are five letters or digits.'); return; }
    mp.on = true; App.me = 1; Net.join(code); $('mpshow').textContent = code; $('mpchoose').hidden = true; $('mpwait').hidden = false; $('mpcopy').hidden = true;
  });
  $('mpcode').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('mpjoin').click(); });
  $('mpcancel').addEventListener('click', function () { Net.close(); mp.on = false; $('mpchoose').hidden = false; $('mpwait').hidden = true; });
  $('mpcopy').addEventListener('click', function () {
    var url = location.origin + location.pathname + '?join=' + Net.code + (Net.useLocal ? '&net=local' : '');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { toast('Invite link copied.'); }, function () { toast(url, 8000); }); else toast(url, 8000);
  });
  Net.onStatus = function (s, detail) {
    if (Net.role === 'host' && Net.code) $('mpshow').textContent = Net.code;
    $('mpstatus').textContent = s === 'connected' ? 'Connected.' : detail || s;
    var ls = $('linkstate'); ls.textContent = s === 'connected' ? 'Linked' + (Net.rtt ? ', ' + Net.rtt + ' ms' : '') : 'Link lost: the battle carries on, reconnecting'; ls.classList.toggle('bad', s !== 'connected');
    if (App.kind === 'mp' && App.mode === 'place') refreshTop();
  };
  function sendCfg() { Net.send({ t: 'cfg', cfg: App.mode === 'place' && App.kind === 'mp' ? App.cfg : App.mpCfg, mode: App.kind === 'mp' ? App.mode : 'lobby', h: mp.my ? mp.my.h : null }); }
  function mpReady() {
    if (mp.sent) return;
    if (mp.my) { mp.my = null; Net.send({ t: 'uncommit' }); refreshTop(); refreshOrders(); return; }
    var fl = sanitize(App.fleets[App.me], App.me); App.fleets[App.me] = fl;
    if (!validFleet(fl, App.me)) { toast('This fleet is over budget or outside the rules for this match.'); return; }
    var json = JSON.stringify(fl), salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    mp.my = { json: json, salt: salt, h: M.hashStr(json + salt) }; App.sel = []; App.tool = null;
    Net.send({ t: 'commit', h: mp.my.h }); refreshTop(); refreshOrders(); chrome(); maybeReveal();
    if (!mp.their) toast('Fleet locked in. Waiting for your opponent.');
  }
  function maybeReveal() { if (mp.my && mp.their != null && !mp.sent && Net.connected()) { mp.sent = true; Net.send({ t: 'reveal', fleet: JSON.parse(mp.my.json), salt: mp.my.salt }); mpMaybeStart(); } }
  function mpMaybeStart() {
    if (!mp.sent || !mp.theirFleet || App.me !== 0) return;
    var seed = M.hashStr(mp.my.salt + '|' + mp.theirSalt) | 0; Net.send({ t: 'start', seed: seed }); mpBegin(seed);
  }
  function mpBegin(seed) {
    if (!mp.my || !mp.theirFleet || App.mode !== 'place') return;
    App.fleets[App.me] = JSON.parse(mp.my.json); App.fleets[1 - App.me] = mp.theirFleet;
    begin(seed); toast('Both fleets revealed. Battle joined.');
  }
  Net.onMessage = function (m) {
    switch (m.t) {
      case '_up': if (Net.role === 'guest') Net.send({ t: 'hello', v: 1 }); sendPos(); break;
      case '_down': if (App.kind === 'mp' && App.mode === 'place') refreshTop(); break;
      case 'full': toast('That battle already has two players.', 4000); Net.close(); mp.on = false; $('mpchoose').hidden = false; $('mpwait').hidden = true; break;
      case 'hello':
        if (Net.role !== 'host') break;
        if (!(App.kind === 'mp' && (App.mode === 'place' || App.mode === 'battle'))) { App.cfg = JSON.parse(JSON.stringify(App.mpCfg)); App.me = 0; enterPlace('mp'); }
        sendCfg(); break;
      case 'cfg':
        if (Net.role !== 'guest' || !mpCfgOk(m.cfg)) break;
        if (!(App.kind === 'mp' && App.mode !== 'menu')) { App.cfg = m.cfg; App.me = 1; enterPlace('mp'); }
        else if (App.mode === 'place' && JSON.stringify(App.cfg) !== JSON.stringify(m.cfg) && !mp.sent) applyMpCfg(m.cfg, true);
        else if (App.mode === 'battle' && m.mode === 'place') enterPlace('mp', { keep: true });
        if (m.h != null && App.mode === 'place') mp.their = m.h;
        if (mp.my && App.mode === 'place') Net.send({ t: 'commit', h: mp.my.h });
        refreshTop(); maybeReveal(); break;
      case 'req':             // the guest asks for new rules: the host applies them and announces the result
        if (Net.role !== 'host' || App.kind !== 'mp' || App.mode !== 'place' || mp.sent || !mpCfgOk(m.cfg)) { if (Net.role === 'host' && App.kind === 'mp') Net.send({ t: 'set', cfg: App.cfg }); break; }
        applyMpCfg(m.cfg, true); Net.send({ t: 'set', cfg: App.cfg }); break;
      case 'set':
        if (Net.role !== 'guest' || App.kind !== 'mp' || App.mode !== 'place' || mp.sent || !mpCfgOk(m.cfg)) break;
        if (JSON.stringify(App.cfg) !== JSON.stringify(m.cfg)) applyMpCfg(m.cfg, true); break;
      case 'pos':             // where the other player's ships are, shown as unknown silhouettes
        if (App.kind !== 'mp' || !Array.isArray(m.p)) break;
        var zo = T.zone(map(), 1 - App.me);
        mp.shadow = m.p.slice(0, MAXU).filter(function (q) { return Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]); }).map(function (q) { return [M.clamp(+q[0], zo.x0, zo.x1), M.clamp(+q[1], zo.y0, zo.y1)]; }); break;
      case 'commit': if (App.mode !== 'place') break; mp.their = m.h; refreshTop(); maybeReveal(); if (!mp.my) toast('Your opponent is ready.'); break;
      case 'uncommit': if (!mp.sent) { mp.their = null; refreshTop(); } break;
      case 'reveal':
        if (App.mode !== 'place' || mp.their == null) break;
        if (M.hashStr(JSON.stringify(m.fleet) + m.salt) !== mp.their || !validFleet(m.fleet, 1 - App.me)) { toast('Your opponent\'s fleet did not match what they committed to. Match reset.', 5000); mp.my = null; mp.their = null; mp.sent = false; mp.theirFleet = null; Net.send({ t: 'again' }); refreshTop(); break; }
        mp.theirFleet = m.fleet; mp.theirSalt = String(m.salt); maybeReveal(); mpMaybeStart(); break;
      case 'start': if (Net.role === 'guest' && mp.sent) mpBegin(m.seed | 0); break;
      case 'h':
        if (App.mode !== 'battle') break;
        mp.peerTick = m.k; mp.peerAt = performance.now();
        if (mp.hashes[m.k] != null) checkHash(m.k, m.h); else mp.peer[m.k] = m.h; break;
      case 'needsnap': if (Net.role === 'host' && App.mode === 'battle') Net.send({ t: 'snap', data: T.snapshot(App.S) }); break;
      case 'snap':
        if (Net.role !== 'guest' || App.mode !== 'battle') break;
        try { App.S = T.restore(m.data); mp.hashes = {}; mp.peer = {}; mp.snapWait = false; R.wakes = {}; R.lastSimT = 0; toast('Resynchronised with the host.'); } catch (x) { toast('Could not resynchronise.'); } break;
      case 'speed': if (App.mode === 'battle') setSpeed(m.v === 1 || m.v === 8 || m.v === 32 || m.v === 128 ? m.v : App.speed, !!m.p, true); break;
      case 'again': if (App.kind === 'mp' && App.mode !== 'place') { enterPlace('mp', { keep: true }); toast('Back to the yard for a rematch.'); } else if (App.kind === 'mp') { mp.my = null; mp.their = null; mp.sent = false; mp.theirFleet = null; refreshTop(); } break;
      case 'left': toast('Your opponent left the match.', 5000); break;
    }
  };
  function checkHash(k, theirs) {
    if (mp.hashes[k] === theirs || mp.snapWait) return;
    if (Net.role === 'guest') { mp.snapWait = true; Net.send({ t: 'needsnap' }); }
  }
  function mpTick(S) {
    if (S.tick % 100 !== 0) return;
    var h = T.hash(S); mp.hashes[S.tick] = h; Net.send({ t: 'h', k: S.tick, h: h });
    if (mp.peer[S.tick] != null) { checkHash(S.tick, mp.peer[S.tick]); delete mp.peer[S.tick]; }
    if (S.tick % 2000 === 0) { var k; for (k in mp.hashes) if (+k < S.tick - 3000) delete mp.hashes[k]; for (k in mp.peer) if (+k < S.tick - 3000) delete mp.peer[k]; }
  }

  /* ---------------- frame loop ---------------- */
  var last = performance.now();
  function placeOverlay(o) {
    var fl = App.fleets[App.edit], e, d;
    if (App.sel.length) {
      o.links = App.sel.map(function (i) { return fl[i]; }).filter(Boolean).map(function (en) { return [en.x, en.y]; });
      e = fl[App.sel[0]];
      if (e) { d = SH[e.k]; o.rings = []; if (d.reach) o.rings.push({ x: e.x, y: e.y, r: d.reach, c: [1, 1, 1], a: 0.4 }); if (d.eng) o.rings.push({ x: e.x, y: e.y, r: d.eng, c: [1, 0.85, 0.3], a: 0.7 }); if (d.tt) o.rings.push({ x: e.x, y: e.y, r: TP[d.tt.t].rng, c: [0.55, 0.9, 1], a: 0.6 }); o.arrow = { x: e.x, y: e.y, h: e.h }; }
    }
    if (App.tool && mouse.in && !drag && canEdit()) {
      var w = R.unproject(mouse.x, mouse.y);
      if (w) o.ghost = { k: App.tool, team: App.edit, x: w.x, y: w.y, h: faceEnemy(App.edit), ok: inZone(App.edit, w.x, w.y) && T.fleetCost(fl) + SH[App.tool].cost <= budgetFor(App.edit) };
    }
    o.hint = !fl.length && canEdit() ? App.edit : -1;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.25, (now - last) / 1000); last = now;
    if (!R.ok) return;
    if (R.W !== cv.clientWidth || R.H !== cv.clientHeight) { R.resize(); if (App.auto || App.mode !== 'battle') fitAll(App.mode !== 'battle'); }
    if (App.mode === 'place' && App.dirty) rebuild();
    var S = App.S; if (!S || !R.W) return;
    var live = App.mode === 'battle' || App.mode === 'menu';
    if (live && !App.paused) {
      var sp = App.mode === 'menu' ? 16 : App.speed;
      if (App.warp && App.mode === 'battle' && App.kind !== 'mp' && !App.shown && !S.proj.length && !S.torps.length) {      // nobody shooting: run the approach four times faster
        var busy = false, qi; for (qi = 0; qi < S.units.length; qi++) if (S.tick - S.units[qi].fireT < 200 || S.tick - S.units[qi].hitT < 200) { busy = true; break; }
        if (!busy) sp *= 4;
      }
      App.acc += dt * sp;
      if (App.kind === 'mp' && App.mode === 'battle' && mp.peerTick) {           // keep pace with the other machine after a stall
        var lead = mp.peerTick + (now - mp.peerAt) / 1000 * sp * 10 * (Net.connected() ? 1 : 0) - S.tick;
        if (lead > 40) App.acc += Math.min(lead, 400) * DT * 0.25;
      }
      var t0 = performance.now();
      while (App.acc >= DT && performance.now() - t0 < 13) {
        T.step(S); R.consume(S); logEvents(S); if (App.mode === 'battle') T.Audio.events(S, R); S.ev.length = 0; App.acc -= DT;
        if (App.kind === 'mp' && App.mode === 'battle') { mpTick(S); S = App.S; }
        if (S.over && !App.overAt) App.overAt = now;
      }
      if (App.acc > DT * 4) App.acc = App.kind === 'mp' ? Math.min(App.acc, 3) : DT;
      App.alpha = M.clamp(App.acc / DT, 0, 1);
    }
    var simT = (S.tick - 1 + App.alpha) * DT, dsim = simT - R.lastSimT; R.simT = simT; R.lastSimT = simT;
    R.rdt = dt; R.stepFx(S, dsim > 0 && dsim < 30 ? dsim : 0, live);
    // camera
    if (App.mode === 'menu') R.cam.yaw += dt * 0.02;
    if (live && App.auto) {
      var x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18, n = 0, pass, i, u;
      for (pass = 0; pass < 2 && n < 2; pass++) {
        x0 = y0 = 1e18; x1 = y1 = -1e18; n = 0;
        for (i = 0; i < S.units.length; i++) { u = S.units[i]; if (u.state > 1) continue; if (pass === 0 && S.tick - u.fireT > 400 && S.tick - u.hitT > 400) continue; n++; if (u.x < x0) x0 = u.x; if (u.x > x1) x1 = u.x; if (u.y < y0) y0 = u.y; if (u.y > y1) y1 = u.y; }
      }
      if (n) {
        var pad = Math.max(250, (x1 - x0 + y1 - y0) * 0.1); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
        App.camT = R.fitBox(x0, y0, x1, y1, 0.06, App.mode === 'menu' ? { l: Math.min(R.W * 0.4, 500), r: 10, t: 10, b: 10 } : { l: 20, r: 20, t: 70, b: 80 });
        var md = App.mode === 'menu' ? 900 : 380; if (App.camT.dist < md) App.camT.dist = md;
      }
    }
    if (App.camT) { if (App.mode === 'place') { R.setView(App.camT); App.camT = null; } else R.lerpView(App.camT, 1 - Math.pow(0.03, dt)); }
    var o = { leftInset: App.mode === 'menu' ? Math.max(0, R.W - 250) : 0, bottomInset: App.mode === 'place' ? 186 : App.mode === 'battle' ? 56 : 0 };
    if (App.mode === 'place') { o.placing = true; o.zones = [App.edit === 0 ? 2 : 1, App.edit === 1 ? 2 : 1]; o.selSet = selIds(); placeOverlay(o); if (App.kind === 'mp') { o.shadows = mp.shadow; o.shadowH = App.me === 0 ? Math.PI : 0; } }
    R.draw(S, live ? App.alpha : 1, o);
    if (App.mode === 'battle') { hud(false); if (S.over && !App.shown && now - App.overAt > 2200) showResult(); }
    else if (App.mode === 'menu' && S.over && now - App.overAt > 6000) startDemo();
  }

  App.R = R; App.api = { place: enterPlace, begin: begin, fit: fitAll, refresh: function () { changed(); refreshOrders(); chrome(); } };

  /* ---------------- do not lose the game to a stray swipe ---------------- */
  // sideways trackpad swipes outside a scrolling list would otherwise mean "back" in most browsers
  document.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.target.closest('#roster, #tabs, .panel, .dock.right')) e.preventDefault(); }, { passive: false });
  // and if a back gesture or the back button gets through anyway, stay on the page
  try { history.pushState({ ctt: 1 }, '', location.href); window.addEventListener('popstate', function () { history.pushState({ ctt: 1 }, '', location.href); toast('Use the Menu button to leave; going back is switched off so a swipe cannot end your game.', 3500); }); } catch (e) { /* history not available */ }
  window.addEventListener('beforeunload', function (e) { if (App.mode === 'battle' || App.kind === 'mp') { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- boot ---------------- */
  var q = new URLSearchParams(location.search);
  if (q.get('net') === 'local') Net.useLocal = true;
  if (!R.ok) { $('nogl').hidden = false; }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (R.ok && R.relabel) R.relabel(); });
  enterPlace('sandbox');                       // like TABS: you start on the battlefield with ships to place, not on a title card
  if (q.get('join')) { $('mpcode').value = q.get('join').toUpperCase().slice(0, 5); screen('mp'); $('mpjoin').click(); }
  requestAnimationFrame(frame);
})();
