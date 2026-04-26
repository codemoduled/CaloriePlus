// Veri kaydetme/okuma - Electron varsa dosyaya, yoksa localStorage'a
const hasElectron = typeof window !== 'undefined' && window.api;

export async function loadData(filename, defaultValue) {
  try {
    if (hasElectron) {
      const data = await window.api.readData(filename);
      return data ?? defaultValue;
    } else {
      const raw = localStorage.getItem(filename);
      return raw ? JSON.parse(raw) : defaultValue;
    }
  } catch {
    return defaultValue;
  }
}

export async function saveData(filename, data) {
  try {
    if (hasElectron) {
      await window.api.writeData(filename, data);
    } else {
      localStorage.setItem(filename, JSON.stringify(data));
    }
  } catch (e) {
    console.error('Save error:', e);
  }
}