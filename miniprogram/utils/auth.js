let current = {
  loggedIn: false,
  checking: true,
  profile: null,
  owner: "",
  message: "正在确认微信身份",
};
let suspended = false;
function complete() {
  return !!(
    current.loggedIn &&
    !current.checking &&
    current.profile &&
    current.profile.nickname &&
    current.profile.avatarFile
  );
}
function info() {
  return { ...current, complete: complete() };
}
function accept(remote) {
  if (suspended) return;
  current = {
    loggedIn: true,
    checking: false,
    owner: remote.owner,
    profile: remote.profile || null,
    message: "已登录微信厨房",
  };
  require("./store").notify();
}
function allowed() {
  return !suspended;
}
function begin() {
  require("./store").lock();
}
async function login() {
  suspended = false;
  current = { ...current, checking: true, message: "正在登录" };
  require("./store").notify();
  await require("./sync").sync();
  if (!current.loggedIn)
    current = {
      ...current,
      checking: false,
      message: "登录未完成，请联网后重试",
    };
  require("./store").notify();
  return current.loggedIn;
}
async function logout() {
  suspended = true;
  await require("./sync").settle();
  current = {
    loggedIn: false,
    checking: false,
    profile: null,
    owner: "",
    message: "未登录",
  };
  require("./store").lock();
  await require("./cloud").logout();
}
async function save(nickname, path) {
  if (!current.loggedIn) throw Error("请先登录");
  const owner = current.owner;
  let avatarFile = (current.profile && current.profile.avatarFile) || "";
  if (path) {
    const result = await require("./cloud").uploadFile({
      cloudPath:
        "avatars/" +
        owner +
        "/" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2) +
        ".jpg",
      filePath: await require("./media").compress(path),
    });
    avatarFile = result.fileID;
  }
  const res = await require("./sync").call("profile", {
    nickname,
    avatarFile,
    owner,
  });
  if (!current.loggedIn || current.owner !== owner)
    throw Error("登录状态已改变，请重试");
  current.profile = res.profile;
  require("./store").notify();
  return res.profile;
}
async function avatar(){
 const file=current.profile&&current.profile.avatarFile;if(!file)return '/assets/home.png';
 try{const res=await require('./cloud').getTempFileURL({fileList:[file]});const f=(res.fileList||[]).find(f=>f.fileID===file&&f.tempFileURL&&(f.status==null||f.status===0));if(f)return f.tempFileURL;}catch(_){}
 try{const res=await require('./sync').call('privateFiles',{fileIds:[file]});const f=(res.files||[]).find(f=>f.fileID===file&&f.tempFileURL);if(f)return f.tempFileURL;}catch(_){}
 return '/assets/home.png';
}

module.exports = {
  complete,
  info,
  accept,
  allowed,
  begin,
  login,
  logout,
  save,
  avatar,
};
