// Each sector has its own framing proportions. Both LODs are built from
// exactly these vertices, so neither daylight nor the depth pass needs a
// separate approximation of the ridges.
const { sin, cos, floor } = Math;
const fract = (n) => n - floor(n);
const eave = .84;

export function roofForms(sector, ring) {
  const a = fract(.3827 * sector + .5261 * ring);
  const b = fract(.8371 * sector + .2172 * ring);
  const joint = -.154 + .302 * a;
  const transverse = b > .41;
  // A ridge that runs all the way to the wall closes with a vertical gable.
  // The other workshops clip the two ends, or combine a gable and a hip.
  const long = a > .34 ? 1 : .63 + .76 * a;
  const upper = b < .46 ? 1 : .63 + .284 * b;
  // Houses extended over a rear court sometimes turn the second roof
  // across the first. Keep the valley on the original party wall.
  const cross = fract(.613 * sector + .317 * ring) < .47;
  const drift = .58 * (fract(.279 * sector - .741 * ring) - .5);
  return [
    { kind: 'long', drift, spans: [[-.5, .5, long, -.062 + .154 * b, 1, false]] },
    { kind: 'hip', drift, spans: [[-.5, .5, .076 + .26 * b, .097 - .139 * a, .978, b > .43]] },
    {
      kind: 'paired', drift, cross,
      spans: [
        [-.5, joint, upper, .094 * a, .954 + .039 * a, transverse],
        [joint, .5, cross ? .18 + .23 * a : .41 + .433 * a, -.092 * b, .914 + .042 * b, transverse],
      ],
    },
  ];
}

// The side triangles of a hipped roof have two verges. The trapezoids
// also carry a ridge. Express the distances in the local run of each face
// so the diagonal cap tiles follow both pitches of a paired roof.
export function pitchedFaces(profile, face) {
  const split = profile.spans.length === 2;
  for (const [start, end, length, shift, height, across] of profile.spans) {
    const turn = profile.cross && end === .5;
    const run = turn ? end - start : 1;
    const span = turn ? 1 : end - start;
    const mid = (start + end) * .5;
    const p = (u, y, v) => (across ? [-v, y, u] : [u, y, v]);
    const corners = [
      p(-.5, eave, end), p(.5, eave, end), p(.5, eave, start), p(-.5, eave, start),
    ];
    // Slide clipped ridges between their two hips. A full gable must
    // still terminate exactly above the wall, regardless of the offset.
    const slip = (profile.drift ?? 0) * (1 - length);
    const peak = [-.5, .5].map((side) => {
      const along = (slip + side * length) * run;
      return turn ? p(-shift, height, mid + along) : p(along, height, mid + shift * span);
    });
    const rise = (height - eave) / (1 - eave);
    // Both halves drain into the same sheltered valley. The lower span
    // is often the later repair, fired with a slightly different batch.
    const ends = [end, end, start, start].map((value) => (
      split && Math.abs(value) < .49 ? .48 : .8
    ));
    if (turn) {
      corners.unshift(corners.pop());
      ends.unshift(ends.pop());
    }
    const crest = split && end === .5 ? .959 : 1.11;
    for (let i = 0; i < 4; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      if (i % 2 === 0) {
        face([a, b, peak[1 - i / 2], peak[i / 2]], [ends[i], ends[i + 1], crest, crest],
          [[0, run, rise], [run, 0, rise], [run * length, 0, 0], [0, run * length, 0]]);
      } else {
        face([a, b, peak[(3 - i) / 2]], [ends[i], ends[(i + 1) % 4], crest],
          [[0, span, 99], [span, 0, 99], [0, 0, 99]]);
      }
    }
  }
}

// Interpolate signed workshop values at irregularly spaced parcels. There
// is no periodic trigonometric grid on the plain, nor a seam at a sector edge.
function sample(x, z) {
  let value = Math.imul(x, 0x6373ad13) ^ Math.imul(z, 0x5bd1e995);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  return (value ^ (value >>> 15)) / 2147483648;
}

