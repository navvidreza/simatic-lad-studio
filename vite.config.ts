import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({ mode }) => {
  return {
    // Base path for static hosting. Default '/' (custom domain / same-origin).
    // GitHub Pages project site: build with VITE_BASE_PATH=/simatic-lad-studio/
    // Android APK (Capacitor WebView): build with CAPACITOR_BUILD=1 for
    // relative asset paths ('./').
    base: process.env.CAPACITOR_BUILD === '1' ? './' : process.env.VITE_BASE_PATH || '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // Production hardening: explicit minification, no sourcemaps shipped,
    // and console/debugger stripped from production bundles.
    esbuild:
      mode === 'production'
        ? { drop: ['console', 'debugger'] }
        : undefined,
    build: {
      minify: 'esbuild',
      sourcemap: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      // Ignore android/ so Gradle builds never trigger spurious page reloads.
      watch: process.env.DISABLE_HMR === 'true' ? null : { ignored: ['**/android/**', '**/dist/**'] },
    },
  };
});
