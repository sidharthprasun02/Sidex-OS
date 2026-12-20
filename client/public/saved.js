const panel = document.querySelector("section"),
  clear = document.querySelector("button");
try {
  const rows = JSON.parse(localStorage.getItem("campus.exams") || "[]");
  for (const r of rows) {
    const item = document.createElement("article");
    const title = document.createElement("strong");
    title.textContent = r.code + " · " + r.date;
    item.append(title, document.createElement("br"), r.start + " – " + r.end + " · " + r.room);
    panel.append(item);
  }
  if (!rows.length) panel.textContent = "No exams saved on this device.";
  clear.hidden = !rows.length;
  clear.onclick = () => {
    localStorage.removeItem("campus.exams");
    panel.textContent = "Saved exams cleared.";
    clear.hidden = true;
  };
} catch {
  panel.textContent = "Saved exams are unavailable in this browser.";
}
