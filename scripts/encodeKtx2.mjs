// 在專案根目錄執行 node scripts/encodeKtx2.mjs。
// BASISU 可指定執行檔路徑。--audit 目錄 會把所有候選圖與 PSNR 報告放到獨立目錄。
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import approved from '../src/ktxManifest.js';

const project = fileURLToPath(new URL('..', import.meta.url));
const textures = join(project, 'public/textures');
const [option, directory, ...extra] = process.argv.slice(2);
const audit = option === '--audit';
if (extra.length || (option && (!audit || !directory))) {
  throw new Error('Usage: node scripts/encodeKtx2.mjs [--audit output-directory]');
}
const destination = audit ? resolve(directory) : textures;
if (audit && destination === textures) throw new Error('Use a separate directory for the audit.');
const basis = process.env.BASISU || 'basisu';
let version;
try {
  version = execFileSync(basis, ['-version'], { encoding: 'utf8' });
} catch {
  throw new Error('Install Basis Universal with Zstandard support, or set BASISU to its executable.');
}
if (/Zstandard support: 0/.test(version)) throw new Error('The encoder must support Zstandard.');
mkdirSync(destination, { recursive: true });

const candidates = audit ? readdirSync(textures)
  .filter((name) => /_(?:diff|nor_gl|arm|disp)\.jpg$/.test(name))
  .concat('workshop.png', '../light/portico.png') : approved.map((name) => `${name}.jpg`);

// 取未縮小的第 0 層，同時記錄 RGB 平均、各通道及轉 BC7 的誤差。
function measure(log, format) {
  const pattern = new RegExp(`${format} (RGB|RGBA|[RGBA]) +Avg: .*?PSNR: +([\\d.]+)`, 'g');
  return Object.fromEntries(Array.from(log.matchAll(pattern), (m) => [m[1], Number(m[2])]));
}

function encode(file) {
  const source = join(textures, file);
  const name = basename(source).split('.')[0];
  const output = join(destination, `${name}.ktx2`);
  const flags = name.endsWith('_diff') ? ['-mip_srgb'] : ['-linear', '-mip_linear'];
  if (name.endsWith('_nor_gl')) flags.push('-normal_map', '-mip_renorm');
  // CompressedTexture 在上傳時不能垂直翻轉。原始 portico 已經是 flipY = false。
  if (name !== 'portico') flags.push('-y_flip');
  const result = execFileSync(basis, [
    '-file', source, '-output_file', output, '-ktx2', '-uastc', '-uastc_level', '3',
    '-mipmap', '-mip_filter', 'box', '-stats', '-max_threads', '5', ...flags,
  ], { encoding: 'utf8' });
  const level = result.split(/Slice: 0\r?\n/).at(-1).split(/Slice: 1\r?\n/)[0];
  const row = {
    name,
    ktx2Bytes: statSync(output).size,
    sourceBytes: statSync(source).size,
    wh: result.match(/Read source image .* (\d+x\d+)/)?.[1],
    uastc: measure(level, '\\.basis'),
    bc7: measure(level, 'BC7'),
  };
  console.log(name, row.wh, row.uastc.RGB, row.bc7.RGB);
  return row;
}

const results = candidates.map(encode);
if (audit) {
  writeFileSync(join(destination, 'ktx-assets.json'), JSON.stringify(results, null, 2));
} else {
  const offline = join(project, 'public/basis');
  mkdirSync(offline, { recursive: true });
  for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    copyFileSync(join(project, 'node_modules/three/examples/jsm/libs/basis', file), join(offline, file));
  }
}
