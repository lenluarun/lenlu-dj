import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const pack = new URL("../LenluDJ_DeckPro_Resources/", import.meta.url);
const attachedPack = new URL("../public/assets/aistudio/components_780e9e84.txt", import.meta.url);

const sections = readFileSync(new URL("compoents.txt", pack), "utf8")
  .split(/^\s*={5,}\s*$/m)
  .map((s) => s.trim())
  .filter(Boolean);

const attachedSections = readFileSync(attachedPack, "utf8")
  .split(/^\s*={5,}\s*$/m)
  .map((s) => s.trim())
  .filter(Boolean);

const parts = {};
for (const section of sections.filter((s) => s.includes("From Uiverse.io by"))) {
  const credit = section.match(/From Uiverse.io by [^\n]+\nMIT License[^\n]+/)[0];
  const author = credit.match(/ by (\S+)/)[1];
  const block = (lang) => section.split("```" + lang)[1].split("```")[0].trim();
  parts[author] = { html: block("html"), css: "/* " + credit + " */\n" + block("css") };
}

const fader = sections.find((s) => s.includes("class DJFader"));

// Patch ScrollProgressOutline so clicking a row emits onSelect(row)
const outlineClean = attachedSections[1]
  .replace(
    "const row = rowAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY)\r\n        if (row < 0 || !g.N) return",
    "const row = rowAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY)\n        if (row < 0 || !g.N) return\n        propsRef.current.onSelect?.(row)"
  )
  .replace(
    "const row = rowAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY)\n        if (row < 0 || !g.N) return",
    "const row = rowAt(e.nativeEvent.offsetX, e.nativeEvent.offsetY)\n        if (row < 0 || !g.N) return\n        propsRef.current.onSelect?.(row)"
  );

// Patch GooeyDeleteConfirm so demo=false works cleanly as a real interactive 2-step confirm button
let gooeyCode = attachedSections[3]
  .replace(
    "advanced: props.advanced,\r\n    }",
    "advanced: props.advanced,\n        demo: props.demo ?? true,\n        onConfirm: props.onConfirm,\n        onCancel: props.onCancel,\n    }"
  )
  .replace(
    "advanced: props.advanced,\n    }",
    "advanced: props.advanced,\n        demo: props.demo ?? true,\n        onConfirm: props.onConfirm,\n        onCancel: props.onCancel,\n    }"
  )
  .replace('mode: "demo",', 'mode: (props.demo ?? true) ? "demo" : "live",')
  .replace("pa: 1,\r\n            pb: 1,", "pa: (props.demo ?? true) ? 1 : 0,\n            pb: (props.demo ?? true) ? 1 : 0,")
  .replace("pa: 1,\n            pb: 1,", "pa: (props.demo ?? true) ? 1 : 0,\n            pb: (props.demo ?? true) ? 1 : 0,")
  .replace(
    "live: { open: true, u: 1, fa: 1, fb: 1 },",
    "live: (props.demo ?? true) ? { open: true, u: 1, fa: 1, fb: 1 } : { open: false, u: 1, fa: 0, fb: 0 },"
  )
  .replace(
    'if (!sim.live.open && hit === "A") startTween(true)\r\n            else if (sim.live.open) startTween(false)',
    'if (!sim.live.open && hit === "A") startTween(true)\n            else if (sim.live.open) { if (hit === "A") propsRef.current.onConfirm?.(); else if (hit === "B") propsRef.current.onCancel?.(); startTween(false); }'
  )
  .replace(
    'if (!sim.live.open && hit === "A") startTween(true)\n            else if (sim.live.open) startTween(false)',
    'if (!sim.live.open && hit === "A") startTween(true)\n            else if (sim.live.open) { if (hit === "A") propsRef.current.onConfirm?.(); else if (hit === "B") propsRef.current.onCancel?.(); startTween(false); }'
  )
  .replace("sim.idle > adv.resumeMs &&", "(p.demo ?? true) && sim.idle > adv.resumeMs &&");

