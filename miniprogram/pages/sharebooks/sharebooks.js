const store = require("../../utils/store");
const api = require("../../utils/books");
const ui = require("../../utils/ui");
Page({
  data:{items:[],books:[],selectedCount:0,total:0,limit:24,busy:false,progress:"",error:"",hasMore:false,bookTitle:""},
  onShow() { this.visible=true; this.refresh(); this.load(); },
  onHide() { this.visible=false; },
  onUnload() { this.visible=false; },
  refresh() {
    this.recipes=store.read().recipes.filter(r=>r.mine && !r.example);
    if (!this.selected) this.selected=new Set(this.recipes.map(r=>r.id));
    const ids=new Set(this.recipes.map(r=>r.id));
    this.selected=new Set([...this.selected].filter(id=>ids.has(id)));
    this.setData({total:this.recipes.length,selectedCount:this.selected.size,items:this.recipes.slice(0,this.data.limit).map(r=>({id:r.id,title:r.title,selected:this.selected.has(r.id),source:r.originAuthor ? (r.adapted?"改编 · 原作：":"原作：")+r.originAuthor.nickname : "我的原创"})),hasMore:this.recipes.length>this.data.limit});
  },
  name(e) {this.setData({bookTitle:e.detail.value});this.requestId=null;},
  moreRecipes() { this.setData({limit:this.data.limit+24});this.refresh(); },
  toggle(e) {
    if(this.data.busy)return;
    const id=e.currentTarget.dataset.id;
    if(this.selected.has(id))this.selected.delete(id);else this.selected.add(id);
    this.requestId=null;this.refresh();
  },
  toggleAll() {
    if(this.data.busy)return;
    this.selected=this.selected.size===this.recipes.length?new Set():new Set(this.recipes.map(r=>r.id));
    this.requestId=null;this.refresh();
  },
  async load(more=false) {
    try {
      const r=await api.call("bookList",{offset:more?this.data.books.length:0});
      const labels={ready:"可以分享",checking:"待继续整理",pending:"等待审核",closed:"已关闭分享",rejected:"审核未通过"};
      const items=r.items.map(b=>{
        const date=new Date(b.createdAt),pad=value=>String(value).padStart(2,"0");
        return {...b,statusText:labels[b.status] || "待处理",year:String(date.getFullYear()),
          date:pad(date.getMonth()+1)+"."+pad(date.getDate()),time:pad(date.getHours())+":"+pad(date.getMinutes())};
      });
      this.setData({books:more?[...this.data.books,...items]:items,moreBooks:r.hasMore});
      this.prepareCovers(items);
    }catch(e){this.setData({error:e.message});}
  },
  async prepareCovers(items) {
    for(const item of items) {
      if(!this.visible)return;
      if(item.status!=="ready")continue;
      try {
        const image=await require("../../utils/book-cover").prepare(this,item.id);
        const index=this.data.books.findIndex(b=>b.id===item.id);
        if(index>=0)this.setData({["books["+index+"].shareImage"]:image});
      }catch(_){/* The retry action keeps cover generation explicit. */}
    }
  },
  retryCover(e) {const item=this.data.books.find(b=>b.id===e.currentTarget.dataset.id);if(item)this.prepareCovers([item]);},
  moreBooks() {this.load(true);},
  async create() {
    if(this.data.busy || !this.selected.size)return;
    this.setData({busy:true,error:"",progress:"正在保存固定版本…"});
    try {
      const sync=require("../../utils/sync");
      await sync.sync();
      if(sync.info().kind !== "synced") throw Error("食谱尚未同步完成，请稍后重试");
      this.requestId=this.requestId || store.id("book");
      const book=await api.call("bookCreate",{ids:[...this.selected],requestId:this.requestId,title:this.data.bookTitle});
      await this.process(book);
      this.requestId=null;
    }catch(e){this.setData({error:e.message});}
    finally{this.setData({busy:false,progress:""});await this.load();}
  },
  async resume(e) {
    if(this.data.busy)return;
    const book=this.data.books.find(b=>b.id===e.currentTarget.dataset.id);
    if(!book)return;
    this.setData({busy:true,error:""});
    try{await this.process(book);}catch(e){this.setData({error:e.message});}
    finally{this.setData({busy:false,progress:""});await this.load();}
  },
  async process(book) {
    if(book.status==="ready")return this.openId(book.id);
    const start=book.status==="pending"||book.automaticPending?0:book.checked;
    let result=book;
    for(let index=start;index<book.count;index++) {
      if(!this.visible)return;
      this.setData({progress:"正在处理第 "+(index+1)+" / "+book.count+" 道食谱…"});
      for(let attempt=0;attempt<7;attempt++){
        result=await api.call("bookProcess",{id:book.id,index});
        if(!result.automaticPending)break;
        if(attempt===6){ui.toast("图片仍在检测，请稍后继续整理");return;}
        await new Promise(resolve=>setTimeout(resolve,1500));
        if(!this.visible)return;
      }
    }
    if(result.status==="ready")this.openId(book.id);
    else ui.toast(result.status==="rejected"?"部分内容审核未通过，请调整后重新生成":"已保存食谱本，部分内容等待管理员审核");
  },
  open(e){this.openId(e.currentTarget.dataset.id);},
  openId(id){wx.navigateTo({url:"/pages/book/book?id="+encodeURIComponent(id)});},
  close(e) {
    if(this.data.busy)return;
    const id=e.currentTarget.dataset.id;
    wx.showModal({title:"关闭这本食谱本的分享？",content:"好友通过原来的卡片将无法继续查看，私人食谱仍保留。",confirmColor:"#C96F3B",success:async r=>{
      if(!r.confirm)return;
      try{await api.call("bookClose",{id});await this.load();}catch(e){ui.toast(e.message);}
    }});
  },
  remove(e) {
    if(this.data.busy)return;
    const id=e.currentTarget.dataset.id;
    wx.showModal({title:"删除这本食谱本？",content:"分享快照将被清除，已发出的链接会失效。此操作无法恢复，你的私人食谱仍保留。",confirmText:"删除",confirmColor:"#C96F3B",success:async r=>{
      if(!r.confirm || this.data.busy)return;
      this.setData({busy:true,error:""});
      try {
        await api.call("bookDelete",{id});
        this.requestId=null;
        await this.load();
        ui.toast("食谱本已删除");
      }catch(e){this.setData({error:e.message});}
      finally{this.setData({busy:false});}
    }});
  },
  onShareAppMessage(e) {
    const id=e && e.target && e.target.dataset.id;
    const book=this.data.books.find(b=>b.id===id && b.status==="ready");
    return book?{title:book.title+" · "+book.count+" 道",path:"/pages/book/book?id="+book.id,imageUrl:book.shareImage || "/assets/book.png"}:{title:"总算有谱",path:"/pages/home/home",imageUrl:"/assets/book.png"};
  },
});
