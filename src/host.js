import { createPortraits } from "./portraits.js";
const bus = window.spindleSandbox,
  pending = new Map(),
  listeners = new Map();
export function rpc(op, value) {
  return new Promise((resolve, reject) => {
    const request = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(request);
      reject(Error("Lumiverse timed out: " + op));
    }, 180000);
    pending.set(request, (p) => {
      clearTimeout(timer);
      p.error ? reject(Error(p.error)) : resolve(p.value);
    });
    bus.postMessage({ op, value, request });
  });
}
bus.onMessage((p) => {
  if (p.open) {
    window.Mundi.open();
    void refreshFavorites();
  }
  pending.get(p.request)?.(p);
  pending.delete(p.request);
});
export const groups = [],
  tags = [],
  tag_map = {},
  power_user = { personas: {}, persona_descriptions: {} },
  world_names = [],
  selected_world_info = [],
  world_info = {},
  METADATA_KEY = "world_info";
export let selected_group = null,
  user_avatar = "";
const db = {
  groups,
  tags,
  tag_map,
  power_user,
  settings: {},
  cards: [],
  chats: {},
  books: {},
  pics: {},
  files: {},
  themes: [],
};
let active = { lines: [], meta: {} },
  rev = 0,
  timer,
  writing,
  dirty = false,
  loaded = false;
const images = {},
  remoteBooks = {},
  prompts = new Map();
let favorites = new Set(),
  syncing;
export function refreshFavorites() {
  if (!syncing)
    syncing = rpc("favorites")
      .then((ids) => {
        const next = new Set(ids);
        if (
          next.size === favorites.size &&
          ids.every((id) => favorites.has(id))
        )
          return;
        favorites = next;
        window.dispatchEvent(new Event("mundi-favorites"));
      })
      .catch((e) => console.warn("Mundi could not sync Lumiverse favorites", e))
      .finally(() => {
        syncing = null;
      });
  return syncing;
}
export function hostFavorite(c) {
  return c?.id != null && favorites.has(String(c.id));
}
const portraits = createPortraits(async (id, small) => {
  try {
    return await rpc("portraitUrl", { id, small });
  } catch {
    return rpc("image", id);
  }
});
export function picture(id, small = false) {
  if (!id) return "";
  return db.pics[id] || portraits.picture(images[id], small);
}
export function observePortraits(root) {
  portraits.observe(root);
}
export function userFile(path) {
  const value = db.files[path];
  if (!value) return "";
  const ext = path.split(".").pop();
  return (
    "data:" +
    ({
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      mp3: "audio/mpeg",
      ogg: "audio/ogg",
    }[ext] || "application/octet-stream") +
    ";base64," +
    value
  );
}

const uid = () => crypto.randomUUID();
const emit = async (event, ...args) => {
  for (const f of listeners.get(event) || []) await f(...args);
};
function warn(e) {
  console.error(e);
  const el = document.getElementById("problem");
  el.hidden = false;
  el.textContent = String(e.message || e) + " ×";
  el.onclick = () => (el.hidden = true);
}
export async function load() {
  const h = await rpc("head");
  rev = h.rev;
  if (h.n) {
    let raw = "";
    for (let i = 0; i < h.n; i++) raw += await rpc("part", { rev, i });
    const saved = JSON.parse(
      raw.startsWith("gz:")
        ? await new Response(
            new Blob([
              Uint8Array.from(atob(raw.slice(3)), (c) => c.charCodeAt(0)),
            ])
              .stream()
              .pipeThrough(new DecompressionStream("gzip")),
          ).text()
        : raw,
    );
    for (const k in db) Object.assign(db[k], saved[k]);
    user_avatar = saved.persona || "";
  }
  const [cards, people, books] = await Promise.all(
    ["cards", "people", "books"].map((op) =>
      rpc(op).catch((e) => {
        warn(e);
        return [];
      }),
    ),
  );
  for (const c of cards) {
    const avatar = "lum-" + c.id + ".png";
    if (!db.cards.some((x) => x.avatar === avatar))
      db.cards.push({ ...c, avatar, data: { ...c } });
    if (c.image_id) images[avatar] = c.image_id;
  }
  for (const p of people) {
    const id = "persona-" + p.id + ".png";
    power_user.personas[id] ??= p.name;
    power_user.persona_descriptions[id] ??= {
      description: p.description,
      title: p.title,
    };
    if (p.image_id) images[id] = p.image_id;
    if (!user_avatar || (p.is_default && !h.n)) user_avatar = id;
  }
  for (const book of books) remoteBooks[book.name] = book.id;
  updateWorldInfoList();
  loaded = true;
}
export function saveChatDebounced() {
  if (!loaded) return;
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(() => flush().catch(console.error), 650);
}
export async function flush() {
  clearTimeout(timer);
  if (writing) return writing;
  writing = (async () => {
    while (dirty) {
      dirty = false;
      const json = JSON.stringify({ ...db, persona: user_avatar });
      const zip = await new Response(
        new Blob([json]).stream().pipeThrough(new CompressionStream("gzip")),
      ).blob();
      const raw = "gz:" + (await readBlob(zip)).split(",")[1];
      const parts = raw.match(/[\s\S]{1,64000}/gu),
        session = uid();
      for (let i = 0; i < parts.length; i++)
        await rpc("write", {
          rev,
          session,
          i,
          n: parts.length,
          data: parts[i],
        });
      rev++;
    }
  })();
  try {
    await writing;
  } catch (e) {
    dirty = true;
    warn(Error("Mundi could not save. " + e.message));
    throw e;
  } finally {
    writing = null;
  }
}
export const getCurrentChatId = () => active.id;
const group = (id) => groups.find((g) => g.id === id);
function createChat(g, avatar, id = uid(), meta = {}, lines = []) {
  db.chats[id] = { id, group: g?.id, avatar, meta, lines, last: Date.now() };
  if (g) g.chats.push(id);
  saveChatDebounced();
  return id;
}
async function open(id) {
  if (!Object.hasOwn(db.chats, id)) throw Error("Unknown Mundi save");
  ctx.stopGeneration();
  prompts.clear();
  active = db.chats[id];
  selected_group = active.group || null;
  if (selected_group) group(selected_group).chat_id = id;
  user_avatar = active.meta.persona || user_avatar;
  await emit("CHAT_CHANGED");
}
export const openGroupById = (id) => open(group(id).chat_id),
  openGroupChat = (_, id) => open(id),
  editGroup = saveChatDebounced;
