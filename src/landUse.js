import { MathUtils } from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const { smoothstep, lerp } = MathUtils;

// 商路從外港向外伸展，與繞過丘陵的橫道相接。交會處保留市集前庭，
// 港岸街市、緩坡聚落與零星的農家共用同一組地界。
const routes = [.49, 1.26, 1.87, 2.67, 3.07, 4.01, 4.62, 5.43, 5.91]
  .map((a) => ({ sin: Math.sin(a), cos: Math.cos(a) }));

// Keep the painted track inside the setbacks used to place each home.
// Each road is a half-line. Its extension behind the port is not a street.
export const streetDistance = `
  float streetDistance(vec2 p, float r) {
    const vec2 axes[${routes.length}] = vec2[${routes.length}](
      ${routes.map(({ sin, cos }) => `vec2(${sin.toFixed(8)},${cos.toFixed(8)})`).join(', ')}
    );
    float bend = 111.*sin(r*.0027+p.x*.0012) + 22.*sin(r*.0064+p.y*.0021);
    float d = min(abs(r-2937.-168.*sin(p.x*.0024+p.y*.0032)),
      abs(r-4729.-323.*sin(p.x*.0018-p.y*.0014)-95.*sin(p.x*.004)));
    for (int i=0; i<${routes.length}; ++i) {
      vec2 axis = axes[i];
      if (dot(p,axis)>0.) d = min(d,abs(p.x*axis.y-p.y*axis.x+bend));
    }
    return d;
  }
`;

const villages = new ImprovedNoise();
export default function landUse(x, z) {
  const r = Math.hypot(x, z);
  const bank = z > 0 ? Math.abs(x) : r;
  const quay = 1 - smoothstep(r, 1870, 2260);
  const port = 1 - smoothstep(bank, 143, 388 + 122 * Math.sin(z * .006));
  const bend = 111 * Math.sin(r * .0027 + x * .0012) + 22 * Math.sin(r * .0064 + z * .0021);
  let main = Infinity;
  for (const { sin, cos } of routes) {
    if (x * sin + z * cos > 0) main = Math.min(main, Math.abs(x * cos - z * sin + bend));
  }
  const cross = Math.min(Math.abs(r - 2937 - 168 * Math.sin(x * .0024 + z * .0032)),
    Math.abs(r - 4729 - 323 * Math.sin(x * .0018 - z * .0014) - 95 * Math.sin(x * .004)));
  const street = Math.min(main, cross);
  const market = Math.hypot(main, cross);
  const gate = Math.hypot(bank, r - 6080);
  const hub = Math.max(port, 1 - smoothstep(gate, 200, 675),
    1 - smoothstep(market, 168, 510));
  const slope = villages.noise(x / 827, z / 692, 1.78);
  const gardens = villages.noise(x / 336, z / 292, .84);
  const edge = villages.noise(x / 128, z / 144, .25);
  const frontage = (1 - smoothstep(street, 21, 182)) * .19;
  const value = slope + .54 * gardens + .21 * edge + frontage - .14 * smoothstep(r, 2100, 5720);
  // 岸街從商路兩旁向外擴張，林帶和砂地在街區間延伸到港邊。
  const landing = Math.max(1 - smoothstep(main, 55, 170),
    smoothstep(gardens + .36 * edge + .22 * slope, -.26, .12));
  const density = Math.max(hub, lerp(smoothstep(value, -.094, .216), landing, quay));
  const plaza = market < 52 + 29 * Math.sin(.004 * x);
  const woodland = gardens - slope * .67 + .46 * edge
    + quay * (.36 - .72 * gardens);
  return { density, woodland, plaza, street };
}
