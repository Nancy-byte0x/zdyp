const api=require("../../utils/books");
const role=require("../../utils/seasonings").role;
Page({
  data:{book:null,items:[],page:0,loading:true,error:"",turning:"",preparingPage:false,turnError:"",shareImage:"",detail:null,detailLoading:false},
  onLoad(options) {this.id=options.id;this.load(0);},
  onShow(){this.active=true;this.configureSharing();if(this.data.book && this.data.book.isOwner && !this.data.shareImage)this.prepareCover(this.data.book);},
  onHide(){this.active=false;this.turnVersion=(this.turnVersion || 0)+1;this.closeDetail();this.stopTurn();this.setData({turning:"",preparingPage:false});},
  onUnload(){this.active=false;this.epoch=(this.epoch||0)+1;this.stopTurn();},
  stopTurn(){clearTimeout(this.turnTimer);if(this.finishPause)this.finishPause();},
  pause(ms){
    return new Promise(resolve=>{
      this.finishPause=()=>{this.finishPause=null;resolve();};
      this.turnTimer=setTimeout(this.finishPause,ms);
    });
  },
  async fetchPage(page) {
    if(!this.pageCache)this.pageCache=new Map();
    if(!this.pageFlights)this.pageFlights=new Map();
    const cached=this.pageCache.get(page);
    if(cached && Date.now()-cached.time<60000)return cached.book;
    if(this.pageFlights.has(page))return this.pageFlights.get(page);
    const flight=api.call("bookGet",{id:this.id,page}).then(book=>{
      this.pageCache.set(page,{book,time:Date.now()});
      if(this.pageCache.size>3) {
        const farthest=[...this.pageCache.keys()].sort((a,b)=>Math.abs(b-this.data.page)-Math.abs(a-this.data.page))[0];
        this.pageCache.delete(farthest);
      }
      return book;
    }).finally(()=>this.pageFlights.delete(page));
    this.pageFlights.set(page,flight);
    return flight;
  },
  showBook(book,page) {
    this.setData({book,items:book.items.map(r=>({...r,ingredientText:r.ingredients.map(i=>i.name).join(" · ")})),page,loading:false,turnError:""});
    this.configureSharing();
    wx.setNavigationBarTitle({title:book.title || book.nickname+"的家常食谱"});
    if(book.isOwner)this.prepareCover(book);
  },
  async prepareCover(book){
    try{
      const shareImage=await require("../../utils/book-cover").prepare(this,this.id,book);
      if(this.active){this.setData({shareImage});this.configureSharing();}
    }catch(_){/* A retry keeps native sharing from using the current page screenshot. */}
  },
  retryCover(){if(this.data.book)this.prepareCover(this.data.book);},
  preload(book,page){
    for(const adjacent of [page-1,page+1])if(adjacent>=0 && adjacent<book.pages)this.fetchPage(adjacent).catch(()=>{});
  },
  async load(page) {
    const epoch=(this.epoch||0)+1;this.epoch=epoch;
    this.setData({loading:true,error:""});
    try {
      const book=await this.fetchPage(page);
      if(epoch!==this.epoch)return;
      this.showBook(book,page);
      this.preload(book,page);
    }catch(e){
      if(epoch===this.epoch){this.setData({error:e.message,loading:false,book:null,items:[]});this.configureSharing();}
    }
  },
  configureSharing(){
    if(this.data.book && this.data.book.isOwner && this.data.shareImage) {
      if(wx.showShareMenu)wx.showShareMenu({menus:["shareAppMessage"]});
    }else if(wx.hideShareMenu)wx.hideShareMenu({menus:["shareAppMessage","shareTimeline"]});
  },
  retry(){this.pageCache=new Map();this.load(this.data.page);},
  async turn(delta) {
    if(this.data.turning || this.data.preparingPage || this.data.loading || this.data.detail || this.data.detailLoading)return;
    const page=this.data.page+delta;
    if(!this.data.book || page<0 || page>=this.data.book.pages)return;
    const version=(this.turnVersion || 0)+1;this.turnVersion=version;
    this.setData({preparingPage:true,turnError:""});
    try {
      const book=await this.fetchPage(page);
      if(!this.active || version!==this.turnVersion)return;
      const direction=delta>0?"forward":"back";
      this.setData({preparingPage:false,turning:"page-leave-"+direction});
      await this.pause(240);
      if(!this.active || version!==this.turnVersion)return;
      this.showBook(book,page);
      this.setData({turning:"page-enter-"+direction});
      await this.pause(300);
      if(this.active && version===this.turnVersion){this.setData({turning:""});this.preload(book,page);}
    }catch(e){if(this.active && version===this.turnVersion)this.setData({preparingPage:false,turning:"",turnError:e.message});}
  },
  previous(){return this.turn(-1);},next(){return this.turn(1);},
  touchStart(e){this.touch=e.changedTouches[0];},
  touchEnd(e){
    if(!this.touch)return;
    const end=e.changedTouches[0],dx=end.clientX-this.touch.clientX,dy=end.clientY-this.touch.clientY;
    this.touch=null;
    if(Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)*1.5)this.turn(dx<0?1:-1);
  },
  async openRecipe(e) {
    if(this.data.detailLoading || this.data.turning)return;
    this.setData({detailLoading:true,detail:null,detailError:""});
    const index=e.currentTarget.dataset.index;
    const version=(this.detailVersion||0)+1;this.detailVersion=version;
    try {
      const result=await api.call("bookGet",{id:this.id,recipeIndex:Number(index)});
      if(this.detailVersion!==version)return;
      const r=result.items[0];
      const ingredientGroups=[{id:"main",name:"所需食材"},{id:"extra",name:"所需辅料"},{id:"seasoning",name:"所需调料"}]
        .map(g=>({...g,items:r.ingredients.filter(i=>role(i)===g.id)})).filter(g=>g.items.length);
      this.setData({detail:{...r,ingredientGroups}});
    }catch(e){if(this.detailVersion===version)this.setData({detailError:e.message});}
    finally{if(this.detailVersion===version)this.setData({detailLoading:false});}
  },
  closeDetail(){this.detailVersion=(this.detailVersion||0)+1;this.setData({detail:null,detailLoading:false,detailError:""});},
  stop(){},
  preview(e){const src=e.currentTarget.dataset.src;if(src && /^https?:/.test(src))wx.previewImage({current:src,urls:[src]});},
  imageError(e){const key=e.currentTarget.dataset.key;if(key)this.setData({[key]:"/assets/rice.png"});},
  home(){wx.switchTab({url:"/pages/recipes/recipes"});},
  onShareAppMessage(){return this.data.book && this.data.book.isOwner?{title:(this.data.book.title || this.data.book.nickname+"的家常食谱")+" · "+this.data.book.count+" 道",path:"/pages/book/book?id="+this.id,imageUrl:this.data.shareImage || "/assets/book.png"}:{title:"总算有谱",path:"/pages/home/home",imageUrl:"/assets/book.png"};},
});
