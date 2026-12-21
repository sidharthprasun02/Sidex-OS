// SpreadsheetML cells are explicitly strings, including formula-like user input.
export function spreadsheet(rows) {
  const escape = (value) =>
    String(value ?? "")
      .split("")
      .filter((c) => c.charCodeAt(0) >= 32 || "\t\r\n".includes(c))
      .join("")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return new Blob(
    [
      '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Records"><Table>',
      ...rows.map(
        (row) =>
          "<Row>" +
          row.map((v) => '<Cell><Data ss:Type="String">' + escape(v) + "</Data></Cell>").join("") +
          "</Row>",
      ),
      "</Table></Worksheet></Workbook>",
    ],
    { type: "application/xml" },
  );
}
