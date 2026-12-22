import { pagesToPdf } from "./pdf.js";

export function sheet(height) {
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1240, height);
  ctx.fillStyle = "#0071e3";
  ctx.fillRect(0, 0, 1240, 17);
  function line(text, y, size = 30, x = 70, width = 1100, color = "#1d1d1f", weight = 500) {
    ctx.fillStyle = color;
    ctx.font = weight + " " + size + "px system-ui, sans-serif";
    ctx.fillText(String(text ?? "—"), x, y, width);
  }
  function label(text, y, x, width) {
    line(text, y, 24, x, width, "#535359");
  }
  function rule(y) {
    ctx.fillStyle = "#d2d2d7";
    ctx.fillRect(70, y, 1100, 2);
  }
  function blob(type) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed"))), type, 0.94),
    );
  }
  return { line, label, rule, blob, ctx };
}

export async function idCard({ name, enrollment: e, issued, brand = {}, identity = {} }) {
  const { line, label, rule, blob, ctx } = sheet(782);
  const draw = async (src, x, y, size) => {
    if (!src) return;
    const image = document.createElement("img");
    image.src = src;
    await image.decode();
    const ratio = size / Math.max(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, x, y, image.naturalWidth * ratio, image.naturalHeight * ratio);
  };
  await draw(brand.logo, 70, 45, 84);
  await draw(identity.photo, 930, 179, 210);
  line(
    brand.name || "Sidex OS",
    105,
    44,
    brand.logo ? 175 : 70,
    670,
    brand.accent || "#0071e3",
    700,
  );
  label("STUDENT  /  DIGITAL ID", 100, 875, 295);
  rule(155);
  line(name, 272, 65, 70, 810, "#1d1d1f", 650);
  line(e.program.name, 343, 38, 70, 810);
  label(identity.department, 396, 70, 810);
  label("ENROLLMENT NUMBER", 463);
  line(e.rollNumber, 522, 42, 70, 540);
  label("BATCH", 463, 700);
  line(e.batch, 522, 42, 700, 470);
  rule(590);
  line("Semester " + e.semester + "   ·   Section " + e.section, 655);
  label(
    identity.start
      ? "Valid " + identity.start + " to " + identity.end + " IST   /   Verify with a live QR code"
      : "Student copy   /   Generated " + issued + " IST",
    730,
  );
  return blob("image/png");
}
export async function marksheet({ name, enrollment: e, issued, policy }, program, term, rows) {
  const images = [],
    perPage = 12;
  for (let i = 0; i < rows.length; i += perPage) {
    const { line, label, rule, blob } = sheet(1754);
    line("Sidex OS    /    Academic records", 100, 32, 70, 1100, "#0071e3", 650);
    line("Semester marksheet", 202, 64, 70, 1100, "#1d1d1f", 650);
    line(name, 285, 40);
    label(
      program.program +
        "   ·   Semester " +
        term.semester +
        "   ·   Current roll number " +
        (e?.rollNumber ?? "unavailable"),
      338,
    );
    rule(394);
    const xs = [70, 566, 711, 842, 949, 1060];
    const widths = [465, 125, 110, 90, 95, 108];
    ["Course", "Credits", "Internal", "External", "Total", "Grade"].forEach((v, j) =>
      label(v, 445, xs[j], widths[j]),
    );
    rows.slice(i, i + perPage).forEach((r, index) => {
      const y = 505 + index * 82;
      label(r.code, y, 70, 465);
      line(r.name, y + 31, 25, 70, 465);
      [
        r.credits,
        r.internal == null ? "—" : r.internal + "/" + (r.scale?.internal ?? policy.internal),
        r.external == null ? "—" : r.external + "/" + (r.scale?.external ?? policy.external),
        r.total,
        r.letter,
      ].forEach((v, j) => line(v, y + 16, 26, xs[j + 1], widths[j + 1]));
      rule(y + 47);
    });
    line(
      "SGPA  " +
        (term.gpa?.toFixed(2) ?? "—") +
        "     /     Program CGPA  " +
        (program.gpa?.toFixed(2) ?? "—"),
      1540,
      37,
    );
    label(
      term.credits +
        " graded credits   ·   " +
        term.pending +
        " pending courses excluded from averages",
      1597,
    );
    label(
      "Provisional student copy   ·   " +
        issued +
        " IST   ·   Page " +
        (i / perPage + 1) +
        " of " +
        Math.ceil(rows.length / perPage),
      1680,
    );
    const jpeg = await blob("image/jpeg");
    images.push(new Uint8Array(await jpeg.arrayBuffer()));
  }
  return pagesToPdf(images);
}
