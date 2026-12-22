import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const pkgPath = fileURLToPath(new URL('./package.json', import.meta.url));

function readAppVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as { version?: string };
    return pkg.version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function liveAppVersionPlugin(): Plugin {
  const virtualId = 'virtual:app-version';
  const resolvedVirtualId = `\0${virtualId}`;

  return {
    name: 'live-app-version',
    resolveId(id) {
      if (id === virtualId) return resolvedVirtualId;
    },
    load(id) {
      if (id === resolvedVirtualId) {
        return `export const APP_VERSION = ${JSON.stringify(readAppVersion())};`;
      }
    },
    configureServer(server) {
      server.watcher.add(pkgPath);
      const targetPath = resolve(pkgPath).toLowerCase();
      server.watcher.on('change', (changedPath) => {
        if (resolve(changedPath).toLowerCase() !== targetPath) return;
        const mod = server.moduleGraph.getModuleById(resolvedVirtualId);
        if (mod) {
          server.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: 'full-reload' });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), liveAppVersionPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion())
  },
  server: {
    port: 5173,
    host: true,
    allowedHosts: true
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-icons': ['lucide-react'],
          'vendor-xlsx': ['xlsx'],
          'vendor-xlsx-style': ['xlsx-js-style'],
          'vendor-pdf': ['jspdf', 'jspdf-autotable'],
          'vendor-map': ['leaflet'],
          'vendor-supabase': ['@supabase/supabase-js']
        }
      }
    }
  }
});