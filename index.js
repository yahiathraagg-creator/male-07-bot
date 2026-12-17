require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();

let botEnabled = true;

// قائمة الأدمن (يضيفهم المالك فقط، ولا تمنحهم صلاحية إصدار أوامر للبوت)
const tempAdmins = new Set();

// إيموجيات متنوعة للتفاعل مع رسائلك عندما تتحدث مع الآخرين
const OWNER_REACTIONS = ["❤️", "🔥", "😂", "👍", "😮", "👏", "💯", "✨"];
let reactionIndex = 0;

// إعدادات لكل مجموعة أو دردشة (threadID)
const groupSettings = new Map();

// مؤقتات التكرار التلقائي لكل دردشة (threadID)
const warLoops = new Map();

function getSettings(threadID) {
  if (!groupSettings.has(threadID)) {
    groupSettings.set(threadID, {
      protectedName: null,
      delaySeconds: 0
    });
  }
  return groupSettings.get(threadID);
}

function stopWarLoop(threadID) {
  const existing = warLoops.get(threadID);
  if (existing) {
    clearInterval(existing.timer);
    warLoops.delete(threadID);
    return true;
  }
  return false;
}

function startWarLoop(api, threadID, intervalSeconds, phrase) {
  stopWarLoop(threadID);
  const ms = intervalSeconds * 1000;

  const sendOnce = () => {
    api.sendMessage(phrase, threadID, (err) => {
      if (err) {
        console.error("War loop send error:", err.message || err);
      }
    });
  };

  sendOnce();
  const timer = setInterval(sendOnce, ms);
  warLoops.set(threadID, { timer, intervalSeconds, phrase });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findMethod(api, candidates) {
  for (const name of candidates) {
    if (typeof api[name] === "function") {
      return { name, fn: api[name].bind(api) };
    }
  }
  return null;
}

function invokeApiMethod(fn, argsList) {
  return new Promise((resolve, reject) => {
    let lastError = new Error("Unsupported signature");

    const trySignature = (idx) => {
      if (idx >= argsList.length) {
        reject(lastError);
        return;
      }

      const currentArgs = argsList[idx];
      let settled = false;

      const done = (err, data) => {
        if (settled) return;
        settled = true;
        if (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          trySignature(idx + 1);
        } else {
          resolve(data);
        }
      };

      try {
        const result = fn(...currentArgs, done);
        if (result && typeof result.then === "function") {
          result.then((data) => done(null, data)).catch((err) => done(err));
        } else if (fn.length <= currentArgs.length) {
          done(null, result);
        }
      } catch (err) {
        done(err);
      }
    };

    trySignature(0);
  });
}

function extractTargetUserID(event, fallbackID) {
  if (event.type === "message_reply" && event.messageReply?.senderID) {
    return String(event.messageReply.senderID).trim();
  }
  if (event.mentions && typeof event.mentions === "object") {
    const mentionKeys = Object.keys(event.mentions);
    if (mentionKeys.length > 0) {
      return String(mentionKeys[0]).trim();
    }
  }
  const digitsMatch = String(fallbackID || "").match(/\d{5,}/);
  return digitsMatch ? digitsMatch[0] : "";
}

async function reactToMessage(api, messageID, threadID, emoji) {
  if (!messageID) return;
  const reactMethod = findMethod(api, ["setMessageReaction", "react"]);
  if (!reactMethod) return;

  await invokeApiMethod(reactMethod.fn, [
    [emoji, messageID, threadID, true],
    [emoji, messageID, () => {}],
    [emoji, messageID, threadID]
  ]).catch(() => {});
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
  const effectiveOwnerID = OWNER_ID || botUserID;

  api.setOptions({
    listenEvents: true,
    selfListen: false,
    updatePresence: false
  });

  console.log(`${BOT_NAME} is online. Owner ID: ${effectiveOwnerID}`);

  api.listenMqtt(async (listenErr, event) => {
    if (listenErr) {
      console.error("Listen error:", listenErr);
      return;
    }

    const threadID = String(event.threadID || "");
    if (!threadID) return;

    const settings = getSettings(threadID);

    // 1. حماية اسم المجموعة من التغيير بواسطة أي شخص آخر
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
          const titleMethod = findMethod(api, [
            "setTitle",
            "changeThreadTitle",
            "setThreadTitle",
            "updateThreadTitle"
          ]);
          if (!titleMethod) {
            throw new Error("No title method found in ws3-fca api");
          }
          await invokeApiMethod(titleMethod.fn, [
            [settings.protectedName, threadID],
            [threadID, settings.protectedName]
          ]);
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

    // 2. معالجة الرسائل
    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.body) return;

    const senderID = String(event.senderID || "").trim();
    const isOwner = senderID === effectiveOwnerID;

    // تفاعل البوت بإيموجيات مختلفة على رسائلك عندما تتحدث مع أشخاص
    if (isOwner && event.messageID) {
      const chosenEmoji = OWNER_REACTIONS[reactionIndex % OWNER_REACTIONS.length];
      reactionIndex += 1;
      await reactToMessage(api, event.messageID, threadID, chosenEmoji);
    }

    // البوت يرد وينفذ الأوامر لك أنت فقط (المالك) ولا يرد لأي شخص آخر حتى لو كان أدمن
    if (!isOwner) {
      return;
    }

    const rawBody = event.body.trim();
    let text = rawBody;
    if (text.startsWith("!")) {
      text = text.slice(1).trim();
    }

    const parts = text.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const restText = text.slice(parts[0].length).trim();

    if (!botEnabled && cmd !== "تشغيل" && cmd !== "on") return;

    // أمر عرض الأوامر (للمالك فقط)
    if (cmd === "اوامر" || cmd === "أوامر") {
      const protectedStatus = settings.protectedName
        ? `مفعّلة (${settings.protectedName})`
        : "متوقفة";
      const activeWar = warLoops.get(threadID);
      const warStatus = activeWar
        ? `نشط (${activeWar.intervalSeconds}ث - "${activeWar.phrase}")`
        : "متوقف";

      const helpMsg =
        `📜 قائمة أوامر المالك (${BOT_NAME}):\n\n` +
        `• اوامر : عرض هذه القائمة\n` +
        `• حرب [ثواني] [الجملة] : إرسال جملة كل مدة محددة بالثواني\n` +
        `• ايقاف الحرب : إيقاف التكرار التلقائي\n` +
        `• ادمن [رد/منشن/ID] : إضافة أدمن\n` +
        `• سحب [رد/منشن/ID] : سحب الأدمن وقول "أيا روح امشي"\n` +
        `• الادمن : عرض قائمة الأدمن المضافة\n` +
        `• حماية الاسم [الاسم] : حماية اسم المجموعة\n` +
        `• إلغاء حماية الاسم : إيقاف حماية اسم المجموعة\n` +
        `• كنية [اللقب] : تغيير كنية الشخص بالرد أو كنيتك\n` +
        `• تأخير [ثواني] : تحديد مدة التأخير (الحالي: ${settings.delaySeconds}ث)\n` +
        `• سلام : إرسال رسالة سلام بعد التأخير\n` +
        `• حالة : عرض حالة البوت\n` +
        `• إيقاف / تشغيل : إيقاف أو تشغيل البوت\n\n` +
        `⚙️ الحماية: ${protectedStatus} | 🔁 الحرب: ${warStatus}`;

      api.sendMessage(helpMsg, threadID, event.messageID);
      return;
    }

    // أمر تشغيل التكرار (حرب [ثواني] [الجملة])
    if (cmd === "حرب" || cmd === "تكرار") {
      const intervalSeconds = Number(parts[1]);
      const phrase = text.replace(/^\S+\s+\S+\s*/, "").trim();

      if (isNaN(intervalSeconds) || intervalSeconds < 1 || intervalSeconds > 3600 || !phrase) {
        api.sendMessage(
          "⚠️ الصيغة الصحيحة:\nحرب [ثواني] [الجملة]\nمثال:\nحرب 4 أهلاً بالجميع",
          threadID,
          event.messageID
        );
        return;
      }

      startWarLoop(api, threadID, intervalSeconds, phrase);
      api.sendMessage(
        `🔁 تم بدء إرسال "${phrase}" كل ${intervalSeconds} ثانية. اكتب (ايقاف الحرب) للإيقاف.`,
        threadID,
        event.messageID
      );
      return;
    }

    // أمر إيقاف التكرار
    if (
      text === "ايقاف الحرب" ||
      text === "إيقاف الحرب" ||
      text === "ايقاف التكرار" ||
      text === "إيقاف التكرار"
    ) {
      const stopped = stopWarLoop(threadID);
      api.sendMessage(
        stopped ? "🛑 تم إيقاف الحرب." : "ℹ️ لا توجد حرب نشطة حالياً هنا.",
        threadID,
        event.messageID
      );
      return;
    }

    // أمر إعطاء أدمن (للمالك فقط، ولا يمنح صلاحية أوامر للبوت)
    if (cmd === "ادمن" || cmd === "أدمن") {
      const targetID = extractTargetUserID(event, restText);
      if (!targetID || targetID === effectiveOwnerID) {
        api.sendMessage(
          "⚠️ رد على رسالة الشخص أو اكتب الآيدي لإعطائه أدمن، مثال:\nادمن 1000123456789",
          threadID,
          event.messageID
        );
        return;
      }

      tempAdmins.add(targetID);
      api.sendMessage(
        `✅ تم إعطاء أدمن للحساب (${targetID}).\nملاحظة: البوت لا يرد ولا ينفذ أوامر لغيرك أنت المالك.`,
        threadID,
        event.messageID
      );
      return;
    }

    // أمر سحب صلاحية الأدمن والرد عليه بـ "أيا روح امشي"
    if (cmd === "سحب") {
      const targetID = extractTargetUserID(event, restText);
      if (!targetID) {
        api.sendMessage(
          "⚠️ رد على رسالة الشخص أو اكتب الآيدي لسحب الأدمن، مثال:\nسحب 1000123456789",
          threadID,
          event.messageID
        );
        return;
      }

      tempAdmins.delete(targetID);
      const replyTargetMsgID =
        event.type === "message_reply" && event.messageReply?.messageID
          ? event.messageReply.messageID
          : event.messageID;

      api.sendMessage("أيا روح امشي", threadID, replyTargetMsgID);
      return;
    }

    // عرض قائمة الأدمن المضافة حالياً
    if (cmd === "الادمن" || cmd === "الأدمن") {
      const listText =
        tempAdmins.size > 0
          ? Array.from(tempAdmins).map((id, i) => `${i + 1}. ${id}`).join("\n")
          : "لا يوجد أي شخص مضاف حالياً.";
      api.sendMessage(`👥 قائمة الأدمن:\n${listText}`, threadID, event.messageID);
      return;
    }

    // أمر حماية اسم المجموعة
    if (text.startsWith("حماية الاسم")) {
      const targetName = text.replace(/^حماية الاسم\s*/i, "").trim();
      if (!targetName) {
        api.sendMessage(
          "⚠️ اكتب الاسم الذي تريد حمايته، مثال:\nحماية الاسم ويو",
          threadID,
          event.messageID
        );
        return;
      }

      settings.protectedName = targetName;
      try {
        const titleMethod = findMethod(api, [
          "setTitle",
          "changeThreadTitle",
          "setThreadTitle",
          "updateThreadTitle"
        ]);
        if (!titleMethod) {
          throw new Error("No title method found in ws3-fca api");
        }
        await invokeApiMethod(titleMethod.fn, [
          [targetName, threadID],
          [threadID, targetName]
        ]);
        api.sendMessage(
          `✅ تم تفعيل حماية اسم المجموعة وضبطه على: ${targetName}`,
          threadID,
          event.messageID
        );
      } catch (e) {
        console.error("Title error:", e.message);
        api.sendMessage(
          `✅ تم حفظ اسم الحماية (${targetName})، لكن تعذر تغييره الآن: ${e.message}`,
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

    // أمر تغيير الكنية
    if (cmd === "كنية") {
      if (!restText) {
        api.sendMessage(
          "⚠️ اكتب الكنية المطلوبة، مثال:\nكنية يحيى",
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
        const nickMethod = findMethod(api, [
          "changeNickname",
          "setNickname",
          "changeNickName",
          "setNickName",
          "updateNickname"
        ]);
        if (!nickMethod) {
          throw new Error("No nickname method found in ws3-fca api");
        }
        await invokeApiMethod(nickMethod.fn, [
          [restText, threadID, targetUserID],
          [threadID, targetUserID, restText],
          [restText, threadID]
        ]);
        api.sendMessage(
          `🏷️ تم تغيير الكنية إلى: ${restText}`,
          threadID,
          event.messageID
        );
      } catch (e) {
        console.error("Nickname error:", e.message);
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

    // أمر السلام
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
      const activeWar = warLoops.get(threadID);
      api.sendMessage(
        `${BOT_NAME} Status:\n• State: ${botEnabled ? "Online" : "Paused"}\n• Delay: ${settings.delaySeconds}s\n• War: ${activeWar ? `${activeWar.intervalSeconds}s` : "Off"}\n• Protected Name: ${settings.protectedName || "None"}\n• Admins: ${tempAdmins.size}`,
        threadID,
        event.messageID
      );
      return;
    }

    // إيقاف وتشغيل البوت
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

    // توافق مع ping القديم
    if (cmd === "ping") {
      api.sendMessage(`${BOT_NAME}: Pong!`, threadID, event.messageID);
    }
  });
});
