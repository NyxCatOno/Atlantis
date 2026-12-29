// Keep the exact fork transforms from the original drawing. At a few
// metres the folds and the gaps between sprays outlast individual veins.
export default function midFrond(species, vertex, parts, vertices, indices) {
  const olive = species === 'olive';
  const cypress = species === 'cypress';
  let twig;

  function start() {
    const first = vertices.length;
    parts.push({ first, index: indices.length });
    return first;
  }

  function axis({ m, length, thickness, bend, color, base, rise }) {
    const steps = Math.max(1, Math.ceil(Math.abs(length) / 54));
    const first = start();
    // A rounded spine stays visible through the thin gaps between scales,
    // even when the outer shoulders of the fork turn edge-on.
    const sides = cypress ? [-1, 0, 1] : [-1, 1];
    const n = sides.length;
    for (let j = 0; j <= steps; j += 1) {
      const t = j / steps;
      const roll = (cypress ? .46 : .68) * Math.sin(length * .76 + t * 3.8);
      const r = thickness * (.81 - t * .42);
      const k = vertices.length;
      for (const side of sides) {
        const ridge = side === 0 ? .76 : 0;
        const x = side * Math.cos(roll) - ridge * Math.sin(roll);
        const z = side * Math.sin(roll) + ridge * Math.cos(roll);
        vertex(m, bend * t * t + r * x, length * t, r * z, color,
          .83 + .12 * side + .24 * t + .29 * ridge, base + rise * t);
      }
      if (k === first) continue;
      for (let i = k; i < k + n - 1; i += 1) {
        indices.push(i - n, i - n + 1, i, i, i - n + 1, i + 1);
      }
    }
  }

  // A leaf is hinged along its midrib. Each side has its own pitch and
  // shoulder, so the edge remains visible at grazing angles.
  function folded({ m, color, offset, rise, tip, end, z, mid, width, roll, skew }) {
    const k = start();
    vertex(m, 0, 0, 0, color, .64, offset);
    for (const side of [1, -1]) {
      const t = .45 + side * .08 * skew;
      const w = width * (side + .16 * skew);
      const lip = width * (.26 + .12 * side * skew);
      vertex(m, mid + w * Math.cos(roll) + lip * Math.sin(roll), end * t,
        w * Math.sin(roll) - lip * Math.cos(roll) + z * t,
        color, .94 + side * .14 * skew, offset + t * rise, side, t);
    }
    vertex(m, tip, end, z, color, 1.17, offset + rise, 0, 1);
    indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
  }

  function single({ m, width, height, turn, color, offset }) {
    const cs = Math.cos(turn);
    const sn = Math.sin(turn);
    const pose = {
      a: m.a * cs + m.c * sn, b: m.b * cs + m.d * sn,
      c: m.c * cs - m.a * sn, d: m.d * cs - m.b * sn, e: m.e, f: m.f,
    };
    const tip = .79 * Math.sin(height * .96 + turn) * width;
    const bow = Math.cos(width * 17.49 + turn);
    folded({
      m: pose, color, offset, rise: 0, tip, end: height, z: height * .18 * bow, mid: tip * .24,
      width: 2.07 * width, roll: Math.sin(height * 3.42 + width) * 1.12 + .21 * bow, skew: bow,
    });
  }

  // Terminal sprays of many short scales converge into a folded tuft.
  // Its pigment, droop and extent come from the terminal growth itself.
  function tuft({ m, terminal, length, bend, base, rise }) {
    const { color, height, turn } = terminal;
    const skew = Math.sin(length * 2.21 + turn);
    folded({
      m, color, offset: base, rise, tip: bend, end: length + .47 * height, z: .14 * height * skew,
      mid: .25 * bend, width: Math.abs(height) * (cypress ? .34 : .41),
      roll: .93 * Math.cos(length * 3.74 + bend), skew,
    });
  }

  // The drawing emits a parent axis before its children. Only retain one
  // open shoot, even on a cypress with thousands of individual scales.
  function finish() {
    if (!twig) return;
    const { leaves, length, terminal } = twig;
    if (terminal) tuft(twig);
    else if (length) axis(twig);
    // Alternate the retained side at each pair, keeping the terminal
    // leaf. A constant parity would leave one side of every fork bare.
    for (let j = 0; j < leaves.length; j += 2) {
      const index = j + 2 >= leaves.length ? leaves.length - 1 : j + (j / 2) % 2;
      single(leaves[index]);
    }
    twig = undefined;
  }

  function transform({ a, b, c, d, e, f }) {
    return { a, b, c, d, e, f };
  }

  function stem(m, length, bend, thickness, color, base, rise) {
    finish();
    twig = { m: transform(m), length, bend, thickness, color, base, rise, leaves: [] };
  }

  function leaf(m, width, height, turn, color, offset) {
    if (!twig) stem(m, 0, 0, 0, color, offset, 0);
    if (!olive && twig.length) {
      if (!twig.terminal) twig.terminal = { color: color.clone() };
      twig.terminal.color.copy(color);
      twig.terminal.height = height;
      twig.terminal.turn = turn;
    } else twig.leaves.push({ m: transform(m), width, height, turn, color: color.clone(), offset });
  }
  return { stem, leaf, finish };
}
