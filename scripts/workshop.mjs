// node scripts/workshop.mjs  生成無縫細節場。每通道是獨立的線性資料，不可用色度抽樣。
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const side = 1536;
const pixels = Buffer.alloc(side * (3 * side + 1));
const { floor, cos, sin, PI, exp, min, max, abs, round } = Math;
const tau = PI * 2;
let state = 908;
const rand = () => {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state / 4294967296;
};
const table = Float32Array.from({ length: 1 << 18 }, () => 2 * rand() - 1);
const hash = (x, y) => table[(Math.imul(x, 19417) + Math.imul(y, 113)) & (table.length - 1)];
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + t * (b - a);
const wrap = (i, n) => ((i % n) + n) % n;
function noise(u, v, nx, ny = nx) {
  const x = u * nx;
  const y = v * ny;
  const i = floor(x);
  const j = floor(y);
  const a = wrap(i, nx);
  const b = wrap(j, ny);
  const c = (a + 1) % nx;
  const d = (b + 1) % ny;
  const t = ease(x - i);
  return mix(mix(hash(a, b), hash(c, b), t), mix(hash(a, d), hash(c, d), t), ease(y - j));
}

function field(u, v, scale, decay, count) {
  let result = 0;
  let gain = 1;
  for (let i = 0; i < count; i += 1) {
    result += gain * noise(u + i * .17, v + i * .31, scale * 2 ** i);
    gain *= decay;
  }
  return result;
}

const knots = Array.from({ length: 8 }, () => [rand(), rand(), .009 + .011 * rand()]);
function timber(u, v) {
  // 長向導管遇枝節分開，晚材薄而深，早材較寬。距離以循環座標計算。
  let cut = u + .017 * noise(u, v, 10, 3) + .004 * noise(u, v, 34, 6);
  let heart = 0;
  for (const [x, y, r] of knots) {
    const dx = u - x - round(u - x);
    if (abs(dx) > 7 * r) continue;
    const dy = v - y - round(v - y);
    const d = (dx * dx + dy * dy * .36) / (r * r);
    cut -= dx * .93 * exp(-d * .24);
    heart += exp(-d * 1.6) * (.29 + .16 * sin(d * 13));
  }
  cut += .00016 * noise(cut, v, 230, 72) + .0013 * noise(cut, v, 74, 15);
  const ring = cos(tau * (cut * 71 + .63 * noise(cut, v, 24, 2)));
  const late = (1 - ring) ** 4 / 16;
  const pore = noise(cut, v, 480, 28);
  const split = max(0, -pore - .54) * max(0, .6 + noise(cut, v, 91, 7));
  return .59 - .21 * late + .11 * pore - .94 * split - heart + .081 * noise(cut, v, 224, 5);
}

function marble(u, v, fine) {
  // 不規則褶曲的主層與分支礦脈共用大尺度形變，裂隙兩側有不同寬度的暈染。
  const fold = field(u, v, 3, .49, 6) + .022 * fine;
  const bed = u - v + .195 * fold;
  const branch = .11 * field(v + .07, u + .43, 5, .48, 5);
  const a = 2 * bed + .05 * sin(tau * (u + v));
  const b = a + branch + .083 * noise(v, u, 12);
  const d = a - round(a);
  const e = b - round(b);
  const band = exp(-abs(d) * (d < 0 ? 24 : 11));
  const line = exp(-abs(d) * 176);
  const lace = exp(-abs(e) * 128) * (1 + .8 * noise(u, v, 9));
  const quartz = exp(-abs(e - .026) * 54) + exp(-abs(d + .021) * 83);
  const iron = .65 + .38 * noise(u + .74, v, 7) + .13 * fine;
  return .56 + .086 * fold + .03 * fine + .11 * quartz - iron * (.29 * band + .49 * line + .4 * lace);
}

const byte = (x) => min(255, max(0, round(x * 255)));
for (let y = 0; y < side; y += 1) {
  let offset = y * (3 * side + 1) + 1;
  for (let x = 0; x < side; x += 1) {
    const u = x / side;
    const v = y / side;
    const fine = field(u, v, 64, .71, 5);
    const pore = field(v + .37, u, 288, .61, 3);
    const dry = field(v, u, 7, .65, 5);
    pixels[offset++] = byte(marble(u, v, fine));
    pixels[offset++] = byte(timber(u, v));
    pixels[offset++] = byte(.53 + .17 * dry + .096 * fine + .075 * pore
      - max(0, -pore - .63) * .62 + .044 * (rand() - .5));
  }
}

// PNG RGB8，避免引入建置依賴。
function integer(i) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(i);
  return buffer;
}
function chunk(name, payload) {
  const data = Buffer.concat([Buffer.from(name), payload]);
  return Buffer.concat([integer(payload.length), data, integer(crc32(data))]);
}
const header = Buffer.concat([integer(side), integer(side), Buffer.from([8, 2, 0, 0, 0])]);
writeFileSync(new URL('../public/textures/workshop.png', import.meta.url), Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
  chunk('IDAT', deflateSync(pixels, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]));
