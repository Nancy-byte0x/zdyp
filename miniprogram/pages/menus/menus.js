const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui");
const menuModel=require("../../utils/menus");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: {
    plans: [],
    recipes: [],
    selected: [],
    name: "",
    date: d.today(),
    showForm: false,
    confirmingId: "",
    editingId:"",detailId:"",detail:null,servingsByRecipe:{},
  },
  onLoad(q) {
    this.addId = q.add;
    this.addServings = menuModel.servings(q.servings,0);
  },
  onShow() {
    this.refresh();
    ui.watch(this);
    if (this.addId) {
      this.setData({ showForm: true, selected: [this.addId], servingsByRecipe:this.addServings ? {[this.addId]:this.addServings} : {} });
      this.addId = null;
      this.updateSelection();
    }
  },
  onHide() {
    ui.unwatch(this);
  },
  onUnload() {
    ui.unwatch(this);
  },
  refresh() {
    const state = s.read();
    this.setData({
      plans: state.plans.map(p => {
        const items=menuModel.items(p,state.recipes);
        return {...p,items,titles:items.map(item=>item.title+"（"+item.servings+"人份）").join(" / ")};
      }),
      recipes: state.recipes.filter((r) => r.mine || r.id === this.addId),
    });
    this.updateSelection();
    if(this.data.detailId)this.setData({detail:this.data.plans.find(p=>p.id===this.data.detailId) || null});
  },
  updateSelection() {
    const rows=this.data.recipes.filter(r=>!r.missing || this.data.selected.includes(r.id)).map(r => ({
      ...r,selected:this.data.selected.includes(r.id),
      menuServings:menuModel.servings(this.data.servingsByRecipe[r.id],menuModel.servings(r.servings)),
    }));
    for(const id of this.data.selected)if(!rows.some(r=>r.id===id))
      rows.push({id,title:"食谱已移除",missing:true,selected:true,menuServings:menuModel.servings(this.data.servingsByRecipe[id])});
    this.setData({recipes:rows});
  },
  servings(e) {
    const {id,delta}=e.currentTarget.dataset;
    const row=this.data.recipes.find(r=>r.id===id);
    if(!row || !row.selected || row.missing)return;
    const count=Math.max(1,Math.min(20,row.menuServings+Number(delta)));
    this.setData({servingsByRecipe:{...this.data.servingsByRecipe,[id]:count}});
    this.updateSelection();
  },
  view(e) {
    const id=e.currentTarget.dataset.id;
    this.setData({detailId:id,detail:this.data.plans.find(p=>p.id===id) || null});
  },
  stop(){},
  closeDetail(){this.setData({detailId:"",detail:null});},
  edit(e) {
    const id=e.currentTarget.dataset.id;
    const plan=s.read().plans.find(p=>p.id===id);
    if(!plan)return ui.toast("菜单已不存在，请刷新后重试");
    const rows=menuModel.items(plan,s.read().recipes);
    this.setData({editingId:id,showForm:true,detailId:"",detail:null,name:plan.name,date:plan.date,
      selected:rows.map(item=>item.recipeId),servingsByRecipe:Object.fromEntries(rows.map(item=>[item.recipeId,item.servings])),editingCompleted:!!plan.completedAt});
    this.updateSelection();
  },
  openRecipe(e) {
    const id=e.currentTarget.dataset.id;
    if(!s.recipe(id))return ui.toast("这道食谱已移除，可编辑菜单重新选择");
    ui.go("recipe","?id="+encodeURIComponent(id)+"&servings="+menuModel.servings(e.currentTarget.dataset.servings));
  },
  toggle(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({
      selected: this.data.selected.includes(id)
        ? this.data.selected.filter((x) => x !== id)
        : [...this.data.selected, id],
    });
    this.updateSelection();
  },
  field(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  add() {
    this.setData({ showForm: true, selected: [], name: "", date: d.today(),editingId:"",detailId:"",detail:null,servingsByRecipe:{},editingCompleted:false });
    this.updateSelection();
  },
  cancel() {
    this.setData({ showForm: false, editingId:"" });
  },
  async save() {
    if(this.data.saving)return;
    if (!this.data.selected.length) return ui.toast("至少选一道菜吧");
    this.setData({saving:true});
    try {
      if(require('../../config').cloudEnv)await require('../../utils/content-check').text(String(this.data.name||'好好吃饭的一餐'));
      const recipes=s.read().recipes;
      const servingsByRecipe={};
      for(const id of this.data.selected) {
        const recipe=recipes.find(r=>r.id===id);
        if(!recipe || recipe.example)throw Error("请移除已失效的食谱并重新选择");
        servingsByRecipe[id]=menuModel.servings(this.data.servingsByRecipe[id],menuModel.servings(recipe.servings));
      }
      const editingId=this.data.editingId;
      s.write(state => {
        const old=editingId ? state.plans.find(p=>p.id===editingId) : null;
        if(editingId && !old)throw Error("菜单已不存在，请刷新后重试");
        const values={name:String(this.data.name || "").trim() || "好好吃饭的一餐",date:this.data.date,recipeIds:[...this.data.selected],servingsByRecipe};
        if(old)Object.assign(old,values);
        else state.plans.unshift({id:s.id("p"),...values});
      });
      this.setData({showForm:false,editingId:"",detailId:editingId});
      this.refresh();
      ui.toast(editingId ? "菜单已更新" : "菜单已保存");
    }catch(error){ui.toast(error.message);}finally{this.setData({saving:false});}
  },
  buy(e) {
    try {
      const {needs,spices}=s.menuNeeds(e.currentTarget.dataset.id);
      const missing=needs.filter(i=>!i.enough).map(i=>({...i,quantity:i.missing}));
      if(!missing.length)return ui.toast("菜单所需的食材，冰箱里都有");
      s.addShopping(missing,spices);
      ui.go("shopping");
    }catch(error){ui.toast(error.message);}
  },
  finish(e) {
    if (this.data.confirmingId) return;
    if (!require("../../utils/auth").complete())
      return ui.requireProfile(this, () => this.finish(e));
    const planId = e.currentTarget.dataset.id;
    try {
      const preview = s.menuNeeds(planId);
      if (preview.plan.completedAt) return ui.toast("这份菜单已经完成");
      const shortages = preview.needs.filter(item => !item.enough).map(item =>
        item.unit === "适量" ? item.name + "（适量）" : item.name + "还差 " + item.missing + " " + item.unit,
      ).join("、");
      this.setData({confirmingId:planId});
      wx.showModal({
        title:"这份菜单，全部做好了吗？",
        content:"共 " + preview.count + " 道菜，按菜单中保存的人份合并计算。" +
          (shortages ? "缺少：" + shortages + "。确认后扣除现有的对应食材。" : "确认后扣除本餐所用食材。") +
          "可在首页撤销最近一餐。",
        confirmText:"确认完成",
        confirmColor:"#C96F3B",
        success:r => {
          if (!r.confirm) return;
          try { s.cookMenu(planId); this.refresh(); ui.toast("本餐已完成，冰箱食材已更新"); }
          catch (error) { ui.toast(error.message); }
        },
        complete:() => this.setData({confirmingId:""}),
      });
    } catch (error) { this.setData({confirmingId:""}); ui.toast(error.message); }
  },
  remove(e) {
    ui.confirm("删除这份菜单", "菜谱本身仍会保留。", () => {
      s.write(
        (state) =>
          (state.plans = state.plans.filter(
            (p) => p.id !== e.currentTarget.dataset.id,
          )),
      );
      this.refresh();
    });
  },
  recipes() {
    ui.tab("recipes");
  },
}));
