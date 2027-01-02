import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3000,
    open: false
  },
  plugins: [
    {
      name: 'save-godot-glb-dev',
      configureServer(server) {
        server.middlewares.use('/__save_glb', (req, res) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }
          const url = new URL(req.url || '/', 'http://localhost');
          const rawName = path.basename(url.searchParams.get('name') || 'world_city.glb');
          const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
          const outDir = path.resolve(process.cwd(), 'godot', 'assets', 'models');
          fs.mkdirSync(outDir, { recursive: true });
          const outPath = path.join(outDir, safeName);
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            const buf = Buffer.concat(chunks);
            fs.writeFileSync(outPath, buf);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: outPath, bytes: buf.length }));
            console.log(`[GodotExport] Saved ${safeName} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
          });
        });
      }
    }
  ],
  build: {
    target: 'es2022'
  }
});
