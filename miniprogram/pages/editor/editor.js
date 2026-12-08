const s = require("../../utils/store"),
  parser = require("../../utils/parser"),
  ui = require("../../utils/ui"),
  voice = require("../../utils/voice"),
  config = require("../../config"),
  nutrition = require("../../utils/nutrition"),
  media = require("../../utils/media"),
  d = require("../../utils/domain"),
  seasonings = require("../../utils/seasonings");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: {
    coverFile: "",
    coverLocal: "",
    coverSrc: media.src({ art: "rice" }),
    uploading: false,
    calorieMode: "auto",
    estimate: { calories: 0, partial: 0, complete: false, missing: [] },
    storedOn: d.today(),
    today: d.today(),
    zone: "chilled",
    mode: "recipe",
    raw: "",
    recording: false,
    voicePhase: "idle",
    voiceError: "",
    voiceEnabled: config.voiceEnabled,
    title: "",
    minutes: 20,
    calories: "",
    servings: 1,
    difficulty: "简单",
    difficulties: ["简单", "进阶", "挑战"],
    tags: "",
    selectedTags: [],
    foodType: "",
    availableTags: [],
    sideGroups:[{id:"extra",name:"辅料"},{id:"seasoning",name:"调料"}],
    sideUnits:["适量","g","勺"],
    ingredients: [{ name: "", quantity: "", unit: "g" }],
    stepsText: "",
    stepRows: [],
    activeStep: "",
    expandAll: false,
    suggestedTags: [],
    note: "",
    showRaw: true,
    saving: false,
    checkingImages: false,
    fromPlaza: false,
  },
  onLoad(q) {
    const reviewOwner=require('../../utils/auth').info().owner;
    if(q.reviewId){this.reviewId=q.reviewId;require('../../utils/community').myReview(q.reviewId).then(result=>{
      if(this.closed||require('../../utils/auth').info().owner!==reviewOwner)return;
      const r=result.recipe;this.recipeId=r.id||s.id('r');this.original=r;
      this.setData({title:r.title,coverFile:r.coverFile||'',coverSrc:media.src(r),minutes:r.minutes,servings:r.servings,difficulty:r.difficulty,tags:(r.tags||[]).join('，'),ingredients:r.ingredients,stepsText:r.steps.join('\n'),stepRows:require('../../utils/steps').rows(r.steps,r.stepImages),note:r.note||'',dismissedAutoTags:r.dismissedAutoTags||[]});
      this.setData({activeStep:this.data.stepRows[0].key});this.updateEstimate();this.recommendTags();
    }).catch(e=>ui.toast(e.message));}
    this.editorHeight = wx.getWindowInfo && wx.getWindowInfo().windowHeight;
    this.autoVoice = q.voice === "1";
    if (q.mode === "fridge") {
      this.setData({ mode: "fridge" });
      wx.setNavigationBarTitle({ title: "批量记下食材" });
    }

    if (q.id) {
      const r = s.recipe(q.id);
      if (r) {
        this.recipeId = r.id;
        this.original = r;
        this.setData({
          title: r.title,
          coverFile: r.coverFile || "",
          coverLocal: r.coverLocal || "",
          coverSrc: media.src(r),
          calorieMode: "auto",
          minutes: r.minutes,
          calories: r.calories || "",
          servings: r.servings,
          difficulty: r.difficulty,
          dismissedAutoTags: r.dismissedAutoTags || [],
          tags: r.tags.join("，"),
          ingredients: r.ingredients.map((i) => ({ ...i })),
          stepsText: r.steps.join("\n"),
          stepRows: require("../../utils/steps").rows(r.steps, r.stepImages),
          note: r.note,
          showRaw: true,
        });
      }
    }
    if (!this.data.stepRows.length)
      this.setData({ stepRows: require("../../utils/steps").rows([]) });
    this.setData({ activeStep: this.data.stepRows[0].key });
    this.refreshStepImages();
    this.voice = voice.create(
      (text) => this.receiveTranscript(text),
      (recording, voicePhase) =>
        this.setData({
          recording,
          voicePhase: voicePhase || (recording ? "listening" : "idle"),
        }),
      (message) => {
        this.setData({ voiceError: message });
        ui.toast(message);
      },
    );
    this.coverSubscription = s.subscribe(() => {
      if (this.data.coverFile) this.setData({ coverSrc: media.src(this.data) });
      this.refreshStepImages();
    });
    this.updateEstimate();
    require("../../utils/tags")
      .load()
      .then(() => this.recommendTags());
  },
  onReady() {
    ui.requireProfile(this, () => { if (this.autoVoice && this.voice) this.record(); });
  },
  receiveTranscript(text) {
    this.setData({ raw: this.data.raw + (this.data.raw ? "\n" : "") + text });
    const result =
      this.data.mode === "fridge"
        ? { ingredients: parser.ingredients(text) }
        : parser.recipe(text);
    if (this.data.mode === "fridge") {
      if (result.ingredients.length && !this.data.ingredients.some((i) => i.name))
        this.applyParsed(result);
      else ui.toast("已转成文字，整理后可核对保存");
      return;
    }
    const existing = this.data.ingredients.filter((i) => i.name);
    const additions = result.ingredients.filter((i) => !existing.some((x) => d.name(x.name) === d.name(i.name)));
    this.applyParsed({
      title: this.data.title.trim() ? "" : result.title,
      ingredients: [...existing, ...additions],
      steps: [...this.data.stepsText.split("\n").filter(Boolean), ...result.steps],
    });
  },
  applyParsed(parsed) {
    const update = { hasParsed: true, ingredients: parsed.ingredients.length ? parsed.ingredients : this.data.ingredients };
    if (this.data.mode === "recipe") update.ingredients = [...update.ingredients, ...seasonings.detect((parsed.steps || []).join("。"), update.ingredients)];
    if (parsed.title) update.title = parsed.title;
    if (parsed.steps && parsed.steps.length) {
      update.stepsText = parsed.steps.join("\n");
      update.stepRows = require("../../utils/steps").reconcile(
        this.data.stepRows,
        parsed.steps,
      );
    }
    if (update.stepRows) {
      update.activeStep = update.stepRows[0].key;
      update.expandAll = false;
    }
    this.setData(update);
    this.updateEstimate();
    ui.toast("已整理，请核对再保存");
  },
  recommendTags() {
    const library = require("../../utils/tags");
    const matches = library.recommend(this.data);
    const dismissed = this.data.dismissedAutoTags || [];
    const manual = this.data.tags.split(/[，,、]/).map(t=>t.trim()).filter(t=>t &&
      !library.autoNames.includes(t) && !require("../../utils/food-type").labels.includes(t));
    const selectedTags = [...new Set([...matches.filter(t=>!dismissed.includes(t)), ...manual])];
    this.setData({
      tags:selectedTags.join("，"), selectedTags,
      foodType: require("../../utils/food-type").classify(this.data),
      availableTags: library.available().filter(t=>!selectedTags.includes(t) && (!library.autoNames.includes(t) || matches.includes(t))),
    });
  },
  useTag(e) {
    const list = this.data.tags
      .split(/[，,、]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const tag = e.currentTarget.dataset.tag;
    if (list.includes(tag) || !require("../../utils/tags").available().includes(tag)) return;
    if (list.length >= 8) return ui.toast("最多8个标签");
    this.setData({ tags: [...list, tag].join("，"), dismissedAutoTags:(this.data.dismissedAutoTags || []).filter(t=>t!==tag) });
    this.recommendTags();
  },
  removeTag(e) {
    const tag=e.currentTarget.dataset.tag;
    const dismissed=new Set(this.data.dismissedAutoTags || []);
    if(require("../../utils/tags").autoNames.includes(tag)) dismissed.add(tag);
    this.setData({ tags: this.data.selectedTags.filter(t=>t!==tag).join("，"), dismissedAutoTags:[...dismissed] });
    this.recommendTags();
  },
  textBlur(e) {
    if (e && e.currentTarget.dataset.field === "raw" && !this.data.hasParsed &&
        this.data.raw.trim() && !this.data.title && !this.data.stepsText &&
        !this.data.ingredients.some(i => i.name)) {
      this.parse();
    }
    const field = e && e.currentTarget.dataset.field;
    if (field === "raw" || field === "note") this.setData({ [field]: this.data[field] });
    this.updateEstimate();
  },
  detectSeasonings() {
    const added = seasonings.detect(this.data.stepsText, this.data.ingredients);
    this.setData({ ingredients: [...this.data.ingredients, ...added] });
    this.updateEstimate();
    if (added.length) ui.toast("已提取辅料和调料，请核对");
  },
  updateEstimate() {
    this.setData({
      ingredients: this.data.ingredients.map((i) => ({ ...i, role:seasonings.role(i), isSeasoning: seasonings.isSeasoning(i), unit: this.data.mode==="recipe" && seasonings.isSeasoning(i) && !i.role && !Number(i.quantity) ? "适量" : i.unit, unitHint: nutrition.unitHint(i) || i.conversionNote || "" })),
      estimate: nutrition.estimate(this.data.ingredients, this.data.servings, this.data.stepsText),
    });
    this.recommendTags();
  },
  zone(e) {
    this.setData({ zone: Number(e.detail.value) === 1 ? "frozen" : "chilled" });
  },
  resetCover() {
    if (this.data.uploading) return;
    this.setData({
      coverFile: "",
      coverLocal: "",
      coverSrc: media.src({ art: (this.original && this.original.art) || "rice" }),
    });
  },
  async chooseCover(e) {
    if (this.data.uploading) return;
    this.setData({ uploading: true });
    try {
      const cover = await media.pick(e.currentTarget.dataset.source);
      if (cover) {
        this.setData(cover);
        if (cover.pending) ui.toast((cover.uploadReason || "照片已保留") + "，保存时重试");
      }
    } catch (error) {
      if (!/cancel/.test(error.errMsg || error.message || ""))
        ui.toast(error.message || "照片没有选好，请重试");
    } finally {
      this.setData({ uploading: false });
    }
  },
  refreshStepImages() {
    const changes = {};
    this.data.stepRows.forEach((row, i) => {
      const src = row.coverFile || row.coverLocal ? media.src(row) : "";
      if (src !== (row.coverSrc || "")) changes["stepRows["+i+"].coverSrc"] = src;
    });
    if (Object.keys(changes).length) this.setData(changes);
  },
  selectStep(e) {
    this.setData({ activeStep: e.currentTarget.dataset.key, expandAll: false });
  },
  toggleSteps() {
    this.setData({ expandAll: !this.data.expandAll });
  },
  previewStep(e) {
    const urls = this.data.stepRows
      .filter((r) => r.coverSrc)
      .map((r) => r.coverSrc);
    if (urls.length)
      wx.previewImage({ current: e.currentTarget.dataset.src, urls });
  },
  nextStep(e) {
    const index = this.data.stepRows.findIndex(
      (r) => r.key === e.currentTarget.dataset.key,
    );
    if (index < this.data.stepRows.length - 1)
      this.setData({
        activeStep: this.data.stepRows[index + 1].key,
        expandAll: false,
      });
    else this.addStep();
  },
  focusStepInput(e) {
    this.stepFocus = e.currentTarget.dataset.key;
    this.stepKeyboard(e);
  },
  stepKeyboard(e) {
    // Let the native keyboard adjustment position the focused textarea once.
    // Repeated pageScrollTo calls interrupt native long-press selection.
  },
  blurStepInput(e) {
    if (this.stepFocus === e.currentTarget.dataset.key) {
      this.stepFocus = null;
      this.setData({stepKeyboardHeight: 0});
    }
    this.stepText(e);
    const i = this.data.stepRows.findIndex(row => row.key === e.currentTarget.dataset.key);
    if (i >= 0) this.setData({["stepRows["+i+"].text"]: this.data.stepRows[i].text, stepsText: this.data.stepsText});
    this.updateEstimate();
  },
  stepText(e) {
    const rows = this.data.stepRows.map((row) =>
      row.key === e.currentTarget.dataset.key
        ? { ...row, text: e.detail.value }
        : row,
    );
    // Keep the native textarea selection intact while typing.
    this.data.stepRows = rows;
    this.data.stepsText = rows.map((row) => row.text).join("\n");
  },
  addStep() {
    if (this.data.stepRows.length >= 40) return ui.toast("最多记录 40 个步骤");
    const row = require("../../utils/steps").rows([])[0];
    this.setData({
      stepRows: [...this.data.stepRows, row],
      activeStep: row.key,
      expandAll: false,
    });
  },
  removeStep(e) {
    if (this.data.uploading) return;
    let rows = this.data.stepRows.filter(
      (row) => row.key !== e.currentTarget.dataset.key,
    );
    if (!rows.length) rows = require("../../utils/steps").rows([]);
    this.setData({
      stepRows: rows,
      stepsText: rows.map((row) => row.text).join("\n"),
      activeStep: rows.length ? rows[Math.max(0, rows.length - 1)].key : "",
    });
  },
  async chooseStepImage(e) {
    if (this.data.uploading) return;
    const key = e.currentTarget.dataset.key;
    this.setData({ uploading: true });
    try {
      const image = await media.pick(e.currentTarget.dataset.source);
      if (image)
        this.setData({
          stepRows: this.data.stepRows.map((row) =>
            row.key === key ? { ...row, ...image } : row,
          ),
        });
      if (image && image.pending)
        ui.toast("步骤照片尚未上传，请联网后重新选择");
    } catch (err) {
      if (!/cancel/.test(err.errMsg || err.message || ""))
        ui.toast("照片上传失败，请重试");
    } finally {
      this.setData({ uploading: false });
    }
  },
  removeStepImage(e) {
    this.setData({
      stepRows: this.data.stepRows.map((row) =>
        row.key === e.currentTarget.dataset.key
          ? { ...row, coverFile: "", coverLocal: "", coverSrc: "" }
          : row,
      ),
    });
  },
  onHide() {
    if (this.voice) this.voice.stop();
  },
  onUnload() {
    this.closed=true;
    if (this.coverSubscription) this.coverSubscription();
    if (this.voice) this.voice.destroy();
  },
  field(e) {
    if (["raw", "note"].includes(e.currentTarget.dataset.field)) {
      this.data[e.currentTarget.dataset.field] = e.detail.value;
      return;
    }
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
    if (["servings", "stepsText"].includes(e.currentTarget.dataset.field)) this.updateEstimate();
    else this.recommendTags();
  },
  sideUnit(e) {
    const index=e.currentTarget.dataset.index, unit=this.data.sideUnits[Number(e.detail.value)];
    this.setData({["ingredients["+index+"].unit"]:unit,["ingredients["+index+"].quantity"]:unit==="适量"?"":this.data.ingredients[index].quantity || ""});
    this.updateEstimate();
  },
  ingredient(e) {
    const {index,field}=e.currentTarget.dataset, row=this.data.ingredients[index];
    if(field==="unit")this.setData({["ingredients["+index+"].explicitUnit"]:true});
    if(field==="name" && !row.explicitUnit && !this.original && (this.data.mode==="fridge" || !row.isSeasoning))
      this.setData({["ingredients["+index+"].unit"]:d.foodUnit(e.detail.value,"")||"g"});
    this.setData({
      ["ingredients[" +
      e.currentTarget.dataset.index +
      "]." +
      e.currentTarget.dataset.field]: e.detail.value,
    });
    this.updateEstimate();
  },
  difficulty(e) {
    this.setData({
      difficulty: this.data.difficulties[Number(e.detail.value)],
    });
    this.recommendTags();
  },
  addRow(e) {
    this.setData({
      ingredients: [
        ...this.data.ingredients,
        { name:"",quantity:"",role:e && e.currentTarget.dataset.role || "main", unit:e && e.currentTarget.dataset.role ? "适量":"g" },
      ],
    });
    this.updateEstimate();
  },
  removeRow(e) {
    this.setData({
      ingredients: this.data.ingredients.filter(
        (_, i) => i !== Number(e.currentTarget.dataset.index),
      ),
    });
    this.updateEstimate();
  },
  record() {
    if (!require("../../utils/auth").complete()) return ui.requireProfile(this, () => this.record());
    if (["preparing", "processing"].includes(this.data.voicePhase)) return;
    if (!this.voice) {
      wx.showModal({
        title: "语音识别尚未连接",
        content:
          "需要在正式 AppID 中开通微信同声传译插件。当前可用文字输入，或使用手机键盘自带的语音输入。",
        showCancel: false,
        confirmColor: "#C96F3B",
      });
      return;
    }
    if (this.data.recording) this.voice.stop();
    else {
      this.setData({ voiceError: "" });
      this.voice.start();
    }
  },
  parse() {
    if (!this.data.raw.trim()) return ui.toast("先说说或写下食材和做法");
    const parsed =
      this.data.mode === "fridge"
        ? { ingredients: parser.ingredients(this.data.raw) }
        : parser.recipe(this.data.raw);
    if (!parsed.ingredients.length && !(this.data.mode === "recipe" && (parsed.title || parsed.steps.length)))
      return ui.toast("试试“番茄 2 个，鸡蛋 3 个”这样的格式");
    const apply = () => this.applyParsed(parsed);
    if (this.data.ingredients.some((i) => i.name))
      ui.confirm(
        "替换当前食材清单？",
        "整理结果会替换下方食材，保存前仍可修改。",
        apply,
      );
    else apply();
  },
  sample() {
    this.setData({
      raw:
        this.data.mode === "fridge"
          ? "番茄 2 个，鸡蛋 6 个，西兰花 300 克"
          : "菜名：番茄鸡蛋面。食材：番茄 2 个，鸡蛋 2 个，面条 100 克。做法：番茄切块，鸡蛋打散。炒熟鸡蛋，盛出。炒软番茄，加水下面。面熟后放回鸡蛋，调味出锅。",
    });
  },
  async save() {
    if (!require("../../utils/auth").complete()) return ui.requireProfile(this, () => this.save());
    if (
      this.data.saving ||
      this.data.uploading ||
      this.data.recording ||
      this.data.voicePhase !== "idle"
    )
      return;
    const state = this.data;
    const ingredients = state.ingredients.map((i) => ({
      name: i.name.trim(),
      role:seasonings.role(i),
      quantity: i.unit==="适量" ? 0 : Number(i.quantity),
      unit: state.mode === "recipe" && seasonings.isSeasoning(i) && (i.unit==="适量" || (!i.role && !i.quantity)) ? "适量" : d.foodUnit(i.name,i.unit.trim()),

      isSeasoning: seasonings.isSeasoning(i),
    }));
    if (
      !ingredients.length ||
      ingredients.some(
        (i) =>
          !i.name || !Number.isFinite(i.quantity) || (i.quantity <= 0 && !(state.mode === "recipe" && i.isSeasoning && i.unit==="适量" && i.quantity === 0)) || !i.unit,
      )
    )
      return ui.toast("请补齐每种食材的名称、数量和单位");
    const unitWarning = ingredients.map(nutrition.unitHint).find(Boolean);
    if (unitWarning) return ui.toast(unitWarning);
    if (ingredients.length > 30) return ui.toast("每道菜最多记录 30 种食材");
    if (state.mode === "fridge") {
      if (!state.storedOn || state.storedOn > d.today())
        return ui.toast("请选择今天或之前的存放日期");
      this.setData({saving:true});
      try {
        if(config.cloudEnv)await require('../../utils/content-check').text(ingredients.map(i=>i.name+' '+i.unit).join('\n'));
        s.addInventory(
          ingredients.map((i) => ({
            ...i,
            category: nutrition.category(i.name,(nutrition.match(i.name) || {}).category || "其他"),
            storedOn: state.storedOn,
            zone: state.zone,
          })),
        );
        ui.toast("已放入冰箱，存放日期已记好");
        wx.navigateBack();
      } catch (e) {
        ui.toast(e.message);
      }finally{this.setData({saving:false});}
      return;
    }
    const steps = state.stepsText
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean);
    let rows = state.stepRows || [];
    if (rows.map((row) => row.text).join("\n") !== state.stepsText)
      rows = require("../../utils/steps").reconcile(rows, steps);
    if (
      rows.some((row) => !row.text.trim() && (row.coverFile || row.coverLocal))
    )
      return ui.toast("有图片的步骤请补充文字，或移除图片");
    rows = rows.filter((row) => row.text.trim());
    if (rows.length > 40 || rows.some((row) => row.text.length > 2000))
      return ui.toast("最多 40 步，每步最多 2000 字");
    if (config.cloudEnv && rows.some((row) => row.coverLocal && !row.coverFile))
      return ui.toast("步骤照片尚未上传成功，请联网后重新选择");
    if (!state.title.trim() || !steps.length)
      return ui.toast("菜名和做法也要记下来哦");
    if (
      !Number.isInteger(Number(state.servings)) ||
      Number(state.servings) < 1 ||
      Number(state.servings) > 20
    )
      return ui.toast("份数请填 1 至 20 的整数");
    if (!Number.isFinite(Number(state.minutes)) || Number(state.minutes) <= 0)
      return ui.toast("请填写有效的烹饪时间");
    this.setData({ saving: true, checkingImages:false });
    try {
      let coverFile = state.coverFile;
      if (config.cloudEnv && state.coverLocal && !coverFile) {
        try {
          coverFile = await media.upload(state.coverLocal);
        } catch (error) {
          this.setData({saving:false,checkingImages:false});
          wx.showModal({title:"封面上传未完成",content:media.photoError(error)+"\n照片已保留，可稍后重试。",showCancel:false});
          return;
        }
        this.setData({coverFile, coverLocal: "", coverSrc: media.src({coverFile})});
      }
      const draft = {
        ...this.original,
        id: this.recipeId,
        title: state.title.trim(),
        minutes: Number(state.minutes),
        calories: nutrition.estimate(ingredients, state.servings, state.stepsText).calories,
        calorieMode: "auto",
        calorieComplete: nutrition.estimate(ingredients, state.servings, state.stepsText).complete,
        coverFile,
        coverLocal: coverFile ? "" : state.coverLocal,
        servings: Number(state.servings),
        difficulty: state.difficulty,
        dismissedAutoTags: state.dismissedAutoTags || [],
        tags: state.tags
          .split(/[，,、]/)
          .map((t) => t.trim())
          .filter(Boolean),
        ingredients,
        steps: rows.map((row) => row.text.trim()),
        stepImages: rows.map((row) => ({
          coverFile: row.coverFile || "",
          coverLocal: row.coverFile ? "" : row.coverLocal || "",
        })),
        note: state.note,
        art: (this.original && this.original.art) || "rice",
      };
      if(!draft.id||draft.example){draft.id=s.id('r');draft.example=false;}this.recipeId=draft.id;
      draft.tags = require("../../utils/food-type").tags(draft);
      if(draft.tags.length>8) throw Error("最多保存8个标签（含荤素），请取消部分标签");
      if (config.cloudEnv) {
        const community = require("../../utils/community");
        const reviewOwner=require('../../utils/auth').info().owner;
        const check=await require('../../utils/recipe-review').waitForResult(draft,{
          check:r=>community.checkRecipe(r),
          active:()=>!this.closed&&require('../../utils/auth').info().owner===reviewOwner,
          onProcessing:()=>this.setData({checkingImages:true}),
        });
        if(!check){if(!this.closed)this.setData({saving:false,checkingImages:false});return;}
        this.setData({checkingImages:false});
        if(check.recipe){Object.assign(draft,check.recipe);draft.coverLocal='';}
        draft.reviewStatus = check.status;
        draft.reviewId = check.id;
        if(check.status!=='approved'){
          this.setData({saving:false});
          if(check.automaticPending){ui.toast('图片仍在检测中，请稍后再次保存');return;}
          ui.toast(check.status==='rejected'?'内容未通过审核，请修改后重试':'已提交审核，原食谱保持不变');
          if(check.status==='pending')wx.redirectTo({url:'/pages/drafts/drafts'});
          return;
        }
      }
      const id = s.saveRecipe(draft);
      if (draft.reviewStatus === "pending")
        ui.toast("已保存，内容待管理员审核");
      if (draft.reviewStatus === "rejected")
        ui.toast("已保存为私人记录，内容需修改");
      wx.redirectTo({ url: "/pages/recipe/recipe?id=" + id });
    } catch (e) {
      ui.toast(e.message);
      this.setData({ saving: false,checkingImages:false });
    }
  },
}));
