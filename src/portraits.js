// Decode away from the visible DOM. A unique placeholder lets us update only
// elements still displaying this portrait, even after navigation or filtering.
export function createPortraits(read) {
  const entries = new Map(),
    byUrl = new Map(),
    queue = [];
  let running = 0;
  const placeholder = new Blob(
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="150"><rect width="120" height="150" fill="#253045"/><circle cx="60" cy="52" r="26" fill="#8695ab"/><path fill="#8695ab" d="M9 150a51 60 0 0 1 102 0"/></svg>',
    ],
    { type: "image/svg+xml" },
  );
  const fallback = URL.createObjectURL(placeholder);
  function pump() {
    while (running < 4 && queue.length) {
      const job = queue.shift();
      running++;
      job().finally(() => {
        running--;
        pump();
      });
    }
  }
  function schedule(imageId, entry) {
    entry.pending = new Promise((resolve) => {
      queue.push(async () => {
        let url;
        try {
          const raw = await read(imageId);
          const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
          const type = raw.startsWith("/9j")
            ? "jpeg"
            : raw.startsWith("UklG")
              ? "webp"
              : raw.startsWith("R0lG")
                ? "gif"
                : String.fromCharCode(...bytes.subarray(4, 12)) === "ftypavif"
                  ? "avif"
                  : "png";
          const blob = new Blob([bytes], { type: "image/" + type });
          url = URL.createObjectURL(blob);
          const img = new Image();
          img.src = url;
          await img.decode();
          const old = entry.url;
          entry.blob = blob;
          entry.url = url;
          byUrl.set(url, entry);
          for (const el of document.querySelectorAll(
            '[src="' +
              old +
              '"],[data-src="' +
              old +
              '"],[style*="' +
              old +
              '"]',
          )) {
            for (const key of ["src", "data-src", "style"]) {
              const value = el.getAttribute(key);
              if (value?.includes(old))
                el.setAttribute(key, value.replaceAll(old, url));
            }
          }
          window.dispatchEvent(
            new CustomEvent("mundi-portrait-ready", { detail: { old, url } }),
          );
          URL.revokeObjectURL(old);
        } catch (error) {
          if (url) URL.revokeObjectURL(url);
          entry.retryAt = Date.now() + 10000;
          console.warn("Mundi portrait unavailable", error);
        } finally {
          entry.pending = null;
          resolve();
        }
      });
    });
    pump();
  }
  return {
    picture(imageId) {
      if (!imageId) return fallback;
      if (!entries.has(imageId)) {
        const entry = { url: URL.createObjectURL(placeholder) };
        entries.set(imageId, entry);
        byUrl.set(entry.url, entry);
      }
      const entry = entries.get(imageId);
      if (!entry.pending && !entry.blob && !(Date.now() < entry.retryAt))
        schedule(imageId, entry);
      return entry.url;
    },
    async response(url) {
      const entry = byUrl.get(url);
      if (!entry) return null;
      await entry.pending;
      return entry.blob
        ? new Response(entry.blob)
        : new Response(null, { status: 404 });
    },
  };
}
