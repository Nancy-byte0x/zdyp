let admins = require("./admins.json");
try {admins = require("./admins.local.json");} catch (error) {if (!/not.*(?:found|exist)|cannot find/i.test(error.message || "")) throw error;}

const {decorate} = require("./recipe-classification");
const tables = ["kitchens", "foods", "public_recipes", "recipe_comments", "recipe_tags"];
const missing = e => /not exist|not found|不存在|DATABASE_COLLECTION_NOT_EXIST/i.test(e.message || e.errMsg || "");
async function get(ref) {
  try { return (await ref.get()).data; }
  catch (e) { if (!missing(e)) throw e; return null; }
}
function upgrade(row, table) {
  const {_id, ...data} = row;
  if (table === "kitchens" && data.state && Array.isArray(data.state.recipes)) {
    data.state = {...data.state, recipes:data.state.recipes.map(decorate)};
  }
  if (table === "public_recipes" && data.recipe) data.recipe = decorate(data.recipe);
  if (table === "recipe_tags" && _id === "taste") data.options = require("./recipe-filters.json").find(g => g.id === "taste").options;
  return data;
}
async function run(db, owner, event) {
  if (!admins.includes(owner)) throw Error("仅项目管理员可以迁移数据");
  const table = event.table;
  if (!tables.includes(table)) throw Error("集合不正确");
  const legacy = event.legacy === true;
  const source = legacy ? table : "zdyp_" + table;
  const target = "zdyp_" + table;
  try { await db.createCollection(target); } catch (e) {
    await db.collection(target).limit(1).get();
  }
  let request = db.collection(source).orderBy("_id", "asc");
  if (event.after) request = request.where({_id:db.command.gt(event.after)});
  let rows;
  try { rows = (await request.limit(5).get()).data; }
  catch (e) { if (!missing(e)) throw e; rows = []; }
  if (event.apply === true) await Promise.all(rows.map(async row => {
    await db.runTransaction(async tx => {
      const current = await get(tx.collection(source).doc(row._id));
      if (!current) return;
      const ref = tx.collection(target).doc(row._id);
      if (legacy) {
        const existing = await get(ref);
        if (existing) {
          if (JSON.stringify(upgrade(existing,table)) !== JSON.stringify(upgrade(current,table)))
            throw Error("目标集合存在不同内容，请先处理冲突：" + table + "/" + row._id);
          return;
        }
      }
      await ref.set({data:upgrade({...current,_id:row._id},table)});
    });
  }));
  return {table,source,target,count:rows.length,after:rows.length ? rows[rows.length-1]._id : "",hasMore:rows.length === 5,applied:event.apply === true};
}
module.exports = {run,upgrade};
