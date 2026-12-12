"use strict";
class Resizable {
  constructor(panel, axis, { read, update, commit, reset, collapse, reverse }) {
    const x = axis === "x";
    const edge = document.createElement("button");
    const name = panel.dataset.cardLabel;
    const size = () => panel.getBoundingClientRect()[x ? "width" : "height"];
    const sign = reverse ? -1 : 1;
    const point = e => x ? e.clientX : e.clientY;
    edge.type = "button";
    edge.className = "split-handle axis-" + axis + (reverse ? " reversed" : "");
    edge.setAttribute("role", "separator");
    edge.setAttribute("aria-orientation", x ? "vertical" : "horizontal");
    edge.setAttribute("aria-label", "Resize " + name + (x ? " width" : " height"));
    if (!panel.id) panel.id = "panel-" + panel.dataset.cardId;
    edge.setAttribute("aria-controls", panel.id);
    edge.title = edge.ariaLabel + " · Arrow keys to adjust · Double-click to reset";
    let drag = null, frame = 0, delta = 0;
    const apply = () => {
      frame = 0;
      if (drag) update(drag.pref, drag.size, delta);
    };
    edge.onpointerdown = e => {
      if (e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      drag = { start: point(e), size: size(), pref: read() }; delta = 0;
      edge.focus(); edge.setPointerCapture(e.pointerId); edge.classList.add("dragging");
    };
    edge.onpointermove = e => {
      if (!drag) return;
      delta = (point(e) - drag.start) * sign;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const end = e => {
      if (!drag) return;
      cancelAnimationFrame(frame); frame = 0;
      if (e.type === "pointercancel") update(drag.pref, drag.size, 0);
      else if (Math.abs(delta) > 1) {
        if (collapse && drag.size + delta < 36) collapse(); else apply();
      }
      drag = null; edge.classList.remove("dragging"); commit();
    };
    edge.onpointerup = edge.onpointercancel = end;
    edge.ondblclick = e => { e.stopPropagation(); reset(); };
    edge.onkeydown = e => {
      const change = x ? {ArrowLeft:-1, ArrowRight:1} : {ArrowUp:-1, ArrowDown:1};
      if (e.key === "Home") reset();
      else if (change[e.key]) {
        update(read(), size(), change[e.key] * sign * (e.shiftKey ? 48 : 16)); commit();
      } else return;
      e.preventDefault(); e.stopPropagation();
    };
    // Keep the hit target outside scrolling card content.
    const host = panel.closest("dialog") || document.querySelector(".phase");
    host.append(edge);
    Resizable.register(panel, edge, x, reverse);

    new ResizeObserver(() => {
      const limit = x ? window.innerWidth : window.innerHeight;
      edge.setAttribute("aria-valuemin", "0");
      edge.setAttribute("aria-valuemax", String(Math.round(Math.max(limit, size()))));
      edge.setAttribute("aria-valuenow", String(Math.round(size())));
      edge.setAttribute("aria-valuetext", Math.round(size()) + " pixels");
    }).observe(panel);
  }

  static entries = [];
  static register(panel, edge, x, reverse) {
    if (!this.entries.length) {
      let scheduled = false;
      const refresh = () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => { scheduled = false; this.position(); });
      };
      this.observer = new ResizeObserver(refresh);
      new MutationObserver(refresh).observe(document.querySelector(".phase"), {attributes:true});
      window.addEventListener("resize", refresh);
      document.addEventListener("scroll", refresh, true);
    }
    this.entries.push({panel, edge, x, reverse});
    this.observer.observe(panel);
  }
  static position() {
    const rects = new Map([...document.querySelectorAll("[data-card-id]")].map(panel => [panel,panel.getBoundingClientRect()]));
    const updates = this.entries.map(({panel,edge,x,reverse}) => {
      const r = rects.get(panel);
      if (!r || !r.width || !r.height) return [edge];
      const mid = x ? r.top+r.height/2 : r.left+r.width/2;
      const start = x ? (reverse ? r.left : r.right) : r.bottom;
      let gap = Infinity;
      for (const [other,box] of rects) {
        if (other === panel || !box.width || !box.height || other.closest("dialog") !== panel.closest("dialog")) continue;
        if (x ? mid < box.top || mid > box.bottom : mid < box.left || mid > box.right) continue;
        const dist = x ? (reverse ? start-box.right : box.left-start) : box.top-start;
        if (dist >= 0 && dist < gap) gap = dist;
      }
      if (panel.dataset.localPane && x) gap = 8;
      if (panel.dataset.cardId === "ytQueue" && x && r.left > 100) gap = 10;
      if (gap > 30) return [edge];
      const line = start + (reverse ? -1 : 1)*gap/2;
      return [edge,x ? line : mid,x ? mid : line];
    });
    for (const [edge,left,top] of updates) {
      edge.hidden = left === undefined;
      if (!edge.hidden) { edge.style.left = left+"px"; edge.style.top = top+"px"; }
    }
  }
}
