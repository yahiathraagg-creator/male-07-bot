require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "");

let botEnabled = true;

// إعدادات قابلة للتعديل لكل مجموعة (threadID)
const groupSettings = new Map();

function getSettings(threadID) {
  if (!groupSettings.has(threadID)) {
    groupSettings.set(threadID, {
      protectedName: null,
      delaySeconds: 0
    });
  }
  return groupSettings.get(threadID);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (!process.env.FB_COOKIES) {
  console.error("Missing FB_COOKIES environment variable");
  process.exit(1);
}

let appState;
try {
  appState = JSON.parse(process.env.FB_COOKIES);
} catch (err) {
  console.error("Invalid FB_COOKIES JSON:", err.message);
  process.exit(1);
}

login({ appState }, { listenEvents: true }, (err, api) => {
  if (err) {
    console.error("Login error:", err);
    process.exit(1);
  }

  const botUserID = String(api.getCurrentUserID());

  api.setOptions({
    listenEvents: true,
    selfListen: false,
    updatePresence: false
  });

  console.log(`${BOT_NAME} is online and listening...`);

  api.listenMqtt(async (listenErr, event) => {
    if (listenErr) {
      console.error("Listen error:", listenErr);
      return;
    }

    const threadID = String(event.threadID || "");
    if (!threadID) return;

    const settings = getSettings(threadID);

    // 1. مراقبة أحداث تغيير اسم المجموعة لحمايته
    if (
      event.type === "event" &&
      event.logMessageType === "log:thread-name" &&
      settings.protectedName
    ) {
      const newName = event.logMessageData?.name || "";
      const authorID = String(event.author || "");

      if (authorID !== botUserID && newName !== settings.protectedName) {
        try {
          if (settings.delaySeconds > 0) {
            await sleep(settings.delaySeconds * 1000);
          }
          await api.setTitle(settings.protectedName, threadID);
          api.sendMessage(
            `🛡️ تم إرجاع اسم المجموعة تلقائياً إلى: ${settings.protectedName}`,
            threadID
          );
        } catch (e) {
          console.error("Failed to restore group title:", e.message);
        }
      }
      return;
    }

    // 2. معالجة الرسائل النصية
    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.body) return;

    const rawBody = event.body.trim();
    const senderID = String(event.senderID);

    // دعم الأوامر القديمة بالبادئة ! للتوافق
    let text = rawBody;
    if (text.startsWith("!")) {
      text = text.slice(1).trim();
    }

    const parts = text.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const restText = text.slice(parts[0].length).trim();

    if (!botEnabled && cmd !== "تشغيل" && cmd !== "on") return;

    // أمر عرض جميع الأوامر
    if (cmd === "اوامر" || cmd === "أوامر") {
      const protectedStatus = settings.protectedName
        ? `مفعّلة (${settings.protectedName})`
        : "متوقفة";

      const helpMsg =
        `📜 قائمة أوامر ${BOT_NAME}:\n\n` +
        `• اوامر : عرض هذه القائمة\n` +
        `• حماية الاسم [الاسم] : حماية اسم المجموعة من التغيير\n` +
        `• إلغاء حماية الاسم : إيقاف حماية اسم المجموعة\n` +
        `• كنية [اللقب] : تغيير كنيتك أو كنية من ترد على رسالته\n` +
        `• تأخير [ثواني] : تحديد مدة التأخير بالثواني (الحالي: ${settings.delaySeconds}ث)\n` +
        `• سلام : إرسال رسالة سلام بعد مدة التأخير المحددة\n` +
        `• حالة : عرض حالة البوت والإعدادات الحالية\n` +
        `• إيقاف / تشغيل : إيقاف أو تشغيل البوت\n\n` +
        `⚙️ حالة الحماية: ${protectedStatus}\n` +
        `⏱️ مدة التأخير الحالية: ${settings.delaySeconds} ثانية`;

      api.sendMessage(helpMsg, threadID, event.messageID);
      return;
    }

    // أمر حماية اسم المجموعة
    if (text.startsWith("حماية الاسم")) {
      const targetName = text.replace(/^حماية الاسم\s*/i, "").trim();
      if (!targetName) {
        api.sendMessage(
          "⚠️ اكتب الاسم الذي تريد حمايته، مثال:\nحماية الاسم أبطال الجزائر",
          threadID,
          event.messageID
        );
        return;
      }

      settings.protectedName = targetName;
      try {
        await api.setTitle(targetName, threadID);
        api.sendMessage(
          `✅ تم تفعيل حماية اسم المجموعة وضبطه على: ${targetName}`,
          threadID,
          event.messageID
        );
      } catch (e) {
        api.sendMessage(
          `✅ تم حفظ اسم الحماية (${targetName})، لكن تعذر تغييره الآن. تأكد من صلاحيات البوت في المجموعة.`,
          threadID,
          event.messageID
        );
      }
      return;
    }

    // أمر إلغاء حماية الاسم
    if (text === "إلغاء حماية الاسم" || text === "الغاء حماية الاسم") {
      settings.protectedName = null;
      api.sendMessage("🔓 تم إلغاء حماية اسم المجموعة.", threadID, event.messageID);
      return;
    }

    // أمر تغيير الكنية (اللقب)
    if (cmd === "كنية") {
      if (!restText) {
        api.sendMessage(
          "⚠️ اكتب الكنية المطلوبة، مثال:\nكنية القائد\n(أو رد على رسالة شخص واكتب: كنية لقب)",
          threadID,
          event.messageID
        );
        return;
      }

      const targetUserID =
        event.type === "message_reply" && event.messageReply?.senderID
          ? String(event.messageReply.senderID)
          : senderID;

      try {
        if (settings.delaySeconds > 0) {
          await sleep(settings.delaySeconds * 1000);
        }
        await api.changeNickname(restText, threadID, targetUserID);
        api.sendMessage(
          `🏷️ تم تغيير الكنية إلى: ${restText}`,
          threadID,
          event.messageID
        );
      } catch (e) {
        api.sendMessage(
          `❌ لم أتمكن من تغيير الكنية: ${e.message}`,
          threadID,
          event.messageID
        );
      }
      return;
    }

    // أمر تحديد مدة التأخير بالثواني
    if (cmd === "تأخير" || cmd === "تاخير") {
      const seconds = Number(parts[1]);
      if (isNaN(seconds) || seconds < 0 || seconds > 60) {
        api.sendMessage(
          "⚠️ اكتب عدداً صحيحاً للثواني بين 0 و 60، مثال:\nتأخير 3",
          threadID,
          event.messageID
        );
        return;
      }

      settings.delaySeconds = seconds;
      api.sendMessage(
        `⏱️ تم ضبط مدة التأخير على ${seconds} ثانية.`,
        threadID,
        event.messageID
      );
      return;
    }

    // أمر السلام مع مدة التأخير المحددة
    if (cmd === "سلام") {
      if (settings.delaySeconds > 0) {
        await sleep(settings.delaySeconds * 1000);
      }
      api.sendMessage(
        `وعليكم السلام ورحمة الله وبركاته 🌿 أهلاً بك في ${BOT_NAME}`,
        threadID,
        event.messageID
      );
      return;
    }

    // أمر الحالة
    if (cmd === "حالة" || cmd === "status") {
      api.sendMessage(
        `${BOT_NAME} Status:\n• State: ${botEnabled ? "Online" : "Paused"}\n• Delay: ${settings.delaySeconds}s\n• Protected Name: ${settings.protectedName || "None"}`,
        threadID,
        event.messageID
      );
      return;
    }

    // أوامر المالك للإيقاف والتشغيل
    if (OWNER_ID && senderID === OWNER_ID) {
      if (cmd === "إيقاف" || cmd === "ايقاف" || cmd === "off") {
        botEnabled = false;
        api.sendMessage(`${BOT_NAME}: تم إيقاف البوت مؤقتاً.`, threadID, event.messageID);
        return;
      }
      if (cmd === "تشغيل" || cmd === "on") {
        botEnabled = true;
        api.sendMessage(`${BOT_NAME}: تم تشغيل البوت.`, threadID, event.messageID);
        return;
      }
    }

    // توافق مع ping القديم
    if (cmd === "ping") {
      api.sendMessage(`${BOT_NAME}: Pong!`, threadID, event.messageID);
    }
  });
});