function workshops(x, z) {
  const a = floor(x);
  const b = floor(z);
  const u = x - a;
  const v = z - b;
  const sx = u * u * (3 - 2 * u);
  const sz = v * v * (3 - 2 * v);
  const first = sample(a, b) * (1 - sx) + sample(a + 1, b) * sx;
  const next = sample(a, b + 1) * (1 - sx) + sample(a + 1, b + 1) * sx;
  return first * (1 - sz) + next * sz;
}

// Shared by the quays and the suburbs. Each group of neighbours inherits
// a local practice, with a smaller bias across a wider area of clay beds.
export function quarter(x, z) {
  const bed = workshops(x * .0022 + z * .0013, z * .0022 - x * .0013);
  const local = workshops(x * .0081 - z * .0053 + bed, z * .0081 + x * .0053);
  return Math.max(-1, Math.min(1, bed * .67 + local * .74));
}

export function roofType(x, z, w, d, h, district) {
  const sample = fract(x * .18267 + z * .51173);
  if (w >= 14 && d >= 12 && h < 1.55 * w && sample < .26 + district * .22) return 2;
  const hip = fract(z * .3641 - x * .71183);
  return Number(hip < .43 - .34 * district + (d > 1.12 * w ? .27 : 0));
}

// The ridgeline, roof materials and window arrangements follow the same
// streets. The shader evaluates this field once per vertex in world space.
export function streetTradition(x, z) {
  return .53 * sin(x * .013 + z * .007) + .47 * cos(z * .019 - x * .005);
}

export function neighbourhoodHeight(x, z, height, district, tradition = streetTradition(x, z)) {
  const salt = fract(x * .4773 + z * .1397);
  const scale = .89 + .22 * district + .247 * tradition
    - .24 * Number(salt < .176 - .15 * district);
  return Math.max(5.9, height * scale);
}

// Timber upper storeys cluster along the busier frontages. The same
// building custom changes gradually across administrative boundaries.
export function streetHeightLimit(x, z, level, span, use, tradition) {
  const custom = workshops(x * .0052 - z * .0021, z * .0052 + x * .0021);
  const frontage = Math.max(0, 1 - use.street / 144);
  const trade = .55 * custom + .28 * tradition + .31 * frontage;
  const household = fract(.617 * x - .973 * z);
  const rebuilt = household < .19 + .63 * trade;
  const extra = rebuilt ? 4.4 + 1.6 * custom : 0;
  const ceiling = Math.max(6.32, span * (1.08 + .45 * use.density + .2 * tradition));
  const floor = 5.7 + .93 * household;
  const range = level * (.72 + .28 * use.density + .28 * trade);
  return Math.min(ceiling, Math.max(floor, range + extra));
}

