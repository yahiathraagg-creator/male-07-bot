require("dotenv").config();
const login = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = process.env.OWNER_ID;
const PREFIX = "!";

let botEnabled = true;

if (!process.env.FB_COOKIES) {
  console.error("Missing FB_COOKIES environment variable.");
  process.exit(1);
}

let appState;
try {
  appState = JSON.parse(process.env.FB_COOKIES);
} catch (err) {
  console.error("Invalid JSON in FB_COOKIES:", err.message);
  process.exit(1);
}

login({ appState }, (err, api) => {
  if (err) {
    console.error("Login error:", err);
    return;
  }

  api.setOptions({
    listenEvents: true,
    selfListen: false,
  });

  console.log(`${BOT_NAME} is online and listening...`);

  api.listenMqtt((listenErr, event) => {
    if (listenErr || !event) return;
    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.isGroup) return; // يعمل في المجموعات فقط

    const body = (event.body || "").trim();
    if (!body.startsWith(PREFIX)) return;

    const args = body.slice(PREFIX.length).trim().split(/\s+/);
    const command = (args.shift() || "").toLowerCase();
    const isOwner = OWNER_ID && String(event.senderID) === String(OWNER_ID);

    // أوامر المالك فقط
    if (command === "status") {
      if (!isOwner) {
        return api.sendMessage("هذا الأمر مخصص لمالك البوت فقط.", event.threadID, event.messageID);
      }
      return api.sendMessage(
        `اسم البوت: ${BOT_NAME}\nالحالة: ${botEnabled ? "مفعل" : "متوقف"}`,
        event.threadID,
        event.messageID
      );
    }

    if (command === "on") {
      if (!isOwner) return;
      botEnabled = true;
      return api.sendMessage(`تم تشغيل ${BOT_NAME} بنجاح.`, event.threadID, event.messageID);
    }

    if (command === "off") {
      if (!isOwner) return;
      botEnabled = false;
      return api.sendMessage(`تم إيقاف ${BOT_NAME} مؤقتاً.`, event.threadID, event.messageID);
    }

    if (command === "say") {
      if (!isOwner) return;
      const textToSay = args.join(" ");
      if (!textToSay) {
        return api.sendMessage("اكتب النص بعد الأمر، مثال: !say مرحباً بالجميع", event.threadID, event.messageID);
      }
      return api.sendMessage(textToSay, event.threadID);
    }

    // إذا كان البوت متوقفاً، لا ينفذ أوامر عامة
    if (!botEnabled) return;

    // أمر عام بسيط للتجربة
    if (command === "ping") {
      return api.sendMessage(`${BOT_NAME} شغال تمام!`, event.threadID, event.messageID);
    }
  });
});
