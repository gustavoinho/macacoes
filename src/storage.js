
const KEY = "estoque_app_v1";
const USAGE_HISTORY_KEY = "estoque_app_historico_uso_v1";

export const loadItems = () => {
  try {
    const data = localStorage.getItem(KEY);
    if (!data) return [];

    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error("load error:", e);
    return [];
  }
};

export const saveItems = (items) => {
  try {
    if (!Array.isArray(items)) return;
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch (e) {
    console.error("save error:", e);
  }
};

export const loadUsageHistory = () => {
  try {
    const data = localStorage.getItem(USAGE_HISTORY_KEY);
    if (!data) return [];

    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error("usage history load error:", e);
    return [];
  }
};

export const saveUsageHistory = (records) => {
  try {
    if (!Array.isArray(records)) return;
    localStorage.setItem(USAGE_HISTORY_KEY, JSON.stringify(records));
  } catch (e) {
    console.error("usage history save error:", e);
  }
};
