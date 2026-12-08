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
function view(r, listOnly = false) {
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
    coverSrc: (listOnly && r.thumbnailURL) || src(r),
    hasCover: !!(r.coverFile || r.coverLocal),
    coverError: !!(urls.get(r.coverFile) || {}).error,
    stepViews: (listOnly ? [] : r.steps || []).map((text, i) => {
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
      const result = await require("./sync").call("privateFiles", { fileIds: publicIds });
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
  // uploadPhoto derives the owner and generates the final key on the server.
  const result = await require("./cloud").uploadFile({ cloudPath: "covers/", filePath: path });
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
async function supportedPhoto(path) {
  const {data} = await new Promise((resolve,reject) => wx.getFileSystemManager().readFile({
    filePath:path,position:0,length:12,success:resolve,fail:reject,
  }));
  const b = new Uint8Array(data);
  return (b[0]===255 && b[1]===216) ||
    [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v) ||
    (String.fromCharCode(...b.slice(0,4))==="RIFF" && String.fromCharCode(...b.slice(8,12))==="WEBP");
}
async function compress(path) {
  const target=300*1024, limit=500*1024;
  const size=await fileSize(path);
  let best = "", bestSize = Infinity;
  if (size<=limit && await supportedPhoto(path)) {
    best=path; bestSize=size;
    if(size<=target) return path;
  }
  let info;
  try {
    info=await new Promise((resolve,reject)=>wx.getImageInfo({src:path,success:resolve,fail:reject}));
  } catch (_) { if(best)return best; throw Error("无法读取这张照片，请从相册导出为 JPG 后重试"); }
  const dimensions=edge=>{
    const scale=Math.min(1,edge/Math.max(info.width,info.height));
    return [Math.max(1,Math.round(info.width*scale)),Math.max(1,Math.round(info.height*scale))];
  };
  const consider=async file=>{
    const bytes=await fileSize(file);
    if(bytes<=limit && bytes<bestSize && await supportedPhoto(file)) { best=file; bestSize=bytes; }
  };
  for (const [edge,quality] of [[1600,78],[1280,70],[1024,62],[800,55],[640,48]]) {
    if(!wx.compressImage)break;
    const [compressedWidth,compressedHeight]=dimensions(edge);
    try {
      const r=await new Promise((resolve,reject)=>wx.compressImage({src:path,quality,compressedWidth,compressedHeight,success:resolve,fail:reject}));
      await consider(r.tempFilePath);
      if(bestSize<=target)return best;
    } catch (_) { /* A smaller target can succeed after an encoder failure. */ }
  }
  if(best)return best;
  // Some devices preserve the source format or ignore native resize parameters.
  if(wx.createOffscreenCanvas && wx.canvasToTempFilePath) {
    const [width,height]=dimensions(960);
    try {
      const canvas=wx.createOffscreenCanvas({type:"2d",width,height});
      const img=canvas.createImage();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=path;});
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#ffffff";ctx.fillRect(0,0,width,height);ctx.drawImage(img,0,0,width,height);
      for(const quality of [0.72,0.5,0.32]) {
        const r=await new Promise((resolve,reject)=>wx.canvasToTempFilePath({canvas,fileType:"jpg",quality,success:resolve,fail:reject}));
        await consider(r.tempFilePath);
        if(bestSize<=target)break;
      }
    } catch (_) { /* Report local processing failure separately from upload. */ }
  }
  if(!best)throw Error("这张照片未能在本机压缩，请裁剪后重试或从相册导出为 JPG");
  return best;
}
function photoError(error) {
  const detail = String(error && (error.errMsg || error.message) || "");
  // Business responses have already been sanitized by the upload function.
  if(error&&error.business&&detail)return detail;
  const parsed=/(?:errCode|errorCode|error_code|\bcode)\s*[:=]\s*['"]?(-?\d+)/i.exec(detail)||/\bfail\s+(-\d+)/i.exec(detail);
  const code=error&&(error.errCode||error.code)||parsed&&parsed[1];
  const suffix=code?"（"+code+"）":"";
  if(/url not in domain list|not.*legal domain|合法域名/i.test(detail))return '图片上传域名尚未配置，请联系开发者';
  if(error&&error.uploadStage==='read')return "本机照片读取失败"+suffix;
  if (/network|timeout|网络|超时/i.test(detail)) return "网络连接失败"+suffix;
  if (/permission|denied|auth|权限|登录/i.test(detail)) return "登录或上传权限无效"+suffix;
  if (/格式|大小|500KiB|图片不能超过|内容安全检测|更换图片/.test(detail)) return detail;
  if (/no such file|not found.*file/i.test(detail)) return "本机照片文件不存在";
  return "上传服务未完成请求"+suffix;
}
async function pick(source) {
  const file = await choose(source);
  if (!file) return null;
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
        uploadReason: photoError(e),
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
function preloadCovers(ids) {
  return load(ids.filter(id => id && !(urls.has(id) && urls.get(id).expires > Date.now())));
}
module.exports = { upload, photoError, preloadCovers, compress, src, view, pick, promote, retry };
