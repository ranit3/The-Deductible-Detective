import * as THREE from 'three';

/**
 * LAYER 2: PROCEDURAL PBR TEXTURES
 * Generates cached canvas textures for buildings, roads, roofs, signs, and forensic damage.
 * Safely returns null in headless Node/tsx test environments without a DOM.
 */
export class Textures {
  private static cache: Map<string, THREE.CanvasTexture> = new Map();

  private static makeCanvas(
    key: string,
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    repeatX: number = 1,
    repeatY: number = 1,
    isLinear: boolean = false
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;

    const fullKey = `${key}_${repeatX}_${repeatY}_${isLinear ? 'lin' : 'srgb'}`;
    if (this.cache.has(fullKey)) {
      return this.cache.get(fullKey)!;
    }

    const cvs = document.createElement('canvas');
    cvs.width = width;
    cvs.height = height;
    const ctx = cvs.getContext('2d');
    if (!ctx) return null;

    draw(ctx, width, height);

    const tex = new THREE.CanvasTexture(cvs);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    this.cache.set(fullKey, tex);
    return tex;
  }

  /**
   * Generates a tile-seamless tangent-space RGB normal map from any cached height/albedo canvas
   * texture via a 3x3 Sobel filter. Safely returns null in headless Node/tsx environments.
   */
  public static createNormalMapFromTexture(
    source: THREE.CanvasTexture | null,
    strength: number = 2.0
  ): THREE.CanvasTexture | null {
    if (!source || typeof document === 'undefined') return null;
    const srcCanvas = source.image as HTMLCanvasElement | undefined;
    if (!srcCanvas || !srcCanvas.getContext) return null;

    const key = `nrm_${source.uuid}_${strength.toFixed(2)}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    // Cap baked normal size at 256px for fast startup & low VRAM bandwidth
    const w = Math.min(256, srcCanvas.width);
    const h = Math.min(256, srcCanvas.height);

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tCtx = tmp.getContext('2d');
    if (!tCtx) return null;
    tCtx.drawImage(srcCanvas, 0, 0, w, h);
    const srcData = tCtx.getImageData(0, 0, w, h).data;

    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      lum[i] = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255.0;
    }

    const outCvs = document.createElement('canvas');
    outCvs.width = w;
    outCvs.height = h;
    const outCtx = outCvs.getContext('2d');
    if (!outCtx) return null;
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;

    const sample = (x: number, y: number) => lum[(((y % h) + h) % h) * w + (((x % w) + w) % w)];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // 3x3 Sobel gradients (tile-wrapped)
        const tl = sample(x - 1, y - 1);
        const t  = sample(x,     y - 1);
        const tr = sample(x + 1, y - 1);
        const l  = sample(x - 1, y);
        const r  = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b  = sample(x,     y + 1);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

        let nx = -dX * strength;
        let ny = -dY * strength;
        let nz = 1.0;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        nx *= inv;
        ny *= inv;
        nz *= inv;

        const idx = (y * w + x) * 4;
        out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        out[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);

    const tex = new THREE.CanvasTexture(outCvs);
    tex.wrapS = source.wrapS;
    tex.wrapT = source.wrapT;
    tex.repeat.copy(source.repeat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;

    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a linear grayscale roughness map calibrated to [minRough, maxRough]
   * from a cached procedural texture (invert=true maps brighter ridges to glossier low roughness).
   */
  public static createRoughnessMapFromTexture(
    source: THREE.CanvasTexture | null,
    minRough: number = 0.45,
    maxRough: number = 0.92,
    invert: boolean = true
  ): THREE.CanvasTexture | null {
    if (!source || typeof document === 'undefined') return null;
    const srcCanvas = source.image as HTMLCanvasElement | undefined;
    if (!srcCanvas || !srcCanvas.getContext) return null;

    const key = `rgh_${source.uuid}_${minRough.toFixed(2)}_${maxRough.toFixed(2)}_${invert ? 1 : 0}`;
    if (this.cache.has(key)) return this.cache.get(key)!;

    const w = Math.min(256, srcCanvas.width);
    const h = Math.min(256, srcCanvas.height);

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tCtx = tmp.getContext('2d');
    if (!tCtx) return null;
    tCtx.drawImage(srcCanvas, 0, 0, w, h);
    const srcData = tCtx.getImageData(0, 0, w, h).data;

    const outCvs = document.createElement('canvas');
    outCvs.width = w;
    outCvs.height = h;
    const outCtx = outCvs.getContext('2d');
    if (!outCtx) return null;
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;

    const span = maxRough - minRough;
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      let lum = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255.0;
      if (invert) lum = 1.0 - lum;
      const val = Math.max(0, Math.min(255, Math.round((minRough + lum * span) * 255)));
      out[idx] = val;
      out[idx + 1] = val;
      out[idx + 2] = val;
      out[idx + 3] = 255;
    }
    outCtx.putImageData(outImg, 0, 0);

    const tex = new THREE.CanvasTexture(outCvs);
    tex.wrapS = source.wrapS;
    tex.wrapT = source.wrapT;
    tex.repeat.copy(source.repeat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;

    this.cache.set(key, tex);
    return tex;
  }

  /**
   * Builds a MeshStandardMaterial with synchronized albedo, tangent-space normalMap, and roughnessMap.
   * Sets roughness = 1.0 whenever a roughnessMap is attached so map values control exact PBR response.
   * Safely skips missing maps in headless Node/tsx test environments.
   */
  public static buildPBRMaterial(
    opts: THREE.MeshStandardMaterialParameters,
    albedo: THREE.CanvasTexture | null,
    pbr?: {
      heightSource?: THREE.CanvasTexture | null;
      normalStrength?: number;
      normalScale?: number;
      minRough?: number;
      maxRough?: number;
      invertRough?: boolean;
      useAlbedo?: boolean;
    }
  ): THREE.MeshStandardMaterial {
    const finalOpts: THREE.MeshStandardMaterialParameters = { ...opts };
    const src = pbr?.heightSource ?? albedo;
    const useAlbedo = pbr?.useAlbedo !== false;
    if (useAlbedo && albedo) {
      finalOpts.map = albedo;
    }
    const nrm = this.createNormalMapFromTexture(src, pbr?.normalStrength ?? 2.0);
    if (nrm) {
      finalOpts.normalMap = nrm;
      const ns = pbr?.normalScale ?? 1.0;
      finalOpts.normalScale = new THREE.Vector2(ns, ns);
    }
    if (pbr?.minRough !== undefined && pbr?.maxRough !== undefined) {
      const rgh = this.createRoughnessMapFromTexture(src, pbr.minRough, pbr.maxRough, pbr.invertRough ?? true);
      if (rgh) {
        finalOpts.roughnessMap = rgh;
        finalOpts.roughness = 1.0;
      }
    }
    return new THREE.MeshStandardMaterial(finalOpts);
  }

  public static createKitchenTile(rx: number = 4, ry: number = 3): THREE.CanvasTexture | null {
    return this.makeCanvas('kitchen_tile', 512, 512, (ctx) => {
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(0, 0, 512, 512);

      const tileSize = 64;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if ((r + c) % 2 === 1) {
            ctx.fillStyle = '#CBD5E1';
            ctx.fillRect(c * tileSize, r * tileSize, tileSize, tileSize);
          }
          // Subtle speckle per tile
          ctx.fillStyle = 'rgba(100, 116, 139, 0.08)';
          ctx.fillRect(c * tileSize + 8, r * tileSize + 10, 6, 4);
        }
      }

      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 512; i += tileSize) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
      }
    }, rx, ry);
  }

  public static createAsphaltTexture(rx: number = 4, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('asphalt_v2', 512, 512, (ctx, w, h) => {
      // Deterministic tileable hash for seamless procedural value noise
      const hash = (ix: number, iy: number, period: number, seed: number) => {
        const x = ((ix % period) + period) % period;
        const y = ((iy % period) + period) % period;
        const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
        return n - Math.floor(n);
      };
      const tileNoise = (u: number, v: number, freq: number, seed: number) => {
        const x = u * freq;
        const y = v * freq;
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx);
        const uy = fy * fy * (3 - 2 * fy);
        const a = hash(ix, iy, freq, seed);
        const b = hash(ix + 1, iy, freq, seed);
        const c = hash(ix, iy + 1, freq, seed);
        const d = hash(ix + 1, iy + 1, freq, seed);
        return (a + (b - a) * ux) + ((c - a) + (a - b - c + d) * ux) * uy;
      };

      const img = ctx.createImageData(w, h);
      const data = img.data;
      for (let py = 0; py < h; py++) {
        const v = py / h;
        for (let px = 0; px < w; px++) {
          const u = px / w;
          // 4-octave seamless procedural asphalt noise (macro patch -> fine grit)
          const n1 = tileNoise(u, v, 4, 1.0);
          const n2 = tileNoise(u, v, 12, 2.0);
          const n3 = tileNoise(u, v, 32, 3.0);
          const n4 = tileNoise(u, v, 96, 4.0);
          const grain = hash(px, py, 512, 5.0);
          const fbm = n1 * 0.30 + n2 * 0.24 + n3 * 0.20 + n4 * 0.14 + grain * 0.12;

          // Subtle crushed quartz/stone mineral flecks
          const fleck = grain > 0.968 ? 28 : (grain < 0.03 ? -12 : 0);
          const shade = (fbm - 0.5) * 44 + fleck;

          // Neutral weathered charcoal asphalt (no unnatural royal-blue tint under sky IBL)
          const idx = (py * w + px) * 4;
          data[idx] = Math.max(0, Math.min(255, Math.round(58 + shade * 0.96)));
          data[idx + 1] = Math.max(0, Math.min(255, Math.round(60 + shade * 0.98)));
          data[idx + 2] = Math.max(0, Math.min(255, Math.round(64 + shade * 1.00)));
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // Subtle weathered tar micro-cracks (seamless low-alpha strokes)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1.25;
      for (let i = 0; i < 6; i++) {
        let cx = (i * 97 + 41) % w;
        let cy = (i * 151 + 29) % h;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 10; s++) {
          cx += (hash(i, s, 64, 9.0) - 0.45) * 18;
          cy += (hash(s, i, 64, 13.0) - 0.45) * 18;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }, rx, ry);
  }

  public static createSidewalkTexture(rx: number = 8, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('sidewalk_v2', 512, 512, (ctx, w, h) => {
      // Base weathered concrete tone with subtle slab-to-slab tonal variation
      const slabs = [
        [0, 0, '#D5D4CE'],
        [256, 0, '#CDCBC5'],
        [0, 256, '#D0CFC9'],
        [256, 256, '#D8D6D0']
      ] as const;
      for (const [sx, sy, hex] of slabs) {
        ctx.fillStyle = hex;
        ctx.fillRect(sx, sy, 256, 256);
      }

      // Soft weathering mottling patches
      for (let i = 0; i < 42; i++) {
        const px = (i * 113 + (i % 5) * 37) % w;
        const py = (i * 179 + (i % 7) * 29) % h;
        const r = 18 + (i % 5) * 14;
        const grad = ctx.createRadialGradient(px, py, 2, px, py, r);
        grad.addColorStop(0, i % 2 === 0 ? 'rgba(100,116,139,0.09)' : 'rgba(255,255,255,0.09)');
        grad.addColorStop(1, 'rgba(100,116,139,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine mineral aggregate speckle
      for (let i = 0; i < 2200; i++) {
        const x = (i * 73 + (i % 13) * 19) % w;
        const y = (i * 151 + (i % 11) * 23) % h;
        ctx.fillStyle = i % 3 === 0
          ? 'rgba(255,255,255,0.22)'
          : (i % 2 === 0 ? 'rgba(71,85,105,0.14)' : 'rgba(148,163,184,0.16)');
        ctx.fillRect(x, y, 2, 2);
      }

      // Crisp expansion joints with slight bevel highlight
      ctx.strokeStyle = '#7C8897';
      ctx.lineWidth = 5;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 256); ctx.lineTo(w, 256); ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(260, 0); ctx.lineTo(260, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 260); ctx.lineTo(w, 260); ctx.stroke();

      // Subtle natural moss & tiny grass tufts peeking out along concrete joints
      const mossColors = ['#4D7C0F', '#3F6212', '#65A30D'];
      for (let i = 0; i < 110; i++) {
        const onVertical = i % 2 === 0;
        const pos = (i * 47) % w;
        const jitter = ((i * 19) % 10) - 5;
        const mx = onVertical ? (i % 4 === 0 ? 4 : 256) + jitter : pos;
        const my = onVertical ? pos : (i % 4 === 1 ? 4 : 256) + jitter;
        ctx.fillStyle = mossColors[i % mossColors.length];
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.ellipse(mx, my, 4 + (i % 5), 2 + (i % 3), (i * 0.7) % Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;
    }, rx, ry);
  }

  public static createCobbleTexture(rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('cobble', 256, 256, (ctx) => {
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#475569';
      for (let y = 0; y < 256; y += 24) {
        ctx.fillRect(0, y, 256, 2);
        const shift = (y / 24) % 2 === 0 ? 0 : 18;
        for (let x = -36; x < 256 + 36; x += 36) {
          ctx.fillRect(x + shift, y, 2, 24);
        }
      }
    }, rx, ry);
  }

  public static createGrassTexture(rx: number = 18, ry: number = 18): THREE.CanvasTexture | null {
    return this.makeCanvas('grass_v2', 512, 512, (ctx, w, h) => {
      // Natural rich meadow soil-green base
      ctx.fillStyle = '#3F6A18';
      ctx.fillRect(0, 0, w, h);

      // Multi-scale organic mottled turf patches (wrapped around edges for seamless tiling)
      const patchColors = [
        'rgba(54, 92, 22, 0.42)',
        'rgba(88, 128, 32, 0.36)',
        'rgba(45, 76, 20, 0.38)',
        'rgba(108, 146, 40, 0.28)',
        'rgba(128, 134, 62, 0.20)'
      ];
      for (let i = 0; i < 95; i++) {
        const px = (i * 107 + (i % 7) * 31) % w;
        const py = (i * 163 + (i % 11) * 23) % h;
        const pr = 26 + (i % 6) * 18;
        ctx.fillStyle = patchColors[i % patchColors.length];
        for (const ox of [-w, 0, w]) {
          for (const oy of [-h, 0, h]) {
            if (px + ox + pr < 0 || px + ox - pr > w || py + oy + pr < 0 || py + oy - pr > h) continue;
            ctx.beginPath();
            ctx.arc(px + ox, py + oy, pr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Micro-soil dark flecks beneath blade canopy
      for (let i = 0; i < 1600; i++) {
        const sx = (i * 97 + (i % 17) * 13) % w;
        const sy = (i * 193 + (i % 13) * 17) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(30, 46, 14, 0.35)' : 'rgba(66, 48, 28, 0.22)';
        ctx.fillRect(sx, sy, 3, 3);
      }

      // Dense layered directional grass blades (5,200 crisp organic strokes)
      const bladePalette = ['#315314', '#3E6B1A', '#4D8020', '#5E9329', '#73A634', '#86AD42'];
      ctx.lineCap = 'round';
      for (let i = 0; i < 5200; i++) {
        const bx = (i * 61 + (i % 23) * 19 + Math.floor(i / 40) * 7) % w;
        const by = (i * 127 + (i % 19) * 29 + Math.floor(i / 32) * 11) % h;
        const len = 5 + (i % 9);
        const lean = ((i % 7) - 3) * 1.1;
        ctx.strokeStyle = bladePalette[i % bladePalette.length];
        ctx.lineWidth = 1.0 + (i % 3) * 0.45;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + lean * 0.5, by - len * 0.55, bx + lean, by - len);
        ctx.stroke();
      }

      // Occasional tiny sunlit clover specks & golden dry grass tips
      for (let i = 0; i < 220; i++) {
        const cx = (i * 139 + (i % 9) * 41) % w;
        const cy = (i * 89 + (i % 13) * 37) % h;
        ctx.fillStyle = i % 5 === 0 ? 'rgba(220, 232, 165, 0.55)' : 'rgba(138, 184, 68, 0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy, 1.5 + (i % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    }, rx, ry);
  }

  /**
   * Subtle grayscale bump map matching grass tufts for crisp grazing sunlight micro-relief.
   */
  public static createGrassBumpTexture(rx: number = 18, ry: number = 18): THREE.CanvasTexture | null {
    return this.makeCanvas('grass_bump', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#606060';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        const x = (i * 61 + (i % 17) * 11) % w;
        const y = (i * 113 + (i % 13) * 19) % h;
        const v = 90 + (i % 6) * 28;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 4 + (i % 4));
      }
    }, rx, ry);
  }

  public static createClapboardTexture(baseHex: string = '#526D5A', rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas(`clapboard_${baseHex}`, 256, 256, (ctx) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 24) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y, 256, 3);
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(0, y + 20, 256, 4);
      }
    }, rx, ry);
  }

  public static createBrickTexture(brickHex: string = '#991B1B', mortarHex: string = '#D6D3D1', rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas(`brick_${brickHex}`, 256, 256, (ctx) => {
      ctx.fillStyle = mortarHex;
      ctx.fillRect(0, 0, 256, 256);

      const rows = 10;
      const rh = 256 / rows;
      const bw = 54;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        const offset = (r % 2) * (bw / 2);
        for (let x = -bw; x < 256 + bw; x += bw) {
          ctx.fillStyle = ((r + Math.floor(x / bw)) % 3 === 0) ? '#7F1D1D' : brickHex;
          ctx.fillRect(x + offset + 2, y + 2, bw - 4, rh - 4);
        }
      }
    }, rx, ry);
  }

  public static createRoofShingleTexture(baseHex: string = '#334155', rx: number = 3, ry: number = 3): THREE.CanvasTexture | null {
    return this.makeCanvas(`shingle_${baseHex}`, 256, 256, (ctx) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rh;
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(0, y + rh - 4, 256, 4);
        const off = (r % 2) * 24;
        for (let x = -48; x < 256 + 48; x += 48) {
          ctx.fillStyle = ((r + Math.floor(x / 48)) % 2 === 0) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect(x + off + 2, y + 2, 44, rh - 6);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(x + off, y, 2, rh);
        }
      }
    }, rx, ry);
  }

  public static createWoodPlankTexture(baseHex: string = '#78350F', rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas(`wood_${baseHex}`, 256, 256, (ctx) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 6; i++) {
        const y = i * (256 / 6);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, y, 256, 2);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(0, y + 4, 256, 18);
      }
    }, rx, ry);
  }

  public static createAwningStripeTexture(c1: string = '#2563EB', c2: string = '#F8FAFC', rx: number = 3, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas(`awning_${c1}_${c2}`, 128, 128, (ctx) => {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 128);
      ctx.fillStyle = c2;
      ctx.fillRect(64, 0, 64, 128);
    }, rx, ry);
  }

  public static createStorefrontSignTexture(
    title: string,
    subtitle: string,
    bgHex: string = '#1E293B',
    fgHex: string = '#FDE68A'
  ): THREE.CanvasTexture | null {
    return this.makeCanvas(`sign_${title}`, 512, 128, (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = fgHex;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      ctx.fillStyle = fgHex;
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(title, w / 2, 62);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(subtitle, w / 2, 98);
    }, 1, 1);
  }

  public static createCautionTapeTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('caution_tape', 512, 64, (ctx, w, h) => {
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#18181B';
      for (let x = -64; x < w + 64; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 24, 0);
        ctx.lineTo(x + 4, h);
        ctx.lineTo(x - 20, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(80, 14, 352, 36);
      ctx.fillStyle = '#18181B';
      ctx.font = '900 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CLAIMS INSPECTION • DO NOT CROSS', w / 2, 40);
    }, 2, 1);
  }

  public static createLicensePlateTexture(plateText: string = 'DD-084-FR'): THREE.CanvasTexture | null {
    return this.makeCanvas(`plate_${plateText}`, 256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(0, 0, 26, h);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 30px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(plateText, w / 2 + 10, 44);
    }, 1, 1);
  }

  public static createSootWallTexture(wallHex: string = '#CBD5E1', rx: number = 2, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas(`soot_wall_${wallHex}`, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, w, h);

      // Lower wood wainscoting panels
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, h * 0.63, w, 8);

      // Smoke/soot burn gradient rising up from floor
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.95, 20, w * 0.5, h * 0.7, 230);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.85)');
      grad.addColorStop(0.5, 'rgba(30, 41, 59, 0.45)');
      grad.addColorStop(1, 'rgba(30, 41, 59, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }, rx, ry);
  }

  public static createBurnMarkTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('burn_mark', 512, 512, (ctx) => {
      ctx.clearRect(0, 0, 512, 512);
      const radGrad = ctx.createRadialGradient(256, 256, 30, 256, 256, 220);
      radGrad.addColorStop(0, 'rgba(15, 15, 18, 0.95)');
      radGrad.addColorStop(0.4, 'rgba(40, 25, 20, 0.85)');
      radGrad.addColorStop(0.7, 'rgba(80, 45, 25, 0.6)');
      radGrad.addColorStop(0.85, 'rgba(180, 80, 40, 0.25)');
      radGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.moveTo(256, 60);
      ctx.bezierCurveTo(380, 100, 440, 280, 360, 420);
      ctx.bezierCurveTo(280, 490, 180, 460, 120, 380);
      ctx.bezierCurveTo(60, 240, 140, 80, 256, 60);
      ctx.fill();
    }, 1, 1);
  }

  /**
   * Procedural automotive laminated glass spiderweb crack texture.
   */
  public static createCrackedGlassTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('cracked_glass', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);

      // Frosted impact halo
      const cx = w * 0.48;
      const cy = h * 0.52;
      const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, 96);
      halo.addColorStop(0, 'rgba(248, 250, 252, 0.85)');
      halo.addColorStop(0.28, 'rgba(226, 232, 240, 0.42)');
      halo.addColorStop(1, 'rgba(30, 41, 59, 0.05)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // Radial fracture spokes
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
      const spokes = 14;
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2 + (i % 2 ? 0.14 : -0.1);
        const len = 70 + ((i * 37) % 75);
        ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        const midX = cx + Math.cos(a + 0.06) * (len * 0.48);
        const midY = cy + Math.sin(a + 0.06) * (len * 0.48);
        ctx.lineTo(midX, midY);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }

      // Concentric spiderweb shatter rings
      [18, 36, 58, 84].forEach((r, idx) => {
        ctx.lineWidth = idx < 2 ? 1.6 : 1.0;
        ctx.strokeStyle = idx < 2 ? 'rgba(248, 250, 252, 0.85)' : 'rgba(226, 232, 240, 0.65)';
        ctx.beginPath();
        for (let i = 0; i <= spokes; i++) {
          const a = (i / spokes) * Math.PI * 2 + (i % 2 ? 0.14 : -0.1);
          const jitter = r + ((i * 13 + idx * 7) % 7) - 3;
          const px = cx + Math.cos(a) * jitter;
          const py = cy + Math.sin(a) * jitter;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      });
    }, 1, 1);
  }

  /**
   * Procedural rubber tire tread & sidewall texture for LatheGeometry wheels.
   * U (horizontal) wraps around the circumference; V (vertical) spans sidewall -> tread -> sidewall.
   */
  public static createTireTreadTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('tire_tread_v2', 256, 256, (ctx, w, h) => {
      // Dark charcoal rubber base
      ctx.fillStyle = '#1E232B';
      ctx.fillRect(0, 0, w, h);

      // Clean slightly-textured sidewalls (top & bottom bands)
      ctx.fillStyle = '#171B22';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillRect(0, h - 58, w, 58);

      // Subtle sidewall shoulder ribs
      ctx.fillStyle = '#262C36';
      ctx.fillRect(0, 52, w, 5);
      ctx.fillRect(0, h - 57, w, 5);

      // Deep circumferential rain grooves along the tread crown (horizontal = around circumference)
      ctx.fillStyle = '#07090D';
      [88, 125, 162].forEach(y => ctx.fillRect(0, y, w, 7));

      // Chunky raised tread blocks & angled chevron sipes for visible grip
      const stepX = 32;
      for (let x = -stepX; x < w + stepX; x += stepX) {
        // Outer shoulder lugs
        ctx.fillStyle = '#2B323E';
        ctx.fillRect(x + 2, 60, 20, 26);
        ctx.fillRect(x + 12, h - 86, 20, 26);

        // Dark lug separation slots
        ctx.fillStyle = '#090C11';
        ctx.fillRect(x + 22, 58, 10, 30);
        ctx.fillRect(x + 2, h - 88, 10, 30);

        // Angled center rib sipes
        ctx.strokeStyle = '#090C11';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x + 4, 95);
        ctx.lineTo(x + 20, 125);
        ctx.moveTo(x + 20, 132);
        ctx.lineTo(x + 6, 162);
        ctx.stroke();

        // Subtle tread block highlight
        ctx.fillStyle = '#313947';
        ctx.fillRect(x + 8, 100, 10, 18);
        ctx.fillRect(x + 14, 138, 10, 18);
      }
    }, 6, 1);
  }

  /**
   * Furrowed pine & spruce bark texture with lichen flecks.
   */
  public static createMountainBarkTexture(rx: number = 1, ry: number = 3): THREE.CanvasTexture | null {
    return this.makeCanvas('mountain_bark', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3B281E';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 65; i++) {
        const x = (i * 41) % w;
        const y = (i * 73) % h;
        const bw = 6 + (i % 10);
        const bh = 28 + (i % 46);
        ctx.fillStyle = i % 3 === 0 ? '#271A13' : (i % 2 === 0 ? '#4E3528' : '#5B4030');
        ctx.fillRect(x, y, bw, bh);
        ctx.fillRect(x, y - h, bw, bh);
      }

      // Subtle vertical bark fissures
      ctx.strokeStyle = 'rgba(15, 10, 8, 0.55)';
      ctx.lineWidth = 2;
      for (let x = 8; x < w; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 4, h * 0.33, x - 4, h * 0.66, x, h);
        ctx.stroke();
      }

      // Faint sage moss / lichen patches
      ctx.fillStyle = 'rgba(101, 134, 84, 0.24)';
      for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.arc((i * 89) % w, (i * 53) % h, 3 + (i % 5), 0, Math.PI * 2);
        ctx.fill();
      }
    }, rx, ry);
  }

  /**
   * Weathered cedar/oak bridge deck & guardrail timber texture.
   */
  public static createWeatheredTimberTexture(rx: number = 2, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('weathered_timber', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#6B5340';
      ctx.fillRect(0, 0, w, h);

      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? '#785E49' : '#5D4736';
        ctx.fillRect(0, y, w, 30);
        ctx.fillStyle = '#291D15';
        ctx.fillRect(0, y + 30, w, 2);

        // Wood grain streaks
        ctx.strokeStyle = 'rgba(40, 26, 18, 0.32)';
        ctx.lineWidth = 1.5;
        for (let g = 4; g < 28; g += 6) {
          ctx.beginPath();
          ctx.moveTo(0, y + g);
          ctx.quadraticCurveTo(w * 0.5, y + g + ((g % 12) - 4), w, y + g);
          ctx.stroke();
        }
      }
    }, rx, ry);
  }

  /**
   * National Park / Ridge Trailhead wooden signboard texture.
   */
  public static createTrailSignTexture(title: string, subtitle: string, accent: string = '#F59E0B'): THREE.CanvasTexture | null {
    return this.makeCanvas(`trail_sign_${title}_${subtitle}`, 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2D1E14';
      ctx.fillRect(0, 0, w, h);

      // Grain lines
      ctx.strokeStyle = 'rgba(20, 12, 8, 0.35)';
      ctx.lineWidth = 2;
      for (let y = 12; y < h; y += 16) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, w - 28, h - 28);

      ctx.fillStyle = '#FEF3C7';
      ctx.font = 'bold 34px "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 108);

      ctx.fillStyle = accent;
      ctx.font = 'bold 21px "Segoe UI", sans-serif';
      ctx.fillText(subtitle, w / 2, 166);
    }, 1, 1);
  }

  /**
   * Polished dark-slate speckled epoxy garage floor texture with subtle expansion joints.
   */
  public static createEpoxyGarageFloorTexture(rx: number = 3, ry: number = 3): THREE.CanvasTexture | null {
    return this.makeCanvas('epoxy_garage', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);

      // Subtle epoxy flake speckles
      for (let i = 0; i < 1400; i++) {
        const x = (i * 97 + (i % 7) * 19) % w;
        const y = (i * 151 + (i % 11) * 23) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(226, 232, 240, 0.22)' : (i % 2 === 0 ? 'rgba(15, 23, 42, 0.35)' : 'rgba(148, 163, 184, 0.18)');
        ctx.fillRect(x, y, 3, 3);
      }

      // Clean concrete slab expansion joints
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 3;
      for (let i = 128; i < w; i += 128) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }, rx, ry);
  }

  /**
   * Architectural composite aluminum & brushed concrete panel facade texture.
   */
  public static createModernCladdingTexture(rx: number = 3, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('modern_cladding', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, w, h);

      const panelW = 128;
      const panelH = 64;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#273449' : '#1E293B';
          ctx.fillRect(c * panelW + 2, r * panelH + 2, panelW - 4, panelH - 4);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
          ctx.fillRect(c * panelW + 2, r * panelH + 2, panelW - 4, 4);
        }
      }
    }, rx, ry);
  }

  /**
   * 2x2 diagonal twill woven carbon fiber texture for hyper-sportbike aero fairings & winglets.
   */
  public static createCarbonFiberTexture(rx: number = 6, ry: number = 6): THREE.CanvasTexture | null {
    return this.makeCanvas('carbon_fiber_twill', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#0B0F17';
      ctx.fillRect(0, 0, w, h);

      const cell = 16;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const shift = ((y / cell) % 4) * (cell / 2);
          const wx = (x + shift) % w;
          // Horizontal tow highlight
          const gradH = ctx.createLinearGradient(wx, y, wx + cell, y);
          gradH.addColorStop(0, '#111827');
          gradH.addColorStop(0.5, '#334155');
          gradH.addColorStop(1, '#0F172A');
          ctx.fillStyle = gradH;
          ctx.fillRect(wx, y + 1, cell - 1, cell * 0.45);

          // Vertical tow shadow/sheen
          const gradV = ctx.createLinearGradient(wx, y + cell * 0.5, wx, y + cell);
          gradV.addColorStop(0, '#1E293B');
          gradV.addColorStop(0.5, '#090D14');
          gradV.addColorStop(1, '#1E293B');
          ctx.fillStyle = gradV;
          ctx.fillRect(wx + 1, y + cell * 0.5, cell * 0.45, cell * 0.48);
        }
      }
    }, rx, ry);
  }

  /**
   * Backlit Kawasaki H2-inspired tachometer + supercharger boost & TFT gear display texture.
   */
  public static createSportbikeDashTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('sportbike_h2_dash', 256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#05080F';
      ctx.fillRect(0, 0, w, h);

      // Left analog tachometer arc
      const cx = 74;
      const cy = 68;
      const r = 48;
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.18);
      ctx.stroke();

      // Redline zone (12k - 14.5k RPM)
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 1.82, Math.PI * 2.18);
      ctx.stroke();

      // Lime green H2 accent ticks
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (0.8 + (i / 10) * 1.38);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
        ctx.lineTo(cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2));
        ctx.stroke();
      }

      // Tach needle
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(Math.PI * 0.85) * (r - 12), cy + Math.sin(Math.PI * 0.85) * (r - 12));
      ctx.stroke();

      // Right TFT LCD panel (Boost + Speed + Gear)
      ctx.fillStyle = '#0B1628';
      ctx.fillRect(138, 18, 102, 92);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.strokeRect(138, 18, 102, 92);

      ctx.fillStyle = '#38BDF8';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('BOOST  1.4 BAR', 146, 36);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('000', 148, 72);

      ctx.fillStyle = '#4ADE80';
      ctx.font = 'bold 24px monospace';
      ctx.fillText('N', 216, 72);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px monospace';
      ctx.fillText('KM/H   PWR:FULL', 146, 98);
    }, 1, 1);
  }

  /**
   * Soft feathered elliptical ambient-occlusion contact shadow beneath vehicles.
   */
  public static createVehicleShadowTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('vehicle_ao_shadow', 256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Draw soft rounded-rectangle core using layered radial ellipses
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(0.86, 0.94);
      const grad = ctx.createRadialGradient(0, 0, w * 0.14, 0, 0, w * 0.50);
      grad.addColorStop(0.0, 'rgba(6, 9, 15, 0.72)');
      grad.addColorStop(0.45, 'rgba(8, 12, 20, 0.50)');
      grad.addColorStop(0.75, 'rgba(10, 14, 24, 0.20)');
      grad.addColorStop(1.0, 'rgba(10, 14, 24, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-w * 0.6, -h * 0.6, w * 1.2, h * 1.2);
      ctx.restore();
    }, 1, 1);
  }

  /**
   * Crisp dark hexagonal honeycomb automotive grille mesh texture.
   */
  public static createGrilleMeshTexture(rx: number = 4, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('grille_honeycomb', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#07090D';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#252C38';
      ctx.lineWidth = 3;
      const r = 10;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let row = -1; row < h / dy + 2; row++) {
        for (let col = -1; col < w / dx + 2; col++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = cx + Math.cos(a) * (r - 1);
            const py = cy + Math.sin(a) * (r - 1);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
    }, rx, ry);
  }

  /**
   * Stacked river-stone & mortar texture for house foundation and exterior chimney.
   */
  public static createStackedStoneTexture(rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('stacked_stone', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(0, 0, w, h);
      const palette = ['#64748B', '#78716C', '#94A3B8', '#57534E', '#A8A29E', '#6B7280'];
      let y = 0;
      let row = 0;
      while (y < h) {
        const rh = 24 + ((row * 7) % 14);
        let x = row % 2 === 0 ? 0 : -22;
        let col = 0;
        while (x < w) {
          const rw = 38 + (((row * 13) + col * 19) % 28);
          ctx.fillStyle = palette[(row * 5 + col * 3) % palette.length];
          ctx.fillRect(x + 2, y + 2, rw - 4, rh - 4);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + 3, y + 3, rw - 6, 4);
          ctx.fillStyle = 'rgba(15,23,42,0.18)';
          ctx.fillRect(x + 3, y + rh - 6, rw - 6, 3);
          x += rw;
          col++;
        }
        y += rh;
        row++;
      }
    }, rx, ry);
  }

  /**
   * Warm cream interior plaster wall with subtle lower oak/white wainscoting.
   */
  public static createWainscotWallTexture(
    wallHex: string = '#F5EFE6',
    wainscotHex: string = '#E5DDD0',
    rx: number = 2,
    ry: number = 1
  ): THREE.CanvasTexture | null {
    return this.makeCanvas(`wainscot_${wallHex}_${wainscotHex}`, 256, 256, (ctx, w, h) => {
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, w, h);
      // Subtle vertical wallpaper/plaster striae
      for (let i = 0; i < w; i += 16) {
        ctx.fillStyle = i % 32 === 0 ? 'rgba(120,100,80,0.03)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(i, 0, 8, h);
      }
      // Lower wainscot band (bottom 34%)
      const wy = Math.floor(h * 0.66);
      ctx.fillStyle = wainscotHex;
      ctx.fillRect(0, wy, w, h - wy);
      // Recessed wainscot panels
      ctx.strokeStyle = 'rgba(100, 88, 72, 0.25)';
      ctx.lineWidth = 3;
      for (let x = 8; x < w; x += 64) {
        ctx.strokeRect(x, wy + 12, 48, h - wy - 24);
      }
      // Chair rail molding
      ctx.fillStyle = '#D6CCC0';
      ctx.fillRect(0, wy - 4, w, 7);
      ctx.fillStyle = 'rgba(40,30,20,0.18)';
      ctx.fillRect(0, wy + 3, w, 3);
    }, rx, ry);
  }

  /**
   * Ornate woven Persian / vintage area rug texture.
   */
  public static createPersianRugTexture(primaryHex: string = '#7F1D1D', accentHex: string = '#D97706'): THREE.CanvasTexture | null {
    return this.makeCanvas(`rug_${primaryHex}_${accentHex}`, 256, 256, (ctx, w, h) => {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(0, 0, w, h);
      // Cream outer border
      ctx.strokeStyle = '#F5E6D3';
      ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      // Gold inner border
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(26, 26, w - 52, h - 52);
      // Subtle geometric corner accents
      ctx.fillStyle = accentHex;
      [[34, 34], [w - 50, 34], [34, h - 50], [w - 50, h - 50]].forEach(([cx, cy]) => {
        ctx.fillRect(cx, cy, 16, 16);
      });
      // Center medallion diamond
      ctx.fillStyle = '#1E3A5F';
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2 - 44);
      ctx.lineTo(w / 2 + 56, h / 2);
      ctx.lineTo(w / 2, h / 2 + 44);
      ctx.lineTo(w / 2 - 56, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#F5E6D3';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2 - 18);
      ctx.lineTo(w / 2 + 24, h / 2);
      ctx.lineTo(w / 2, h / 2 + 18);
      ctx.lineTo(w / 2 - 24, h / 2);
      ctx.closePath();
      ctx.fill();
      // Woven fiber speckle
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect((i * 59) % w, (i * 97) % h, 2, 2);
      }
    }, 1, 1);
  }

  /**
   * Framed landscape / botanical painting canvas for interior walls.
   */
  public static createPaintingTexture(variant: 'meadow' | 'coast' | 'botanical'): THREE.CanvasTexture | null {
    return this.makeCanvas(`painting_${variant}`, 256, 192, (ctx, w, h) => {
      if (variant === 'meadow') {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
        sky.addColorStop(0, '#60A5FA');
        sky.addColorStop(1, '#FDE68A');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(0, h * 0.65); ctx.lineTo(75, h * 0.34); ctx.lineTo(150, h * 0.58); ctx.lineTo(215, h * 0.30); ctx.lineTo(w, h * 0.62);
        ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4D7C0F';
        ctx.fillRect(0, h * 0.64, w, h * 0.36);
        ctx.fillStyle = '#65A30D';
        ctx.beginPath(); ctx.ellipse(70, h * 0.78, 90, 26, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath(); ctx.arc(195, 50, 18, 0, Math.PI * 2); ctx.fill();
      } else if (variant === 'coast') {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
        sky.addColorStop(0, '#1D4ED8');
        sky.addColorStop(1, '#BAE6FD');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(0, h * 0.52, w, h * 0.25);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(0, h * 0.75, w, h * 0.25);
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath(); ctx.moveTo(118, h * 0.52); ctx.lineTo(132, h * 0.24); ctx.lineTo(150, h * 0.52); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, h * 0.72, w, 4);
      } else {
        ctx.fillStyle = '#F5F0E6';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#3F6212';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(w / 2, h - 18); ctx.quadraticCurveTo(w / 2 - 12, h / 2, w / 2 + 8, 28); ctx.stroke();
        ctx.fillStyle = '#4D7C0F';
        [[-22, 130, -0.5], [22, 118, 0.5], [-26, 92, -0.6], [24, 80, 0.6], [-18, 56, -0.4], [18, 48, 0.4]].forEach(([dx, y, rot]) => {
          ctx.save(); ctx.translate(w / 2 + dx, y); ctx.rotate(rot);
          ctx.beginPath(); ctx.ellipse(0, 0, 20, 9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        });
      }
    }, 1, 1);
  }

  /**
   * Neutral grayscale woven cloth fabric (multiplies cleanly with any garment color).
   */
  public static createFabricTexture(rx: number = 4, ry: number = 4, isLinear: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas('fabric_weave', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#EAEAEA';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 4) {
        const shade = 222 + ((y * 13) % 18);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(0, y, w, 2);
      }
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, 0, 2, h);
      }
      for (let i = 0; i < 650; i++) {
        const x = (i * 73) % w;
        const y = (i * 139) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, y, 2, 2);
      }
    }, rx, ry, isLinear);
  }

  /**
   * Neutral diagonal twill denim weave with subtle vertical slub streaks.
   */
  public static createDenimTexture(rx: number = 3, ry: number = 3): THREE.CanvasTexture | null {
    return this.makeCanvas('denim_twill', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#E4E6EB';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.075)';
      ctx.lineWidth = 1.2;
      for (let i = -h; i < w + h; i += 5) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
      }
      for (let i = 0; i < 420; i++) {
        const x = (i * 59) % w;
        const y = (i * 107) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(x, y, 1, 8 + (i % 6));
      }
    }, rx, ry);
  }

  /**
   * Neutral pebbled full-grain leather texture for shoes, belts, briefcases & bags.
   */
  public static createLeatherTexture(rx: number = 3, ry: number = 3, isLinear: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas('leather_grain', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#E2E2E2';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 950; i++) {
        const x = (i * 83 + (i % 13) * 7) % w;
        const y = (i * 151 + (i % 11) * 5) % h;
        const r = 2.0 + (i % 4) * 1.1;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 16; i++) {
        const y = (i * 37) % h;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(w * 0.5, y + (i % 2 === 0 ? 10 : -10), w, y); ctx.stroke();
      }
    }, rx, ry, isLinear);
  }

  /**
   * Neutral fine directional hair strand texture for player & NPC hair.
   */
  public static createHairTexture(rx: number = 3, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('hair_strands', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#E0E0E0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 340; i++) {
        const x = (i * 17) % w;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1 + (i % 2) * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 6, h * 0.35, x - 6, h * 0.65, x, h);
        ctx.stroke();
      }
    }, rx, ry);
  }

  /**
   * Neutral linear brushed metal texture for chrome, alloy rims, iron poles & firearm slides.
   */
  public static createBrushedMetalTexture(rx: number = 2, ry: number = 2, isLinear: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas('brushed_metal', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#E8EAED';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        const v = 224 + ((Math.sin(y * 1.7) * 0.5 + 0.5) * 24) | 0;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, w, 1);
      }
      for (let i = 0; i < 180; i++) {
        const y = (i * 29) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, y, w, 1);
      }
    }, rx, ry, isLinear);
  }

  /**
   * Linear fine pebble-grain bump texture for automotive matte plastic trim, bumpers & grips.
   */
  public static createAutoTrimBumpTexture(rx: number = 6, ry: number = 6): THREE.CanvasTexture | null {
    return this.makeCanvas('auto_trim_bump', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3200; i++) {
        const x = (i * 67 + (i % 17) * 9) % w;
        const y = (i * 113 + (i % 19) * 5) % h;
        const v = 90 + ((i * 23) % 85);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }, rx, ry, true);
  }

  /**
   * Subtle metallic flake micro-relief for automotive clearcoat paint.
   */
  public static createMetallicFlakeBumpTexture(rx: number = 8, ry: number = 8): THREE.CanvasTexture | null {
    return this.makeCanvas('metallic_flake_v2', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      // Soft macro orange-peel undulation (realistic factory clearcoat micro-waviness)
      for (let i = 0; i < 64; i++) {
        const px = (i * 83 + (i % 7) * 29) % w;
        const py = (i * 137 + (i % 5) * 31) % h;
        const rad = 14 + (i % 4) * 8;
        const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
        g.addColorStop(0, i % 2 === 0 ? 'rgba(146,146,146,0.22)' : 'rgba(110,110,110,0.22)');
        g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
      }
      // Fine isotropic metallic flake sparkles
      for (let i = 0; i < 4200; i++) {
        const x = (i * 97 + (i % 23) * 13) % w;
        const y = (i * 163 + (i % 29) * 7) % h;
        const v = 104 + ((i * 37) % 52);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }, rx, ry, true);
  }

  /**
   * Diamond-quilted perforated leather upholstery texture for luxury SUV seats & door cards.
   */
  public static createQuiltedLeatherTexture(rx: number = 2, ry: number = 2): THREE.CanvasTexture | null {
    return this.makeCanvas('quilted_leather', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#DEDEDE';
      ctx.fillRect(0, 0, w, h);
      const step = 32;
      // Soft pillowed diamonds
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const g = ctx.createRadialGradient(x + step * 0.5, y + step * 0.5, 2, x + step * 0.5, y + step * 0.5, step * 0.65);
          g.addColorStop(0, 'rgba(255,255,255,0.28)');
          g.addColorStop(1, 'rgba(0,0,0,0.10)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, step, step);
        }
      }
      // Diamond stitch seams
      ctx.strokeStyle = 'rgba(0,0,0,0.24)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      for (let i = -h; i < w + h; i += step) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke();
      }
      ctx.setLineDash([]);
      // Subtle leather perforations
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      for (let py = 8; py < h; py += 8) {
        for (let px = 8; px < w; px += 8) {
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
    }, rx, ry);
  }

  /**
   * Neutral speckled granite / weathered concrete texture for boulders, curbs, rocks & abutments.
   */
  public static createGraniteRockTexture(rx: number = 2, ry: number = 2, isLinear: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas('granite_rock', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#D8DCE0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 36; i++) {
        const px = (i * 89 + (i % 7) * 17) % w;
        const py = (i * 131 + (i % 5) * 23) % h;
        const rad = 16 + (i % 5) * 12;
        const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
        grad.addColorStop(0, i % 2 === 0 ? 'rgba(60,65,72,0.16)' : 'rgba(255,255,255,0.16)');
        grad.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < 2800; i++) {
        const x = (i * 71 + (i % 13) * 11) % w;
        const y = (i * 149 + (i % 11) * 19) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.28)' : (i % 2 === 0 ? 'rgba(30,35,42,0.20)' : 'rgba(110,115,122,0.18)');
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = 'rgba(25,30,36,0.16)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) {
        let cx = (i * 61 + 20) % w;
        let cy = (i * 97 + 15) % h;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let s = 0; s < 6; s++) {
          cx += ((i * 19 + s * 37) % 28) - 12;
          cy += ((i * 29 + s * 17) % 26) - 10;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }, rx, ry, isLinear);
  }

  /**
   * Neutral organic dappled leaf / pine needle cluster texture for tree canopies & boughs.
   */
  public static createFoliageTexture(rx: number = 2, ry: number = 2, isLinear: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas('foliage_dapple', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#E0E6DC';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = (i * 79 + (i % 13) * 17) % w;
        const y = (i * 157 + (i % 11) * 13) % h;
        const rot = ((i * 43) % 360) * (Math.PI / 180);
        const shade = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : (i % 2 === 0 ? 'rgba(20,38,18,0.18)' : 'rgba(60,95,48,0.14)');
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5 + (i % 5), 2.5 + (i % 3), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }, rx, ry, isLinear);
  }

  /**
   * Neutral crosshatch ripstop nylon weave for camping tents & rainflies.
   */
  public static createRipstopTentTexture(rx: number = 4, ry: number = 4): THREE.CanvasTexture | null {
    return this.makeCanvas('ripstop_tent', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#EDEDED';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      for (let p = 0; p < w; p += 16) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      for (let p = 8; p < w; p += 16) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
      }
    }, rx, ry);
  }

  /**
   * Neutral twisted braided rope pattern for bridge guard-ropes & marine accents.
   */
  public static createRopeTexture(rx: number = 2, ry: number = 8): THREE.CanvasTexture | null {
    return this.makeCanvas('hemp_rope', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#DDD2BC';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(72,54,28,0.34)';
      ctx.lineWidth = 6;
      for (let y = -h; y < h * 2; y += 22) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + 64); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,250,235,0.28)';
      ctx.lineWidth = 2;
      for (let y = -h + 5; y < h * 2; y += 22) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + 64); ctx.stroke();
      }
    }, rx, ry);
  }

  /**
   * Raised blister tactile yellow safety paving tiles for railway platform edges.
   */
  public static createTactilePavingTexture(rx: number = 1, ry: number = 22): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_tactile_paving', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(0, 0, w, h);

      // Subtle concrete tile border seam
      ctx.strokeStyle = 'rgba(113, 63, 18, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);

      // 4x4 grid of raised safety blister domes
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const cx = 16 + c * 32;
          const cy = 16 + r * 32;
          ctx.fillStyle = 'rgba(113, 63, 18, 0.34)';
          ctx.beginPath();
          ctx.arc(cx + 1.5, cy + 2, 8.5, 0, Math.PI * 2);
          ctx.fill();

          const g = ctx.createRadialGradient(cx - 2, cy - 2, 1.5, cx, cy, 8.5);
          g.addColorStop(0, '#FEF08A');
          g.addColorStop(0.65, '#FACC15');
          g.addColorStop(1, '#CA8A04');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx, cy, 8.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, rx, ry);
  }

  /**
   * Crisp heritage railway clock dial with bold batons, minute ticks, and red sweep hand.
   */
  public static createStationClockTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_station_clock_dial', 256, 256, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const r = w * 0.46;

      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, w, h);

      // Warm ivory dial face with subtle vignette
      const face = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      face.addColorStop(0, '#FFFDF5');
      face.addColorStop(0.84, '#F5F0E1');
      face.addColorStop(1, '#D6CEB8');
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Double bezel ring
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
      ctx.stroke();

      // Minute & hour tick marks
      for (let i = 0; i < 60; i++) {
        const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const isHour = i % 5 === 0;
        const inner = isHour ? r * 0.72 : r * 0.84;
        const outer = r * 0.91;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = isHour ? 7 : 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();
      }

      // Hour hand (10:10 iconic watchmaker angle)
      ctx.strokeStyle = '#0F172A';
      ctx.lineCap = 'round';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - r * 0.42, cy - r * 0.25);
      ctx.stroke();

      // Minute hand
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * 0.56, cy - r * 0.34);
      ctx.stroke();

      // Iconic red railway lollipop sweep hand
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.14, cy + r * 0.18);
      ctx.lineTo(cx + r * 0.38, cy + r * 0.48);
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
    }, 1, 1);
  }

  /**
   * High-contrast railway enamel signboard with metallic corner rivets & pinstripe border.
   */
  public static createStationSignTexture(
    title: string,
    subtitle: string,
    accent: string = '#38BDF8',
    bgHex: string = '#0F172A'
  ): THREE.CanvasTexture | null {
    return this.makeCanvas(`rail_enamel_sign_${title}_${subtitle}`, 768, 224, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1E293B');
      grad.addColorStop(0.5, bgHex);
      grad.addColorStop(1, '#090D16');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle glossy horizontal enamel sheen band
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(0, 0, w, h * 0.42);

      // Outer & inner pinstripe borders
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, w - 48, h - 48);

      // Corner brass mounting rivets
      ctx.fillStyle = '#94A3B8';
      for (const [rx, ry] of [[34, 34], [w - 34, 34], [34, h - 34], [w - 34, h - 34]]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp centered station title
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 46px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 108);

      // Accent pill subtitle divider
      ctx.fillStyle = accent;
      ctx.fillRect(w * 0.22, 126, w * 0.56, 3);
      ctx.font = 'bold 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(subtitle, w / 2, 166);
    }, 1, 1);
  }

  /**
   * Illuminated departures/arrivals LED timetable board for railway platforms.
   */
  public static createTimetableBoardTexture(
    stationName: string,
    accent: string = '#F59E0B'
  ): THREE.CanvasTexture | null {
    return this.makeCanvas(`rail_timetable_${stationName}`, 512, 384, (ctx, w, h) => {
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, 0, w, h);

      // Header band
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, 58);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 24px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('DEPARTURES • LOOP LINE', 20, 38);

      // Column headers
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 16px "Consolas", monospace';
      ctx.fillText('TIME', 20, 92);
      ctx.fillText('DESTINATION', 110, 92);
      ctx.fillText('STATUS', 385, 92);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(16, 104); ctx.lineTo(w - 16, 104); ctx.stroke();

      const rows = [
        ['11:35', 'AUTO GALLERY CENTRAL', 'ON TIME', '#4ADE80'],
        ['11:44', 'WESTSIDE CENTRAL', 'ON TIME', '#4ADE80'],
        ['11:52', 'SILVERPINE POND HALT', 'BOARDING', '#FACC15'],
        ['12:04', 'AUTO GALLERY CENTRAL', 'SCHED', '#94A3B8'],
        ['12:12', 'WESTSIDE CENTRAL', 'SCHED', '#94A3B8']
      ];
      rows.forEach(([time, dest, status, col], i) => {
        const y = 148 + i * 44;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.55)' : 'rgba(15, 23, 42, 0.35)';
        ctx.fillRect(16, y - 28, w - 32, 36);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 20px "Consolas", monospace';
        ctx.fillText(time, 22, y - 3);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = 'bold 17px "Segoe UI", sans-serif';
        ctx.fillText(dest, 110, y - 4);
        ctx.fillStyle = col;
        ctx.font = 'bold 15px "Consolas", monospace';
        ctx.fillText(status, 382, y - 4);
      });

      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.font = '14px "Segoe UI", sans-serif';
      ctx.fillText(`STATION: ${stationName}`, 20, h - 16);
    }, 1, 1);
  }

  /**
   * Vibrant retro-modern rooftop marquee sign for the Corner Bite street-food cafe.
   */
  public static createCafeMarqueeTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('cafe_marquee_corner_bite', 768, 224, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1C1917');
      grad.addColorStop(0.5, '#292524');
      grad.addColorStop(1, '#181412');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Warm coral-red & cream double neon frame
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 3;
      ctx.strokeRect(26, 26, w - 52, h - 52);

      // Decorative bulb dots along top & bottom edges
      for (let x = 52; x <= w - 52; x += 48) {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath(); ctx.arc(x, 26, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x, h - 26, 4.5, 0, Math.PI * 2); ctx.fill();
      }

      // Main brand wordmark
      ctx.fillStyle = '#FEF3C7';
      ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CORNER BITE', w / 2, 114);

      // Category pill bar
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(108, 134, w - 216, 44);
      ctx.fillStyle = '#FFFBEB';
      ctx.font = 'bold 26px "Segoe UI", sans-serif';
      ctx.fillText('BURGERS  •  PIZZA  •  TACOS  •  DRINKS', w / 2, 165);
    }, 1, 1);
  }

  /**
   * Detailed chalk menu board showing Burgers, Pizza, Tacos & Drinks with prices.
   */
  public static createCafeMenuBoardTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('cafe_menu_board', 512, 384, (ctx, w, h) => {
      ctx.fillStyle = '#181C20';
      ctx.fillRect(0, 0, w, h);

      // Subtle chalkboard dust texture
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.025)';
        ctx.fillRect((i * 83) % w, (i * 127) % h, 10, 4);
      }

      // Warm wooden frame inner border
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      ctx.fillStyle = '#FEF3C7';
      ctx.font = 'bold 34px "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.fillText('— TODAY\'S MENU —', w / 2, 58);

      const sections: Array<[string, string, string, string]> = [
        ['SMASH BURGER', 'Double beef, cheddar, pickles', '$9.50', '#F59E0B'],
        ['CHEESE BURGER', 'Brioche bun & crispy fries', '$11.00', '#F59E0B'],
        ['WOOD-FIRE PIZZA', 'Margherita / Pepperoni 12"', '$12.00', '#EF4444'],
        ['STREET TACOS (3)', 'Carne asada, salsa, lime', '$8.50', '#4ADE80'],
        ['CHICKEN TACOS', 'Chargrilled, avocado crema', '$9.00', '#4ADE80'],
        ['ICED DRINKS', 'Cola, lemonade, cold brew', '$3.50', '#38BDF8'],
        ['THICK SHAKES', 'Vanilla, berry, chocolate', '$4.95', '#38BDF8']
      ];

      sections.forEach(([item, desc, price, accent], i) => {
        const y = 104 + i * 38;
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(36, y - 7, 5, 0, Math.PI * 2); ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 19px "Segoe UI", sans-serif';
        ctx.fillText(item, 52, y - 2);

        ctx.fillStyle = '#94A3B8';
        ctx.font = '13px "Segoe UI", sans-serif';
        ctx.fillText(desc, 224, y - 3);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#FDE047';
        ctx.font = 'bold 19px "Consolas", monospace';
        ctx.fillText(price, w - 28, y - 2);
      });
    }, 1, 1);
  }

  /**
   * Cute sidewalk A-frame chalkboard sign outside the Corner Bite cafe patio.
   */
  public static createCafeAFrameTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('cafe_aframe_chalk', 256, 384, (ctx, w, h) => {
      ctx.fillStyle = '#1E2226';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 6;
      ctx.strokeRect(14, 14, w - 28, h - 28);

      ctx.fillStyle = '#EF4444';
      ctx.fillRect(28, 34, w - 56, 52);
      ctx.fillStyle = '#FFFBEB';
      ctx.font = 'bold 28px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OPEN DAILY', w / 2, 70);

      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 34px "Georgia", serif';
      ctx.fillText('FRESH!', w / 2, 134);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 23px "Segoe UI", sans-serif';
      ctx.fillText('BURGERS', w / 2, 184);
      ctx.fillText('PIZZA', w / 2, 218);
      ctx.fillText('TACOS', w / 2, 252);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('COLD DRINKS', w / 2, 286);

      ctx.fillStyle = '#4ADE80';
      ctx.font = 'bold 20px "Consolas", monospace';
      ctx.fillText('COMBO  $12', w / 2, 336);
    }, 1, 1);
  }

  /**
   * Illuminated retro soda vending machine header marquee ("COLD DRINKS • $2").
   */
  public static createVendingHeaderTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('cafe_vending_header', 256, 96, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#DC2626');
      grad.addColorStop(0.5, '#B91C1C');
      grad.addColorStop(1, '#7F1D1D');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 4;
      ctx.strokeRect(5, 5, w - 10, h - 10);

      ctx.fillStyle = '#FFFBEB';
      ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('COLD DRINKS', w / 2, 46);

      ctx.fillStyle = '#FEF08A';
      ctx.font = 'bold 18px "Consolas", monospace';
      ctx.fillText('ICE CHILLED • $2', w / 2, 74);
    }, 1, 1);
  }

  /**
   * Warm wooden park & stall-plot signage for the Harbor Green pocket park strip.
   */
  public static createParkSignTexture(title: string, subtitle: string): THREE.CanvasTexture | null {
    return this.makeCanvas(`park_sign_${title}`, 384, 128, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#14532D');
      grad.addColorStop(1, '#166534');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      ctx.fillStyle = '#FEF9C3';
      ctx.font = '900 34px "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 58);

      ctx.fillStyle = '#BBF7D0';
      ctx.font = 'bold 20px "Segoe UI", sans-serif';
      ctx.fillText(subtitle, w / 2, 94);
    }, 1, 1);
  }

  /**
   * High-detail procedural crushed granite/basalt railway ballast gravel
   * with subtle center-track oil/iron-rust darkening band along U = 0.5.
   */
  public static createRailBallastTexture(rx: number = 1, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_ballast_pbr', 512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#5c5852';
      ctx.fillRect(0, 0, w, h);

      // Deterministic pseudo-random helper for crisp repeatable ballast stones
      let seed = 13379;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      const palette = ['#7b766d', '#68635b', '#8d877e', '#4d4a45', '#9c968b', '#57534d', '#6e655c'];
      // Dense angular crushed aggregate chips (wrapped cleanly across edges)
      for (let i = 0; i < 3600; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const rad = 2.6 + rnd() * 5.8;
        const sides = 5 + (i % 3);
        const rot = rnd() * Math.PI * 2;
        const col = palette[Math.floor(rnd() * palette.length)];
        const shade = Math.floor((rnd() - 0.5) * 28);

        const drawStone = (ox: number, oy: number) => {
          ctx.beginPath();
          for (let s = 0; s < sides; s++) {
            const a = rot + (s / sides) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
            const r = rad * (0.68 + rnd() * 0.42);
            const px = ox + Math.cos(a) * r;
            const py = oy + Math.sin(a) * r;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          // Tiny interstitial shadow offset
          ctx.fillStyle = 'rgba(20, 18, 15, 0.52)';
          ctx.save();
          ctx.translate(1.2, 1.4);
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = col;
          ctx.fill();
          // Crisp bright upper facet highlight
          if (shade > 0) {
            ctx.fillStyle = `rgba(240, 235, 224, ${Math.min(0.24, shade / 100)})`;
            ctx.fill();
          } else {
            ctx.fillStyle = `rgba(18, 16, 14, ${Math.min(0.28, -shade / 90)})`;
            ctx.fill();
          }
        };

        drawStone(x, y);
        if (x < 10) drawStone(x + w, y);
        if (x > w - 10) drawStone(x - w, y);
        if (y < 10) drawStone(x, y + h);
        if (y > h - 10) drawStone(x, y - h);
      }

      // Subtle rust/oil trackbed wear band down the center between rails
      const centerGrad = ctx.createLinearGradient(0, 0, w, 0);
      centerGrad.addColorStop(0.0, 'rgba(30, 28, 25, 0.28)');
      centerGrad.addColorStop(0.18, 'rgba(0, 0, 0, 0.0)');
      centerGrad.addColorStop(0.36, 'rgba(92, 54, 30, 0.20)');
      centerGrad.addColorStop(0.50, 'rgba(42, 30, 22, 0.24)');
      centerGrad.addColorStop(0.64, 'rgba(92, 54, 30, 0.20)');
      centerGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.0)');
      centerGrad.addColorStop(1.0, 'rgba(30, 28, 25, 0.28)');
      ctx.fillStyle = centerGrad;
      ctx.fillRect(0, 0, w, h);
    }, rx, ry);
  }

  /**
   * Weathered creosote-treated oak railway sleeper (tie) with horizontal wood grain,
   * end checking splits, and dark iron tie-plate stains under both rails.
   */
  public static createRailSleeperTexture(rx: number = 1, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_sleeper_pbr', 512, 128, (ctx, w, h) => {
      const base = ctx.createLinearGradient(0, 0, 0, h);
      base.addColorStop(0, '#4f3a29');
      base.addColorStop(0.5, '#5d4430');
      base.addColorStop(1, '#3f2e20');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      // Horizontal fibrous wood grain streaks
      for (let i = 0; i < 140; i++) {
        const y = (i / 140) * h;
        const dark = i % 3 === 0;
        ctx.strokeStyle = dark ? 'rgba(24, 16, 10, 0.42)' : 'rgba(138, 108, 78, 0.16)';
        ctx.lineWidth = 0.8 + (i % 4) * 0.6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 32) {
          ctx.lineTo(x, y + Math.sin(x * 0.02 + i * 0.9) * 2.2);
        }
        ctx.stroke();
      }

      // Natural end-grain splits / checks at both ends
      ctx.strokeStyle = 'rgba(18, 12, 8, 0.65)';
      for (const side of [0, 1]) {
        for (let k = 0; k < 5; k++) {
          const y0 = 18 + k * 23;
          const len = 36 + (k % 3) * 22;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(side === 0 ? 0 : w, y0);
          ctx.lineTo(side === 0 ? len : w - len, y0 + (k % 2 === 0 ? 2 : -2));
          ctx.stroke();
        }
      }

      // Dark oil & rust staining under both standard-gauge rail seats (u ≈ 0.19 & 0.81)
      for (const cx of [w * 0.19, w * 0.81]) {
        const stain = ctx.createRadialGradient(cx, h * 0.5, 6, cx, h * 0.5, 42);
        stain.addColorStop(0, 'rgba(28, 18, 12, 0.65)');
        stain.addColorStop(0.55, 'rgba(84, 42, 22, 0.35)');
        stain.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = stain;
        ctx.fillRect(cx - 46, 0, 92, h);
      }
    }, rx, ry);
  }

  /**
   * Dual-zone railway steel rail texture: oxidized iron-rust web/foot edges
   * flanking a bright brushed running crown along the top center band.
   */
  public static createRailSteelTexture(rx: number = 1, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_steel_pbr', 256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0.0, '#4a3022');
      g.addColorStop(0.24, '#5e3d2b');
      g.addColorStop(0.36, '#707782');
      g.addColorStop(0.45, '#e2e8f0');
      g.addColorStop(0.55, '#f1f5f9');
      g.addColorStop(0.64, '#707782');
      g.addColorStop(0.76, '#5e3d2b');
      g.addColorStop(1.0, '#4a3022');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Longitudinal wheel-polish brushing streaks on top head + flaky rust specks on web
      for (let i = 0; i < 180; i++) {
        const x = (i * 47) % w;
        const y = (i * 73) % h;
        const len = 18 + (i % 5) * 14;
        if (x > w * 0.35 && x < w * 0.65) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(100,116,139,0.16)';
          ctx.fillRect(x, y, 1.5, len);
        } else {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(124, 58, 28, 0.25)' : 'rgba(38, 24, 18, 0.22)';
          ctx.fillRect(x, y, 4 + (i % 4), 4 + (i % 3));
        }
      }
    }, rx, ry);
  }

  /**
   * Interlocking ribbed rubber/asphalt level-crossing deck mat with joint seams,
   * lane edge stripes, double yellow centerline, and yellow hazard edge dashes.
   */
  public static createCrossingDeckTexture(rx: number = 1, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_xing_deck_pbr', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#313740';
      ctx.fillRect(0, 0, w, h);

      // Gritty asphalt/neoprene grain
      for (let i = 0; i < 4200; i++) {
        const x = (i * 197 + (i % 13) * 17) % w;
        const y = (i * 131 + (i % 11) * 19) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.09)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Subtle molded rubber pad panel ribs running parallel to track (horizontal X)
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(0, y, w, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.fillRect(0, y + 2, w, 2);
      }

      // Vertical interlocking pad seams
      for (let x = 64; x < w; x += 64) {
        ctx.fillStyle = 'rgba(15, 20, 26, 0.55)';
        ctx.fillRect(x, 0, 3, h);
      }

      // Worn tire-track sheen down both traffic lanes
      for (const tx of [w * 0.22, w * 0.34, w * 0.66, w * 0.78]) {
        const tg = ctx.createLinearGradient(tx - 18, 0, tx + 18, 0);
        tg.addColorStop(0, 'rgba(0,0,0,0)');
        tg.addColorStop(0.5, 'rgba(16,18,22,0.22)');
        tg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = tg;
        ctx.fillRect(tx - 18, 0, 36, h);
      }

      // Crisp white outer road-shoulder lines
      ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
      ctx.fillRect(18, 0, 10, h);
      ctx.fillRect(w - 28, 0, 10, h);

      // Double yellow centerline matching city streets
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(w * 0.5 - 11, 0, 7, h);
      ctx.fillRect(w * 0.5 + 4, 0, 7, h);

      // Bold black/yellow chevron hazard warning trim across both deck lips
      for (const bandY of [0, h - 18]) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, bandY, w, 18);
        ctx.clip();
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(0, bandY, w, 18);
        ctx.fillStyle = '#1E293B';
        for (let sx = -24; sx < w + 24; sx += 36) {
          ctx.beginPath();
          ctx.moveTo(sx, bandY + 18);
          ctx.lineTo(sx + 18, bandY + 18);
          ctx.lineTo(sx + 30, bandY);
          ctx.lineTo(sx + 12, bandY);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }, rx, ry);
  }

  /**
   * Sloped asphalt approach ramp leading onto a railroad level crossing,
   * painted with double yellow centerline, white edge lines, STOP bar, and R X R warning stencil.
   */
  public static createCrossingRampTexture(rx: number = 1, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('rail_xing_ramp_pbr', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#333b46';
      ctx.fillRect(0, 0, w, h);

      // Fine asphalt aggregate speckles
      for (let i = 0; i < 4500; i++) {
        const x = (i * 179 + (i % 17) * 13) % w;
        const y = (i * 149 + (i % 13) * 11) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.085)';
        ctx.fillRect(x, y, 2, 2);
      }

      // White outer shoulder lines
      ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
      ctx.fillRect(18, 0, 10, h);
      ctx.fillRect(w - 28, 0, 10, h);

      // Double yellow centerline
      ctx.fillStyle = '#EAB308';
      ctx.fillRect(w * 0.5 - 11, 0, 7, h);
      ctx.fillRect(w * 0.5 + 4, 0, 7, h);

      // Crisp white STOP bar near track edge (top of ramp, v = 0.08)
      ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
      ctx.fillRect(w * 0.5 + 16, 18, w * 0.41, 18);

      // Authentic painted "R X R" warning stencil in the approaching right-hand lane
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
      ctx.lineWidth = 10;
      const cx = w * 0.72;
      const cy = h * 0.56;
      ctx.beginPath();
      ctx.moveTo(cx - 48, cy - 42);
      ctx.lineTo(cx + 48, cy + 42);
      ctx.moveTo(cx + 48, cy - 42);
      ctx.lineTo(cx - 48, cy + 42);
      ctx.stroke();

      ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
      ctx.font = '900 44px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R', cx - 56, cy);
      ctx.fillText('R', cx + 56, cy);
    }, rx, ry);
  }

  /**
   * Retroreflective black-bordered Railroad Crossing X-buck sign blade texture.
   */
  public static createCrossbuckTexture(label: string): THREE.CanvasTexture | null {
    return this.makeCanvas(`crossbuck_${label}`, 512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 46px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2, h / 2 + 2);
    }, 1, 1);
  }

  /**
   * Brushed metallic commuter-train livery ("SILVERPINE EXPRESS"):
   * fluted stainless panels, deep navy skirt, amber-gold cheatline stripe, rivets & subtle weathering.
   */
  public static createTrainLiveryTexture(carLabel: string = '01'): THREE.CanvasTexture | null {
    return this.makeCanvas(`train_livery_${carLabel}`, 1024, 512, (ctx, w, h) => {
      // Upper pearlescent brushed aluminum body
      const bodyGrad = ctx.createLinearGradient(0, 0, 0, h);
      bodyGrad.addColorStop(0.0, '#cbd5e1');
      bodyGrad.addColorStop(0.18, '#e2e8f0');
      bodyGrad.addColorStop(0.55, '#f1f5f9');
      bodyGrad.addColorStop(0.68, '#1e3a5f');
      bodyGrad.addColorStop(1.0, '#0f1f36');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal brushed aluminum grain
      for (let i = 0; i < 420; i++) {
        const y = (i / 420) * h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.045)';
        ctx.fillRect(0, y, w, 1);
      }

      // Stainless side corrugation flutes along lower mid-body
      for (let fy = Math.floor(h * 0.56); fy < Math.floor(h * 0.65); fy += 8) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(0, fy, w, 2);
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(0, fy + 2, w, 2);
      }

      // Dark tinted window belt background band
      ctx.fillStyle = '#0c1626';
      ctx.fillRect(0, h * 0.22, w, h * 0.27);

      // Signature Silverpine Express livery cheatlines (amber-gold + cyan accent)
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, h * 0.505, w, h * 0.032);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, h * 0.542, w, h * 0.015);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, h * 0.89, w, h * 0.018);

      // Crisp vertical welded panel seams & tiny rivet lines
      for (let sx = 64; sx < w; sx += 128) {
        ctx.fillStyle = 'rgba(15,23,42,0.22)';
        ctx.fillRect(sx, 0, 2, h);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(sx + 2, 0, 1, h);
      }

      // Subtle underbody track-dust weathering at very bottom skirt
      const dirt = ctx.createLinearGradient(0, h * 0.85, 0, h);
      dirt.addColorStop(0, 'rgba(30,24,20,0)');
      dirt.addColorStop(1, 'rgba(38,28,22,0.45)');
      ctx.fillStyle = dirt;
      ctx.fillRect(0, h * 0.85, w, h * 0.15);

      // Express emblem text & car number
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 28px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SILVERPINE EXPRESS', w * 0.5, h * 0.72);
      ctx.fillStyle = '#fcd34d';
      ctx.font = '700 18px "Segoe UI", sans-serif';
      ctx.fillText(`LOOP LINE • CAR ${carLabel}`, w * 0.5, h * 0.79);
    }, 1, 1);
  }

  /**
   * Corrugated aluminum train roof with subtle soot streaks & longitudinal rain gutters.
   */
  public static createTrainRoofTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('train_roof_pbr', 512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 12) {
        ctx.fillStyle = 'rgba(241,245,249,0.22)';
        ctx.fillRect(0, y, w, 4);
        ctx.fillStyle = 'rgba(15,23,42,0.28)';
        ctx.fillRect(0, y + 4, w, 4);
      }
      for (let x = 0; x < w; x += 64) {
        ctx.fillStyle = 'rgba(15,23,42,0.24)';
        ctx.fillRect(x, 0, 2, h);
      }
      const soot = ctx.createLinearGradient(0, 0, 0, h);
      soot.addColorStop(0, 'rgba(15,23,42,0.25)');
      soot.addColorStop(0.5, 'rgba(30,26,24,0.18)');
      soot.addColorStop(1, 'rgba(15,23,42,0.25)');
      ctx.fillStyle = soot;
      ctx.fillRect(0, 0, w, h);
    }, 1, 1);
  }

  /**
   * Glowing amber dot-matrix LED destination board displayed on the lead/rear cab brow.
   */
  public static createTrainDestinationTexture(lineText: string = 'LOOP EXPRESS'): THREE.CanvasTexture | null {
    return this.makeCanvas(`train_led_${lineText}`, 512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#070b12';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 12;
      ctx.font = '900 40px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lineText, w / 2, h / 2 + 2);
      ctx.shadowBlur = 0;
      // Subtle LED dot grid mask
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1, h);
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1);
    }, 1, 1);
  }

  /**
   * Brushed stainless double-plug train door panel with safety edge stripes & status light.
   */
  public static createTrainDoorTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('train_door_pbr', 256, 512, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#94a3b8');
      g.addColorStop(0.5, '#cbd5e1');
      g.addColorStop(1, '#94a3b8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Lower navy skirt continuation
      ctx.fillStyle = '#1e3a5f';
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      // Amber hazard cheatline matching body
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, h * 0.54, w, h * 0.032);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, h * 0.58, w, h * 0.016);

      // Dark center rubber weatherstrip seal
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w * 0.5 - 6, 0, 12, h);

      // Yellow safety edge border stripes
      ctx.fillStyle = '#facc15';
      ctx.fillRect(8, 12, 8, h - 24);
      ctx.fillRect(w - 16, 12, 8, h - 24);

      // Dark upper rounded door window frames
      for (const wx of [w * 0.24, w * 0.76]) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(wx - 40, h * 0.14, 80, h * 0.29);
        ctx.fillStyle = '#38bdf8';
        ctx.globalAlpha = 0.26;
        ctx.fillRect(wx - 32, h * 0.16, 64, h * 0.25);
        ctx.globalAlpha = 1.0;
      }

      // Green open-door button circle
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(w * 0.5 - 26, h * 0.56, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.5 + 26, h * 0.56, 11, 0, Math.PI * 2);
      ctx.fill();
    }, 1, 1);
  }

  /**
   * Radial machined steel railway wheel face with lathe turn lines and brake-disc bolts.
   */
  public static createTrainWheelTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('train_wheel_pbr', 256, 256, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.5);
      rg.addColorStop(0.0, '#1e293b');
      rg.addColorStop(0.22, '#475569');
      rg.addColorStop(0.32, '#2d241f');
      rg.addColorStop(0.74, '#3f3530');
      rg.addColorStop(0.84, '#94a3b8');
      rg.addColorStop(1.0, '#e2e8f0');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);

      // Brake disc cooling bolts
      ctx.fillStyle = '#cbd5e1';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      for (const r of [38, 52, 76, 98]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }, 1, 1);
  }

  /**
   * Natural human skin micro-texture (subtle pores, warm undertone variation, optional light jaw stubble).
   */
  public static createSkinTexture(baseHex: string = '#E2B48D', hasStubble: boolean = false): THREE.CanvasTexture | null {
    return this.makeCanvas(`char_skin_${baseHex}_${hasStubble ? 's' : 'c'}`, 256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // Soft warm/cool subsurface blotches
      for (let i = 0; i < 60; i++) {
        const x = (i * 89 + (i % 7) * 19) % w;
        const y = (i * 137 + (i % 5) * 23) % h;
        const r = 18 + (i % 5) * 10;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        const warm = i % 2 === 0;
        g.addColorStop(0, warm ? 'rgba(218, 128, 102, 0.08)' : 'rgba(255, 228, 200, 0.07)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }

      // Fine skin pore micro-grain
      for (let i = 0; i < 1600; i++) {
        const x = (i * 71 + (i % 13) * 11) % w;
        const y = (i * 113 + (i % 17) * 7) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(120, 68, 42, 0.065)' : 'rgba(255, 236, 218, 0.055)';
        ctx.fillRect(x, y, 1.5, 1.5);
      }

      // Optional subtle jaw stubble speckles along lower band
      if (hasStubble) {
        for (let i = 0; i < 900; i++) {
          const x = (i * 53 + (i % 9) * 13) % w;
          const y = h * 0.56 + ((i * 97) % Math.floor(h * 0.44));
          ctx.fillStyle = 'rgba(42, 30, 24, 0.16)';
          ctx.fillRect(x, y, 1.3, 1.3);
        }
      }
    }, 1, 1);
  }

  /**
   * Tailored wool herringbone/twill jacket texture (512x512) with crisp visible weave,
   * melange flecks, draped vertical fold shading, collar/hem AO & topstitched panel seams.
   */
  public static createTailoredJacketTexture(baseHex: string = '#33475F', stitchHex: string = '#1B2736'): THREE.CanvasTexture | null {
    return this.makeCanvas(`char_jacket_v2_${baseHex}`, 512, 512, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // Crisp herringbone twill weave (tuned to stay legible at third-person camera distance)
      for (let y = 0; y < h; y += 8) {
        for (let x = 0; x < w; x += 24) {
          ctx.strokeStyle = (Math.floor(x / 24) % 2 === 0) ? 'rgba(255,255,255,0.085)' : 'rgba(10,16,28,0.11)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 12, y + 6);
          ctx.lineTo(x + 24, y);
          ctx.stroke();
        }
      }

      // Heathered wool melange fiber flecks
      for (let i = 0; i < 3200; i++) {
        const x = (i * 97 + (i % 17) * 7) % w;
        const y = (i * 193 + (i % 13) * 11) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(203, 213, 225, 0.09)' : 'rgba(8, 13, 24, 0.11)';
        ctx.fillRect(x, y, 2.5, 1.5);
      }

      // Subtle vertical tailored drape / fold highlights & shadows
      for (let x = 0; x < w; x += 64) {
        const g = ctx.createLinearGradient(x, 0, x + 64, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.0)');
        g.addColorStop(0.28, 'rgba(255,255,255,0.06)');
        g.addColorStop(0.62, 'rgba(0,0,0,0.10)');
        g.addColorStop(1, 'rgba(0,0,0,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 64, h);
      }

      // Ambient occlusion darkening at lower hem & upper collar edge
      const hemAO = ctx.createLinearGradient(0, h * 0.72, 0, h);
      hemAO.addColorStop(0, 'rgba(0,0,0,0)');
      hemAO.addColorStop(1, 'rgba(8,14,26,0.34)');
      ctx.fillStyle = hemAO;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);

      const topAO = ctx.createLinearGradient(0, 0, 0, h * 0.18);
      topAO.addColorStop(0, 'rgba(8,14,26,0.22)');
      topAO.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topAO;
      ctx.fillRect(0, 0, w, h * 0.18);

      // Tailored vertical panel seams & crisp double topstitching
      for (const sx of [w * 0.25, w * 0.5, w * 0.75]) {
        ctx.strokeStyle = stitchHex;
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.30)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(sx - 5, 0); ctx.lineTo(sx - 5, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx + 5, 0); ctx.lineTo(sx + 5, h); ctx.stroke();
        ctx.setLineDash([]);
      }
    }, 2, 1);
  }

  /**
   * Detailed selvedge denim texture (512x512) with visible diagonal twill,
   * thigh fade, knee whiskers & crisp amber seam topstitch.
   */
  public static createDetailedDenimTexture(baseHex: string = '#2A3F5C'): THREE.CanvasTexture | null {
    return this.makeCanvas(`char_denim_v2_${baseHex}`, 512, 512, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // Diagonal cotton twill ribs
      ctx.strokeStyle = 'rgba(255,255,255,0.085)';
      ctx.lineWidth = 1.6;
      for (let i = -h; i < w + h; i += 6) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
      }

      // Indigo warp slub threads
      for (let i = 0; i < 1600; i++) {
        const x = (i * 73 + (i % 19) * 5) % w;
        const y = (i * 151) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(186, 214, 245, 0.14)' : 'rgba(8, 16, 28, 0.13)';
        ctx.fillRect(x, y, 1.5, 16 + (i % 14));
      }

      // Natural worn thigh highlight fade down front/back leg
      const wash = ctx.createLinearGradient(0, 0, w, 0);
      wash.addColorStop(0, 'rgba(0,0,0,0.20)');
      wash.addColorStop(0.5, 'rgba(191, 219, 254, 0.18)');
      wash.addColorStop(1, 'rgba(0,0,0,0.20)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);

      // Subtle knee crease whiskers
      for (let y = h * 0.18; y < h * 0.85; y += h * 0.24) {
        const wg = ctx.createLinearGradient(0, y - 16, 0, y + 16);
        wg.addColorStop(0, 'rgba(0,0,0,0)');
        wg.addColorStop(0.5, 'rgba(255,255,255,0.06)');
        wg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = wg;
        ctx.fillRect(w * 0.14, y - 16, w * 0.72, 32);
      }

      // Contrast amber outseam topstitching
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = 'rgba(217, 155, 62, 0.68)';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(10, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w - 10, 0); ctx.lineTo(w - 10, h); ctx.stroke();
      ctx.setLineDash([]);
    }, 1, 2);
  }

  /**
   * Fine athletic heather cotton knit texture for inner t-shirt / sweater layer.
   */
  public static createKnitTeeTexture(baseHex: string = '#E5EAF0'): THREE.CanvasTexture | null {
    return this.makeCanvas(`char_knit_${baseHex}`, 256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.06)';
        ctx.fillRect(x, 0, 2, h);
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(100,116,139,0.07)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect((i * 79) % w, (i * 131) % h, 2, 2);
      }
    }, 2, 2);
  }

  /**
   * Athletic low-top sneaker mesh/suede panel texture with perforated vamp & stitched overlays.
   */
  public static createSneakerUpperTexture(upperHex: string = '#26303D', accentHex: string = '#E11D48'): THREE.CanvasTexture | null {
    return this.makeCanvas(`char_sneaker_${upperHex}_${accentHex}`, 256, 256, (ctx, w, h) => {
      ctx.fillStyle = upperHex;
      ctx.fillRect(0, 0, w, h);
      // Breathable engineered mesh micro-dots
      for (let y = 8; y < h; y += 10) {
        for (let x = 8; x < w; x += 10) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.beginPath(); ctx.arc(x + ((y / 10) % 2) * 5, y, 1.8, 0, Math.PI * 2); ctx.fill();
        }
      }
      // Subtle suede overlay seam band
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, h * 0.58, w, h * 0.24);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, h * 0.58); ctx.lineTo(w, h * 0.58); ctx.stroke();
      ctx.setLineDash([]);
      // Contrast accent trim line near heel/collar
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, h * 0.14, w, 6);
    }, 1, 1);
  }

  /**
   * Crisp gold detective shield badge texture for belt/chest.
   */
  public static createDetectiveBadgeTexture(): THREE.CanvasTexture | null {
    return this.makeCanvas('char_detective_badge', 128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(0, 8, w, h - 8);
      grad.addColorStop(0, '#FDE68A');
      grad.addColorStop(0.5, '#D97706');
      grad.addColorStop(1, '#92400E');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 10);
      ctx.lineTo(w * 0.88, 28);
      ctx.quadraticCurveTo(w * 0.84, 88, w * 0.5, 118);
      ctx.quadraticCurveTo(w * 0.16, 88, w * 0.12, 28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = '#FEF9C3';
      ctx.font = 'bold 28px "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.fillText('★', w * 0.5, 62);
      ctx.fillStyle = '#451A03';
      ctx.font = 'bold 14px "Segoe UI", sans-serif';
      ctx.fillText('INV', w * 0.5, 86);
    }, 1, 1);
  }
}
