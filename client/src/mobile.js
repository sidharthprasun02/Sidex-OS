export function saveExam(exam, storage) {
  const { code, date, start, end, room } = exam;
  const items = JSON.parse(storage.getItem("campus.exams") || "[]").filter(
    (row) => row.code !== code || row.date !== date || row.start !== start,
  );
  items.push({ code, date, start, end, room });
  items.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  storage.setItem("campus.exams", JSON.stringify(items));
}
export let installPrompt = null;
export function setup() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    window.dispatchEvent(new Event("installready"));
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    window.dispatchEvent(new Event("installready"));
  });
  if (import.meta.env.PROD && navigator.serviceWorker)
    navigator.serviceWorker
      .register("/sw.js")
      .catch(() => console.warn("Offline mode unavailable"));
}
export async function install() {
  const event = installPrompt;
  installPrompt = null;
  window.dispatchEvent(new Event("installready"));
  await event?.prompt();
}