// Patch MirrorFlipCarousel: support up to 32 tracks, card-change events, and vertical drag-to-deck handoff
let carouselPatched = sections[2]
  .replace(
    "const cards = Math.max(4, Math.min(8, srcs.length))\n    const items = srcs.length ? Math.min(8, srcs.length) : 4",
    "const cards = Math.max(4, Math.min(32, srcs.length))\n    const items = srcs.length ? Math.min(32, srcs.length) : 4"
  )
  .replace(
    "const cards = Math.max(4, Math.min(8, srcs.length))\r\n    const items = srcs.length ? Math.min(8, srcs.length) : 4",
    "const cards = Math.max(4, Math.min(32, srcs.length))\n    const items = srcs.length ? Math.min(32, srcs.length) : 4"
  )
  .replace("const N = Math.max(4, Math.min(8, list.length))", "const N = Math.max(4, Math.min(32, list.length))")
  .replace(
    "if (at !== s.card) {\r\n                s.card = at\r\n                setCard(at)\r\n            }",
    "if (at !== s.card) {\n                s.card = at\n                setCard(at)\n                propsRef.current.onCardChange?.(at)\n            }"
  )
  .replace(
    "if (at !== s.card) {\n                s.card = at\n                setCard(at)\n            }",
    "if (at !== s.card) {\n                s.card = at\n                setCard(at)\n                propsRef.current.onCardChange?.(at)\n            }"
  )
  .replace("dragX: 0,", "dragX: 0,\n        dragY: 0,")
  .replace("s.dragX = e.clientX", "s.dragX = e.clientX\n            s.dragY = e.clientY")
  .replace(
    "const dx = e.clientX - s.dragX\r\n            s.dragMoved = Math.max(s.dragMoved, Math.abs(dx))",
    "const dx = e.clientX - s.dragX\n            const dy = e.clientY - s.dragY\n            if (dy < -28 && Math.abs(dy) > Math.abs(dx) * 1.25 && propsRef.current.onDragToDeck) {\n                window.removeEventListener(\"pointermove\", onMove)\n                window.removeEventListener(\"pointerup\", onUp)\n                window.removeEventListener(\"pointercancel\", onUp)\n                s.dragging = false\n                root.style.cursor = \"grab\"\n                propsRef.current.onDragToDeck(s.card, e)\n                return\n            }\n            s.dragMoved = Math.max(s.dragMoved, Math.abs(dx))"
  )
  .replace(
    "const dx = e.clientX - s.dragX\n            s.dragMoved = Math.max(s.dragMoved, Math.abs(dx))",
    "const dx = e.clientX - s.dragX\n            const dy = e.clientY - s.dragY\n            if (dy < -28 && Math.abs(dy) > Math.abs(dx) * 1.25 && propsRef.current.onDragToDeck) {\n                window.removeEventListener(\"pointermove\", onMove)\n                window.removeEventListener(\"pointerup\", onUp)\n                window.removeEventListener(\"pointercancel\", onUp)\n                s.dragging = false\n                root.style.cursor = \"grab\"\n                propsRef.current.onDragToDeck(s.card, e)\n                return\n            }\n            s.dragMoved = Math.max(s.dragMoved, Math.abs(dx))"
  )
  .replace(
    "const onKeyDown = (e: React.KeyboardEvent) => {",
    "useEffect(() => {\n        if (typeof props.targetCard === \"number\" && props.targetCard >= 0 && items > 0) {\n            const target = props.targetCard % items\n            if (target !== (simRef.current.card % items)) goTo(target)\n        }\n    }, [props.targetCard, items])\n\n    const onKeyDown = (e: React.KeyboardEvent) => {"
  );

const modules = {
  Chips: sections[0],
  Shuttle: sections[1],
  Carousel: carouselPatched,
  QRCode: attachedSections[0],
  Outline: outlineClean,
  MorphCard: attachedSections[2],
  GooeyDelete: gooeyCode,
};

await build({
  absWorkingDir: dir,
  entryPoints: ["controls.jsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  outfile: "../ui/deckpro-controls.js",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "resource-pack",
      setup(b) {
        b.onResolve({ filter: /^pack:/ }, (args) => ({
          path: args.path.slice(5),
          namespace: "pack",
        }));
        b.onLoad({ filter: /.*/, namespace: "pack" }, ({ path }) => {
          if (path === "elements") {
            return { contents: JSON.stringify(parts), loader: "json" };
          }
          if (path === "fader") {
            return {
              contents:
                "export " +
                fader.slice(
                  fader.indexOf("class DJFader"),
                  fader.indexOf("const out =")
                ),
              loader: "js",
            };
          }
          return { contents: modules[path], loader: "tsx", resolveDir: dir };
        });
      },
    },
  ],
});
