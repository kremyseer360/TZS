import type { ReceiptConfig, ThermalLogoMode } from '../types';
import { sanitizeSafeImageSrc } from './helpers';

const BASE = import.meta.env.BASE_URL || './';
export const TZS_TRANSPARENT_LOGO = `${BASE}assets/tzs-logo-transparent.png`;
export const TZS_THERMAL_LOGO = `${BASE}assets/tzs-logo-thermal.png`;

export function getScreenLogoUrl(cfg: ReceiptConfig): string {
  return cfg.logoDataUrl
    ? sanitizeSafeImageSrc(cfg.logoDataUrl, TZS_TRANSPARENT_LOGO)
    : TZS_TRANSPARENT_LOGO;
}

/**
 * Returns the pure 2-tone (B&W) 1152px 3D thermal-print-ready image URL.
 * Defaults to crisp pure #000000/#FFFFFF (no gray mid-tones) so thermal drivers
 * print razor-sharp 3D lines and bevels without halftone dot speckling.
 */
export function getThermalLogoUrl(cfg: ReceiptConfig): string {
  if (!cfg.logoDataUrl && (cfg.thermalLogoMode === 'crisp' || !cfg.thermalLogoMode)) {
    return TZS_THERMAL_LOGO;
  }
  if (cfg.thermalLogoDataUrl) {
    return sanitizeSafeImageSrc(cfg.thermalLogoDataUrl, TZS_THERMAL_LOGO);
  }
  return cfg.logoDataUrl
    ? sanitizeSafeImageSrc(cfg.logoDataUrl, TZS_THERMAL_LOGO)
    : TZS_THERMAL_LOGO;
}

export function processLogoForThermal(
  srcUrl: string,
  mode: ThermalLogoMode,
  targetWidthPx = 576
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ratio = img.height / Math.max(1, img.width);
      const w = targetWidthPx;
      const h = Math.max(1, Math.round(w * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(srcUrl);
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const d = imageData.data;

      const lum = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        let v = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
        // Clean contrast curve: crush darks slightly & keep white highlights pure white
        v = ((v / 255 - 0.5) * 1.28 + 0.5) * 255;
        lum[i] = Math.max(0, Math.min(255, v));
      }

      // Light 3x3 edge sharpening
      const sharp = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
            sharp[p] = lum[p];
            continue;
          }
          const blur =
            (lum[p - w - 1] +
              lum[p - w] +
              lum[p - w + 1] +
              lum[p - 1] +
              lum[p] +
              lum[p + 1] +
              lum[p + w - 1] +
              lum[p + w] +
              lum[p + w + 1]) /
            9;
          sharp[p] = Math.max(0, Math.min(255, lum[p] + (lum[p] - blur) * 0.75));
        }
      }

      if (mode === 'crisp') {
        for (let i = 0; i < w * h; i++) {
          const val = sharp[i] < 146 ? 0 : 255;
          const idx = i * 4;
          d[idx] = val;
          d[idx + 1] = val;
          d[idx + 2] = val;
          d[idx + 3] = 255;
        }
      } else if (mode === 'dither') {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            const oldVal = sharp[p];
            const newVal = oldVal < 128 ? 0 : 255;
            const err = oldVal - newVal;
            sharp[p] = newVal;

            if (x + 1 < w) sharp[p + 1] += (err * 7) / 16;
            if (y + 1 < h) {
              if (x > 0) sharp[p + w - 1] += (err * 3) / 16;
              sharp[p + w] += (err * 5) / 16;
              if (x + 1 < w) sharp[p + w + 1] += (err * 1) / 16;
            }

            const idx = p * 4;
            d[idx] = newVal;
            d[idx + 1] = newVal;
            d[idx + 2] = newVal;
            d[idx + 3] = 255;
          }
        }
      } else {
        for (let i = 0; i < w * h; i++) {
          const val = Math.round(sharp[i]);
          const idx = i * 4;
          d[idx] = val;
          d[idx + 1] = val;
          d[idx + 2] = val;
          d[idx + 3] = 255;
        }
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(srcUrl);
    img.src = srcUrl;
  });
}

export function processUploadedLogoTransparent(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(e.target?.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const cornerOpaqueWhite = (px: number, py: number) => {
          const i = (py * w + px) * 4;
          return data[i + 3] > 235 && data[i] > 228 && data[i + 1] > 228 && data[i + 2] > 228;
        };

        if (cornerOpaqueWhite(0, 0) && cornerOpaqueWhite(w - 1, 0)) {
          const visited = new Uint8Array(w * h);
          const q = new Int32Array(w * h);
          const isWhiteBg = (p: number) => {
            const idx = p * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const mn = Math.min(r, g, b);
            const mx = Math.max(r, g, b);
            return mn > 224 && mx - mn < 26;
          };

          const flood = (sx: number, sy: number) => {
            const start = sy * w + sx;
            if (visited[start] || !isWhiteBg(start)) return;
            let head = 0;
            let tail = 0;
            q[tail++] = start;
            visited[start] = 1;
            while (head < tail) {
              const cur = q[head++];
              data[cur * 4 + 3] = 0;
              const cx = cur % w;
              const cy = (cur - cx) / w;
              if (cx > 0 && !visited[cur - 1] && isWhiteBg(cur - 1)) {
                visited[cur - 1] = 1;
                q[tail++] = cur - 1;
              }
              if (cx < w - 1 && !visited[cur + 1] && isWhiteBg(cur + 1)) {
                visited[cur + 1] = 1;
                q[tail++] = cur + 1;
              }
              if (cy > 0 && !visited[cur - w] && isWhiteBg(cur - w)) {
                visited[cur - w] = 1;
                q[tail++] = cur - w;
              }
              if (cy < h - 1 && !visited[cur + w] && isWhiteBg(cur + w)) {
                visited[cur + w] = 1;
                q[tail++] = cur + w;
              }
            }
          };

          flood(0, 0);
          flood(w - 1, 0);
          flood(0, h - 1);
          flood(w - 1, h - 1);
          ctx.putImageData(imgData, 0, 0);
        }

        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = reject;
      img.src = String(e.target?.result || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
