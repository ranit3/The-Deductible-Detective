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
    repeatY: number = 1
  ): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;

    const fullKey = `${key}_${repeatX}_${repeatY}`;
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
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    this.cache.set(fullKey, tex);
    return tex;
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
    return this.makeCanvas('asphalt', 256, 256, (ctx) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        const x = (i * 73) % 256;
        const y = (i * 137) % 256;
        ctx.fillStyle = i % 3 === 0 ? '#475569' : '#1E293B';
        ctx.fillRect(x, y, 2, 2);
      }
    }, rx, ry);
  }

  public static createSidewalkTexture(rx: number = 8, ry: number = 1): THREE.CanvasTexture | null {
    return this.makeCanvas('sidewalk', 256, 256, (ctx) => {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 350; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(100,116,139,0.14)';
        ctx.fillRect((i * 53) % 256, (i * 97) % 256, 3, 3);
      }
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 252);
      ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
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
    return this.makeCanvas('grass', 256, 256, (ctx) => {
      ctx.fillStyle = '#4D7C0F';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 650; i++) {
        const x = (i * 61) % 256;
        const y = (i * 113) % 256;
        ctx.fillStyle = i % 4 === 0 ? '#65A30D' : (i % 4 === 1 ? '#3F6212' : '#84CC16');
        ctx.fillRect(x, y, 2, 5);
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
}
