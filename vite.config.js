import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          lighting: ['n8ao', 'postprocessing', 'src/airColumn.js', 'src/atmosphere.js', 'src/haze.js'],
          districts: ['src/outerCity.js', 'src/countryside.js'],
          maritime: ['src/fleet.js', 'src/shoals.js', 'src/seabed.js'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
});
