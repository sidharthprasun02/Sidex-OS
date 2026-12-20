// Each A4 page embeds a single JPEG to preserve locally rendered scripts and fonts.
export function pagesToPdf(images) {
  const chunks = [],
    offsets = [0],
    encoder = new TextEncoder();
  let length = 0;
  function append(value) {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.length;
  }
  function object(id, body, stream) {
    offsets[id] = length;
    append(id + " 0 obj\n" + body);
    if (stream) {
      append("\nstream\n");
      append(stream);
      append("\nendstream");
    }
    append("\nendobj\n");
  }
  append("%PDF-1.4\n%âãÏÓ\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    "<< /Type /Pages /Count " +
      images.length +
      " /Kids [" +
      images.map((_, i) => 3 + i * 3 + " 0 R").join(" ") +
      "] >>",
  );
  images.forEach((bytes, i) => {
    const n = 3 + i * 3;
    object(
      n,
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage " +
        (n + 2) +
        " 0 R >> >> /Contents " +
        (n + 1) +
        " 0 R >>",
    );
    const draw = "q 595 0 0 842 0 0 cm /PageImage Do Q";
    object(n + 1, "<< /Length " + draw.length + " >>", draw);
    object(
      n + 2,
      "<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        bytes.length +
        " >>",
      bytes,
    );
  });
  const start = length;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(
    "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + start + "\n%%EOF\n",
  );
  return new Blob(chunks, { type: "application/pdf" });
}
