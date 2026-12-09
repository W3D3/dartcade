// Zoom in place for the images people click on: the wheel zooms a .view (holding a .zoom with the
// image and its overlay canvas) around the cursor, 1–8×, dragging pans it, and a drag is no click.
// Zoomed, the same mouse movement crosses far fewer of the image's pixels, so a tip is easy to hit.
// Also the toggle that hides the marks drawn over the images (h, or a button with id hidemarks).
(() => {
  // The canvas pixel under the event, through any zoom (the canvas has the image's pixel size)
  window.pixelOf = (e, cv) => {
    const r = cv.getBoundingClientRect();
    return { X: ((e.clientX - r.left) / r.width) * cv.width, Y: ((e.clientY - r.top) / r.height) * cv.height };
  };
  // How far the view holding el is zoomed, for drawing lines that stay thin
  window.zoomOf = (el) => +(el.closest('.view')?.dataset.zoom ?? 1);

  window.attachZoom = (view, redraw) => {
    const inner = view.querySelector('.zoom');
    let s = 1, tx = 0, ty = 0, drag = null, dragged = false;
    const apply = () => {
      const w = view.clientWidth, h = inner.offsetHeight;
      tx = Math.min(0, Math.max(w - w * s, tx));
      ty = Math.min(0, Math.max(h - h * s, ty));
      inner.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
      view.dataset.zoom = s;
      redraw?.();
    };
    view.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = view.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
      const next = Math.min(8, Math.max(1, s * (e.deltaY < 0 ? 1.25 : 0.8)));
      tx = cx - ((cx - tx) * next) / s;
      ty = cy - ((cy - ty) * next) / s;
      s = next;
      apply();
    }, { passive: false });
    view.addEventListener('mousedown', (e) => {
      if (s > 1 && e.button === 0) { drag = { x: e.clientX, y: e.clientY, tx, ty }; dragged = false; }
    });
    addEventListener('mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) dragged = true;
      if (dragged) { tx = drag.tx + dx; ty = drag.ty + dy; apply(); }
    });
    addEventListener('mouseup', () => { drag = null; });
    view.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); dragged = false; } }, true);
  };

  const toggleMarks = () => {
    const hidden = document.body.classList.toggle('nomarks');
    const button = document.getElementById('hidemarks');
    if (button) button.textContent = hidden ? 'Show marks' : 'Hide marks';
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'h' && e.target.tagName !== 'INPUT') toggleMarks();
  });
  const style = document.createElement('style');
  style.textContent = `body.nomarks .view canvas { opacity: 0 }
    .view { overflow: hidden } .view .zoom { position: relative; transform-origin: 0 0 }
    .wide { grid-column: 1 / -1 } button.widen { padding: 2px 7px }`;
  document.head.appendChild(style);
  addEventListener('DOMContentLoaded', () => document.getElementById('hidemarks')?.addEventListener('click', toggleMarks));
})();
