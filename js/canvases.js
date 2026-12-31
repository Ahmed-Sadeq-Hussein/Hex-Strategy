/* Pictures that are painted once and then used over and over: sprites, effects and map floors.
   A browser normally keeps canvases on the graphics card and may wipe them all, for example when the laptop wakes up or the
   graphics driver restarts. Nothing painted these again, so tokens turned into blank discs. `willReadFrequently` keeps them in
   ordinary memory, where they survive. The canvas on screen is still wiped, so whoever draws it asks to hear about that. */
const Canvases = (() => {
  function make(w, h, data) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const cx = c.getContext("2d", { willReadFrequently: true });
    if (data) cx.putImageData(new ImageData(data, w, h), 0, 0); return c;
  }
  /* Draws again once the browser gives a wiped canvas back. */
  const onReset = (cv, draw) => cv.addEventListener("contextrestored", () => { if (cv.isConnected) draw(); });
  return { make, onReset };
})();