export const createNewGroupChat = (id) => open(createChat(group(id)));
const summary = (c) => ({
  file_name: c.id,
  group: c.group,
  avatar: c.avatar,
  last_mes: new Date(c.last).toISOString(),
  chat_items: c.lines.length,
  mes: c.lines.at(-1)?.mes,
});
export const getGroupPastChats = (id) =>
  group(id).chats.map((k) => summary(db.chats[k]));
export function deleteGroupChat(id, key) {
  const g = group(id);
  if (g) {
    g.chats = g.chats.filter((k) => k !== key);
    if (g.chat_id === key) g.chat_id = g.chats[0];
  }
  delete db.chats[key];
  if (active.id === key) {
    active = { lines: [], meta: {} };
    selected_group = null;
    ctx.stopGeneration();
  }
  saveChatDebounced();
}
export const deleteCharacterChatByName = (_, key) => deleteGroupChat(null, key);
export const setUserAvatar = (id) => {
    user_avatar = id;
    saveChatDebounced();
  },
  setPersonaLockState = () => {
    active.meta.persona = user_avatar;
    saveChatDebounced();
  };
export function initPersona(file, name, description) {
  power_user.personas[file] = name;
  power_user.persona_descriptions[file] = { description };
  saveChatDebounced();
}
export function updateWorldInfoList() {
  world_names.splice(
    0,
    Infinity,
    ...new Set([...Object.keys(remoteBooks), ...Object.keys(db.books)]),
  );
}
export function saveWorldInfo(name, data) {
  db.books[name] = data;
  updateWorldInfoList();
  saveChatDebounced();
}
export const createNewWorldInfo = (name) =>
  saveWorldInfo(name, { entries: {} });
