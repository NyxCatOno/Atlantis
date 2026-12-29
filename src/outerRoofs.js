// Each sector has its own framing proportions. Both LODs are built from
// exactly these vertices, so neither daylight nor the depth pass needs a
// separate approximation of the ridges.
const { sin, cos, floor } = Math;
const fract = (n) => n - floor(n);
const eave = .84;

export function roofForms(sector, ring) {
  const a = fract(.3827 * sector + .5261 * ring);
  const b = fract(.8371 * sector + .2172 * ring);
  const joint = -.096 + .173 * a;
  return [
    { kind: 'long', spans: [[-.5, .5, .68 + .23 * a, -.062 + .154 * b, 1, false]] },
    { kind: 'hip', spans: [[-.5, .5, .076 + .26 * b, .097 - .139 * a, .978, b > .43]] },
    {
      kind: 'paired',
      spans: [
        [-.5, joint, .77 + .122 * b, .022, .953 + .027 * a, true],
        [joint, .5, .62 + .199 * a, -.037, .926 + .019 * b, true],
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
    const mid = (start + end) * .5;
    const center = mid + shift * (end - start);
    const p = (u, y, v) => (across ? [-v, y, u] : [u, y, v]);
    const corners = [
      p(-.5, eave, end), p(.5, eave, end), p(.5, eave, start), p(-.5, eave, start),
    ];
    const peak = [p(-length * .5, height, center), p(length * .5, height, center)];
    const rise = (height - eave) / (1 - eave);
    // Both halves drain into the same sheltered valley. The lower span
    // is often the later repair, fired with a slightly different batch.
    const ends = [end, end, start, start].map((value) => (
      split && Math.abs(value) < .49 ? .48 : .8
    ));
    const crest = split && end === .5 ? .959 : 1.11;
    for (let i = 0; i < 4; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      if (i % 2 === 0) {
        face([a, b, peak[1 - i / 2], peak[i / 2]], [ends[i], ends[i + 1], crest, crest],
          [[0, 1, rise], [1, 0, rise], [length, 0, 0], [0, length, 0]]);
      } else {
        face([a, b, peak[(3 - i) / 2]], [ends[i], ends[(i + 1) % 4], crest],
          [[0, end - start, 99], [end - start, 0, 99], [0, 0, 99]]);
      }
    }
  }
}

// Spatially correlated kiln batches, levels and carpentry traditions.
// No samples from the town generator: adding roof types cannot move plots.
export function quarter(x, z) {
  const broad = sin(x * .0041 + z * .0067) + .72 * cos(z * .0121 - x * .0054);
  const local = sin(x * .0214 - z * .0162 + broad) * cos(z * .0235 + x * .0082);
  return broad * .34 + local * .38;
}

export function roofType(x, z, w, d, h, district) {
  const sample = fract(x * .18267 + z * .51173);
  if (w >= 15 && d >= 13 && h < 1.55 * w && sample < .245 + district * .19) return 2;
  const hip = fract(z * .3641 - x * .71183);
  return Number(hip < .43 - .34 * district + (d > 1.12 * w ? .27 : 0));
}

export function neighbourhoodHeight(x, z, height, district) {
  // Older low-rise runs meet taller blocks in short clusters. Maintain a
  // usable ground storey on the smallest plots.
  const salt = fract(x * .4773 + z * .1397);
  const scale = 1.035 + .27 * district - .29 * Number(salt < .176 - .15 * district);
  return Math.max(5.9, height * scale);
}

// Only decorate genuinely open terraces. A later loft or an overlapping
// wing owns the entire roof. Neighbours are already thinned by the city's
// near-joinery index, so no permanent list of rooftop props is required.
export function dryingFrame(site, nearby, wood, goods) {
  const { x, y, z, w, d, h, angle, sx, sz, distance } = site;
  const seed = fract(sx * 8.31 + sz * 5.57);
  if (seed < .29 || Math.min(w, d) < 11) return;
  const c = cos(angle);
  const s = sin(angle);
  const base = y + .84 * h;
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
    if (Math.abs(c * dx - s * dz) < .47 * w + .5 * across
      && Math.abs(s * dx + c * dz) < .47 * d + .5 * along) return;
  }
  const width = Math.min(w * .52, 4.2 + 3.8 * sz);
  const depth = Math.min(d * .39, 2.84 + 1.12 * sx);
  const center = (sx > .51 ? 1 : -1) * (.37 * w - width * .5);
  const back = (sz > .65 ? 1 : -1) * (d * (.31 + .082 * seed) - depth * .5);
  const px = (u, v) => x + c * (center + u) + s * (back + v);
  const pz = (u, v) => z - s * (center + u) + c * (back + v);
  const timber = 0x75472e;
  const top = 2.78 + .79 * sz;
  const sides = [-1, 1];
  for (const end of sides) {
    const v = end * depth / 2;
    const level = top - .245 * (1 + end);
    wood(px(0, v), base + level - .123, pz(0, v), angle, 0, width + .21, .164, .153, timber);
    for (const side of sides) {
      const u = side * (width / 2 - .14);
      wood(px(u, v), base + (level - .19) * .5, pz(u, v), angle, 0, .142, level - .17, .146, timber);
    }
  }
  const covers = seed > .76;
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
    const dye = floor(fract(6.34 * sz + 3.04 * sx) * 3);
    goods.drape[dye](px(u, v), base + 1.393, pz(u, v), angle, .91 + sx * .98, .77 + sz * .49, .78);
  }
}
