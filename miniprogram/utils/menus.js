function servings(value, fallback=1) {
  const number=Number(value);
  return Number.isInteger(number) && number>=1 && number<=20 ? number : fallback;
}
function items(plan, recipes) {
  return [...new Set(plan.recipeIds || [])].map(recipeId=>{
    const recipe=recipes.find(r=>r.id===recipeId);
    const count=servings((plan.servingsByRecipe || {})[recipeId],servings(recipe && recipe.servings));
    return {recipeId,recipe,title:recipe ? recipe.title : "食谱已移除",servings:count,missing:!recipe};
  });
}
module.exports={servings,items};
