const store=require('../../utils/store'),ui=require('../../utils/ui'),auth=require('../../utils/auth');
const temporary=require('../../utils/pdf-files'),personalPage=require('../../utils/personal-page');
Page(personalPage({
  data:{items:[],selectedCount:0,total:0,limit:24,busy:false,progress:'',error:'',hasMore:false,bookTitle:''},
  onShow(){
    this.visible=true;
    if(this.previewLeft){this.clearPreview();this.setData({progress:'本次导出已结束，需要时可重新导出。'});}
    if(this.accountOwner!==auth.info().owner){this.accountOwner=auth.info().owner;this.selected=null;this.setData({bookTitle:'',error:'',progress:''});}
    if(!this.job)this.setData({busy:false});
    this.refresh();
  },
  onHide(){this.visible=false;if(this.previewPath)this.previewLeft=true;},
  onUnload(){this.destroyed=true;this.visible=false;if(this.job)this.job.cancelled=true;if(!this.previewLeft)this.clearPreview();},
  clearPreview(){
    if(this.previewPath)temporary.remove(this.previewPath);
    this.previewPath='';this.previewLeft=false;
  },
  refresh(){
    this.recipes=store.read().recipes.filter(r=>r.mine&&!r.example);
    if(!this.selected)this.selected=new Set(this.recipes.map(r=>r.id));
    const ids=new Set(this.recipes.map(r=>r.id));this.selected=new Set([...this.selected].filter(id=>ids.has(id)));
    this.setData({total:this.recipes.length,selectedCount:this.selected.size,items:this.recipes.slice(0,this.data.limit).map(r=>({id:r.id,title:r.title,selected:this.selected.has(r.id),source:r.originAuthor?'原作者：'+(r.originAuthor.nickname||'原作者'):'我的原创'})),hasMore:this.recipes.length>this.data.limit});
  },
  name(e){this.setData({bookTitle:e.detail.value});},
  toggle(e){if(this.data.busy)return;const id=e.currentTarget.dataset.id;this.selected.has(id)?this.selected.delete(id):this.selected.add(id);this.refresh();},
  toggleAll(){if(this.data.busy)return;this.selected=this.selected.size===this.recipes.length?new Set():new Set(this.recipes.map(r=>r.id));this.refresh();},
  moreRecipes(){this.setData({limit:this.data.limit+24});this.refresh();},
  canvas(){return new Promise((resolve,reject)=>{this.createSelectorQuery().select('#pdfCanvas').fields({node:true,size:true}).exec(rows=>rows[0]&&rows[0].node?resolve(rows[0].node):reject(Error('导出画布未准备好，请重试')));});},
  async generate(){
    if(this.data.busy)return;
    if(!auth.complete())return ui.requireProfile(this,()=>this.generate());
    if(!this.selected.size)return ui.toast('请选择食谱');
    this.clearPreview();
    const job={cancelled:false,owner:auth.info().owner};this.job=job;
    const cancelled=()=>job.cancelled||auth.info().owner!==job.owner;
    this.setData({busy:true,error:'',progress:'准备导出…'});
    let result;
    try{
      const recipes=JSON.parse(JSON.stringify(this.recipes.filter(r=>this.selected.has(r.id))));
      const profile=auth.info().profile||{};
      result=await require('../../utils/pdf-export').exportBook({canvas:await this.canvas(),recipes,title:this.data.bookTitle.trim()||'我的家常食谱',nickname:profile.nickname||'',progress:progress=>{if(!cancelled()&&!this.destroyed)this.setData({progress});},cancelled});
      if(cancelled())return;
      this.previewPath=result.filePath;this.previewLeft=false;
      this.setData({progress:'请在 PDF 预览菜单中保存，返回后临时文件将清理。'});
      await this.open(result.filePath);
    }catch(e){this.clearPreview();if(result)temporary.remove(result.filePath);if(!cancelled()&&!this.destroyed)this.setData({error:e.message||e.errMsg||'导出失败，请重试',progress:''});}
    finally{
      if(cancelled()&&result)temporary.remove(result.filePath);
      if(this.job===job){this.job=null;if(!this.destroyed){const update={busy:false};if(job.cancelled&&auth.info().owner===job.owner)update.progress='已取消本次导出。';this.setData(update);}}
    }
  },
  open(filePath){return new Promise((resolve,reject)=>wx.openDocument({filePath,fileType:'pdf',showMenu:true,success:resolve,fail:()=>reject(Error('当前设备无法预览 PDF，请稍后重新导出'))}));},
  cancel(){if(this.job)this.job.cancelled=true;this.setData({progress:'正在取消…'});}
}));
