/**
 * Generates a 4:5 (1080x1350) clean snapshot card directly from the live WebGL canvas
 * and shares it via the Web Share API (mobile) or downloads it as PNG (desktop).
 */
export class ShareCardGenerator {
  constructor() {
    this._canvas = document.createElement('canvas');
    this._canvas.width = 1080;
    this._canvas.height = 1350;
    this._ctx = this._canvas.getContext('2d');
  }

  /**
   * Synchronously capture the rendered WebGL canvas immediately after a frame renders.
   * Returns a Promise<Blob>.
   */
  captureBlob(webglCanvas, stats) {
    const W = this._canvas.width;
    const H = this._canvas.height;
    const ctx = this._ctx;

    // 1. Cover-crop live 3D frame onto 1080x1350 canvas
    const srcW = webglCanvas.width;
    const srcH = webglCanvas.height;
    const srcAspect = srcW / Math.max(1, srcH);
    const dstAspect = W / H;

    let sx = 0, sy = 0, sw = srcW, sh = srcH;
    if (srcAspect > dstAspect) {
      sw = srcH * dstAspect;
      sx = (srcW - sw) * 0.5;
    } else {
      sh = srcW / dstAspect;
      sy = (srcH - sh) * 0.5;
    }

    ctx.fillStyle = '#18141f';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(webglCanvas, sx, sy, sw, sh, 0, 0, W, H);

    // 2. Subtle top & bottom scrims for crisp legibility
    const topGrad = ctx.createLinearGradient(0, 0, 0, 180);
    topGrad.addColorStop(0, 'rgba(14, 12, 22, 0.32)');
    topGrad.addColorStop(1, 'rgba(14, 12, 22, 0.0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 180);

    const botGrad = ctx.createLinearGradient(0, H - 460, 0, H);
    botGrad.addColorStop(0, 'rgba(12, 10, 18, 0.0)');
    botGrad.addColorStop(0.55, 'rgba(12, 10, 18, 0.58)');
    botGrad.addColorStop(1, 'rgba(10, 8, 16, 0.86)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 460, W, 460);

    // 3. Minimal functional run metrics
    const padX = 68;
    const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

    const distStr = `${stats.distanceKm.toFixed(2)}`;
    const speedStr = `${stats.speedKmh.toFixed(1)} km/h`;
    const timeStr = this._formatDuration(stats.elapsedSec);
    const zoneStr = stats.zoneName || 'Spruce Forest';

    // Thin warm accent hairline
    ctx.fillStyle = 'rgba(255, 196, 146, 0.85)';
    ctx.fillRect(padX, H - 292, 48, 4);

    // Primary distance figure
    ctx.fillStyle = '#fff5ec';
    ctx.font = `700 108px ${fontFamily}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(distStr, padX, H - 172);

    const numWidth = ctx.measureText(distStr).width;
    ctx.fillStyle = 'rgba(255, 226, 200, 0.85)';
    ctx.font = `500 42px ${fontFamily}`;
    ctx.fillText('km', padX + numWidth + 14, H - 176);

    // Secondary metrics line
    ctx.fillStyle = 'rgba(255, 240, 226, 0.9)';
    ctx.font = `500 32px ${fontFamily}`;
    ctx.fillText(`${speedStr}  ·  ${timeStr}  ·  ${zoneStr}`, padX, H - 108);

    // Footer link
    ctx.fillStyle = 'rgba(255, 210, 174, 0.72)';
    ctx.font = `500 24px ${fontFamily}`;
    ctx.fillText('acidsound.github.io/infrun', padX, H - 56);

    return new Promise((resolve, reject) => {
      this._canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Failed to encode snapshot'))),
        'image/png'
      );
    });
  }

  async shareOrDownload(blob, stats) {
    const filename = `trail-run-${stats.distanceKm.toFixed(2)}km.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'WebXR Sunset Trail Runner',
          text: `${stats.distanceKm.toFixed(2)} km · ${stats.speedKmh.toFixed(1)} km/h — ${stats.zoneName}\nhttps://acidsound.github.io/infrun/`,
        });
        return 'shared';
      } catch (err) {
        if (err?.name === 'AbortError') return 'cancelled';
        // Fall back to download
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  }

  _formatDuration(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
}