// Find the widest unobstructed strip beside an upper room. Project both
// axes since the stair room can run across or along a rotated house.
export function dryingFrame(site, nearby, wood, goods) {
  const { x, y, z, w, d, h, sx, sz, distance } = site;
  const seed = fract(sx * 8.31 + sz * 5.57);
  if (seed < .21 || Math.min(w, d) < 9.5) return;
  const c = cos(site.angle);
  const s = sin(site.angle);
  const base = y + .84 * h;
  let strips;
  for (const { batch, index } of nearby) {
    if (batch === site.batch && index === site.index) continue;
    const m = batch.instanceMatrix.array;
    const k = 16 * index;
    const dx = m[k + 12] - x;
    const dz = m[k + 14] - z;
    if (Math.abs(dx) > w + 26 || Math.abs(dz) > d + 26) continue;
    if (m[k + 13] + m[k + 5] < base - .12 || m[k + 13] > base + 3.8) continue;
    const across = Math.abs(c * m[k] - s * m[k + 2]) + Math.abs(c * m[k + 8] - s * m[k + 10]);
    const along = Math.abs(s * m[k] + c * m[k + 2]) + Math.abs(s * m[k + 8] + c * m[k + 10]);
    const u = c * dx - s * dz;
    const v = s * dx + c * dz;
    if (Math.abs(u) >= .47 * w + .5 * across || Math.abs(v) >= .47 * d + .5 * along) continue;
    if (strips || !(batch.instanceColor?.array[index * 3] < 0)) return;
    const right = .44 * w - .5 * across;
    const front = .44 * d - .5 * along;
    strips = [front - v, right - u, front + v, right + u];
  }
  const free = strips ? Math.max(...strips) : d;
  if (free < 2.64) return;
  const direction = strips ? strips.indexOf(free) : 0;
  const angle = site.angle + direction * Math.PI / 2;
  const span = direction % 2 ? d : w;
  const run = direction % 2 ? w : d;
  const width = Math.min(span * .52, 4.2 + 3.8 * sz);
  const depth = Math.min(run * .39, 2.84 + 1.12 * sx, free - 1.13);
  const center = (sx > .51 ? 1 : -1) * (.37 * span - width * .5);
  const back = strips ? run * .44 - depth * .5 - .19
    : (sz > .65 ? 1 : -1) * (run * (.31 + .082 * seed) - depth * .5);
  const axisX = cos(angle);
  const axisZ = sin(angle);
  const px = (u, v) => x + axisX * (center + u) + axisZ * (back + v);
  const pz = (u, v) => z - axisZ * (center + u) + axisX * (back + v);
  const timber = 0x75472e;
  const top = 2.78 + .79 * sz;
  const sides = [-1, 1];
  const style = fract(2.97 * sx + 1.19 * sz + seed);
  const dye = floor(fract(6.34 * sz + 3.04 * sx) * 3);
  if (goods && depth > 2.26 && distance < 64 && style < .81) {
    const u = width * .31;
    const v = -depth * .25;
    goods.vessel(px(u, v), base, pz(u, v), angle, .76 + .29 * sz, seed, distance);
  }
  // Short drying rail instead of a full pergola on narrower roof strips.
  if (strips && (style < .43 || depth < 2.1)) {
    const level = 1.68 + .47 * sz;
    for (const end of sides) {
      const u = end * (width / 2 - .21);
      wood(px(u, 0), base + level / 2, pz(u, 0), angle, 0, .134, level, .134, timber);
      wood(px(u, 0), base + .076, pz(u, 0), angle, 0, .28, .152, 1.04, timber);
    }
    wood(px(0, 0), base + level, pz(0, 0), angle, 0, width, .092, .091, timber);
    if (goods && distance < 94) {
      for (const end of sides) {
        const u = end * width * .218;
        const color = end < 0 ? dye : (dye + 1) % 3;
        goods.drape[color](px(u, 0), base + level, pz(u, 0), angle,
          width * (end < 0 ? .338 : .253), 1.14 + .22 * end * sx, .86);
      }
    }
    return;
  }
  for (const end of sides) {
    const v = end * depth / 2;
    const level = top - .245 * (1 + end);
    wood(px(0, v), base + level - .123, pz(0, v), angle, 0, width + .21, .164, .153, timber);
    for (const side of sides) {
      const u = side * (width / 2 - .14);
      wood(px(u, v), base + (level - .19) * .5, pz(u, v), angle, 0, .142, level - .17, .146, timber);
    }
  }
  const covers = strips ? style > .65 : seed > .76;
  const ribs = covers ? 4 : Math.ceil(width / (.32 + .28 * sx));
  for (let i = 0; i <= ribs; i += 1) {
    const u = (i / ribs - .5) * (width - .186);
    wood(px(u, 0), base + top - .29, pz(u, 0), angle, Math.atan2(.49, depth),
      .147, .094, Math.hypot(depth, .49) + .328, 0x9b6b49);
  }
  if (covers && goods) {
    const v = -depth * .5;
    goods.shade[sz > .71 ? 2 : 1](px(0, v), base + top, pz(0, v), angle, width, 1, depth);
  }
  if (goods && distance < 79 && sz < .78) {
    const v = .5 * depth - .036;
    wood(px(0, v), base + 1.393, pz(0, v), angle, 0, width - .2, .083, .089, timber);
    const u = width * (sz - .5) * .51;
    goods.drape[dye](px(u, v), base + 1.393, pz(u, v), angle, .91 + sx * .98, .77 + sz * .49, .78);
  }
}
