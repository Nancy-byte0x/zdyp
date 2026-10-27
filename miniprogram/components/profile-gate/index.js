const auth = require('../../utils/auth');
Component({
  options: { styleIsolation: 'apply-shared' },
  data: { visible: false, busy: false, saving: false, nickname: '', avatar: '/assets/home.png', error: '' },
  lifetimes: { detached() { this.closed = true; this.next = null; } },
  pageLifetimes: { hide() { this.closed = true; this.next = null; this.setData({ visible: false }); } },
  methods: {
    async open(next) {
      if (auth.complete()) { if (next) next(); return; }
      if (this.data.visible) return;
      this.closed = false;
      this.next = next;
      this.path = '';
      this.setData({ visible: true, busy: true, error: '', nickname: '', avatar: '/assets/home.png' });
      try {
        if (!auth.info().loggedIn) await auth.login();
        if (this.closed) return;
        if (!auth.info().loggedIn) throw Error('登录未完成，请检查网络后重试');
        if (auth.complete()) { this.finish(); return; }
        const profile = auth.info().profile || {};
        this.setData({ nickname: profile.nickname || '', avatar: await auth.avatar() });
      } catch(e) {
        if (!this.closed) this.setData({ error: e.message || '暂时无法登录，请稍后重试' });
      } finally { if (!this.closed) this.setData({ busy: false }); }
    },
    cancel() {
      if (this.data.saving) return;
      this.closed = true;
      this.next = null;
      this.setData({ visible: false });
    },
    finish() {
      const next = this.next;
      this.next = null;
      this.closed = true;
      this.setData({ visible: false });
      this.triggerEvent('complete');
      if (next) next();
    },
    choose(e) {
      if (e.detail.avatarUrl) {
        this.path = e.detail.avatarUrl;
        this.setData({ avatar: this.path, error: '' });
      }
    },
    nickname(e) { this.setData({ nickname: e.detail.value }); },
    async save(e) {
      if (this.data.busy || this.data.saving) return;
      const nickname = String(e.detail.value.nickname || '').trim();
      if (!nickname || nickname.length > 24) return this.setData({ error: '请填写1到24个字的昵称' });
      if (!this.path && !(auth.info().profile || {}).avatarFile)
        return this.setData({ error: '请选择头像' });
      this.setData({ saving: true, error: '' });
      try {
        if (!auth.info().loggedIn && !await auth.login()) throw Error('登录未完成，请稍后重试');
        await auth.save(nickname, this.path);
        this.finish();
      } catch(e) { this.setData({ error: e.message || '保存未完成，请重试' }); }
      finally { this.setData({ saving: false }); }
    },
    privacy() { wx.openPrivacyContract({ fail: () => this.setData({ error: '暂时无法打开隐私保护指引，请稍后重试' }) }); },
    noop() {},
  },
});
