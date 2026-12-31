/* A picture for every creature and character: your own if you added one, otherwise the drawn one.
   The drawings are original. draw.js holds the shapes and portraits.js says which one each creature gets.
   There are two styles, portraits and pixel sprites (sprites.js). A creature with no sprite yet keeps its portrait. */
const Art = (() => {
  const SIZE = 128, bare = n => String(n || "").replace(/\s*\(.*?\)/g, "").replace(/ \d+$/, "").trim(), low = x => String(x || "").toLowerCase();
  const find = name => Portraits.LIST.find(([r]) => r.test(bare(name)));
  /* What decides the picture. Characters go by race and class, creatures by name, and unknown ones by type. */
  function kind(s) {
    const cls = s.level && Object.keys(Portraits.DRESS).find(c => low(s.cls).includes(c));
    if (cls) return "pc:" + low(s.race) + ":" + cls + (s.look ? ":" + s.look : "");
    if (find(s.name)) return "name:" + bare(s.name);
    return "type:" + (Object.keys(Portraits.TYPE).find(t => low(s.type).includes(t)) || "humanoid");
  }
  const made = new Map();
  /* The drawing for a sheet, or for as much of one as is known: { id, name, type, race, cls, level }. */
  function drawing(s) {
    const k = kind(s);
    if (!made.has(k)) {
      const [how, a, cls] = k.split(":"), body = how === "pc" ? Portraits.pc(a, cls) : how === "name" ? find(a)[1](a) : Portraits.TYPE[a]();
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${body}</svg>`;
      made.set(k, { kind: k, svg, url: "data:image/svg+xml," + encodeURIComponent(svg), img: null });
    }
    return made.get(k);
  }

  /* The sprite for a sheet, or null. Frames are painted once and kept: `whole` is the body and `url` the head, for lists. */
  let style = "portrait"; const sprites = new Map(), refs = [];
  function sprite(s) {
    const k = kind(s); if (sprites.has(k)) return sprites.get(k);
    const [how, a, cls, look] = k.split(":"), draw = how === "pc" ? Sprites.pc(a, cls, look) : how === "name" ? Sprites.find(a) : null, n = Sprites.N; let out = null;
    if (draw) {
      const sheet = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }, frames = [0, 1, 2, 3].map(f => { const c = sheet(n, n); c.getContext("2d").putImageData(new ImageData(draw(f), n, n), 0, 0); return c; });
      const [x, y, w] = how === "pc" ? Sprites.pcHead(a) : Sprites.head(a), c = sheet(w * 2, w * 2), cx = c.getContext("2d"); cx.imageSmoothingEnabled = false; cx.drawImage(frames[0], x, y, w, w, 0, 0, w * 2, w * 2);
      out = { kind: k, frames, head: c, url: c.toDataURL(), whole: frames[0].toDataURL() };
    }
    sprites.set(k, out); return out;
  }
  const pixel = s => style === "pixel" && !pic(s.id) ? sprite(s) : null;
  const src = (s, whole) => { const p = pic(s.id), q = pixel(s); return p ? p.url : q ? (whole ? q.whole : q.url) : drawing(s).url; };
  /* Changes the style and every picture already on the page. The maps redraw themselves when they hear "artstyle". */
  function use(name) {
    style = name === "pixel" ? "pixel" : "portrait"; if (typeof document === "undefined") return;
    for (const i of document.querySelectorAll("img[data-art]")) { const [s, whole] = refs[i.dataset.art]; i.src = src(s, whole); i.classList.toggle("px", !!pixel(s)); }
    dispatchEvent(new Event("artstyle"));
  }

  /* Your own pictures. They are kept in this browser, apart from the sheet, so they never travel in a link or a download. */
  const SAFE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/, own = new Map();
  const key = id => String(id || "").split("+")[0];
  function put(id, url) { if (!url || !SAFE.test(url)) { own.delete(key(id)); return; } const img = new Image(); img.src = url; own.set(key(id), { url, img }); }
  const load = all => { own.clear(); for (const [id, url] of Object.entries(all && typeof all === "object" ? all : {})) put(id, url); };
  const all = () => Object.fromEntries([...own].map(([id, p]) => [id, p.url]));
  const pic = id => own.get(key(id)) || null;
  /* Cuts the middle square out of a picture file and shrinks it. */
  async function shrink(file, size = 160) {
    const url = URL.createObjectURL(file), img = new Image();
    try {
      img.src = url; try { await img.decode(); } catch (e) { throw new Error("That file is not a picture this browser can open."); }
      const w = img.naturalWidth || size, h = img.naturalHeight || size, m = Math.min(w, h), c = document.createElement("canvas"); c.width = c.height = size;
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, (w - m) / 2, (h - m) / 2, m, m, 0, 0, size, size); return c.toDataURL("image/webp", 0.85);
    } finally { URL.revokeObjectURL(url); }
  }

  const seen = new Map(), face = (s, whole) => { const who = { id: s.id, name: s.name, type: s.type, race: s.race, cls: s.cls, level: s.level, look: s.look }, k = JSON.stringify([who, !!whole]); if (!seen.has(k)) { seen.set(k, refs.length); refs.push([who, !!whole]); } return `<img data-art="${seen.get(k)}" class="${pixel(s) ? "px" : ""}" src="${src(s, whole)}" alt="">`; };
  const token = (s, foe, more) => `<span class="tok ${foe ? "enemy" : ""} ${more || ""}" aria-hidden="true">${face(s, /large/.test(more || ""))}</span>`;
  const mini = s => `<span class="mini" aria-hidden="true">${face(s)}</span>`;

  /* On the map: the picture inside a token of radius r, and the number that tells it from others of its kind. */
  const PALE = "#dfe8f4";
  function paint(cx, s, name, x, y, r, ink, paper, again, frame = 0) {
    const q = pixel(s); if (q) { body(cx, q, frame, x, y, r); return badge(cx, name, x, y, r, ink, paper); }
    const p = pic(s.id) || drawing(s);
    if (!p.img) { p.img = new Image(); p.img.src = p.url; }
    cx.save(); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = PALE; cx.fill();
    if (p.img.complete && p.img.naturalWidth) { cx.clip(); cx.imageSmoothingQuality = "high"; cx.drawImage(p.img, x - r, y - r, r * 2, r * 2); }
    else if (!p.img.complete && again) p.img.addEventListener("load", again, { once: true });
    cx.restore(); badge(cx, name, x, y, r, ink, paper);
  }
  /* A sprite stands on its token and rises a little above it. Whole pixels stay sharp when large and are blended when small. */
  function body(cx, q, frame, x, y, r) {
    cx.save(); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = PALE; cx.fill(); const w = Math.max(r * 2.3, Math.min(r * 3.1, 42)), real = w * cx.getTransform().a, seen = real * (cx.canvas.clientWidth || cx.canvas.width) / cx.canvas.width;   // seen: its width on the screen, as the page may shrink the map
    cx.imageSmoothingEnabled = real < Sprites.N * 1.5; cx.imageSmoothingQuality = "high";
    if (seen < 30) { cx.clip(); cx.drawImage(q.head, x - r, y - r, r * 2, r * 2); }   // too small for a whole body, so show the head
    else cx.drawImage(q.frames[frame % 4], x - w / 2, y + r * 1.12 - w, w, w); cx.restore();
  }
  function badge(cx, name, x, y, r, ink, paper) {
    const n = (String(name).match(/ (\d+)$/) || [])[1];
    if (n && r > 7) {
      const q = Math.max(6.5, Math.min(11, r * 0.46)), bx = x + r * 0.82, by = y + r * 0.78;
      cx.fillStyle = paper; cx.strokeStyle = ink; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(bx, by, q, 0, 7); cx.fill(); cx.stroke();
      cx.fillStyle = ink; cx.font = `700 ${q * (n.length > 1 ? 1.15 : 1.45)}px ${Board.css("--head")}`; cx.textAlign = "center"; cx.textBaseline = "middle"; cx.fillText(n, bx, by + 0.5);
    }
  }
  return { find, kind, drawing, sprite, use, style: () => style, put, load, all, pic, shrink, token, mini, paint, SAFE };
})();
