const tables = new Set(['kitchens', 'foods', 'public_recipes', 'recipe_comments', 'recipe_tags']);
function name(value) {
  value = value.replace(/^zdyp_/, '');
  if (!tables.has(value)) throw Error('Unknown application collection');
  return 'zdyp_' + value;
}
function check(result) {
  if (result && result.code) throw Object.assign(Error(result.message || 'Database request failed'), {code: result.code});
  return result;
}
function reference(ref, isDocument = false) {
  return new Proxy(ref, {get(target, key) {
    if (['set', 'update', 'add'].includes(key)) return async ({data}) => check(await target[key](data));
    if (key === 'get') return async () => {
      const result = check(await target.get());
      if (!isDocument) return result;
      const data = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!data) throw Error('document not found');
      return {...result, data};
    };
    if (key === 'remove') return async () => check(await target.remove());
    if (typeof target[key] === 'function') return (...args) => reference(target[key](...args), key === 'doc' || isDocument);
    return target[key];
  }});
}
function database(raw) {
  return new Proxy(raw, {get(target, key) {
    if (key === 'collection') return (table) => reference(target.collection(name(table)));
    if (key === 'createCollection') return async (table) => check(await target.createCollection(name(table)));
    if (key === 'runTransaction') return (callback) => target.runTransaction(tx => callback(database(tx)));
    return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
  }});
}
module.exports = {database, name};
