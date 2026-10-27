const s = require("../../utils/store"),
  parser = require("../../utils/parser"),
  ui = require("../../utils/ui"),
  voice = require("../../utils/voice"),
  config = require("../../config"),
  nutrition = require("../../utils/nutrition"),
  media = require("../../utils/media"),
  d = require("../../utils/domain"),
  seasonings = require("../../utils/seasonings");
Page({
  data: {
    coverFile: "",
    coverLocal: "",
    coverSrc: media.src({ art: "rice" }),
    uploading: false,
    calorieMode: "auto",
    estimate: { calories: 0, partial: 0, complete: false, missing: [] },
    foodNames: [],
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
    ingredients: [{ name: "", quantity: "", unit: "g" }],
    stepsText: "",
    stepRows: [],
    activeStep: "",
    expandAll: false,
    suggestedTags: [],
    note: "",
    showRaw: true,
    saving: false,
    fromPlaza: false,
  },
  onLoad(q) {
    this.autoVoice = q.voice === "1";
    this.setData({
      foodNames: [
        "自动匹配",
        ...nutrition.all().map((f) => f.name + " · " + f.state),
      ],
    });
    if (q.mode === "fridge") {
      this.setData({ mode: "fridge" });
      wx.setNavigationBarTitle({ title: "批量记下食材" });
    }
    if (q.from === "plaza") this.setData({ fromPlaza: true });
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
          calorieMode: r.calories > 0 ? (r.calorieMode || "manual") : "auto",
          minutes: r.minutes,
          calories: r.calories || "",
          servings: r.servings,
          difficulty: r.difficulty,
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
    const update = { ingredients: parsed.ingredients.length ? parsed.ingredients : this.data.ingredients };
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
    const selectedTags = this.data.tags.split(/[，,、]/).map((t) => t.trim()).filter((t) => t && !require("../../utils/food-type").labels.includes(t));
    const estimate = this.data.estimate;
    this.setData({
      selectedTags,
      foodType: require("../../utils/food-type").classify(this.data),
      availableTags: require("../../utils/tags").available().filter((t) => !selectedTags.includes(t)),
      suggestedTags: require("../../utils/tags").recommend({
        ...this.data,
        calories:
          this.data.calorieMode === "auto"
            ? estimate.calories
            : this.data.calories,
        calorieComplete:
          this.data.calorieMode === "auto" ? estimate.complete : true,
      }),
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
    this.setData({ tags: [...list, tag].join("，") });
    this.recommendTags();
  },
  removeTag(e) {
    this.setData({ tags: this.data.selectedTags.filter((t) => t !== e.currentTarget.dataset.tag).join("，") });
    this.recommendTags();
  },
  textBlur() {
    this.setData({ stepRows: this.data.stepRows, stepsText: this.data.stepsText, raw: this.data.raw, note: this.data.note });
    this.updateEstimate();
  },
  detectSeasonings() {
    const added = seasonings.detect(this.data.stepsText, this.data.ingredients);
    this.setData({ ingredients: [...this.data.ingredients, ...added] });
    this.updateEstimate();
    if (added.length) ui.toast("已提取调料，请核对名称并补充用量");
  },
  updateEstimate() {
    this.setData({
      ingredients: this.data.ingredients.map((i) => ({ ...i, isSeasoning: seasonings.isSeasoning(i), unitHint: nutrition.unitHint(i) || i.conversionNote || "" })),
      estimate: nutrition.estimate(this.data.ingredients, this.data.servings, this.data.stepsText),
    });
    this.recommendTags();
  },
  calorieMode(e) {
    this.setData({ calorieMode: e.currentTarget.dataset.value });
    this.updateEstimate();
  },
  foodMatch(e) {
    const index = Number(e.currentTarget.dataset.index),
      chosen = Number(e.detail.value);
    this.setData({
      ["ingredients[" + index + "].nutritionId"]: chosen
        ? nutrition.all()[chosen - 1].id
        : "",
    });
    this.updateEstimate();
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
        if (cover.pending) ui.toast("照片已存本机，联网后上传");
      }
    } catch (error) {
      if (!/cancel/.test(error.errMsg || error.message || ""))
        ui.toast(error.message || "照片没有选好，请重试");
    } finally {
      this.setData({ uploading: false });
    }
  },
  refreshStepImages() {
    this.setData({
      stepRows: this.data.stepRows.map((row) => ({
        ...row,
        coverSrc: row.coverFile || row.coverLocal ? media.src(row) : "",
      })),
    });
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
  ingredient(e) {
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
        { name: "", quantity: "", unit: "g", isSeasoning: !!(e && e.currentTarget.dataset.seasoning) },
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
      quantity: state.mode === "recipe" && seasonings.isSeasoning(i) ? 0 : Number(i.quantity),
      unit: state.mode === "recipe" && seasonings.isSeasoning(i) ? "适量" : i.unit.trim(),
      nutritionId: i.nutritionId || "",
      grams: Number(i.grams) || 0,
      isSeasoning: seasonings.isSeasoning(i),
    }));
    if (
      !ingredients.length ||
      ingredients.some(
        (i) =>
          !i.name || !Number.isFinite(i.quantity) || (i.quantity <= 0 && !(state.mode === "recipe" && i.isSeasoning && i.quantity === 0)) || !i.unit,
      )
    )
      return ui.toast("请补齐每种食材的名称、数量和单位");
    const unitWarning = ingredients.map(nutrition.unitHint).find(Boolean);
    if (unitWarning) return ui.toast(unitWarning);
    if (ingredients.some((i) => !Number.isFinite(i.grams) || i.grams < 0))
      return ui.toast("可食重量请填大于 0 的克数，也可以留空");
    if (ingredients.length > 30) return ui.toast("每道菜最多记录 30 种食材");
    if (state.mode === "fridge") {
      if (!state.storedOn || state.storedOn > d.today())
        return ui.toast("请选择今天或之前的存放日期");
      try {
        s.addInventory(
          ingredients.map((i) => ({
            ...i,
            category: (nutrition.match(i.name) || {}).category || "其他",
            storedOn: state.storedOn,
            zone: state.zone,
          })),
        );
        ui.toast("已放入冰箱，存放日期已记好");
        wx.navigateBack();
      } catch (e) {
        ui.toast(e.message);
      }
      return;
    }
    if (config.cloudEnv && state.coverLocal && !state.coverFile)
      return ui.toast("封面尚未上传成功，请联网后重新选择");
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
    if (
      state.calories !== "" &&
      (!Number.isFinite(Number(state.calories)) || Number(state.calories) < 0)
    )
      return ui.toast("热量应为非负数，也可以留空");
    const autoCalories = state.calorieMode === "auto" || state.calories === "";
    this.setData({ saving: true });
    try {
      const draft = {
        ...this.original,
        id: this.recipeId,
        title: state.title.trim(),
        minutes: Number(state.minutes),
        calories:
          autoCalories
            ? nutrition.estimate(ingredients, state.servings, state.stepsText).calories
            : Number(state.calories) || 0,
        calorieMode: autoCalories ? "auto" : "manual",
        calorieComplete:
          autoCalories
            ? nutrition.estimate(ingredients, state.servings, state.stepsText).complete
            : true,
        coverFile: state.coverFile,
        coverLocal: state.coverFile ? "" : state.coverLocal,
        servings: Number(state.servings),
        difficulty: state.difficulty,
        tags: state.tags
          .split(/[，,、]/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8),
        ingredients,
        steps: rows.map((row) => row.text.trim()),
        stepImages: rows.map((row) => ({
          coverFile: row.coverFile || "",
          coverLocal: row.coverFile ? "" : row.coverLocal || "",
        })),
        note: state.note,
        art: (this.original && this.original.art) || "rice",
      };
      draft.tags = require("../../utils/food-type").tags(draft).slice(0, 8);
      if (config.cloudEnv) {
        const check = await require("../../utils/community").checkRecipe(draft);
        draft.reviewStatus = check.status;
        draft.reviewId = check.id;
      }
      const id = s.saveRecipe(draft);
      if (draft.reviewStatus === "pending")
        ui.toast("已保存，内容待管理员审核");
      if (draft.reviewStatus === "rejected")
        ui.toast("已保存为私人记录，审核未通过，不能公开");
      wx.redirectTo({ url: "/pages/recipe/recipe?id=" + id });
    } catch (e) {
      ui.toast(e.message);
      this.setData({ saving: false });
    }
  },
});
