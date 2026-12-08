// Only this feature's temporary directory and legacy export filenames are removed.
const directoryName = 'zdyp-pdf-temp';
const legacyName = /^.+-\d{13}(?:-[a-z0-9]{1,10})?\.pdf$/i;
const fs = () => wx.getFileSystemManager();
const root = () => wx.env.USER_DATA_PATH + '/' + directoryName;
function remove(filePath) {
  const prefix = root() + '/';
  if (typeof filePath !== 'string' || !filePath.startsWith(prefix)) return false;
  const parts = filePath.slice(prefix.length).split('/');
  if (parts.length !== 2 || !/^\d{13}-[a-z0-9]+$/.test(parts[0]) || !parts[1].endsWith('.pdf')) return false;
  try { fs().rmdirSync(prefix + parts[0], true); return true; } catch (_) { return false; }
}
function create(title) {
  const token = Date.now() + '-' + (Math.random().toString(36).slice(2, 10) || '0');
  const directory = root() + '/' + token;
  fs().mkdirSync(directory, true);
  const filename = Array.from((title || '我的食谱本').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')).slice(0, 40).join('') + '.pdf';
  return { directory, filename, filePath: directory + '/' + filename };
}
function cleanup() {
  try { fs().rmdirSync(root(), true); } catch (_) {}
  // Migrate old flat exports. Never touch source photos, other PDFs or saved external copies.
  try {
    for (const name of fs().readdirSync(wx.env.USER_DATA_PATH)) {
      if (legacyName.test(name)) try { fs().unlinkSync(wx.env.USER_DATA_PATH + '/' + name); } catch (_) {}
    }
  } catch (_) {}
  try {
    for (const key of wx.getStorageInfoSync().keys || []) {
      if (key.startsWith('pdf.latest.')) wx.removeStorageSync(key);
    }
  } catch (_) {}
}
module.exports = { create, remove, cleanup };
