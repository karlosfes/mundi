import sharp from "sharp";
import { build } from "esbuild";
import fs from "node:fs";
const read = (f) => fs.readFileSync(f, "utf8");
fs.mkdirSync("dist", { recursive: true });
const game = await build({
  entryPoints: [process.env.MUNDI_TEST ? "smoke.ts" : "src/index.ts"],
  bundle: true,
  write: false,
  format: "iife",
  minify: true,
  define: { "import.meta.url": '"https://mundi.invalid/"' },
});
const media = {};
for (const dir of ["assets", "worlds"]) {
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    const path = dir + "/" + f;
    if (fs.statSync(path).isDirectory()) continue;
    const ext = path.split(".").pop();
    if (ext === "json") media[path] = JSON.parse(read(path));
    else if (process.env.MUNDI_TEST && process.env.TINY && ext !== "mp3")
      media[path] =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    else if (["jpg", "png", "webp"].includes(ext)) {
      const buf = await sharp(path)
        .resize({
          width: 1600,
          height: 1600,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 81 })
        .toBuffer();
      media[path] = "data:image/webp;base64," + buf.toString("base64");
    } else if (ext !== "txt")
      media[path] =
        "data:" +
        {
          jpg: "image/jpeg",
          png: "image/png",
          webp: "image/webp",
          mp3: "audio/mpeg",
        }[ext] +
        ";base64," +
        fs.readFileSync(path, "base64");
  }
}
const css = read("style.css").replace(
  /url\("(assets\/[^"]+)"\)/g,
  (_, key) => 'url("' + media[key] + '")',
);
fs.writeFileSync("dist/media.txt", JSON.stringify(media));
const script = ("window.media={};" + game.outputFiles[0].text).replace(
  /<\/script/gi,
  "<\\/script",
);
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}
body{color:#eee;font:16px system-ui}button,input,textarea,select{font:inherit;color:inherit}button{cursor:pointer}
#leave,#problem{position:fixed;bottom:5px;left:6px;z-index:2147483647;background:#161823dd;border:1px solid #ffffff42;border-radius:12px;font:12px system-ui;padding:5px 10px}
#problem{bottom:42px;background:#8e2525}#boot{padding:32px}.mundi-open #boot{display:none}
</style></head><body><div id="boot">Opening Mundi…</div><button id="leave">↩ Lumiverse</button><button id="problem" hidden></button>
<div hidden><textarea id="send_textarea"></textarea><button id="send_but"></button><button id="option_regenerate"></button><button id="option_continue"></button><button id="option_impersonate"></button></div><script>${script}</script></body></html>`;
fs.writeFileSync("dist/game.html", html);
await build({
  entryPoints: ["frontend.js"],
  bundle: true,
  format: "esm",
  loader: { ".html": "text", ".txt": "text" },
  outfile: "dist/frontend.js",
});
fs.copyFileSync("backend.js", "dist/backend.js");
fs.unlinkSync("dist/game.html");
fs.unlinkSync("dist/media.txt");