export function deleteWorldInfo(name) {
  delete db.books[name];
  delete remoteBooks[name];
  updateWorldInfoList();
  saveChatDebounced();
}
export function createWorldInfoEntry(_, data) {
  const uid = Math.max(-1, ...Object.keys(data.entries).map(Number)) + 1;
  return (data.entries[uid] = { uid, key: [], content: "" });
}
export async function loadWorldInfo(name) {
  if (!Object.hasOwn(db.books, name) && Object.hasOwn(remoteBooks, name)) {
    const rows = await rpc("entries", remoteBooks[name]);
    db.books[name] = {
      entries: Object.fromEntries(
        rows.map((r, i) => [i, { ...r, uid: i, disable: r.disabled }]),
      ),
    };
  }
  return db.books[name];
}
export function addTagsToEntity(t, keys) {
  for (const key of keys)
    tag_map[key] = [...new Set([...(tag_map[key] || []), t.id])];
  saveChatDebounced();
}
export function removeTagFromEntity(t, keys) {
  for (const key of keys)
    tag_map[key] = tag_map[key]?.filter((i) => i !== t.id) || [];
  saveChatDebounced();
}
export function deleteMessage(i) {
  active.lines.splice(i, 1);
  saveChatDebounced();
  return emit("MESSAGE_DELETED", i);
}
export const updateMessageBlock = (i) => emit("MESSAGE_EDITED", i);
const card = (id) => db.cards.find((c) => c.avatar === id);
export async function line(name, mes, is_user = false, avatar) {
  const index =
    active.lines.push({
      name,
      mes,
      is_user,
      original_avatar: avatar,
      ...(is_user && user_avatar ? { mundi_persona: user_avatar } : {}),
      send_date: new Date().toISOString(),
      extra: {},
      ...(!is_user ? { swipes: [mes], swipe_id: 0 } : {}),
    }) - 1;
  active.last = Date.now();
  saveChatDebounced();
  await emit(is_user ? "MESSAGE_SENT" : "MESSAGE_RECEIVED", index);
}
let running;
async function generate(mode = "normal", opts = {}) {
  if (running) return;
  const token = (running = uid()),
    chat = active;
  try {
    await emit("GENERATION_STARTED", mode);
    const g = group(selected_group),
      last = chat.lines.at(-1);
    const eligible =
      g?.members.filter((id) => !g.disabled_members.includes(id)) || [];
    const avatar =
      db.cards[opts.force_chid]?.avatar ||
      chat.avatar ||
      (mode !== "normal" && last?.original_avatar) ||
      eligible.find((a) => a !== chat.lines.at(-2)?.original_avatar) ||
      eligible[0];
    const c = card(avatar),
      asUser = mode === "impersonate",
      name = asUser ? ctx.name1 : c?.name || "Narrator";
    const replace =
      ["regenerate", "continue", "swipe"].includes(mode) &&
      last &&
      !last.is_user;
    const history = chat.lines
      .filter(
        (m) => !m.is_hidden && (!replace || mode === "continue" || m !== last),
      )
      .slice(-48);
    const scan = history
      .slice(-5)
      .map((m) => m.mes)
      .join(" ")
      .toLowerCase();
    const lore = [];
    for (const book of new Set(
      [
        chat.meta.world_info,
        ...selected_world_info,
        ...(chat.meta.mundi_lore || []),
        c?.data?.extensions?.world,
      ].filter(Boolean),
    )) {
      const data = await loadWorldInfo(book);
      for (const r of Object.values(data?.entries || {}))
        if (
          !r.disable &&
          (r.constant ||
            r.key?.some((k) => k && scan.includes(k.toLowerCase())))
        )
          lore.push(r.content);
    }
    const system = [
      "Write the next roleplay response as " +
        name +
        ". Do not prefix the name. " +
        (asUser
          ? "Write only the player line."
          : "Leave the player’s decisions and dialogue to them."),
      c?.description,
      c?.personality,
      c?.scenario,
      "Player: " + ctx.name1,
      power_user.persona_descriptions[user_avatar]?.description,
      chat.meta.note_prompt,
      ...lore,
      ...prompts.values(),
    ]
      .filter(Boolean)
      .join("\n")
      .replaceAll(/{{user}}/gi, ctx.name1)
      .replaceAll(/{{char}}/gi, c?.name || name);
    const messages = [
      { role: "system", content: system },
      ...history.map((m) => ({
        role: m.is_user ? "user" : "assistant",
        content: m.name + ": " + m.mes,
      })),
    ];
    if (messages.at(-1).role !== "user" || asUser)
      messages.push({
        role: "user",
        content:
          (mode === "continue"
            ? "Continue the last line as "
            : "Write the next line as ") + name,
      });
    const reply = String(
      await rpc("generate", { messages, limit: 1200 }),
    ).trim();
    if (token !== running || active !== chat) return;
    if (asUser) document.querySelector("#send_textarea").value = reply;
    else if (replace) {
      last.swipes ??= [last.mes];
      last.swipe_id =
        last.swipes.push(
          (last.mes = mode === "continue" ? last.mes + " " + reply : reply),
        ) - 1;
      saveChatDebounced();
      await emit("MESSAGE_SWIPED", chat.lines.length - 1);
    } else await line(name, reply, false, avatar);
  } catch (e) {
    warn(e);
  } finally {
    if (running === token) {
      running = null;
      await emit("GENERATION_ENDED");
    }
  }
}
async function swipe(d) {
  const m = active.lines.at(-1);
  if (!m || m.is_user) return;
  const i = (m.swipe_id || 0) + d;
  if (i < 0) return;
  if (!m.swipes?.[i]) return generate("swipe");
  m.mes = m.swipes[(m.swipe_id = i)];
  saveChatDebounced();
  await emit("MESSAGE_SWIPED", active.lines.length - 1);
}
export const doNewChat = async () => {
  const a = active.avatar;
  await open(createChat(null, a));
  if (card(a)?.first_mes) await line(card(a).name, card(a).first_mes, false, a);
};
const ctx = {
  get characters() {
    return db.cards;
  },
  get characterId() {
    return active.avatar ? db.cards.indexOf(card(active.avatar)) : undefined;
  },
  get name1() {
    return power_user.personas[user_avatar] || "You";
  },
  get chat() {
    return active.lines;
  },
  get chatMetadata() {
    return active.meta;
  },
  extensionSettings: db.settings,
  eventTypes: new Proxy({}, { get: (_, k) => k }),
  eventSource: {
    on(k, f) {
      if (!listeners.has(k)) listeners.set(k, []);
      listeners.get(k).push(f);
    },
    emit,
  },
  saveMetadata: saveChatDebounced,
  saveMetadataDebounced: saveChatDebounced,
  saveSettingsDebounced: saveChatDebounced,
  getRequestHeaders: () => ({}),
  getThumbnailUrl: (_, id) => picture(id),
  getTokenCountAsync: async (text) => Math.ceil(text.length / 4),
  selectCharacterById: async (i) => {
    const a = db.cards[i].avatar,
      prev = Object.values(db.chats)
        .filter((c) => c.avatar === a)
        .sort((a, b) => b.last - a.last)[0];
    if (prev) return open(prev.id);
    await open(createChat(null, a));
    if (card(a).first_mes)
      await line(card(a).name, card(a).first_mes, false, a);
  },
  openCharacterChat: open,
  setExtensionPrompt: (k, v) => prompts.set(k, v),
  generate,
  generateRaw: ({ prompt, systemPrompt, responseLength }) =>
    rpc("generate", {
      messages: [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        { role: "user", content: prompt },
      ],
      limit: responseLength,
    }),
  stopGeneration() {
    if (running) {
      running = null;
      emit("GENERATION_STOPPED");
    }
  },
  swipe: { left: () => swipe(-1), right: () => swipe(1) },
  async executeSlashCommandsWithOptions(s) {
    if (s.startsWith("/send ")) return line(ctx.name1, s.slice(6), true);
    if (s.startsWith("/sys ")) return line("Narrator", s.slice(5));
    const as = s.match(/^\/sendas name="([^"]*)" ([\s\S]*)/);
    if (as)
      return line(
        as[1],
        as[2],
        false,
        db.cards.find((c) => c.name === as[1])?.avatar,
      );
    const hide = s.match(/^\/hide (\d+)-(\d+)/);
    if (hide) {
      active.lines
        .slice(+hide[1], +hide[2] + 1)
        .forEach((m) => (m.is_hidden = true));
      saveChatDebounced();
      return;
    }
    const world = s.match(/^\/world state=(on|off) silent=true (.+)/);
    if (world) {
      if (world[1] === "on") selected_world_info.push(world[2]);
      else selected_world_info.splice(selected_world_info.indexOf(world[2]), 1);
      saveChatDebounced();
      return;
    }
    throw Error("Unavailable in Spindle");
  },
};
export const getContext = () => ctx;
export function wire() {
  document.querySelector("#send_but").onclick = async () => {
    if (running) return;
    const from = active;
    await line(ctx.name1, document.querySelector("#send_textarea").value, true);
    if (from === active) await generate();
  };
  for (const mode of ["regenerate", "continue", "impersonate"])
    document.querySelector("#option_" + mode).onclick = () => generate(mode);
}
export const getCharacters = () => {},
  getGroups = getCharacters,
  printCharacters = getCharacters,
  getUserAvatars = getCharacters,
  setUserName = (name) => {
    power_user.personas[user_avatar] = name;
    saveChatDebounced();
  };
