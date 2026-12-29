import { MathUtils } from 'three';

const { clamp, smoothstep } = MathUtils;
const { sin, cos } = Math;
export const basketX = .184;
export const basketZ = -.006;

// 籃骨的局部原點在腕下。中段略壓平，讓重心垂在手掌下面。
export function handleAt(a, radius = 0) {
  const s = sin(a);
  const c = cos(a);
  return [basketX - .0193 * s ** 3, .585 + (.149 + .046 * c * c + radius) * s,
    basketZ + .015 * s ** 3 + (.154 + radius) * c];
}

// 手臂掃描件的食指朝 +Z。用伸直時各截面的指腹厚度算彎曲半徑，
// 讓指背沿較長的外弧捲過把手，保留指腹厚度和各指實際長短。
export function grasp(x, y, z) {
  const thumb = smoothstep(z, .045, .055) * smoothstep(y, .733, .751)
    * (1 - smoothstep(y, .774, .814));
  const fold = (1 - smoothstep(y, .742, .773)) * (1 - thumb);
  const fore = smoothstep(z, .021, .036);
  const little = 1 - smoothstep(z, -.035, -.022);
  const inset = .007 * fore + .01 * little;
  const along = y - .705;
  const center = .14 + Math.max(along, 0) * .868 + Math.min(along, 0) * .32
    - inset * (1 - smoothstep(y, .711, .745));
  const angle = (.744 - y) * (46.5 + 8 * little + 3.1 * fore);
  const radius = clamp(.0194 + .84 * (x - center), .0106, .0315);
  const depth = z * .91 + (.005 * little - .01 * fore) * (1 - smoothstep(y, .708, .739));
  const knuckle = .1568 + 1.4 * depth ** 2;
  const height = .741 - .11 * depth - 1.15 * depth ** 2;
  const pinch = thumb * (1 - smoothstep(x, .14, .185));
  const shade = 1 - fold * (.23 * (1 - smoothstep(radius, .011, .022))
    + .096 * sin(3.71 * angle) ** 12) - .097 * pinch;
  return [x + fold * (knuckle + radius * cos(angle) - x) + .0024 * pinch,
    y + fold * (height - radius * sin(angle) - y) - .018 * pinch,
    z + fold * (depth - z) - .038 * pinch, shade];
}

// 提把由整條柳木承重，薄藤沿表面螺旋包覆。橫向有微凸的中脊和暗色裁邊。
export function bindings(g, cane, twig) {
  const steps = 27 * 18;
  for (let j = 0; j <= steps; j += 1) {
    const t = j / steps;
    const phase = t * 27 * Math.PI * 2;
    const a = .062 + t * (Math.PI - .124);
    const first = g.fabric.length;
    const tone = (.81 + .095 * sin(27 * a)) * (.57 + .43 * smoothstep(Math.abs(cos(a)), .241, .378));
    for (let edge = -1; edge <= 1; edge += 1) {
      const radius = edge ? .0085 : .0103;
      const [x, y, z] = handleAt(a + edge * .046, radius * cos(phase));
      g.vertex(x + radius * sin(phase), y, z, cane, 15, tone * (edge ? .81 : 1.09));
    }
    if (j > 0) g.band(first - 3, 3, false);
  }
  // 把根穿過籃緣之後纏三道麻繩。
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const loop = Array.from({ length: 13 }, (_, j) => {
        const a = j * Math.PI / 6;
        const h = .596 + .0052 * i + .0007 * sin(3 * a + i);
        return [basketX + .0104 * sin(a), h, basketZ + side * (.153 + .0108 * cos(a)), .0029];
      });
      g.cord(loop, i === 1 ? cane : twig, 15, 4);
    }
  }
}
