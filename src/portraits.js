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
  // A rendered grid can include hundreds of offscreen cards. Observe the
  // actual image elements again after each search, including reused nodes.
  const visible = new Map();
  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(
          (changes) => {
            for (const { target, isIntersecting } of changes) {
              visible.delete(target);
              const entry = byUrl.get(target.getAttribute("src"));
              if (isIntersecting && entry?.small && !entry.blob) {
                visible.set(target, entry);
                request(entry);
              }
            }
          },
          { rootMargin: "100px" },
        );
  function request(entry) {
    if (!entry.pending && !entry.blob && !(Date.now() < entry.retryAt))
      schedule(entry);
  }
  function schedule(entry) {
    entry.pending = new Promise((resolve) => {
      queue.push(async () => {
        let url;
        try {
          if (
            observer &&
            entry.small &&
            !entry.forced &&
            !Array.from(visible.values()).includes(entry)
          )
            return;
          const raw = await read(entry.imageId, entry.small);
          let blob;
          if (raw instanceof Blob) blob = raw;
          else {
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
            blob = new Blob([bytes], { type: "image/" + type });
          }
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
          entry.forced = false;
          entry.pending = null;
          resolve();
        }
      });
    });
    pump();
  }
  return {
    observe(root) {
      if (!observer) return;
      observer.disconnect();
      visible.clear();
      for (const img of root.querySelectorAll('img[src^="blob:"]')) {
        const entry = byUrl.get(img.getAttribute("src"));
        if (entry?.small && !entry.blob) observer.observe(img);
      }
    },
    picture(imageId, small = false) {
      if (!imageId) return fallback;
      const key = (small ? "sm:" : "full:") + imageId;
      if (!entries.has(key)) {
        const entry = { imageId, small, url: URL.createObjectURL(placeholder) };
        entries.set(key, entry);
        byUrl.set(entry.url, entry);
      }
      const entry = entries.get(key);
      if (!small || !observer) request(entry);
      return entry.url;
    },
    async response(url) {
      const entry = byUrl.get(url);
      if (!entry) return null;
      if (!entry.blob) {
        entry.forced = true;
        request(entry);
      }
      await entry.pending;
      return entry.blob
        ? new Response(entry.blob)
        : new Response(null, { status: 404 });
    },
  };
}