function unavailable() {
  throw Error("This SillyTavern feature is unavailable in Mundi for Spindle.");
}
export const processDroppedFiles = unavailable,
  convertSoloToGroupChat = unavailable,
  importWorldInfo = unavailable;
const readBlob = (b) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(b);
  });
export async function localRequest(path, opts = {}) {
  const body =
    typeof opts.body === "string" ? JSON.parse(opts.body) : opts.body || {};
  const ok = (v) =>
    new Response(typeof v === "string" ? v : JSON.stringify(v ?? {}));
  const missing = () => new Response("Unavailable in Spindle", { status: 404 });
  if (path.startsWith("blob:")) {
    const portrait = await portraits.response(path);
    if (portrait) return portrait;
  }
  if (path.startsWith("blob:") && window.blobData?.has(path))
    return localRequest(window.blobData.get(path));
  if (path.startsWith("data:")) {
    const i = path.indexOf(",");
    return new Response(
      Uint8Array.from(atob(path.slice(i + 1)), (c) => c.charCodeAt(0)),
      { headers: { "Content-Type": path.slice(5, path.indexOf(";")) } },
    );
  }
  if (path.startsWith("https://mundi.invalid/")) path = new URL(path).pathname;
  if (path.startsWith("/worlds/"))
    return ok(window.media[decodeURIComponent(path.slice(1))]);
  if (path.startsWith("/User Avatars/"))
    return localRequest(picture(decodeURIComponent(path.slice(14))));
  if (path.startsWith("/user/files/")) {
    const file = db.files[path.slice(1).split("?")[0]];
    return file
      ? new Response(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)))
      : missing();
  }
  if (path.startsWith("/api/sprites/get")) return ok([]);
  if (opts.body) saveChatDebounced();
  switch (path) {
    case "/api/groups/create": {
      const g = { ...body, id: uid(), chats: [] };
      groups.push(g);
      createChat(g, null, g.chat_id);
      return ok(g);
    }
    case "/api/groups/delete": {
      const g = group(body.id);
      for (const key of [...g.chats]) deleteGroupChat(g.id, key);
      groups.splice(groups.indexOf(g), 1);
      return ok();
    }
    case "/api/chats/recent":
      return ok(Object.values(db.chats).map(summary));
    case "/api/chats/group/save":
      db.chats[body.id] = {
        group: selected_group,
        id: body.id,
        last: Date.now(),
        meta: body.chat[0].chat_metadata,
        lines: body.chat.slice(1),
      };
      return ok();
    case "/api/chats/group/get": {
      const c = db.chats[body.id];
      return c ? ok([{ chat_metadata: c.meta }, ...c.lines]) : missing();
    }
    case "/api/characters/edit-avatar": {
      const id = body.get("avatar_url");
      if (!card(id)) return missing();
      db.pics[id] = await readBlob(body.get("avatar"));
      saveChatDebounced();
      return ok();
    }
    case "/api/characters/create": {
      const data = Object.fromEntries(body),
        avatar = (data.file_name || uid()) + ".png";
      if (data.avatar) db.pics[avatar] = await readBlob(data.avatar);
      delete data.avatar;
      data.name = data.ch_name;
      data.extensions = JSON.parse(data.extensions || "{}");
      data.tags = data.tags.split(",").filter(Boolean);
      db.cards.push({ ...data, avatar, data });
      saveChatDebounced();
      return ok(avatar);
    }
    case "/api/characters/merge-attributes": {
      const c = card(body.avatar);
      if (!c) return missing();
      const data = {
        ...c.data,
        ...body.data,
        extensions: { ...c.data.extensions, ...body.data?.extensions },
      };
      Object.assign(c, body, { data });
      return ok();
    }
    case "/api/characters/delete": {
      const i = db.cards.indexOf(card(body.avatar_url));
      if (i < 0) return missing();
      db.cards.splice(i, 1);
      delete db.pics[body.avatar_url];
      return ok();
    }
    case "/api/characters/export":
      return body.format === "json" ? ok(card(body.avatar_url)) : missing();
    case "/api/characters/chats":
      return ok(
        Object.values(db.chats)
          .filter((c) => c.avatar === body.avatar_url)
          .map(summary),
      );
    case "/api/avatars/upload": {
      const id = body.get("overwrite_name") || uid() + ".png";
      db.pics[id] = await readBlob(body.get("avatar"));
      saveChatDebounced();
      return ok({ path: id });
    }
    case "/api/avatars/delete":
      delete db.pics[body.avatar];
      return ok();
    case "/api/settings/get":
      return ok({ themes: db.themes });
    case "/api/themes/save":
      db.themes.push(body);
      return ok();
    case "/api/themes/delete":
      db.themes.splice(
        0,
        Infinity,
        ...db.themes.filter((t) => t.name !== body.name),
      );
      return ok();
    case "/api/files/upload": {
      const path = "user/files/" + body.name;
      db.files[path] = body.data;
      return ok({ path });
    }
    case "/api/files/delete":
      delete db.files[body.path];
      return ok();
    case "/api/backgrounds/all":
      return ok({ images: [] });
    case "/api/backgrounds/folders":
      return ok({ folders: [] });
    default:
      return missing();
  }
}
