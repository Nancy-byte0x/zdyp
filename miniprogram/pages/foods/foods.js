const api=require('../../utils/sync'),ui=require('../../utils/ui');
const personalPage = require("../../utils/personal-page");
Page(personalPage({
 data:{allowed:false,loading:true,busy:false,query:'',items:[],visible:[],editing:false,iconPicker:false,form:{},categories:[],arts:[],more:false},
 onShow(){this.load();},
 async load(){this.setData({loading:true,allowed:false,error:''});try{const r=await api.call('foodAdminList');this.items=r.items;this.setData({allowed:true,categories:r.categories,arts:r.arts.map(art=>({art,src:'/assets/'+art+'.png'}))});this.search();}catch(e){this.setData({allowed:false,error:e.message});}finally{this.setData({loading:false});}},
 search(e){if(e)this.setData({query:e.detail.value});const q=this.data.query.trim();const items=(this.items||[]).filter(f=>!q||[f.name,...(f.aliases||[])].some(n=>n.includes(q)));this.matches=items;this.limit=30;this.showItems();},
 showItems(){this.setData({visible:this.matches.slice(0,this.limit).map(f=>({...f,key:f.id||f.name,src:'/assets/'+(f.art||'jar')+'.png'})),more:this.matches.length>this.limit,count:this.matches.length});},
 more(){this.limit+=30;this.showItems();},
 edit(e){if(this.data.busy)return;const f=(this.items||[]).find(f=>(f.id||f.name)===e.currentTarget.dataset.key);if(f)this.setData({editing:true,editingExisting:true,form:{...f,aliasesText:(f.aliases||[]).join('，'),kcal100g:f.kcal100g==null?'':String(f.kcal100g)},iconPicker:false,categoryIndex:Math.max(0,this.data.categories.indexOf(f.category))});},
 add(){this.setData({editing:true,editingExisting:false,iconPicker:false,categoryIndex:0,form:{id:'',name:'',aliasesText:'',category:'蔬果',art:'greens',kcal100g:'',state:'',source:''}});},
 field(e){this.setData({['form.'+e.currentTarget.dataset.field]:e.detail.value});},
 category(e){this.setData({'form.category':this.data.categories[Number(e.detail.value)],categoryIndex:Number(e.detail.value)});},
 icons(){this.setData({iconPicker:!this.data.iconPicker});},
 icon(e){this.setData({'form.art':e.currentTarget.dataset.art,iconPicker:false});},
 close(){if(!this.data.busy)this.setData({editing:false});},stop(){},
 async save(){if(this.data.busy)return;const f=this.data.form;if(!f.name.trim())return ui.toast('请填写食材名称');this.setData({busy:true});try{await api.call('foodAdminSave',{food:{...f,aliases:f.aliasesText.split(/[，,、\n]/).map(s=>s.trim()).filter(Boolean)}});this.setData({editing:false});await api.catalog();await this.load();ui.toast('食材已保存');}catch(e){ui.toast(e.message);}finally{this.setData({busy:false});}}
}));
