const api=require('../../utils/community'),ui=require('../../utils/ui'),auth=require('../../utils/auth');
const personalPage=require('../../utils/personal-page');
Page(personalPage({
 data:{items:[],loading:false,error:'',hasMore:false},
 onShow(){this.visible=true;this.polls=0;this.setData({loading:false});this.load();},
 onHide(){this.visible=false;this.token=(this.token||0)+1;clearTimeout(this.timer);},
 onUnload(){this.closed=true;this.onHide();},
 async load(more){
  if(this.data.loading)return;more=more===true;clearTimeout(this.timer);
  const owner=auth.info().owner,token=this.token=(this.token||0)+1;
  if(this.owner!==owner){this.owner=owner;this.setData({items:[]});}
  this.setData({loading:true,error:''});
  try{
   const r=await api.myReviews(more?this.offset||0:0);
   if(this.closed||this.token!==token||auth.info().owner!==owner)return;
   const rows=r.items.filter(x=>x.status==='rejected'||x.status==='pending'&&!x.automaticPending||x.status==='approved'&&x.reviewedByAdmin).map(x=>({...x,label:x.automaticPending&&x.status==='pending'?'图片检测中':({pending:'待人工审核',approved:'人工审核通过，可继续保存',rejected:'未通过，请修改'})[x.status]||x.status}));
   const items=more?[...this.data.items,...rows]:rows;this.offset=r.nextOffset||0;
   this.setData({items:[...new Map(items.map(x=>[x.id,x])).values()],hasMore:!!r.hasMore});
   if(!more&&this.visible&&r.automaticProcessing&&this.polls++<10)this.timer=setTimeout(()=>this.load(),3000);
  }catch(e){if(this.token===token)this.setData({error:e.message});}
  finally{if(this.token===token&&!this.closed)this.setData({loading:false});}
 },
 more(){this.load(true);},
 edit(e){ui.go('editor','?reviewId='+encodeURIComponent(e.currentTarget.dataset.id));},
 withdraw(e){ui.confirm('撤回这版内容？','不会删除上一版已通过的食谱。',async()=>{try{await api.withdrawReview(e.currentTarget.dataset.id);this.load();}catch(e){ui.toast(e.message);}});}
}));
