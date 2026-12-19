// Each save is written in chunks to a fresh slot. Publish the head only after all writes succeed.
const storage = spindle.userStorage,
  locks = new Map();
async function library(api, userId) {
  const rows = [];
  for (;;) {
    const { data, total } = await api.list({
      userId,
      offset: rows.length,
      limit: 100,
    });
    rows.push(...data);
    if (!data.length || rows.length >= total) return rows;
  }
}
const head = async (uid) =>
  (await storage.exists("head.json", uid))
    ? JSON.parse(await storage.read("head.json", uid))
    : { rev: 0, n: 0 };
const file = (rev, i) => "save-" + rev + "-" + i + ".txt";
async function dispatch({ op, value: v }, uid) {
  switch (op) {
    case "head":
      return head(uid);
    case "part": {
      const h = await head(uid);
      if (h.rev !== v.rev || !Number.isInteger(v.i) || v.i < 0 || v.i >= h.n)
        throw Error("Save changed. Reopen Mundi.");
      return storage.read(file(v.rev, v.i), uid);
    }
    case "write": {
      if (locks.has(uid)) throw Error("Save in progress in another window");
      locks.set(uid, true);
      try {
        const h = await head(uid);
        if (v.rev !== h.rev)
          throw Error(
            "Another session saved this game. Reload Lumiverse before playing.",
          );
        if (
          !Number.isInteger(v.i) ||
          v.i < 0 ||
          v.i >= v.n ||
          !Number.isInteger(v.n) ||
          v.n > 4096 ||
          typeof v.data !== "string"
        )
          throw Error("Invalid save");
        const rev = h.rev + 1;
        if (v.i === 0)
          await storage.write(
            "pending",
            JSON.stringify({ session: v.session, next: 0 }),
            uid,
          );
        const pending = JSON.parse(await storage.read("pending", uid));
        if (pending.session !== v.session || pending.next !== v.i)
          throw Error("Save interrupted by another session");
        await storage.write(file(rev, v.i), v.data, uid);
        await storage.write(
          "pending",
          JSON.stringify({ session: v.session, next: v.i + 1 }),
          uid,
        );
        if (v.i + 1 === v.n) {
          await storage.write(
            "head.json",
            JSON.stringify({ rev, n: v.n, previous: h.n }),
            uid,
          );
          for (let i = 0; i < (h.previous || 0); i++)
            await storage.delete(file(rev - 2, i), uid).catch(() => {});
        }
        return rev;
      } finally {
        locks.delete(uid);
      }
    }
    case "cards":
      return library(spindle.characters, uid);
    case "people":
      return library(spindle.personas, uid);
    case "books":
      return library(spindle.world_books, uid);
    case "entries":
      return library(
        { list: (o) => spindle.world_books.entries.list(v, o) },
        uid,
      );
    case "portraitUrl": {
      const image = await spindle.images.get(v.id, {
        userId: uid,
        specificity: v.small ? "sm" : "full",
      });
      if (!image?.url) throw Error("No portrait URL");
      return { portraitUrl: image.url };
    }
    case "image": {
      const bytes = await spindle.images.readBinary(v, uid);
      return Buffer.from(bytes).toString("base64");
    }
    case "generate": {
      const result = await spindle.generate.quiet({
        userId: uid,
        messages: v.messages,
        parameters: { max_tokens: v.limit },
      });
      if (!result.content) throw Error("Empty response from Lumiverse");
      return result.content;
    }
    default:
      throw Error("Unknown Mundi operation");
  }
}
spindle.onFrontendMessage(async (p, uid, frontendSessionId) => {
  if (!p?.request || !uid) return;
  try {
    spindle.sendToFrontend(
      { request: p.request, value: await dispatch(p, uid) },
      uid,
      { frontendSessionId },
    );
  } catch (e) {
    spindle.sendToFrontend(
      { request: p.request, error: String(e.message || e) },
      uid,
      { frontendSessionId },
    );
  }
});
