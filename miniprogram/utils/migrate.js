const d = require("./domain");
function migrate(input) {
  const data = JSON.parse(JSON.stringify(input));
  data.version = 2;
  data.inventory = (data.inventory || []).map((i) => {
    const item = {
      ...i,
      storedOn: i.storedOn || "",
      zone: i.zone === "frozen" ? "frozen" : "chilled",
    };
    delete item.expiry;
    return item;
  });
  data.logs = (data.logs || []).map((log) => ({
    ...log,
    deductions: (log.deductions || []).map((i) => {
      const item = {
        ...i,
        storedOn: i.storedOn || "",
        zone: i.zone === "frozen" ? "frozen" : "chilled",
      };
      delete item.expiry;
      return item;
    }),
  }));
  for (const key of ["recipes", "shopping", "plans"])
    if (!Array.isArray(data[key])) data[key] = [];
  return data;
}
module.exports = { migrate };
