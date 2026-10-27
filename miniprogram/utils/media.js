const config = require("../config");
const urls = new Map(),
  waiting = new Set();
function store() {
  return require("./store");
}
function fallback(r) {
  return "/assets/" + (r.art || "rice") + ".png";
}
function src(r) {
  if (r.coverFile) {
    const cached = urls.get(r.coverFile);
    if (cached && cached.expires > Date.now()) return cached.url || r.coverLocal || fallback(r);
    load([r.coverFile]);
  }
  return r.coverLocal || fallback(r);
}
function view(r) {
  if (!r.originAuthor && r.publicId && !r.isOwner && r.author !== "我的家常")
    r = {
      ...r,
      originAuthor: {
        nickname: r.author,
        avatarFile: r.authorAvatarFile || "",
        authorId: r.authorId || "",
        publicId: r.publicId,
      },
    };
  return {
    ...r,
    tags: require("./food-type").tags(r),
    authorAvatar:
      r.originAuthor && r.originAuthor.avatarFile
        ? src({ coverFile: r.originAuthor.avatarFile, art: "home" })
        : r.authorAvatar,
    coverSrc: src(r),
    hasCover: !!(r.coverFile || r.coverLocal),
    coverError: !!(urls.get(r.coverFile) || {}).error,
    stepViews: (r.steps || []).map((text, i) => {
      const photo = (r.stepImages || [])[i] || {};
      return {
        text,
        fileID: photo.coverFile || "",
        imageError: !!(urls.get(photo.coverFile) || {}).error,
        imageSrc: photo.coverFile || photo.coverLocal ? src(photo) : "",
      };
    }),
  };
}
async function load(ids, publicOnly = false) {
  if (!config.cloudEnv || !wx.cloud) return;
  const fresh = [...new Set(ids)].filter((id) => id && !waiting.has(id));
  if (!fresh.length) return;
  fresh.forEach((id) => waiting.add(id));
  const resolved = new Set();
  const remember = (f) => {
    if (!fresh.includes(f.fileID) || !f.tempFileURL || (f.status != null && f.status !== 0)) return;
    urls.set(f.fileID, { url: f.tempFileURL, expires: Date.now() + 45 * 60000 });
    resolved.add(f.fileID);
  };
  try {
    if (!publicOnly) {
      try {
        const res = await require("./cloud").getTempFileURL({ fileList: fresh });
        (res.fileList || []).forEach(remember);
      } catch (e) { /* Public files can still be authorized by the server. */ }
    }
    const publicIds = fresh.filter((id) => !resolved.has(id));
    if (publicIds.length) {
      const result = await require("./sync").call("publicCovers", { fileIds: publicIds });
      (result.files || []).forEach(remember);
    }
  } catch (e) {
  } finally {
    fresh.forEach((id) => {
      waiting.delete(id);
      if (!resolved.has(id)) urls.set(id, { url: "", error: true, expires: Date.now() + 60000 });
    });
    store().notify();
  }
}
async function retry(fileID, publicOnly = false) {
  if (!fileID) return;
  urls.delete(fileID);
  await load([fileID], publicOnly);
}
function choose(source) {
  return new Promise((resolve, reject) =>
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: [source],
      sizeType: ["compressed"],
      success: (r) => resolve(r.tempFiles[0]),
      fail: reject,
    }),
  );
}
function saveLocal(path) {
  return new Promise((resolve, reject) =>
    wx.getFileSystemManager().saveFile({
      tempFilePath: path,
      success: (r) => resolve(r.savedFilePath),
      fail: reject,
    }),
  );
}
async function upload(path) {
  const identity = await require("./sync").call("identity");
  const extension = (path.match(/\.(jpg|jpeg|png|webp)$/i) || [])[1] || "jpg";
  const cloudPath =
    "covers/" +
    identity.owner +
    "/" +
    Date.now() +
    "-" +
    Math.random().toString(36).slice(2) +
    "." +
    extension;
  const result = await require("./cloud").uploadFile({ cloudPath, filePath: path });
  // Upload succeeded; a temporary-URL failure must not cause duplicate uploads.
  try {
    const url = (await require("./cloud").getTempFileURL({ fileList: [result.fileID] })).fileList[0];
    if (url && url.status === 0)
      urls.set(result.fileID, { url: url.tempFileURL, expires: Date.now() + 45 * 60000 });
  } catch (e) {}
  return result.fileID;
}
function fileSize(path) {
  return new Promise((resolve, reject) => wx.getFileSystemManager().getFileInfo({
    filePath: path, success: (r) => resolve(r.size), fail: reject,
  }));
}
async function compress(path) {
  const limit = 500 * 1024;
  const originalSize = await fileSize(path);
  let best = path, bestSize = originalSize;
  if (wx.compressImage) {
    try {
      const info = await new Promise((resolve, reject) =>
        wx.getImageInfo({ src: path, success: resolve, fail: reject }));
      for (const [edge, quality] of [[1280, 70], [1024, 60], [800, 50]]) {
        const scale = Math.min(1, edge / Math.max(info.width, info.height));
        const result = await new Promise((resolve, reject) => wx.compressImage({
          src: path, quality,
          compressedWidth: Math.max(1, Math.round(info.width * scale)),
          compressedHeight: Math.max(1, Math.round(info.height * scale)),
          success: resolve, fail: reject,
        }));
        const size = await fileSize(result.tempFilePath);
        if (size < bestSize) { best = result.tempFilePath; bestSize = size; }
        if (bestSize <= limit) break;
      }
    } catch (e) { /* Small originals can be used if compression is unavailable. */ }
  }
  if (bestSize > limit) throw Error("图片压缩后仍过大，请裁剪或选择较小的图片（500KB以内）");
  return best;
}
async function pick(source) {
  const file = await choose(source);
  if (!file) return null;
  if (file.size > 10 * 1024 * 1024) throw Error("请选一张小于 10MB 的照片");
  const local = await saveLocal(await compress(file.tempFilePath));
  if (config.cloudEnv) {
    try {
      const coverFile = await upload(local);
      return { coverFile, coverLocal: "", coverSrc: src({ coverFile }) };
    } catch (e) {
      return {
        coverFile: "",
        coverLocal: local,
        coverSrc: local,
        pending: true,
      };
    }
  }
  return { coverFile: "", coverLocal: local, coverSrc: local, pending: true };
}
async function promote() {
  const snapshots = store()
    .read()
    .recipes.filter((r) => r.coverLocal && !r.coverFile);
  for (const r of snapshots) {
    const file = await upload(r.coverLocal);
    store().write((state) => {
      const current = state.recipes.find((x) => x.id === r.id);
      if (current && current.coverLocal === r.coverLocal) {
        current.coverFile = file;
        delete current.coverLocal;
      }
    });
  }
}
module.exports = { src, view, pick, promote, retry };
