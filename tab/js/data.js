/* Ships, guns, torpedoes and aircraft, 1700–1945. Figures are the published ones for a typical
 * member of each type (lengths in metres, speeds in knots, armour in mm, shell masses in kg).
 * Armour is stored as Krupp-cemented-equivalent thickness so one penetration law serves every era:
 * 600 mm of oak ≈ 10 mm, 114 mm wrought iron on teak ≈ 60 mm.
 */
(function () {
  'use strict';
  var T = window.TAB = window.TAB || {};

  /* ---- guns ----------------------------------------------------------------------------------
   * cal mm, m shell kg, mv muzzle velocity m/s, cd subsonic drag coefficient (sph = round shot),
   * el max elevation °, rl reload s, sg dispersion mils (1σ), ty shell type, q penetration quality
   * (1 = WW2 capped AP against KC plate), h0 muzzle height m, bp black powder, br rounds per sprite. */
  T.GUNS = {
    p9:    { n: '9-pdr long gun', cal: 107, m: 4.1, mv: 440, sph: 1, el: 9, rl: 48, sg: 15, ty: 'ball', h0: 3.5, bp: 1 },
    p18:   { n: '18-pdr long gun', cal: 135, m: 8.2, mv: 455, sph: 1, el: 9, rl: 58, sg: 15, ty: 'ball', h0: 3.5, bp: 1 },
    p24:   { n: '24-pdr long gun', cal: 148, m: 10.9, mv: 455, sph: 1, el: 9, rl: 64, sg: 15, ty: 'ball', h0: 3.5, bp: 1 },
    p32:   { n: '32-pdr long gun', cal: 163, m: 14.5, mv: 485, sph: 1, el: 9, rl: 70, sg: 15, ty: 'ball', h0: 3, bp: 1 },
    car32: { n: '32-pdr carronade', cal: 163, m: 14.5, mv: 230, sph: 1, el: 9, rl: 40, sg: 20, ty: 'ball', h0: 4, bp: 1 },
    p68:   { n: '68-pdr smoothbore', cal: 203, m: 30.8, mv: 480, sph: 1, el: 12, rl: 46, sg: 10, ty: 'ball', q: 0.85, h0: 4, bp: 1 },
    rocket:{ n: '32-pdr Congreve rocket', cal: 100, m: 14.5, mv: 215, cd: 0.5, el: 40, rl: 26, sg: 40, ty: 'bshell', dk: 0.3, h0: 4, bp: 1, rk: 1 },
    mort:  { n: '13-inch sea mortar', cal: 330, m: 91, mv: 262, sph: 1, elMin: 45, el: 80, rl: 200, sg: 16, ty: 'bshell', dk: 0.45, h0: 3, bp: 1 },
    d11:   { n: '11-inch Dahlgren', cal: 279, m: 75, mv: 380, sph: 1, el: 7, rl: 70, sg: 8, ty: 'ball', q: 1.7, rack: 1, h0: 2.5, bp: 1 },
    rbl7:  { n: '7-inch Armstrong rifle', cal: 178, m: 50, mv: 340, cd: 0.22, el: 12, rl: 70, sg: 5, ty: 'sap', q: 1.3, h0: 4, bp: 1 },
    rml12: { n: '12-inch 25-ton RML', cal: 305, m: 278, mv: 400, cd: 0.21, el: 10, rl: 120, sg: 5, ty: 'ap', q: 0.45, h0: 4, bp: 1 },
    rml64: { n: '64-pdr RML', cal: 160, m: 29, mv: 380, cd: 0.22, el: 12, rl: 60, sg: 5, ty: 'bshell', h0: 4, bp: 1 },
    h47:   { n: '47 mm Hotchkiss QF', cal: 47, m: 1.5, mv: 570, cd: 0.2, el: 15, rl: 3, sg: 4, ty: 'he', h0: 3 },
    q12:   { n: '12-pdr QF (76 mm)', cal: 76, m: 5.7, mv: 680, cd: 0.19, el: 20, rl: 4.5, sg: 3.5, ty: 'he', h0: 4 },
    q47:   { n: '4.7-inch QF', cal: 120, m: 20.4, mv: 650, cd: 0.185, el: 20, rl: 8, sg: 3.4, ty: 'sap', q: 0.6, h0: 5 },
    q6:    { n: '6-inch QF', cal: 152, m: 45.4, mv: 700, cd: 0.215, el: 15, rl: 10, sg: 3.2, ty: 'sap', q: 0.6, h0: 5 },
    b92:   { n: '9.2-inch BL', cal: 234, m: 172, mv: 820, cd: 0.205, el: 15, rl: 25, sg: 3, ty: 'ap', q: 0.8, h0: 7 },
    b12a:  { n: '12-inch/40 (1898)', cal: 305, m: 386, mv: 735, cd: 0.215, el: 13.5, rl: 50, sg: 3, ty: 'ap', q: 0.78, h0: 7 },
    b12b:  { n: '12-inch/45 (1906)', cal: 305, m: 386, mv: 830, cd: 0.2, el: 15, rl: 36, sg: 2.4, ty: 'ap', q: 0.9, h0: 8 },
    b135:  { n: '13.5-inch/45', cal: 343, m: 635, mv: 760, cd: 0.175, el: 20, rl: 32, sg: 2.2, ty: 'ap', q: 0.93, h0: 9 },
    b15:   { n: '15-inch/42', cal: 381, m: 871, mv: 752, cd: 0.172, el: 20, rl: 32, sg: 2, ty: 'ap', q: 0.97, h0: 9 },
    b4:    { n: '4-inch QF', cal: 102, m: 14.1, mv: 800, cd: 0.225, el: 25, rl: 6, sg: 3, ty: 'he', h0: 4 },
    b6:    { n: '6-inch/45 BL', cal: 152, m: 45.4, mv: 850, cd: 0.215, el: 20, rl: 9, sg: 2.8, ty: 'sap', q: 0.7, h0: 6 },
    g88:   { n: '88 mm deck gun', cal: 88, m: 9.5, mv: 700, cd: 0.21, el: 30, rl: 6, sg: 4, ty: 'he', h0: 3 },
    g16:   { n: '16-inch/50', cal: 406, m: 1225, mv: 762, cd: 0.142, el: 45, rl: 30, sg: 1.6, ty: 'ap', q: 1, h0: 10 },
    g18:   { n: '46 cm/45', cal: 460, m: 1460, mv: 780, cd: 0.142, el: 45, rl: 40, sg: 1.7, ty: 'ap', q: 1, h0: 11 },
    g8:    { n: '8-inch/55', cal: 203, m: 152, mv: 762, cd: 0.15, el: 41, rl: 13, sg: 2, ty: 'ap', q: 1, h0: 8 },
    g6:    { n: '6-inch/47', cal: 152, m: 59, mv: 762, cd: 0.155, el: 41, rl: 7, sg: 2.2, ty: 'sap', q: 0.85, h0: 7 },
    g5:    { n: '5-inch/38 dual purpose', cal: 127, m: 25, mv: 792, cd: 0.17, el: 45, rl: 4, sg: 2.5, ty: 'he', h0: 6 },
    g5j:   { n: '12.7 cm/50', cal: 127, m: 23, mv: 910, cd: 0.165, el: 40, rl: 7.5, sg: 2.5, ty: 'he', h0: 6 },
    g40:   { n: '40 mm autocannon', cal: 40, m: 0.9, mv: 880, cd: 0.2, el: 20, rl: 2, sg: 4, ty: 'he', h0: 3, br: 4 }
  };

  /* ---- torpedoes: speed kn, range m, warhead kg TNT-equivalent, wake = sighting distance by day */
  T.TORPS = {
    w14: { n: '14-inch Whitehead (1885)', spd: 24, rng: 750, wh: 45, wake: 500, dud: 0.2 },
    w18: { n: '18-inch (1904)', spd: 29, rng: 2200, wh: 95, wake: 900, dud: 0.15 },
    t21a: { n: '21-inch (1914)', spd: 35, rng: 7000, wh: 190, wake: 1300, dud: 0.1 },
    t21b: { n: '21-inch (1940)', spd: 38, rng: 9000, wh: 370, wake: 1500, dud: 0.1 },
    t93: { n: '61 cm oxygen torpedo', spd: 42, rng: 22000, wh: 490, wake: 350, dud: 0.06 },
    tmtb: { n: '21-inch boat torpedo', spd: 40, rng: 5000, wh: 270, wake: 1300, dud: 0.12 },
    tsub: { n: '53 cm electric', spd: 30, rng: 7500, wh: 280, wake: 300, dud: 0.1 },
    tair: { n: 'aerial torpedo', spd: 37, rng: 2200, wh: 205, wake: 1200, dud: 0.12 },
    spar: { n: 'spar torpedo', spd: 0, rng: 0, wh: 28, wake: 0, dud: 0.15 }
  };

  /* ---- aircraft: speeds m/s, climb m/s, g = usable load factor, hp airframe, fp guns (damage/s) */
  T.PLANES = {
    f_bi:  { n: 'biplane fighter', role: 'f', vmax: 110, vc: 85, climb: 11, g: 5.5, hp: 6, fp: 2.2, ammo: 14, slow: 1 },
    tb_bi: { n: 'biplane torpedo bomber', role: 'tb', vmax: 68, vc: 55, climb: 5, g: 3.5, hp: 14, fp: 0, rear: 0.25, drop: 55, torp: 'tair', slow: 1 },
    f_mo:  { n: 'monoplane fighter', role: 'f', vmax: 148, vc: 105, climb: 13.5, g: 6.5, hp: 9, fp: 4.5, ammo: 16 },
    db_mo: { n: 'dive bomber', role: 'db', vmax: 118, vc: 86, climb: 10, g: 4.5, hp: 16, fp: 0, rear: 0.5, vdive: 125 },
    tb_mo: { n: 'torpedo bomber', role: 'tb', vmax: 122, vc: 82, climb: 8, g: 3.5, hp: 17, fp: 0, rear: 0.5, drop: 78, torp: 'tair' }
  };
  /* 1000 lb semi-armour-piercing bomb */
  T.BOMB = { n: '1000 lb SAP bomb', cal: 450, m: 454, cd: 0.25, ty: 'bomb', q: 1.5, h0: 0 };

  /* ---- mount helpers. x = position along the hull as a fraction of length (+ bow), c = arc centre
   * in degrees off the bow (+ starboard), w = arc half-width, tr = training rate °/s. */
  function tur(g, n, x, c, w, r, tr) { return { g: g, n: n, x: x, c: c, w: w, r: r || 'm', tr: tr || 4, t: 1 }; }
  function gun(g, x, c, w, r) { return { g: g, n: 1, x: x, c: c, w: w, r: r || 'm', tr: 14 }; }
  function bat(g, n, side, r, w) { return { g: g, n: n, x: 0, c: side * 90, w: w || 24, r: r || 'm', tr: 0, bat: 1 }; }
  function both(a) { var o = []; a.forEach(function (f) { o.push(f(1)); o.push(f(-1)); }); return o; }
  function sides() { var a = Array.prototype.slice.call(arguments); return both(a); }

  var FC = [
    { i0: 0.10, fl: 0.06, tau: 10 },   // sail: laid by eye
    { i0: 0.10, fl: 0.05, tau: 12 },   // ironclads
    { i0: 0.07, fl: 0.025, tau: 25 },  // 1895: Barr & Stroud rangefinders
    { i0: 0.035, fl: 0.010, tau: 24 }, // 1912: director firing, range clocks
    { i0: 0.02, fl: 0.006, tau: 16 },  // 1940 optical
    { i0: 0.006, fl: 0.003, tau: 9, radar: 1 } // 1943 radar ranging
  ];
  T.FC = FC;

  T.ERAS = [
    { n: 'Age of sail', y: '1700–1850' },
    { n: 'Steam and iron', y: '1855–1880' },
    { n: 'Pre-dreadnought', y: '1885–1905' },
    { n: 'Dreadnought', y: '1906–1920' },
    { n: 'Second World War', y: '1936–1945' }
  ];

  T.STANCES = {
    line:   { n: 'Line of battle', d: 'Follow the leader in line ahead and hold broadsides on the enemy at gun range.' },
    charge: { n: 'Close action', d: 'Run straight in and fight at point-blank range.' },
    kite:   { n: 'Stand off', d: 'Hold the range open at the edge of effective fire and fall back if pressed.' },
    torp:   { n: 'Torpedo attack', d: 'Sprint in, zigzagging, launch a spread, turn away and reload.' },
    screen: { n: 'Screen', d: 'Stay with the heavy ships, drive off torpedo craft and hunt submarines.' },
    ram:    { n: 'Ram', d: 'Steer a collision course for the enemy beam at full speed.' },
    board:  { n: 'Board', d: 'Lay alongside, grapple and take the ship with cutlass and pistol.' },
    hold:   { n: 'Hold position', d: 'Stay put and fight from where you are.' },
    fire:   { n: 'Fire ship', d: 'Steer for the biggest enemy, light the fuse and foul her.' },
    bombard:{ n: 'Bombard', d: 'Close to mortar range, heave to and lob shells.' },
    carrier:{ n: 'Flight operations', d: 'Keep clear of enemy guns and turn into the wind to fly off strikes.' },
    ambush: { n: 'Submerged ambush', d: 'Dive, creep toward the heavy ships and fire from periscope depth.' }
  };

  /* ---- ships ---------------------------------------------------------------------------------
   * L B metres, H freeboard, T draught, disp tons, v knots, R turning radius m, acc/rud time constants s,
   * belt/deck/tur armour (KC-equivalent mm), sub = subdivision weakness (flooding multiplier),
   * tds torpedo defence 0..1, mag magazine risk, eng preferred fighting range m, aa [heavy, medium, light]. */
  var S = {};
  function ship(k, o) { o.k = k; S[k] = o; }

  // Age of sail
  ship('sloop', { n: 'Sloop-of-war', sub1: '18 guns', era: 0, yr: 1780, cat: 'tb', cost: 40, L: 33, B: 9, H: 2.6, T: 3.6, disp: 450, v: 11.5, prop: 'sail',
    R: 80, acc: 30, rud: 4, belt: 4, deck: 2, wood: 1, tack: 1, crew: 125, eng: 150, st: ['charge', 'line', 'kite', 'board', 'hold'], dst: 'charge',
    mounts: sides(function (s) { return bat('p9', 7, s); }, function (s) { return bat('car32', 2, s); }), sh: { t: 'sail', m: 2 },
    d: 'Fast, handy and thin-skinned. Outruns anything it cannot fight.' });
  ship('frigate', { n: 'Frigate', sub1: '38 guns', era: 0, yr: 1795, cat: 'cl', cost: 88, L: 47, B: 12.2, H: 3.6, T: 5.4, disp: 1450, v: 13, prop: 'sail',
    R: 115, acc: 36, rud: 5, belt: 6.5, deck: 3, wood: 1, tack: 1, crew: 310, eng: 200, st: ['line', 'charge', 'kite', 'board', 'hold'], dst: 'line',
    mounts: sides(function (s) { return bat('p18', 14, s); }, function (s) { return bat('car32', 5, s); }).concat([{ g: 'p9', n: 2, x: 0.45, c: 0, w: 18, r: 'm', tr: 0, bat: 1 }]),
    sh: { t: 'sail', m: 3 }, d: 'The eyes of the fleet. An 18-pounder main deck and the legs to choose its fights.' });
  ship('sol74', { n: 'Third rate', sub1: '74 guns', era: 0, yr: 1790, cat: 'cap', cost: 200, L: 53, B: 14.6, H: 5.6, T: 6.6, disp: 3000, v: 10.5, prop: 'sail',
    R: 140, acc: 44, rud: 6, belt: 10, deck: 4, wood: 1, crew: 620, eng: 220, st: ['line', 'charge', 'board', 'hold'], dst: 'line',
    mounts: sides(function (s) { return bat('p32', 14, s); }, function (s) { return bat('p18', 15, s); }, function (s) { return bat('car32', 4, s); }),
    sh: { t: 'sail', m: 3 }, d: 'The backbone of every line of battle: two gun decks, 32-pounders below.' });
  ship('sol100', { n: 'First rate', sub1: '104 guns', era: 0, yr: 1765, cat: 'cap', cost: 290, L: 60, B: 15.8, H: 7.6, T: 7.5, disp: 3900, v: 9, prop: 'sail',
    R: 165, acc: 50, rud: 7, belt: 13.5, deck: 5, wood: 1, crew: 850, eng: 220, st: ['line', 'charge', 'board', 'hold'], dst: 'line',
    mounts: sides(function (s) { return bat('p32', 15, s); }, function (s) { return bat('p24', 14, s); }, function (s) { return bat('p18', 15, s); }, function (s) { return bat('p9', 6, s); }),
    sh: { t: 'sail', m: 3 }, d: 'Three decks, half a ton of iron per broadside, and sides that shrug off anything under 24 pounds.' });
  ship('fireship', { n: 'Fire ship', sub1: 'expendable', era: 0, yr: 1700, cat: 'aux', cost: 28, L: 30, B: 8, H: 2.4, T: 3.2, disp: 300, v: 10, prop: 'sail',
    R: 75, acc: 28, rud: 4, belt: 3, deck: 2, wood: 1, tack: 1, crew: 12, eng: 0, st: ['fire'], dst: 'fire', mounts: [], fireship: 1,
    sh: { t: 'sail', m: 2 }, d: 'An old hull packed with pitch and powder. Useless against iron, terrifying to anything made of oak.' });
  ship('bomb', { n: 'Bomb ketch', sub1: '13-inch mortar', era: 0, yr: 1740, cat: 'aux', cost: 75, L: 28, B: 8.4, H: 2.5, T: 3.4, disp: 370, v: 8, prop: 'sail',
    R: 75, acc: 30, rud: 4, belt: 4, deck: 2, wood: 1, crew: 67, eng: 3000, st: ['bombard', 'hold'], dst: 'bombard',
    mounts: [{ g: 'mort', n: 1, x: 0.05, c: 0, w: 180, r: 'm', tr: 3 }].concat(sides(function (s) { return bat('p9', 3, s, 's'); })),
    sh: { t: 'sail', m: 2 }, d: 'Throws a 200-pound exploding shell three kilometres, on a 30-second arc. Best against ships that sit still.' });

  ship('rocket', { n: 'Rocket ship', sub1: 'Congreve rockets, 1806', era: 0, yr: 1806, cat: 'aux', cost: 110, L: 33, B: 9, H: 2.6, T: 3.6, disp: 430, v: 9.5, prop: 'sail',
    R: 80, acc: 30, rud: 4, belt: 4, deck: 2, wood: 1, tack: 1, crew: 90, eng: 1100, st: ['kite', 'charge', 'hold'], dst: 'kite',
    mounts: sides(function (s) { return bat('rocket', 10, s, 'm', 50); }), sh: { t: 'sail', m: 2 },
    d: 'Twenty rocket frames. Nobody aboard knows where the things will go, but whatever they land on catches fire.' });

  // Steam and iron
  ship('ironclad', { n: 'Broadside ironclad', sub1: '1860', era: 1, yr: 1860, cat: 'cap', cost: 480, L: 118, B: 17.8, H: 5.5, T: 8, disp: 9100, v: 14, prop: 'coal',
    R: 420, acc: 95, rud: 9, belt: 60, deck: 8, crew: 700, sub: 1.6, eng: 500, st: ['line', 'charge', 'ram', 'board', 'hold'], dst: 'line',
    mounts: sides(function (s) { return bat('p68', 13, s); }, function (s) { return bat('rbl7', 4, s); }),
    sh: { t: 'steel', f: [0.05, -0.08], hull: '#22262b', deck: '#b99d6b', masts: 3 }, d: 'Four and a half inches of iron over teak. Round shot bounces off; her 68-pounders do not.' });
  ship('monitor', { n: 'Turret monitor', sub1: '1862', era: 1, yr: 1862, cat: 'cap', cost: 280, L: 61, B: 14, H: 0.6, T: 3.5, disp: 1900, v: 7, prop: 'coal',
    R: 160, acc: 60, rud: 6, belt: 45, deck: 10, tur: 75, crew: 75, sub: 2.2, eng: 300, st: ['charge', 'line', 'hold'], dst: 'charge',
    mounts: [tur('d11', 2, 0.1, 0, 180, 'm', 3)], sh: { t: 'monitor', hull: '#2a2d31', deck: '#3a3d42' },
    d: 'A cheesebox on a raft. Almost nothing above water to hit, two huge guns, and one bad leak from the bottom.' });
  ship('ram', { n: 'Ironclad ram', sub1: '1871', era: 1, yr: 1871, cat: 'cap', cost: 500, L: 72, B: 15.2, H: 3.2, T: 6.6, disp: 4300, v: 12.6, prop: 'coal',
    R: 240, acc: 70, rud: 6, belt: 105, deck: 20, tur: 110, crew: 210, sub: 1.5, ramBow: 1, eng: 300, st: ['ram', 'charge', 'line', 'hold'], dst: 'ram',
    mounts: [tur('rml12', 1, 0.28, 0, 70, 'm', 2)].concat(sides(function (s) { return bat('rml64', 1, s, 's', 50); })),
    sh: { t: 'steel', f: [-0.02], hull: '#2b2f33', deck: '#8f7a55', sup: [-0.15, 0.12] }, d: 'Built around a three-metre iron beak. One good hit below the waterline settles most arguments.' });
  ship('sparboat', { n: 'Spar torpedo launch', sub1: '1877', era: 1, yr: 1877, cat: 'tb', cost: 14, L: 14, B: 2.6, H: 0.9, T: 1, disp: 14, v: 15, prop: 'coal',
    R: 30, acc: 9, rud: 1.5, belt: 0, deck: 0, crew: 7, eng: 0, st: ['ram'], dst: 'ram', mounts: [], spar: 1,
    sh: { t: 'boat', hull: '#3b3f44' }, d: 'A steam launch with a bomb on a pole. Everyone aboard knows the odds.' });

  // Pre-dreadnought
  ship('tb', { n: 'Torpedo boat', sub1: 'Jeune École, 1890', era: 2, yr: 1890, cat: 'tb', cost: 55, L: 39, B: 4.1, H: 1.4, T: 1.3, disp: 88, v: 23, prop: 'coal',
    R: 95, acc: 16, rud: 2, belt: 0, deck: 0, crew: 21, sub: 1.5, eng: 500, st: ['torp', 'charge', 'screen', 'hold'], dst: 'torp',
    mounts: [gun('h47', 0.3, 0, 150, 's')],
    tt: { t: 'w14', n: 2, salvos: 2, rl: 150, mode: 'bow', ga: 12 }, sh: { t: 'boat', hull: '#4a4f55', f: [0.05] },
    d: 'Admiral Aube\'s answer to the battleship: forty of these cost less than one, and each carries four torpedoes.' });
  ship('tbd', { n: 'Torpedo-boat destroyer', sub1: '1900', era: 2, yr: 1900, cat: 'dd', cost: 105, L: 64, B: 6.2, H: 1.9, T: 1.9, disp: 370, v: 29, prop: 'coal',
    R: 150, acc: 22, rud: 2.5, belt: 0, deck: 0, crew: 60, sub: 1.4, eng: 1800, st: ['screen', 'torp', 'charge', 'kite', 'hold'], dst: 'screen',
    mounts: [gun('q12', 0.32, 0, 145, 'm'), gun('q12', -0.34, 180, 145, 'm'), gun('h47', 0.12, 90, 85, 's'), gun('h47', 0.12, -90, 85, 's'), gun('h47', -0.1, 90, 85, 's'), gun('h47', -0.1, -90, 85, 's')],
    tt: { t: 'w18', n: 2, salvos: 2, rl: 240, mode: 'side', ga: 60 }, sh: { t: 'steel', f: [0.12, 0, -0.12], hull: '#555a60', deck: '#6d7278', small: 1 },
    d: 'Built to catch torpedo boats and kill them with quick-firers before they reach the line.' });
  ship('pcruiser', { n: 'Protected cruiser', sub1: '1895', era: 2, yr: 1895, cat: 'cl', cost: 380, L: 110, B: 15, H: 4.5, T: 6, disp: 4400, v: 20, prop: 'coal',
    R: 330, acc: 60, rud: 6, belt: 45, deck: 50, tur: 50, crew: 320, sub: 1.3, eng: 3500, st: ['line', 'kite', 'charge', 'screen', 'hold'], dst: 'line',
    mounts: [gun('q6', 0.36, 0, 140, 'm'), gun('q6', -0.36, 180, 140, 'm')].concat(sides(function (s) { return bat('q47', 3, s, 'm', 60); }, function (s) { return bat('h47', 4, s, 's', 70); })),
    tt: { t: 'w18', n: 1, salvos: 2, rl: 300, mode: 'side', ga: 50 }, sh: { t: 'steel', f: [0.08, -0.08], hull: '#5d6268', deck: '#b5a179', sup: [-0.2, 0.22] },
    d: 'An armoured deck, a mixed battery of quick-firers and enough speed to scout.' });
  ship('acruiser', { n: 'Armoured cruiser', sub1: '1902', era: 2, yr: 1902, cat: 'cl', cost: 850, L: 140, B: 21, H: 5.5, T: 7.6, disp: 12000, v: 22, prop: 'coal',
    R: 420, acc: 80, rud: 8, belt: 150, deck: 50, tur: 150, crew: 760, sub: 1.25, mag: 1.3, eng: 5000, st: ['line', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('b92', 2, 0.33, 0, 140), tur('b92', 2, -0.33, 180, 140)].concat(sides(function (s) { return bat('q6', 6, s, 's', 58); }, function (s) { return bat('q12', 5, s, 's', 70); })),
    sh: { t: 'steel', f: [0.12, 0.04, -0.04, -0.12], hull: '#5a5f65', deck: '#b5a179', sup: [-0.22, 0.24] },
    d: 'Battleship size, cruiser speed, a 6-inch belt. Fast enough to run from what it cannot beat.' });
  ship('predread', { n: 'Pre-dreadnought', sub1: '1900', era: 2, yr: 1900, cat: 'cap', cost: 1300, L: 126, B: 23, H: 6, T: 8.3, disp: 15000, v: 18, prop: 'coal',
    R: 400, acc: 100, rud: 9, belt: 205, deck: 65, tur: 250, crew: 830, sub: 1.5, tds: 0.05, eng: 4500, st: ['line', 'charge', 'kite', 'hold'], dst: 'line',
    mounts: [tur('b12a', 2, 0.3, 0, 140, 'm', 2.5), tur('b12a', 2, -0.3, 180, 140, 'm', 2.5)].concat(sides(function (s) { return bat('q6', 7, s, 's', 58); }, function (s) { return bat('q12', 8, s, 's', 70); }, function (s) { return bat('h47', 4, s, 's', 75); })),
    sh: { t: 'steel', f: [0.06, -0.06], hull: '#565b61', deck: '#b5a179', sup: [-0.2, 0.2] },
    d: 'Four 12-inch guns, a dozen 6-inch, nine inches of Krupp steel. The measure of naval power until 1906.' });

  // Dreadnought
  ship('dd1', { n: 'Destroyer', sub1: '1916', era: 3, yr: 1916, cat: 'dd', cost: 230, L: 84, B: 8.2, H: 2.6, T: 2.9, disp: 1050, v: 34, prop: 'oil',
    R: 230, acc: 28, rud: 3, belt: 0, deck: 0, crew: 80, sub: 1.3, eng: 4000, smoke: 1, sonar: 500, dc: 0.4, aa: [0, 0, 0.04],
    st: ['screen', 'torp', 'kite', 'charge', 'hold'], dst: 'screen',
    mounts: [gun('b4', 0.33, 0, 145), gun('b4', -0.1, 180, 110), gun('b4', -0.36, 180, 145)],
    tt: { t: 't21a', n: 4, salvos: 1, rl: 0, mode: 'side', ga: 60 }, sh: { t: 'steel', f: [0.1, -0.02], hull: '#5b6066', deck: '#70757b', small: 1 },
    d: 'Three 4-inch guns, four tubes, 34 knots and a smoke generator.' });
  ship('cl1', { n: 'Light cruiser', sub1: '1915', era: 3, yr: 1915, cat: 'cl', cost: 560, L: 137, B: 12.6, H: 4, T: 4.6, disp: 4700, v: 28.5, prop: 'oil',
    R: 380, acc: 55, rud: 5, belt: 76, deck: 25, tur: 25, crew: 400, sub: 1.15, eng: 7000, smoke: 1, aa: [0, 0.03, 0.05],
    st: ['line', 'screen', 'kite', 'charge', 'torp', 'hold'], dst: 'line',
    mounts: [gun('b6', 0.36, 0, 145), gun('b6', 0.26, 0, 140), gun('b6', -0.05, 90, 70), gun('b6', -0.05, -90, 70), gun('b6', -0.28, 180, 140), gun('b6', -0.38, 180, 145)],
    tt: { t: 't21a', n: 2, salvos: 2, rl: 0, mode: 'side', ga: 55 }, sh: { t: 'steel', f: [0.1, 0, -0.1], hull: '#5d6268', deck: '#a8966f', sup: [0.05, 0.25] },
    d: 'Leads the destroyers in and keeps the enemy\'s off.' });
  ship('dread06', { n: 'Dreadnought', sub1: '1906', era: 3, yr: 1906, cat: 'cap', cost: 1750, L: 160, B: 25, H: 6.5, T: 8.5, disp: 20700, v: 21, prop: 'coal',
    R: 420, acc: 105, rud: 9, belt: 279, deck: 70, tur: 279, crew: 750, sub: 1.15, tds: 0.15, eng: 9000, aa: [0, 0.02, 0.02],
    st: ['line', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('b12b', 2, 0.32, 0, 145), { g: 'b12b', n: 2, x: 0.08, y: 0.3, c: 90, w: 85, r: 'm', tr: 4, t: 1 }, { g: 'b12b', n: 2, x: 0.08, y: -0.3, c: -90, w: 85, r: 'm', tr: 4, t: 1 },
      tur('b12b', 2, -0.14, 180, 135), tur('b12b', 2, -0.34, 180, 145)].concat(sides(function (s) { return bat('q12', 10, s, 's', 70); })),
    sh: { t: 'steel', f: [0.18, -0.03], hull: '#585d63', deck: '#b5a179', sup: [0.12, 0.26] },
    d: 'Ten 12-inch guns and turbines. Every battleship afloat was obsolete the day she commissioned.' });
  ship('bc', { n: 'Battlecruiser', sub1: '1912', era: 3, yr: 1912, cat: 'cap', cost: 2050, L: 213, B: 27, H: 7, T: 8.7, disp: 26500, v: 27.5, prop: 'coal',
    R: 560, acc: 105, rud: 9, belt: 229, deck: 50, tur: 229, crew: 1000, sub: 1.1, tds: 0.15, mag: 2.6, eng: 13000, aa: [0, 0.03, 0.03],
    st: ['line', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('b135', 2, 0.34, 0, 145), tur('b135', 2, 0.26, 0, 140), { g: 'b135', n: 2, x: 0, c: 90, w: 60, r: 'm', tr: 4, t: 1, both: 1 }, tur('b135', 2, -0.34, 180, 145)]
      .concat(sides(function (s) { return bat('b4', 8, s, 's', 65); })),
    sh: { t: 'steel', f: [0.14, 0.05, -0.1], hull: '#565b61', deck: '#b5a179', sup: [0.1, 0.22] },
    d: 'Battleship guns at cruiser speed, paid for in armour. Something wrong with her magazines.' });
  ship('sdread', { n: 'Super-dreadnought', sub1: '1915', era: 3, yr: 1915, cat: 'cap', cost: 2500, L: 196, B: 27.6, H: 7, T: 9.2, disp: 31500, v: 24, prop: 'oil',
    R: 500, acc: 110, rud: 9, belt: 330, deck: 76, tur: 330, crew: 950, sub: 1.05, tds: 0.25, eng: 13500, aa: [0, 0.03, 0.03],
    st: ['line', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('b15', 2, 0.33, 0, 145), tur('b15', 2, 0.24, 0, 140), tur('b15', 2, -0.24, 180, 140), tur('b15', 2, -0.34, 180, 145)].concat(sides(function (s) { return bat('b6', 7, s, 's', 58); })),
    sh: { t: 'steel', f: [0.1, 0.02], hull: '#565b61', deck: '#b5a179', sup: [0.06, 0.2] },
    d: 'Eight 15-inch guns behind 13 inches of belt, oil-fired. The fast wing of the battle fleet.' });
  ship('uboat', { n: 'Submarine', sub1: '1915', era: 3, yr: 1915, cat: 'sub', cost: 270, L: 65, B: 6.2, H: 1.2, T: 3.7, disp: 700, v: 16, prop: 'diesel',
    R: 170, acc: 30, rud: 3, belt: 0, deck: 0, crew: 35, sub: 1.3, eng: 1200, st: ['ambush', 'charge', 'hold'], dst: 'ambush',
    subm: { vs: 11, per: 700, ga: 14 }, mounts: [gun('g88', 0.14, 0, 150, 's')],
    tt: { t: 't21a', n: 2, salvos: 5, rl: 120, mode: 'bow', ga: 14 }, sh: { t: 'sub', hull: '#474c52' },
    d: 'Invisible until the tracks appear. Slow under water, helpless once a destroyer is overhead.' });

  // Second World War
  ship('mtb', { n: 'Motor torpedo boat', sub1: '1941', era: 4, yr: 1941, cat: 'tb', cost: 95, L: 24, B: 6.3, H: 1.3, T: 1.5, disp: 50, v: 40, prop: 'oil',
    R: 70, acc: 7, rud: 1, belt: 0, deck: 0, crew: 14, sub: 1.5, eng: 1200, fc: 3, aa: [0, 0.03, 0.08],
    st: ['torp', 'charge', 'screen', 'hold'], dst: 'torp', mounts: [gun('g40', -0.25, 180, 160, 's')],
    tt: { t: 'tmtb', n: 4, salvos: 1, rl: 0, mode: 'bow', ga: 15 }, sh: { t: 'boat', hull: '#6c7379' },
    d: 'Plywood, three aero engines and four torpedoes at 40 knots.' });
  ship('emb', { n: 'Explosive motor boat', sub1: '300 kg charge, 1941', era: 4, yr: 1941, cat: 'tb', cost: 45, L: 9, B: 2.2, H: 0.8, T: 0.6, disp: 3, v: 33, prop: 'oil',
    R: 22, acc: 4, rud: 0.8, belt: 0, deck: 0, crew: 1, eng: 0, st: ['ram'], dst: 'ram', mounts: [], spar: 1, sparWh: 300, fc: 3,
    sh: { t: 'boat', hull: '#b33a2c' }, d: 'One man, one engine, 300 kg of explosive in the bow. He is supposed to jump off first.' });
  ship('dd2', { n: 'Destroyer', sub1: '1942', era: 4, yr: 1942, cat: 'dd', cost: 430, L: 114.8, B: 12, H: 3.6, T: 4.2, disp: 2500, v: 36, prop: 'oil',
    R: 290, acc: 32, rud: 3.5, belt: 12, deck: 12, crew: 320, sub: 1.1, eng: 7000, fc: 5, radar: 1, smoke: 1, sonar: 2500, dc: 1, aa: [0.2, 0.3, 0.25],
    st: ['screen', 'torp', 'kite', 'charge', 'hold'], dst: 'screen',
    mounts: [gun('g5', 0.36, 0, 150), gun('g5', 0.28, 0, 145), gun('g5', -0.18, 180, 130), gun('g5', -0.3, 180, 145), gun('g5', -0.38, 180, 150)].concat(sides(function (s) { return bat('g40', 2, s, 's', 80); })),
    tt: { t: 't21b', n: 5, salvos: 2, rl: 0, mode: 'side', ga: 65 }, sh: { t: 'steel', f: [0.08, -0.04], hull: '#6b7379', deck: '#5d656b', small: 1 },
    d: 'Five radar-laid 5-inch guns, ten tubes, sonar and depth charges. Does every job in the fleet.' });
  ship('ddj', { n: 'Fleet destroyer', sub1: 'oxygen torpedoes', era: 4, yr: 1939, cat: 'dd', cost: 480, L: 118.5, B: 10.8, H: 3.4, T: 3.8, disp: 2500, v: 35, prop: 'oil',
    R: 300, acc: 32, rud: 3.5, belt: 0, deck: 0, crew: 240, sub: 1.15, eng: 8000, fc: 4, night: 1.7, smoke: 1, sonar: 1200, dc: 0.6, aa: [0.05, 0.1, 0.12],
    st: ['torp', 'screen', 'kite', 'charge', 'hold'], dst: 'torp',
    mounts: [tur('g5j', 2, 0.34, 0, 150, 'm', 8), tur('g5j', 2, -0.26, 180, 140, 'm', 8), tur('g5j', 2, -0.37, 180, 150, 'm', 8)],
    tt: { t: 't93', n: 8, salvos: 2, rl: 1000, mode: 'side', ga: 65 }, sh: { t: 'steel', f: [0.1, -0.02], hull: '#5f676d', deck: '#565e64', small: 1 },
    d: 'Eight wakeless torpedoes that outrange a cruiser\'s guns, a second set in reload, and lookouts trained for night.' });
  ship('cl2', { n: 'Light cruiser', sub1: '1942', era: 4, yr: 1942, cat: 'cl', cost: 950, L: 186, B: 20.2, H: 5.5, T: 7.5, disp: 14000, v: 32.5, prop: 'oil',
    R: 460, acc: 65, rud: 6, belt: 127, deck: 50, tur: 165, crew: 1250, sub: 1, tds: 0.1, eng: 12000, fc: 5, radar: 1, aa: [0.5, 0.9, 0.6],
    st: ['line', 'screen', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('g6', 3, 0.34, 0, 150, 'm', 8), tur('g6', 3, 0.25, 0, 145, 'm', 8), tur('g6', 3, -0.25, 180, 145, 'm', 8), tur('g6', 3, -0.34, 180, 150, 'm', 8)]
      .concat(sides(function (s) { return bat('g5', 6, s, 's', 80); }, function (s) { return bat('g40', 4, s, 's', 80); })),
    sh: { t: 'steel', f: [0.07, -0.05], hull: '#6b7379', deck: '#5d656b', sup: [-0.14, 0.2] },
    d: 'Twelve 6-inch guns that fire every seven seconds. Buries destroyers in shell splashes.' });
  ship('ca2', { n: 'Heavy cruiser', sub1: '1943', era: 4, yr: 1943, cat: 'cl', cost: 1350, L: 205, B: 21.6, H: 6, T: 8.2, disp: 17000, v: 33, prop: 'oil',
    R: 500, acc: 70, rud: 6.5, belt: 152, deck: 65, tur: 203, crew: 1150, sub: 1, tds: 0.15, eng: 15000, fc: 5, radar: 1, aa: [0.45, 0.9, 0.6],
    st: ['line', 'kite', 'screen', 'charge', 'hold'], dst: 'line',
    mounts: [tur('g8', 3, 0.33, 0, 150, 'm', 5), tur('g8', 3, 0.24, 0, 145, 'm', 5), tur('g8', 3, -0.31, 180, 150, 'm', 5)].concat(sides(function (s) { return bat('g5', 6, s, 's', 80); }, function (s) { return bat('g40', 4, s, 's', 80); })),
    sh: { t: 'steel', f: [0.05, -0.06], hull: '#6b7379', deck: '#5d656b', sup: [-0.15, 0.2] },
    d: 'Nine 8-inch guns and a 6-inch belt. Strong enough to hurt a battleship\'s upperworks, fast enough to leave.' });
  ship('tcruiser', { n: 'Torpedo cruiser', sub1: '40 tubes', era: 4, yr: 1941, cat: 'cl', cost: 1150, L: 162, B: 17.5, H: 4.5, T: 5.6, disp: 5900, v: 31.5, prop: 'oil',
    R: 430, acc: 60, rud: 6, belt: 64, deck: 30, tur: 20, crew: 480, sub: 1.1, eng: 9000, fc: 4, night: 1.7, aa: [0.02, 0.1, 0.1],
    st: ['torp', 'kite', 'hold'], dst: 'torp',
    mounts: [gun('b6', 0.36, 0, 145), gun('b6', 0.27, 0, 140), gun('b6', -0.36, 180, 145), gun('b6', -0.27, 180, 140)],
    tt: { t: 't93', n: 20, salvos: 2, rl: 0, mode: 'side', ga: 65 }, sh: { t: 'steel', f: [0.1, 0.02, -0.06], hull: '#5f676d', deck: '#565e64', sup: [0.08, 0.24] },
    d: 'An old cruiser rebuilt around forty oxygen-torpedo tubes, twenty a side. One pass, then she is just an old cruiser.' });
  ship('bb2', { n: 'Fast battleship', sub1: '1943', era: 4, yr: 1943, cat: 'cap', cost: 4200, L: 250, B: 33, H: 8, T: 10.7, disp: 52000, v: 30, prop: 'oil',
    R: 620, acc: 120, rud: 9, belt: 375, deck: 160, tur: 480, crew: 2500, sub: 0.9, tds: 0.45, mag: 0.5, eng: 20000, fc: 5, radar: 1, aa: [0.8, 1.6, 1],
    st: ['line', 'kite', 'charge', 'hold'], dst: 'kite',
    mounts: [tur('g16', 3, 0.3, 0, 150), tur('g16', 3, 0.19, 0, 145), tur('g16', 3, -0.27, 180, 150)].concat(sides(function (s) { return bat('g5', 10, s, 's', 80); }, function (s) { return bat('g40', 8, s, 's', 80); })),
    sh: { t: 'steel', f: [0.04, -0.07], hull: '#6b7379', deck: '#8a7f66', sup: [-0.16, 0.14] },
    d: 'Nine 16-inch guns directed by radar. Lands 1.2-ton shells from over the horizon, in smoke, at night.' });
  ship('bbsuper', { n: 'Super battleship', sub1: '46 cm guns', era: 4, yr: 1941, cat: 'cap', cost: 5600, L: 263, B: 38.9, H: 8.7, T: 10.8, disp: 68000, v: 27, prop: 'oil',
    R: 640, acc: 135, rud: 10, belt: 480, deck: 215, tur: 650, crew: 2700, sub: 0.9, tds: 0.5, mag: 0.6, eng: 22000, fc: 4, night: 1.4, aa: [0.5, 0.9, 0.7],
    st: ['line', 'kite', 'charge', 'hold'], dst: 'line',
    mounts: [tur('g18', 3, 0.3, 0, 150, 'm', 2.5), tur('g18', 3, 0.19, 0, 145, 'm', 2.5), tur('g18', 3, -0.28, 180, 150, 'm', 2.5), tur('g6', 3, 0.11, 0, 150, 's', 6), tur('g6', 3, -0.2, 180, 150, 's', 6)]
      .concat(sides(function (s) { return bat('g5j', 6, s, 's', 80); })),
    sh: { t: 'steel', f: [-0.04], hull: '#646c72', deck: '#8a7f66', sup: [-0.13, 0.1] },
    d: 'The largest guns ever sent to sea, behind armour nothing afloat can pierce at range. No radar gunnery.' });
  ship('cvl', { n: 'Light carrier', sub1: 'biplanes, 1938', era: 4, yr: 1938, cat: 'cv', cost: 2000, L: 183, B: 21.4, H: 11, T: 6.6, disp: 13500, v: 25, prop: 'oil',
    R: 480, acc: 85, rud: 8, belt: 76, deck: 25, crew: 700, sub: 1.1, tds: 0.15, eng: 0, fc: 4, aa: [0.15, 0.2, 0.2],
    st: ['carrier', 'hold'], dst: 'carrier', mounts: sides(function (s) { return bat('b4', 3, s, 's', 75); }),
    air: { f: ['f_bi', 6], strike: [['tb_bi', 12]], li: 5, rearm: 110 }, sh: { t: 'cv', hull: '#646c72', deck: '#7d7461' },
    d: 'A dozen fabric-covered torpedo bombers that fly at 90 knots. They crippled a battleship or two anyway.' });
  ship('cv', { n: 'Fleet carrier', sub1: '1942', era: 4, yr: 1942, cat: 'cv', cost: 4600, L: 247, B: 33.4, H: 16, T: 8.6, disp: 25500, v: 32.5, prop: 'oil',
    R: 560, acc: 95, rud: 8, belt: 100, deck: 38, crew: 2200, sub: 1, tds: 0.3, eng: 0, fc: 5, radar: 1, aa: [0.35, 0.8, 0.6],
    st: ['carrier', 'hold'], dst: 'carrier', mounts: sides(function (s) { return bat('g5', 4, s, 's', 80); }),
    air: { f: ['f_mo', 12], strike: [['db_mo', 18], ['tb_mo', 12]], li: 4, rearm: 100 }, sh: { t: 'cv', hull: '#6b7379', deck: '#7a735f' },
    d: 'Forty-two aircraft, a new wave every couple of minutes. Sinks ships it never sees; helpless if destroyers get alongside.' });
  ship('sub2', { n: 'Fleet submarine', sub1: '1942', era: 4, yr: 1942, cat: 'sub', cost: 500, L: 95, B: 8.3, H: 1.5, T: 5.2, disp: 1550, v: 20, prop: 'diesel',
    R: 200, acc: 34, rud: 3.5, belt: 0, deck: 0, crew: 60, sub: 1.2, eng: 2500, fc: 4, st: ['ambush', 'charge', 'hold'], dst: 'ambush',
    subm: { vs: 12, per: 600, ga: 70 }, mounts: [gun('g88', -0.12, 180, 150, 's')],
    tt: { t: 'tsub', n: 6, salvos: 4, rl: 150, mode: 'bow', ga: 70 }, sh: { t: 'sub', hull: '#4d5359' },
    d: 'Six bow tubes with gyro-angled, wakeless torpedoes. Patient.' });
  T.SHIPS = S;
  T.ROSTER = ['sloop', 'frigate', 'sol74', 'sol100', 'fireship', 'bomb', 'rocket', 'sparboat', 'monitor', 'ram', 'ironclad', 'tb', 'tbd', 'pcruiser', 'acruiser', 'predread',
    'dd1', 'cl1', 'uboat', 'dread06', 'bc', 'sdread', 'emb', 'mtb', 'dd2', 'ddj', 'sub2', 'cl2', 'tcruiser', 'ca2', 'cvl', 'bb2', 'cv', 'bbsuper'];

  T.MAPS = {
    cove:  { n: 'Harbour', d: '2.4 × 1.6 km', w: 2400, h: 1600 },
    sail:  { n: 'Pistol shot', d: '6 × 4 km', w: 6000, h: 4000 },
    coast: { n: 'Squadron', d: '18 × 12 km', w: 18000, h: 12000 },
    fleet: { n: 'Fleet action', d: '40 × 26 km', w: 40000, h: 26000 },
    ocean: { n: 'Open ocean', d: '80 × 50 km', w: 80000, h: 50000 }
  };
  T.VIS = {
    day:   { n: 'Clear day', v: 30000 },
    haze:  { n: 'Haze', v: 10000 },
    night: { n: 'Night', v: 4500 }
  };

  /* ---- doctrines: fleet recipes the player can load and the computer opponent draws from.
   * Each group: k ship, sh share of budget (or n fixed count), f formation, st stance, row (0 van … 2 rear), fl flank. */
  T.DOCTRINES = {
    line1805:  { n: 'Line of battle', era: 0, d: 'Two columns of the line, frigates out on the flank.',
      g: [{ k: 'sol100', sh: 0.25, f: 'col', st: 'line', row: 1 }, { k: 'sol74', sh: 0.5, f: 'col', st: 'line', row: 1 }, { k: 'frigate', sh: 0.2, f: 'col', st: 'line', row: 1, fl: 1 }, { k: 'sloop', sh: 0.05, f: 'abr', st: 'charge', row: 0 }] },
    nelson:    { n: 'Break the line', era: 0, d: 'Everything goes straight at them, fire ships first.',
      g: [{ k: 'fireship', sh: 0.08, f: 'abr', st: 'fire', row: 0 }, { k: 'sol74', sh: 0.62, f: 'abr', st: 'charge', row: 1 }, { k: 'sol100', sh: 0.3, f: 'abr', st: 'charge', row: 1 }] },
    frigates:  { n: 'Frigate swarm', era: 0, d: 'No battleships at all. Speed, numbers and boarding parties.',
      g: [{ k: 'frigate', sh: 0.7, f: 'abr', st: 'board', row: 1 }, { k: 'sloop', sh: 0.3, f: 'abr', st: 'charge', row: 0 }] },
    ironrams:  { n: 'Ram squadron', era: 1, d: 'Ironclads in line, rams and spar boats sent ahead to break things.',
      g: [{ k: 'ironclad', sh: 0.5, f: 'col', st: 'line', row: 1 }, { k: 'ram', sh: 0.35, f: 'abr', st: 'ram', row: 0 }, { k: 'sparboat', sh: 0.1, f: 'abr', st: 'ram', row: 0 }, { k: 'monitor', sh: 0.05, f: 'abr', st: 'charge', row: 1 }] },
    jeune:     { n: 'Jeune École', era: 2, d: 'No battleships. A cloud of torpedo boats, a few cruisers to shoot them in.',
      g: [{ k: 'tb', sh: 0.62, f: 'swarm', st: 'torp', row: 0 }, { k: 'tbd', sh: 0.13, f: 'abr', st: 'torp', row: 0, fl: 1 }, { k: 'pcruiser', sh: 0.25, f: 'col', st: 'kite', row: 1 }] },
    mahan:     { n: 'Battle fleet (1900)', era: 2, d: 'Battleships in line, armoured cruisers as a fast wing, destroyers to screen.',
      g: [{ k: 'predread', sh: 0.58, f: 'col', st: 'line', row: 1 }, { k: 'acruiser', sh: 0.22, f: 'col', st: 'line', row: 1, fl: -1 }, { k: 'tbd', sh: 0.2, f: 'abr', st: 'screen', row: 0 }] },
    grand:     { n: 'Grand fleet (1916)', era: 3, d: 'Dreadnoughts in line, battlecruisers scouting, light forces ahead.',
      g: [{ k: 'sdread', sh: 0.3, f: 'col', st: 'line', row: 1 }, { k: 'dread06', sh: 0.2, f: 'col', st: 'line', row: 1 }, { k: 'bc', sh: 0.2, f: 'col', st: 'line', row: 1, fl: 1 }, { k: 'cl1', sh: 0.1, f: 'abr', st: 'screen', row: 0 }, { k: 'dd1', sh: 0.2, f: 'abr', st: 'screen', row: 0 }] },
    flotilla:  { n: 'Massed flotillas', era: 3, d: 'Destroyers by the dozen behind smoke, submarines lying ahead.',
      g: [{ k: 'dd1', sh: 0.6, f: 'swarm', st: 'torp', row: 0 }, { k: 'cl1', sh: 0.2, f: 'col', st: 'line', row: 1 }, { k: 'uboat', sh: 0.2, f: 'abr', st: 'ambush', row: 0 }] },
    taskforce: { n: 'Carrier task force', era: 4, d: 'Carriers in the rear, a ring of cruisers and destroyers for their anti-aircraft guns.',
      g: [{ k: 'cv', sh: 0.5, f: 'abr', st: 'carrier', row: 2 }, { k: 'ca2', sh: 0.15, f: 'abr', st: 'screen', row: 1 }, { k: 'cl2', sh: 0.12, f: 'abr', st: 'screen', row: 1 }, { k: 'dd2', sh: 0.23, f: 'abr', st: 'screen', row: 1 }] },
    gunline:   { n: 'Radar gun line', era: 4, d: 'Fast battleships standing off at 20 km, cruisers and destroyers close in.',
      g: [{ k: 'bb2', sh: 0.55, f: 'col', st: 'kite', row: 1 }, { k: 'ca2', sh: 0.17, f: 'col', st: 'line', row: 1, fl: 1 }, { k: 'cl2', sh: 0.1, f: 'abr', st: 'screen', row: 0 }, { k: 'dd2', sh: 0.18, f: 'abr', st: 'screen', row: 0 }] },
    longlance: { n: 'Night torpedo doctrine', era: 4, d: 'Destroyers and torpedo cruisers launch from beyond gun range; the heavy ships finish it.',
      g: [{ k: 'ddj', sh: 0.4, f: 'abr', st: 'torp', row: 0 }, { k: 'tcruiser', sh: 0.15, f: 'abr', st: 'torp', row: 0, fl: -1 }, { k: 'bbsuper', sh: 0.45, f: 'col', st: 'line', row: 1 }] },
    wolfpack:  { n: 'Wolfpack', era: 4, d: 'Submarines spread across the enemy track, torpedo boats to draw the escorts off.',
      g: [{ k: 'sub2', sh: 0.75, f: 'abr', st: 'ambush', row: 0 }, { k: 'mtb', sh: 0.25, f: 'swarm', st: 'torp', row: 0, fl: 1 }] },
    mosquito:  { n: 'Mosquito fleet', era: 4, d: 'Nothing over 100 tons. A hundred torpedoes inbound at 40 knots.',
      g: [{ k: 'mtb', sh: 1, f: 'swarm', st: 'torp', row: 0 }] }
  };

  /* ---- challenges ---------------------------------------------------------------------------- */
  T.SCENARIOS = [
    { id: 'jeune', n: 'The young school', map: 'coast', vis: 'day', wind: [200, 12], budget: 2000, eras: [2],
      d: 'France, 1886. Admiral Aube says battleships are finished: a torpedo boat costs a thirtieth as much. Two pre-dreadnoughts and their destroyers are steaming at you. Prove him right.',
      hint: 'A swarm that arrives together can swamp the quick-firers; boats that trickle in get shot to pieces. Expect to lose half of them.',
      foe: [{ k: 'predread', n: 2, f: 'col', st: 'line', row: 1 }, { k: 'tbd', n: 2, f: 'abr', st: 'screen', row: 0 }] },
    { id: 'gage', n: 'The weather gage', map: 'sail', vis: 'day', wind: [0, 16], budget: 900, eras: [0],
      d: 'The wind blows from their side to yours. Their line can come down on you whenever it likes, and their smoke will roll over your gun ports.',
      hint: 'Square-riggers cannot sail closer than about 60° to the wind. Frigates tack; ships of the line have to wear round.',
      foe: [{ k: 'sol74', n: 4, f: 'col', st: 'line', row: 1 }, { k: 'frigate', n: 2, f: 'abr', st: 'charge', row: 0 }] },
    { id: 'hampton', n: 'Iron against oak', map: 'sail', vis: 'day', wind: [90, 9], budget: 620, eras: [0, 1],
      d: 'One broadside ironclad has come out. Your shot will ring off her like hail. You have the budget of three seventy-fours, or of something newer.',
      hint: 'Round shot cannot pierce her belt at any range. Fire, ramming, boarding and 11-inch Dahlgrens can all get at her.',
      foe: [{ k: 'ironclad', n: 1, f: 'col', st: 'charge', row: 1 }] },
    { id: 'tsushima', n: 'Crossing the T', map: 'coast', vis: 'haze', wind: [225, 20], budget: 5200, eras: [2],
      d: 'A tired battle fleet in two columns, out of the mist. Four battleships, three armoured cruisers. You pick the line that meets them.',
      hint: 'A line steaming across the enemy\'s bows brings every gun to bear on ships that can reply only with their forward turrets.',
      foe: [{ k: 'predread', n: 4, f: 'col', st: 'line', row: 1 }, { k: 'acruiser', n: 3, f: 'col', st: 'line', row: 1 }, { k: 'tbd', n: 4, f: 'abr', st: 'torp', row: 0 }] },
    { id: 'jutland', n: 'Run to the south', map: 'fleet', vis: 'haze', wind: [250, 14], budget: 9500, eras: [3],
      d: 'Four battlecruisers and their flotillas, 27 knots, coming on. Their gunnery is good and their magazines are not.',
      hint: 'A battlecruiser\'s 9-inch belt stops nothing bigger than a cruiser shell. 15-inch guns outrange them.',
      foe: [{ k: 'bc', n: 4, f: 'col', st: 'line', row: 1 }, { k: 'cl1', n: 2, f: 'abr', st: 'screen', row: 0 }, { k: 'dd1', n: 8, f: 'abr', st: 'torp', row: 0 }] },
    { id: 'savo', n: 'Ironbottom Sound', map: 'coast', vis: 'night', wind: [120, 6], budget: 6500, eras: [4],
      d: 'Night, no moon. Somewhere ahead are fleet destroyers and a torpedo cruiser whose lookouts see twice as far as yours, carrying torpedoes with a 22 km reach and no wake.',
      hint: 'Radar sees through the dark and through smoke. Ships without it fight inside 5 km. Aircraft do not fly.',
      foe: [{ k: 'ddj', n: 8, f: 'abr', st: 'torp', row: 0 }, { k: 'tcruiser', n: 1, f: 'abr', st: 'torp', row: 0 }, { k: 'ca2', n: 1, f: 'col', st: 'line', row: 1 }] },
    { id: 'midway', n: 'Five minutes', map: 'ocean', vis: 'day', wind: [110, 14], budget: 16000, eras: [4],
      d: 'Two fleet carriers and their escorts, 60 km off. Whoever\'s dive bombers arrive while the other side is rearming on deck wins the war.',
      hint: 'Carriers must steer into the wind to launch and land. Fighters held back as air patrol are fighters not escorting your strike.',
      foe: [{ k: 'cv', n: 2, f: 'abr', st: 'carrier', row: 2 }, { k: 'ca2', n: 2, f: 'abr', st: 'screen', row: 1 }, { k: 'dd2', n: 6, f: 'abr', st: 'screen', row: 1 }] },
    { id: 'convoyhunt', n: 'Under the screen', map: 'coast', vis: 'day', wind: [300, 10], budget: 3000, eras: [3, 4],
      d: 'Two super-dreadnoughts, six destroyers listening for you. Gunfire is not going to do it on this budget.',
      hint: 'A submerged submarine makes 8 knots. Put them where the enemy is going to be, not where he is.',
      foe: [{ k: 'sdread', n: 2, f: 'col', st: 'line', row: 1 }, { k: 'dd1', n: 6, f: 'abr', st: 'screen', row: 0 }] },
    { id: 'timetravel', n: 'Wrong century', map: 'coast', vis: 'day', wind: [270, 15], budget: 6000, eras: [0, 1],
      d: 'A single 1942 destroyer has turned up. You have the entire Channel Fleet and thirty-six knots less speed.',
      hint: 'She cannot shoot at everything. Five-inch high explosive sets oak alight; her plating stops nothing over a musket ball.',
      foe: [{ k: 'dd2', n: 1, f: 'col', st: 'kite', row: 1 }] },
    { id: 'yamato', n: 'Ten-go', map: 'ocean', vis: 'day', wind: [20, 12], budget: 9500, eras: [4],
      d: 'The largest battleship ever built, one light cruiser and eight destroyers, no air cover. Her belt is proof against anything you can afford.',
      hint: 'Bombs wreck her anti-aircraft guns; torpedoes let the water in. Hit one side.',
      foe: [{ k: 'bbsuper', n: 1, f: 'col', st: 'line', row: 1 }, { k: 'cl2', n: 1, f: 'abr', st: 'screen', row: 1 }, { k: 'ddj', n: 8, f: 'abr', st: 'screen', row: 1 }] }
  ];

  T.NAMES = ['Intrepid', 'Vengeance', 'Téméraire', 'Redoubtable', 'Achilles', 'Bellona', 'Orion', 'Minotaur', 'Leviathan', 'Colossus', 'Defiance', 'Thunderer',
    'Formidable', 'Indomitable', 'Glorieux', 'Tonnant', 'Swiftsure', 'Dragon', 'Neptune', 'Conqueror', 'Agamemnon', 'Ajax', 'Mars', 'Spartiate', 'Polyphemus',
    'Africa', 'Revenge', 'Britannia', 'Aigle', 'Argonaute', 'Héros', 'Scipion', 'Duguay', 'Fougueux', 'Pluton', 'Berwick', 'Algésiras', 'Intrépide', 'Rayo',
    'Monarca', 'Bahama', 'Montañés', 'Neptuno', 'Asahi', 'Shikishima', 'Fuji', 'Mikasa', 'Suvorov', 'Borodino', 'Oryol', 'Oslyabya', 'Lion', 'Tiger',
    'Seydlitz', 'Moltke', 'Lützow', 'Warspite', 'Valiant', 'Barham', 'Malaya', 'Kirishima', 'Hiei', 'Haruna', 'Kongō', 'Washington', 'Dakota', 'Massachusetts',
    'Enterprise', 'Hornet', 'Yorktown', 'Hiryū', 'Sōryū', 'Akagi', 'Kaga', 'Ark Royal', 'Illustrious', 'Eagle', 'Hermes', 'Fletcher', 'Johnston', 'Hoel',
    'Heermann', 'Yukikaze', 'Shigure', 'Kagerō', 'Onslow', 'Cossack', 'Glowworm', 'Acasta', 'Ardent', 'Laffey', 'Sterett', 'Barton', 'Monssen', 'Kent',
    'Exeter', 'Norfolk', 'Suffolk', 'Dorsetshire', 'Atago', 'Takao', 'Chōkai', 'Myōkō', 'Quincy', 'Astoria', 'Vincennes', 'Canberra', 'Emden', 'Dresden',
    'Nürnberg', 'Leipzig', 'Gloire', 'Couronne', 'Solférino', 'Magenta', 'Hotspur', 'Rupert', 'Affondatore', 'Huáscar', 'Passaic', 'Weehawken', 'Nahant'];

  /* ---- fleet builder --------------------------------------------------------------------------
   * Turns a recipe into placed ships inside a side's deployment box. Uses its own tiny generator
   * so the result depends only on the arguments. */
  T.zone = function (map, team) {
    var x0 = team === 0 ? 0.05 : 0.67, x1 = team === 0 ? 0.33 : 0.95;
    return { x0: map.w * x0, x1: map.w * x1, y0: map.h * 0.07, y1: map.h * 0.93 };
  };
  T.buildFleet = function (groups, budget, team, map, seed, maxUnits) {
    var z = T.zone(map, team), out = [], sq = 0, left = budget, r = (seed >>> 0) || 1;
    function rnd() { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; }
    var dir = team === 0 ? 1 : -1, hd = team === 0 ? 0 : Math.PI, zw = z.x1 - z.x0, zh = z.y1 - z.y0, cy = (z.y0 + z.y1) / 2;
    var front = team === 0 ? z.x1 : z.x0;
    var cap = maxUnits || 400;
    // count ships per group
    var plan = groups.map(function (g) {
      var d = S[g.k], n = g.n != null ? g.n : Math.floor(budget * g.sh / d.cost + 0.35);
      if (g.n == null && n < 1 && g.sh >= 0.1 && d.cost <= left) n = 1;
      return { g: g, d: d, n: n };
    });
    var tot = 0; plan.forEach(function (p) { if (p.g.n == null) { while (p.n > 0 && tot + p.n * p.d.cost > budget) p.n--; tot += p.n * p.d.cost; } });
    var cnt = 0; plan.forEach(function (p) { cnt += p.n; });
    if (cnt > cap) plan.forEach(function (p) { p.n = Math.max(p.n > 0 ? 1 : 0, Math.floor(p.n * cap / cnt)); });
    var mod = 0; plan.forEach(function (p) { if (p.d.era === 4) mod += p.n; }); if (mod > 90) plan.forEach(function (p) { if (p.d.era === 4) p.n = Math.max(p.n > 0 ? 1 : 0, Math.floor(p.n * 90 / mod)); });
    // lateral slots per row so groups in a row sit side by side
    var rows = [[], [], []];
    plan.forEach(function (p) { if (p.n > 0) rows[p.g.row || 0].push(p); });
    rows.forEach(function (row, ri) {
      var depth = ri === 0 ? 0.06 : ri === 1 ? 0.3 : 0.86;      // fraction of zone depth behind the front
      var widths = row.map(function (p) { return p.g.f === 'col' ? 1 : p.g.f === 'swarm' ? Math.min(6, 1 + p.n / 5) : Math.min(6, 1 + p.n / 2); });
      var wsum = 0; widths.forEach(function (w) { wsum += w; });
      var acc = 0;
      row.forEach(function (p, pi) {
        var d = p.d, n = p.n, g = p.g, f0 = acc / wsum, f1 = (acc + widths[pi]) / wsum; acc += widths[pi];
        var ya = z.y0 + zh * (0.06 + 0.88 * f0), yb = z.y0 + zh * (0.06 + 0.88 * f1), ym = (ya + yb) / 2;
        if (g.fl) ym = g.fl > 0 ? z.y0 + zh * 0.88 : z.y0 + zh * 0.12;
        var gap = Math.max(d.L * 2.4, d.L + 70), i, x, y, cols, per, c;
        var xf = front - dir * zw * depth;
        if (g.f === 'col') {
          gap = Math.min(gap, zw * (1 - depth) * 0.95 / Math.max(1, n - 1));
          for (i = 0; i < n; i++) out.push({ k: d.k, x: xf - dir * i * gap, y: ym, h: hd, st: g.st, fl: g.fl || 0, sq: sq });
          sq++;
        } else {
          cols = g.f === 'swarm' ? Math.max(1, Math.ceil(n / Math.max(4, Math.floor((yb - ya) / (d.L * 1.6 + 40))))) : 1;
          per = Math.ceil(n / cols);
          var lat = Math.min(g.f === 'swarm' ? d.L * 1.8 + 50 : gap * 1.1, (g.fl ? zh * 0.22 : (yb - ya)) / Math.max(1, per));
          for (i = 0; i < n; i++) {
            c = Math.floor(i / per);
            x = xf - dir * c * (d.L * 2 + 60); y = ym + ((i % per) - (Math.min(per, n - c * per) - 1) / 2) * lat;
            out.push({ k: d.k, x: x + (rnd() - 0.5) * d.L * 0.3, y: y, h: hd, st: g.st, fl: g.fl || 0, sq: g.st === 'line' ? sq : sq++ });
          }
          if (g.st === 'line') sq++;
        }
      });
    });
    out.forEach(function (u) {
      u.x = Math.round(Math.max(z.x0, Math.min(z.x1, u.x))); u.y = Math.round(Math.max(z.y0, Math.min(z.y1, u.y)));
    });
    return out;
  };
  T.fleetCost = function (fleet) { var c = 0; for (var i = 0; i < fleet.length; i++) c += S[fleet[i].k].cost; return c; };
})();
