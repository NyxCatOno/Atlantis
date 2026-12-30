import * as THREE from 'three';

const columns = 8;
const width = 56;
const height = 112;
const stride = columns * width;

// Keep a separate silhouette for each lateral fork. We can then raise the
// heart of one tuft and curl its neighbours away without duplicating any
// of their leaves. Coordinates come from the original planting strokes.
export default function crownSpray(species, vertex, vertices, parts, indices) {
  const grove = species === 'grove';
  const olive = species === 'olive';
  const rows = grove ? 5 : olive ? 3 : 2;
  const sprays = [];
  const white = new THREE.Color();
  let current;

  function stroke(m, x, y, radius, color) {
    if (!current) return;
    const { basis, strokes } = current;
    const dx = m.e - basis.e;
    const dy = m.f - basis.f;
    const vx = x * m.a + y * m.c;
    const vy = x * m.b + y * m.d;
    const scale = basis.a ** 2 + basis.b ** 2;
    const a = (dx * basis.a + dy * basis.b) / scale;
    const b = (dx * basis.c + dy * basis.d) / scale;
    const c = a + (vx * basis.a + vy * basis.b) / scale;
    const d = b + (vx * basis.c + vy * basis.d) / scale;
    current.left = Math.min(current.left, a - radius, c - radius);
    current.right = Math.max(current.right, a + radius, c + radius);
    current.bottom = Math.min(current.bottom, b - radius, d - radius);
    current.top = Math.max(current.top, b + radius, d + radius);
    strokes.push(a, b, c, d, radius, color.getHex());
  }

  function stem(m, length, bend, thickness, color, base, rise) {
    if (thickness >= 1.6) {
      current = undefined;
      // The common spine stays attached to the same starting point as
      // the closer meshes, including where five garden stems diverge.
      const first = vertices.length;
      parts.push({ first, index: indices.length });
      for (let i = 0; i <= 3; i += 1) {
        const t = i / 3;
        for (const side of [-1, 1]) {
          vertex(m, bend * t * t + side * thickness * (.8 - .36 * t), length * t,
            0, color, .93 + .21 * t, base + rise * t);
        }
        const k = first + i * 2;
        if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    } else if (olive || thickness > 1) {
      const { a, b, c, d, e, f } = m;
      current = {
        basis: { a, b, c, d, e, f }, length, bend, base, rise,
        left: 0, right: 0, bottom: 0, top: 0, strokes: [],
      };
      sprays.push(current);
    }
    stroke(m, bend, length, thickness * .71, color);
  }

  function leaf(m, w, h, turn, color) {
    stroke(m, -h * Math.sin(turn), h * Math.cos(turn), w * 1.11, color);
  }

  function finish() {
    if (!sprays.length || sprays.length > rows * columns) return null;
    sprays.forEach(({ basis, length, bend, base, rise, left, right, bottom, top }, slot) => {
      const k = vertices.length;
      parts.push({ first: k, index: indices.length });
      const roll = .68 * Math.sin(3.1 * length + 1.74 * bend);
      const lift = .25 + .12 * Math.sin(length * .93);
      const dx = right - left;
      const dy = top - bottom;
      const origin = Math.min(.87, Math.max(.13, -left / dx));
      // The centre rib and four shoulders have different normals. The
      // root rides its parent while the distal edge carries the full rise.
      for (const [s, t] of [[0, 0], [1, 0], [0, 1], [1, 1], [origin, .47]]) {
        const y = bottom + t * dy;
        const along = THREE.MathUtils.clamp(y / length, 0, 1);
        const u = (slot % columns * width + 2 + s * (width - 4)) / stride;
        const v = (Math.floor(slot / columns) + (2 + t * (height - 4)) / height) / rows;
        const x = left + s * dx;
        // Keep the midrib attached to the stem while the two flanks roll
        // in opposite directions. Older leaves darken below the stem.
        const lateral = x - bend * along * along;
        const fall = Math.abs(lateral) * (.14 + lift * along);
        const depth = lateral * roll * (along - .35) - fall;
        const gain = .86 + .29 * along + .12 * s - .35 * fall / dx;
        vertex(basis, x, y, depth, white, gain,
          base + along * rise, u, v);
      }
      indices.push(k, k + 1, k + 4, k + 1, k + 3, k + 4,
        k + 3, k + 2, k + 4, k + 2, k, k + 4);
    });
    for (const spray of sprays) spray.strokes = new Float32Array(spray.strokes);
    return () => atlas(sprays, rows, species);
  }
  return { stem, leaf, finish };
}

// Rasterize once per species, only when the first nearby tree needs it.
// The two-texel border keeps colours from neighbouring shoots out of mips.
function atlas(sprays, rows, species) {
  const pixels = new Uint8Array(stride * rows * height * 4);
  sprays.forEach(({ strokes, left, right, bottom, top }, slot) => {
    const sx = (right - left) / (width - 4);
    const sy = (top - bottom) / (height - 4);
    const start = (slot % columns) * width + Math.floor(slot / columns) * stride * height;
    for (let i = 0; i < strokes.length; i += 6) {
      const ax = strokes[i] - left;
      const ay = strokes[i + 1] - bottom;
      const bx = strokes[i + 2] - left;
      const by = strokes[i + 3] - bottom;
      const radius = strokes[i + 4];
      const color = strokes[i + 5];
      const vx = bx - ax;
      const vy = by - ay;
      const scale = 1 / Math.max(.001, vx * vx + vy * vy);
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - radius) / sx));
      const y0 = Math.max(0, Math.floor((Math.min(ay, by) - radius) / sy));
      const x1 = Math.min(width - 4, Math.ceil((Math.max(ax, bx) + radius) / sx));
      const y1 = Math.min(height - 4, Math.ceil((Math.max(ay, by) + radius) / sy));
      for (let y = y0; y < y1; y += 1) {
        const dy = (y + .5) * sy - ay;
        for (let x = x0; x < x1; x += 1) {
          const dx = (x + .5) * sx - ax;
          const t = (dx * vx + dy * vy) * scale;
          const s = (dx * vy - dy * vx) * Math.sqrt(scale) / radius;
          const edge = 1 - s * s - (2 * t - 1) ** 2;
          if (edge <= 0) continue;
          const n = 4 * (start + (y + 2) * stride + x + 2);
          const shine = .87 + .18 * t + .11 * s;
          pixels[n] = (color >> 16) * shine;
          pixels[n + 1] = ((color >> 8) & 255) * shine;
          pixels[n + 2] = (color & 255) * shine;
          pixels[n + 3] = Math.max(pixels[n + 3], Math.min(255, edge * 840));
        }
      }
    }
  });
  // Mip filtering samples across the alpha boundary. Extend the local
  // pigment there so a thin, sunlit silhouette never acquires a black rim.
  const base = { grove: 0x526c37, olive: 0x74875f, cypress: 0x4d6b3f }[species];
  for (let k = 0; k < pixels.length; k += 4) {
    if (pixels[k + 3]) continue;
    pixels[k] = base >> 16;
    pixels[k + 1] = (base >> 8) & 255;
    pixels[k + 2] = base & 255;
  }
  const map = new THREE.DataTexture(pixels, stride, rows * height);
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
