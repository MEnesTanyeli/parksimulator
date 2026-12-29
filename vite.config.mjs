import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    outDir: mode === 'local-car' ? '.test-output/pilot/dist' : 'dist',
    license: { fileName: 'LICENSES.md' },
  },
}));
