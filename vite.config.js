import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const source = new URL('./src/', import.meta.url);
// Three.js 也負責地形拓撲、亂數以外的幾何與色彩運算。使用實際安裝版本。
const three = JSON.parse(readFileSync(new URL('./node_modules/three/package.json', import.meta.url), 'utf8'));
const version = createHash('sha256').update(three.version);
for (const name of readdirSync(source).filter((file) => file.endsWith('.js')).sort()) {
  version.update(name).update(readFileSync(new URL(name, source)));
}

const staticVersion = version.digest('hex');

export default defineConfig(({ command }) => ({
  define: command === 'build' ? { __ATLANTIS_STATIC_VERSION__: JSON.stringify(staticVersion) } : {},
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Give the extensionless repository license a readable text URL on static hosts.
        assetFileNames: ({ names }) => (names.includes('LICENSE') ? 'LICENSE.txt' : 'assets/[name]-[hash][extname]'),
        manualChunks: {
          three: ['three'],
          controls: ['src/controls.js', 'src/populationControl.js', 'src/advancedSettings.js'],
          lighting: [
            'n8ao', 'postprocessing', 'src/airColumn.js', 'src/atmosphere.js', 'src/haze.js',
            'src/occlusionHiZ.js', 'src/temporal.js', 'src/ashlar.js', 'src/portico.js', 'src/streetWear.js', 'src/workshop.js',
          ],
          districts: ['src/outerCity.js', 'src/countryside.js'],
          maritime: ['src/fleet.js', 'src/shoals.js', 'src/seabed.js'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
}));
