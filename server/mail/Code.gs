function doPost(e) {
  function reply(status) {
    return ContentService.createTextOutput(JSON.stringify({status:status})).setMimeType(ContentService.MimeType.JSON);
  }
  if (!e || !e.postData || e.postData.contents.length > 2048) return reply(400);
  const key = PropertiesService.getScriptProperties().getProperty("MAIL_SECRET");
  if (!key || key.length < 48) return reply(503);
  const input = JSON.parse(e.postData.contents);
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(input.payload,key,Utilities.Charset.UTF_8)).replace(/=+$/,"");
  if (typeof input.signature !== "string" || input.signature.length !== sig.length) return reply(403);
  let diff = 0;
  for (let i=0;i<sig.length;i++) diff |= sig.charCodeAt(i)^input.signature.charCodeAt(i);
  if (diff) return reply(403);
  const m = JSON.parse(input.payload);
  if (!Number.isSafeInteger(m.time) || Math.abs(Date.now()-m.time)>120000 || !/^[a-f0-9]{64}$/.test(m.id) || !/^[^@,;<>\s]+@[^@,;<>\s]+\.[^@,;<>\s]+$/.test(m.to) || /\.test$/i.test(m.to)) return reply(400);
  const site = "https://sidex-os-erp.vercel.app";
  let subject,body;
  if (m.kind === "notice") {
    subject = "New Sidex OS announcements";
    body = "Sign in to read announcements and manage alerts at "+site+"/notices";
  } else if (m.kind === "reminder") {
    subject = "Sidex OS reminders";
    body = "Review reminders and manage email preferences at "+site+"/inbox";
  } else if (m.kind === "reset" && /^[a-f0-9]{64}$/.test(m.token)) {
    subject = "Reset your Sidex OS password";
    body = "Use this private link within 15 minutes:\n"+site+"/reset-password#"+m.token+"\n\nIgnore this email if you did not request it.";
  } else return reply(400);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return reply(503);
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get(m.id)) return reply(200);
    if (MailApp.getRemainingDailyQuota() <= (m.kind==="reset"?0:10)) return reply(429);
    MailApp.sendEmail({to:m.to,subject:subject,body:body,name:"Sidex OS"});
    cache.put(m.id,"sent",21600);
    return reply(200);
  } finally { lock.releaseLock(); }
}
