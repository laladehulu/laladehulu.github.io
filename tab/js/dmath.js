/* Deterministic maths.
 * Everything the simulation computes goes through + - * / and Math.sqrt, which IEEE-754 pins down
 * bit for bit. Math.sin/cos/atan2/pow/exp are allowed to differ between JS engines, so two peers
 * could drift apart; these replacements cannot. That is what lets a peer-to-peer battle run from
 * nothing more than a seed and two fleet lists.
 */
(function () {
  'use strict';
  var T = window.TAB = window.TAB || {};
  var PI = 3.141592653589793, TAU = 6.283185307179586, HPI = 1.5707963267948966, LN2 = 0.6931471805599453;

  function sin(x) {
    x = x - TAU * Math.floor((x + PI) / TAU);
    if (x > HPI) x = PI - x; else if (x < -HPI) x = -PI - x;
    var s = x * x;
    return x * (1 + s * (-0.16666666666666666 + s * (0.008333333333333333 + s * (-0.0001984126984126984 +
      s * (0.0000027557319223985893 + s * (-2.505210838544172e-8 + s * (1.6059043836821613e-10 + s * -7.647163731819816e-13)))))));
  }
  function cos(x) { return sin(x + HPI); }

  // atan for 0 <= z <= 1: halve the angle twice, then a short series
  function atanS(z) {
    z = z / (1 + Math.sqrt(1 + z * z));
    z = z / (1 + Math.sqrt(1 + z * z));
    var s = z * z;
    return 4 * z * (1 + s * (-0.3333333333333333 + s * (0.2 + s * (-0.14285714285714285 + s * (0.1111111111111111 +
      s * (-0.09090909090909091 + s * (0.07692307692307693 + s * -0.06666666666666667)))))));
  }
  function atan2(y, x) {
    if (x === 0 && y === 0) return 0;
    var ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, a;
    a = ax >= ay ? atanS(ay / ax) : HPI - atanS(ax / ay);
    if (x < 0) a = PI - a;
    return y < 0 ? -a : a;
  }
  function exp(x) {
    if (x < -700) return 0;
    if (x > 700) x = 700;
    var k = Math.floor(x / LN2 + 0.5), r = x - k * LN2;
    var e = 1 + r * (1 + r * (0.5 + r * (0.16666666666666666 + r * (0.041666666666666664 + r * (0.008333333333333333 +
      r * (0.001388888888888889 + r * (0.0001984126984126984 + r * (0.0000248015873015873 + r * (0.0000027557319223985893 +
      r * 2.755731922398589e-7)))))))));
    while (k > 0) { e *= 2; k--; }
    while (k < 0) { e *= 0.5; k++; }
    return e;
  }
  function ln(x) {
    if (x <= 0) return -1e300;
    var k = 0;
    while (x > 1.4142135623730951) { x *= 0.5; k++; }
    while (x < 0.7071067811865476) { x *= 2; k--; }
    var s = (x - 1) / (x + 1), q = s * s;
    return k * LN2 + 2 * s * (1 + q * (0.3333333333333333 + q * (0.2 + q * (0.14285714285714285 + q * (0.1111111111111111 +
      q * (0.09090909090909091 + q * (0.07692307692307693 + q * (0.06666666666666667 + q * 0.058823529411764705))))))));
  }
  function pow(a, b) { return a <= 0 ? 0 : exp(b * ln(a)); }
  function wrap(a) { return a - TAU * Math.floor((a + PI) / TAU); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }

  /* Seeded generator (mulberry32). The state lives on the battle so a snapshot carries it. */
  function rnd(S) {
    var t = (S.rs = (S.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // near-normal deviate, unit variance, clipped at about 3.5 sigma
  function gauss(S) { return (rnd(S) + rnd(S) + rnd(S) + rnd(S) - 2) * 1.7320508075688772; }

  // string -> uint32 (FNV-1a), used for seeds and fleet commitments
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  T.M = { PI: PI, TAU: TAU, HPI: HPI, DEG: PI / 180, KN: 0.514444, sin: sin, cos: cos, atan2: atan2, exp: exp, ln: ln, pow: pow,
    wrap: wrap, clamp: clamp, hyp: hyp, rnd: rnd, gauss: gauss, hashStr: hashStr };
})();
