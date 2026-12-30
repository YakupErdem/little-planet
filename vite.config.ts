import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  // listed up front: late discovery re-bundles three and leaves two copies of it in open pages
  optimizeDeps: { include: ['three/addons/geometries/RoundedBoxGeometry.js', 'three/addons/libs/meshopt_simplifier.module.js', 'three/addons/math/Halton.js', 'three/addons/tsl/display/BloomNode.js', 'three/addons/tsl/display/GTAONode.js', 'three/addons/tsl/display/SSSNode.js', 'three/addons/tsl/utils/TAAUtils.js', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/utils/Reprojection.js', 'three/tsl', 'three/webgpu'] },
  base: './',
  // addons import from 'three'; point them at the WebGPU build so there is a single three instance
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 2500,
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html') } },
  },
  server: { hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**'] } },
});
