export function parsePatternPoints(raw?: string): number[] {
  if (!raw) return [];
  const matches = String(raw).match(/[1-9]/g);
  if (!matches) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const ch of matches) {
    const n = parseInt(ch, 10);
    if (n >= 1 && n <= 9 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export interface PatternCoord {
  num: number;
  x: number;
  y: number;
}

export function getPatternGridCoords(size: number, padRatio = 0.18): PatternCoord[] {
  const normalizedRatio = padRatio >= 1 ? padRatio / 100 : padRatio;
  const safeRatio = Math.min(0.4, Math.max(0.05, normalizedRatio));
  const pad = size * safeRatio;
  const step = (size - pad * 2) / 2;
  const coords: PatternCoord[] = [];
  for (let n = 1; n <= 9; n++) {
    const col = (n - 1) % 3; // 0=left, 1=center, 2=right (LTR standard phone grid)
    const row = Math.floor((n - 1) / 3); // 0=top, 1=middle, 2=bottom
    coords.push({
      num: n,
      x: pad + col * step,
      y: pad + row * step,
    });
  }
  return coords;
}

/**
 * Draws a crisp 3x3 Android-style pattern lock with dots, connecting lines,
 * start halo, and directional arrowheads onto a 2D Canvas (ideal for ZPL ^GFA).
 */
export function drawPatternLockOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rawPattern: string,
  scale = 1
): void {
  const points = parsePatternPoints(rawPattern);
  const coords = getPatternGridCoords(size, 0.2);
  const byNum = new Map(coords.map((c) => [c.num, { x: x + c.x, y: y + c.y }]));

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = Math.max(1.5, 1.5 * scale);
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

  const idleDotR = Math.max(2.2, size * 0.045);
  const activeDotR = Math.max(4.5, size * 0.082);
  const lineW = Math.max(2.4, size * 0.044);
  const arrowLen = Math.max(6 * scale, size * 0.13);

  // 1. Connecting lines + directional arrowheads
  if (points.length >= 2) {
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineW;

    for (let i = 0; i < points.length - 1; i++) {
      const a = byNum.get(points[i]);
      const b = byNum.get(points[i + 1]);
      if (!a || !b) continue;

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Arrowhead positioned clearly along segment before target dot
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > activeDotR * 2) {
        const angle = Math.atan2(dy, dx);
        const tipOffset = Math.min(dist * 0.62, dist - activeDotR - 2 * scale);
        const tipX = a.x + (dx / dist) * tipOffset;
        const tipY = a.y + (dy / dist) * tipOffset;

        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(
          tipX - arrowLen * Math.cos(angle - 0.52),
          tipY - arrowLen * Math.sin(angle - 0.52)
        );
        ctx.lineTo(
          tipX - arrowLen * Math.cos(angle + 0.52),
          tipY - arrowLen * Math.sin(angle + 0.52)
        );
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // 2. All 9 grid dots (idle rings vs solid active nodes + start double-ring)
  const activeSet = new Set(points);
  for (let n = 1; n <= 9; n++) {
    const pt = byNum.get(n);
    if (!pt) continue;
    const isStart = points[0] === n;
    const isActive = activeSet.has(n);

    if (isStart) {
      // Clear white buffer around start halo + bold outer ring + solid inner dot
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, activeDotR + Math.max(2.5, 2.5 * scale), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(1.8, 1.8 * scale);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, activeDotR + Math.max(2, 2 * scale), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, activeDotR * 0.72, 0, Math.PI * 2);
      ctx.fill();
    } else if (isActive) {
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, activeDotR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, idleDotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(1.4, 1.3 * scale);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Generates an inline SVG string for thermal HTML printing & screen cards
 * showing the 3x3 pattern dots, lines, start ring, and directional arrowheads.
 */
export function buildPatternLockSvg(
  rawPattern: string,
  sizePx = 56,
  strokeColor = '#000000'
): string {
  const points = parsePatternPoints(rawPattern);
  const coords = getPatternGridCoords(100, 0.18);
  const byNum = new Map(coords.map((c) => [c.num, c]));
  const activeSet = new Set(points);

  const linesAndArrows: string[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = byNum.get(points[i]);
    const b = byNum.get(points[i + 1]);
    if (!a || !b) continue;

    linesAndArrows.push(
      `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${strokeColor}" stroke-width="5.2" stroke-linecap="round" />`
    );

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 14) {
      const angle = Math.atan2(dy, dx);
      const arrowLen = 12.5;
      const tipOffset = Math.min(dist * 0.62, dist - 10);
      const tipX = a.x + (dx / dist) * tipOffset;
      const tipY = a.y + (dy / dist) * tipOffset;
      const p1x = tipX - arrowLen * Math.cos(angle - 0.52);
      const p1y = tipY - arrowLen * Math.sin(angle - 0.52);
      const p2x = tipX - arrowLen * Math.cos(angle + 0.52);
      const p2y = tipY - arrowLen * Math.sin(angle + 0.52);

      linesAndArrows.push(
        `<polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}" fill="${strokeColor}" />`
      );
    }
  }

  const dotsSvg = coords
    .map((pt) => {
      const isStart = points[0] === pt.num;
      const isActive = activeSet.has(pt.num);
      if (isStart) {
        return `<circle cx="${pt.x}" cy="${pt.y}" r="10.5" fill="#ffffff" stroke="${strokeColor}" stroke-width="2.8" /><circle cx="${pt.x}" cy="${pt.y}" r="5.5" fill="${strokeColor}" />`;
      }
      if (isActive) {
        return `<circle cx="${pt.x}" cy="${pt.y}" r="7.2" fill="${strokeColor}" />`;
      }
      return `<circle cx="${pt.x}" cy="${pt.y}" r="4.2" fill="#ffffff" stroke="${strokeColor}" stroke-width="2" />`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${sizePx}" height="${sizePx}" style="display:block; background:#ffffff; border:1.5px solid ${strokeColor}; direction:ltr;">${linesAndArrows.join('')}${dotsSvg}</svg>`;
}
