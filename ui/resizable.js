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
    panel.append(edge);
    new ResizeObserver(() => {
      const limit = x ? window.innerWidth : window.innerHeight;
      edge.setAttribute("aria-valuemin", "0");
      edge.setAttribute("aria-valuemax", String(Math.round(Math.max(limit, size()))));
      edge.setAttribute("aria-valuenow", String(Math.round(size())));
      edge.setAttribute("aria-valuetext", Math.round(size()) + " pixels");
    }).observe(panel);
  }
}
