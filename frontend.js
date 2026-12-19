import media from "./dist/media.txt";
import html from "./dist/game.html";
export function setup(ctx) {
  const tab = ctx.ui.registerDrawerTab({
    id: "play",
    title: "Mundi",
    shortName: "Mundi",
    keywords: ["world", "game", "rpg"],
    iconSvg:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="5" ry="10"/><path d="M2 12h20"/></svg>',
  });
  const box = document.createElement("div");
  box.style.cssText = "padding:20px;line-height:1.6";
  box.innerHTML =
    '<h2>Mundi</h2><p>Explore a world or build your own. Games save privately in Mundi. Dialogue uses your active Lumiverse connection.</p><button style="padding:10px 20px;border-radius:10px;cursor:pointer">Play Mundi</button><p role="status"></p>';
  tab.root.append(box);
  let frame,
    ready = false;
  const status = box.lastChild;
  const off = ctx.onBackendMessage((p) => {
    if (p?.request) frame?.postMessage(p);
  });
  function launch() {
    if (frame) {
      frame.element.style.display = "block";
      frame.element.style.visibility = "hidden";
      if (ready) frame.postMessage({ open: true });
      return;
    }
    status.textContent = "Opening Mundi…";
    frame = ctx.dom.createSandboxFrame({ html, autoResize: false });
    const el = frame.element;
    el.style.cssText =
      "visibility:hidden;position:fixed;inset:0;width:100%;height:100dvh!important;max-height:none;z-index:2147483640;border:0;background:#101522";
    frame.onMessage((p) => {
      if (p?.painted) {
        el.style.visibility = "visible";
        status.textContent = "";
      }
      if (p?.resources) frame.postMessage({ media });
      if (p?.request) ctx.sendToBackend(p);
      if (p?.ready) {
        ready = true;
        status.textContent = "";
        frame.postMessage({ open: true });
      }
      if (p?.close) {
        el.style.display = "none";
        status.textContent = p.error || "Game closed.";
        if (!ready) {
          frame.destroy();
          frame = null;
        }
      }
    });
    document.body.append(el);
  }
  box.querySelector("button").onclick = launch;
  return () => {
    off();
    frame?.destroy();
    tab.destroy();
  };
}
