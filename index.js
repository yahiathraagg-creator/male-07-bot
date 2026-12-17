require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();

let botEnabled = true;

// قائمة الأدمن الذين يمكنهم استخدام أوامر البوت مثل المالك
const botAdmins = new Set();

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
      protectedName: null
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

// ردود محادثة ذكية ومهذبة على رسائل المالك
function generateSmartReply(messageText) {
  const clean = messageText.trim();
  const lower = clean.toLowerCase();

  if (lower.includes("سلام") || lower.includes("مرحبا") || lower.includes("اهلا") || lower.includes("أهلا")) {
    return "وعليكم السلام ورحمة الله وبركاته! كيف يمكنني مساعدتك اليوم؟";
  }
  if (lower.includes("كيف حالك") || lower.includes("شخبارك") || lower.includes("واش راك")) {
    return "أنا بخير وجاهز للمساعدة! ماذا تريد أن نفعل الآن؟";
  }
  if (lower.includes("شكرا") || lower.includes("شكراً") || lower.includes("يعطيك الصحة")) {
    return "العفو! يسعدني مساعدتك دائماً.";
  }
  if (clean.endsWith("?") || clean.endsWith("؟")) {
    return `سؤال جميل حول "${clean}". إذا أردت، يمكننا مناقشة الفكرة أو تنفيذ أمر مباشر من القائمة.`;
  }

  return `فهمت قصدك: "${clean}". أخبرني إن أردت تطبيق أمر معين أو متابعة الحديث.`;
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
    const isAdmin = botAdmins.has(senderID);

    // تفاعل البوت بإيموجيات مختلفة على رسائلك عندما تتحدث مع الآخرين
    if (isOwner && event.messageID) {
      const chosenEmoji = OWNER_REACTIONS[reactionIndex % OWNER_REACTIONS.length];
      reactionIndex += 1;
      await reactToMessage(api, event.messageID, threadID, chosenEmoji);
    }

    // البوت لا يرد ولا ينفذ أوامر لغير المالك والأدمن المضافين
    if (!isOwner && !isAdmin) {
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

    if (!botEnabled && !(isOwner && (cmd === "تشغيل" || cmd === "on"))) return;

    // أمر عرض الأوامر
    if (cmd === "اوامر" || cmd === "أوامر") {
      const protectedStatus = settings.protectedName
        ? `مفعّلة (${settings.protectedName})`
        : "متوقفة";
      const activeWar = warLoops.get(threadID);
      const warStatus = activeWar
        ? `نشط (${activeWar.intervalSeconds}ث - "${activeWar.phrase}")`
        : "متوقف";

      const helpMsg =
        `📜 قائمة أوامر (${BOT_NAME}):\n\n` +
        `• اوامر : عرض هذه القائمة\n` +
        `• حرب [ثواني] [الجملة] : إرسال جملة كل مدة محددة بالثواني\n` +
        `• ايقاف الحرب : إيقاف التكرار التلقائي\n` +
        `• ادمن [رد/منشن/ID] : إضافة أدمن (للمالك)\n` +
        `• سحب [رد/منشن/ID] : سحب الأدمن وقول "أيا روح امشي بعيد" (للمالك)\n` +
        `• الادمن : عرض قائمة الأدمن المضافة\n` +
        `• حماية الاسم [الاسم] : حماية اسم المجموعة\n` +
        `• إلغاء حماية الاسم : إيقاف حماية اسم المجموعة\n` +
        `• كنية [اللقب] : تغيير كنية الشخص بالرد أو كنيتك\n` +
        `• سلام : إرسال رسالة سلام\n` +
        `• حالة : عرض حالة البوت\n` +
        `• إيقاف / تشغيل : إيقاف أو تشغيل البوت (للمالك)\n\n` +
        `⚙️ الحماية: ${protectedStatus} | 🔁 الحرب: ${warStatus}`;

      api.sendMessage(helpMsg, threadID, event.messageID);
      return;
    }

    // أمر إعطاء أدمن (للمالك فقط، ويمنح الشخص صلاحية استخدام أوامر البوت)
    if (cmd === "ادمن" || cmd === "أدمن") {
      if (!isOwner) return;

      const targetID = extractTargetUserID(event, restText);
      if (!targetID || targetID === effectiveOwnerID) {
        api.sendMessage(
          "⚠️ رد على رسالة الشخص أو اكتب الآيدي لإعطائه أدمن، مثال:\nادمن 1000123456789",
          threadID,
          event.messageID
        );
        return;
      }

      botAdmins.add(targetID);
      api.sendMessage(
        `✅ تم إعطاء أدمن للحساب (${targetID}) وأصبح بإمكانه استخدام أوامر البوت.`,
        threadID,
        event.messageID
      );
      return;
    }

    // أمر سحب صلاحية الأدمن والرد بـ "أيا روح امشي بعيد" (للمالك فقط)
    if (cmd === "سحب") {
      if (!isOwner) return;

      const targetID = extractTargetUserID(event, restText);
      if (!targetID) {
        api.sendMessage(
          "⚠️ رد على رسالة الشخص أو اكتب الآيدي لسحب الأدمن، مثال:\nسحب 1000123456789",
          threadID,
          event.messageID
        );
        return;
      }

      botAdmins.delete(targetID);
      const replyTargetMsgID =
        event.type === "message_reply" && event.messageReply?.messageID
          ? event.messageReply.messageID
          : event.messageID;

      api.sendMessage("أيا روح امشي بعيد", threadID, replyTargetMsgID);
      return;
    }

    // عرض قائمة الأدمن المضافة حالياً
    if (cmd === "الادمن" || cmd === "الأدمن") {
      const listText =
        botAdmins.size > 0
          ? Array.from(botAdmins).map((id, i) => `${i + 1}. ${id}`).join("\n")
          : "لا يوجد أي شخص مضاف حالياً.";
      api.sendMessage(`👥 قائمة الأدمن:\n${listText}`, threadID, event.messageID);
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

    // أمر السلام
    if (cmd === "سلام") {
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
        `${BOT_NAME} Status:\n• State: ${botEnabled ? "Online" : "Paused"}\n• War: ${activeWar ? `${activeWar.intervalSeconds}s` : "Off"}\n• Protected Name: ${settings.protectedName || "None"}\n• Admins: ${botAdmins.size}`,
        threadID,
        event.messageID
      );
      return;
    }

    // إيقاف وتشغيل البوت (للمالك فقط)
    if (isOwner) {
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
      return;
    }

    // رد محادثة ذكي للمالك عند كتابة أي جملة غير مرتبطة بأمر محدد
    if (isOwner && rawBody.length > 0) {
      const replyText = generateSmartReply(rawBody);
      api.sendMessage(replyText, threadID, event.messageID);
    }
  });
});
