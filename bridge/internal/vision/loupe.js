// A magnifier beside the cursor over an image, with a crosshair where a click lands, and nothing
// else drawn on it, so a dart's tip stays visible. The mouse wheel zooms 2–12×. Also the toggle that
// hides the marks drawn over the images (h, or a button with id hidemarks): clicks still land.
(() => {
  const SIZE = 240;
  const l = document.createElement('canvas');
  l.width = l.height = SIZE;
  l.style.cssText = `position:fixed;width:${SIZE}px;height:${SIZE}px;border:2px solid #ffca28;border-radius:8px;background:#000;display:none;pointer-events:none;z-index:10`;
  document.body.appendChild(l);
  let zoom = 4, at = null;

  function draw() {
    if (!at) return;
    const { img, cv, e } = at, g = l.getContext('2d'), s = SIZE / zoom;
    if (!img.naturalWidth) return;
    const x = (e.offsetX / cv.clientWidth) * img.naturalWidth, y = (e.offsetY / cv.clientHeight) * img.naturalHeight;
    // Beside the cursor, on the other side near the window's edges
    l.style.left = `${e.clientX + 24 + SIZE > innerWidth ? e.clientX - 24 - SIZE : e.clientX + 24}px`;
    l.style.top = `${e.clientY + 24 + SIZE > innerHeight ? e.clientY - 24 - SIZE : e.clientY + 24}px`;
    l.style.display = 'block';
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000';
    g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(img, x - s / 2, y - s / 2, s, s, 0, 0, SIZE, SIZE);
    g.strokeStyle = '#ff4081';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(SIZE / 2 - 14, SIZE / 2); g.lineTo(SIZE / 2 - 3, SIZE / 2);
    g.moveTo(SIZE / 2 + 3, SIZE / 2); g.lineTo(SIZE / 2 + 14, SIZE / 2);
    g.moveTo(SIZE / 2, SIZE / 2 - 14); g.lineTo(SIZE / 2, SIZE / 2 - 3);
    g.moveTo(SIZE / 2, SIZE / 2 + 3); g.lineTo(SIZE / 2, SIZE / 2 + 14);
    g.stroke();
    g.fillStyle = '#ffca28';
    g.font = '12px system-ui';
    g.fillText(`${Math.round(zoom * 10) / 10}× · wheel to zoom`, 6, SIZE - 6);
  }

  const toggleMarks = () => {
    const hidden = document.body.classList.toggle('nomarks');
    const button = document.getElementById('hidemarks');
    if (button) button.textContent = hidden ? 'Show marks' : 'Hide marks';
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'h' && e.target.tagName !== 'INPUT') toggleMarks();
  });
  const style = document.createElement('style');
  style.textContent = 'body.nomarks .view canvas { opacity: 0 }';
  document.head.appendChild(style);
  addEventListener('DOMContentLoaded', () => document.getElementById('hidemarks')?.addEventListener('click', toggleMarks));

  window.attachLoupe = (img, cv) => {
    cv.addEventListener('mousemove', (e) => { at = { img, cv, e }; draw(); });
    cv.addEventListener('mouseleave', () => { at = null; l.style.display = 'none'; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.min(12, Math.max(2, zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
      draw();
    }, { passive: false });
    img.addEventListener('load', draw); // the live frames refresh under the cursor
  };
})();
