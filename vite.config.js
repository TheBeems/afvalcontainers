import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  base: './',
  publicDir: false,
  build: {
    outDir: '../dist',
    rolldownOptions: { input: ['src/index.html', 'src/optimalisatie/index.html'] },
    emptyOutDir: true
  }
});
