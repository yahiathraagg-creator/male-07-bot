require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();

let botEnabled = true;
const botAdmins = new Set();

const OWNER_REACTIONS = [
  "❤️", "🔥", "😂", "👍", "😮", "👏", "💯", "✨",
  "🤩", "😎", "🙌", "🥳", "⚡", "💥", "🌟", "💫"
];
let reactionIndex = 0;

const savedJournals = new Map([
  [
    "1",
    `𝑨𝒖𝒕𝒐⃝🔴⃝𝑹𝒆𝒑𝒍𝒚 ⃝🔴
🔥 -𝐊- 🩸 -𝐑- 🔴 -𝐈- 🩸 -𝐋- 🔴 -𝐋- 🩸 -𝐈- 🔴 -𝐍- 🔥
⏤͟͟͞͞🔴 𝑮𝑰𝑵𝑮 𝑲𝑹𝑰𝑳𝑳𝑰𝑵↝🔥↜`
  ]
]);

const groupSettings = new Map();
const warLoops = new Map();

function getSettings(threadID) {
  if (!groupSettings.has(threadID)) {
    groupSettings.set(threadID, {
      protectedName: null,
      protectedNicknames: new Map(),
      welcomeEnabled: true
    });
  }
  return groupSettings.get(threadID);
}

function stopWarLoop(threadID) {
  const existing = warLoops.get(threadID);
  if (existing) {
    if (existing.startTimeout) clearTimeout(existing.startTimeout);
    if (existing.intervalTimer) clearInterval(existing.intervalTimer);
    warLoops.delete(threadID);
    return true;
  }
  return false;
}

function startWarLoop(api, threadID, startDelay, interval, phrase, journalNumber = null) {
  stopWarLoop(threadID);

  const state = {
    startDelay,
    interval,
    phrase,
    journalNumber,
    startTimeout: null,
    intervalTimer: null
  };

  api.sendMessage("جاري بدأ الحرب", threadID);

  const sendOnce = () => {
    const active = warLoops.get(threadID);
    if (!active || active !== state) return;

    api.sendMessage(phrase, threadID, (err) => {
      if (err) console.error("War send error:", err);
    });
  };

  state.startTimeout = setTimeout(() => {
    const active = warLoops.get(threadID);
    if (!active || active !== state) return;

    sendOnce();
    state.intervalTimer = setInterval(sendOnce, interval * 1000);
  }, startDelay * 1000);

  warLoops.set(threadID, state);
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

async function setGroupTitleSafely(api, threadID, title) {
  const titleMethod = findMethod(api, [
    "setTitle",
    "changeThreadTitle",
    "setThreadTitle",
    "updateThreadTitle"
  ]);
  if (!titleMethod) throw new Error("Title method unavailable");
  await invokeApiMethod(titleMethod.fn, [
    [title, threadID],
    [threadID, title]
  ]);
}

async function setNicknameSafely(api, threadID, userID, nickname) {
  const nickMethod = findMethod(api, [
    "changeNickname",
    "setNickname",
    "changeNickName",
    "setNickName",
    "updateNickname"
  ]);
  if (!nickMethod) throw new Error("Nickname method unavailable");
  await invokeApiMethod(nickMethod.fn, [
    [nickname, threadID, userID],
    [threadID, userID, nickname],
    [nickname, threadID]
  ]);
}

function extractTargetUserID(event, fallbackID) {
  if (event.type === "message_reply" && event.messageReply?.senderID) {
    return String(event.messageReply.senderID).trim();
  }
  if (event.mentions && typeof event.mentions === "object") {
    const keys = Object.keys(event.mentions);
    if (keys.length > 0) return String(keys[0]).trim();
  }
  const match = String(fallbackID || "").match(/\d{5,}/);
  return match ? match[0] : "";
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
  console.error("Missing FB_COOKIES");
  process.exit(1);
}

let appState;
try {
  appState = JSON.parse(process.env.FB_COOKIES);
} catch (err) {
  console.error("Invalid FB_COOKIES:", err.message);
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

  console.log(`${BOT_NAME} is online.`);

  api.listenMqtt(async (listenErr, event) => {
    if (listenErr) {
      console.error("Listen error:", listenErr);
      return;
    }

    const threadID = String(event.threadID || "");
    if (!threadID) return;

    const settings = getSettings(threadID);

    // 1. حماية اسم المجموعة
    if (
      event.type === "event" &&
      event.logMessageType === "log:thread-name" &&
      settings.protectedName
    ) {
      const newName = event.logMessageData?.name || "";
      const authorID = String(event.author || "");
      if (authorID !== botUserID && newName !== settings.protectedName) {
        try {
          await setGroupTitleSafely(api, threadID, settings.protectedName);
          api.sendMessage(`🛡️ تم إرجاع اسم المجموعة إلى: ${settings.protectedName}`, threadID);
        } catch (e) {
          console.error("Title guard error:", e.message);
        }
      }
      return;
    }

    // 2. حماية الكنيات وتغييرها
    if (
      event.type === "event" &&
      (event.logMessageType === "log:user-nickname" || event.logMessageType === "log:thread-nickname")
    ) {
      const targetID = String(
        event.logMessageData?.participant_id || event.logMessageData?.user_id || ""
      ).trim();
      const newNick = String(event.logMessageData?.nickname || "");
      const authorID = String(event.author || "");
      const expectedNick = settings.protectedNicknames.get(targetID);

      if (expectedNick && authorID !== botUserID && newNick !== expectedNick) {
        try {
          await setNicknameSafely(api, threadID, targetID, expectedNick);
          api.sendMessage(`🏷️ تم إرجاع الكنية المحمية إلى: ${expectedNick}`, threadID);
        } catch (e) {
          console.error("Nickname guard error:", e.message);
        }
      }
      return;
    }

    // 3. ترحيب تلقائي بالمنضمين للمجموعة
    if (
      event.type === "event" &&
      event.logMessageType === "log:subscribe" &&
      settings.welcomeEnabled &&
      botEnabled
    ) {
      const addedUsers = event.logMessageData?.addedParticipants || [];
      if (addedUsers.length > 0) {
        const names = addedUsers.map((u) => u.fullName || "عضو جديد").join("، ");
        api.sendMessage(`✨ أهلاً بك يا ${names} في المجموعة (${BOT_NAME})`, threadID);
      }
      return;
    }

    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.body) return;

    const senderID = String(event.senderID || "").trim();
    const isOwner = senderID === effectiveOwnerID;
    const isAdmin = botAdmins.has(senderID);

    if (isOwner && event.messageID) {
      const emoji = OWNER_REACTIONS[reactionIndex % OWNER_REACTIONS.length];
      reactionIndex += 1;
      await reactToMessage(api, event.messageID, threadID, emoji);
    }

    if (!isOwner && !isAdmin) return;

    const rawBody = event.body.trim();
    const text = rawBody.startsWith("!") ? rawBody.slice(1).trim() : rawBody;
    const firstLine = text.split(/\r?\n/)[0].trim();
    const parts = firstLine.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const restText = firstLine.slice(parts[0].length).trim();

    if (!botEnabled && !(isOwner && (cmd === "تشغيل" || cmd === "on"))) return;

    // أوامر القائمة
    if (cmd === "اوامر" || cmd === "أوامر") {
      const helpMsg =
        `📜 قائمة أوامر (${BOT_NAME}):\n\n` +
        `📜 اوامر\n` +
        `🛡️ حماية الاسم [الاسم]\n` +
        `🔓 إلغاء حماية الاسم\n` +
        `🏷️ كنية [اللقب]\n` +
        `🔒 حماية كنية [اللقب]\n` +
        `🔓 إلغاء حماية كنية\n` +
        `⚔️ حرب [البداية] [التأخير] [الجملة أو رقم جريدة]\n` +
        `🛑 ايقاف الحرب\n` +
        `💾 حفظ [الرقم] [النص]\n` +
        `📰 الجرائد\n` +
        `🌿 سلام\n` +
        `📊 حالة\n` +
        `👋 ترحيب [تشغيل/ايقاف]\n` +
        `👑 ادمن\n` +
        `🚫 سحب\n` +
        `👥 الادمن\n` +
        `⏸️ إيقاف / ▶️ تشغيل`;

      api.sendMessage(helpMsg, threadID, event.messageID);
      return;
    }

    // حماية اسم المجموعة
    if (firstLine.startsWith("حماية الاسم")) {
      const targetName = firstLine.replace(/^حماية الاسم\s*/i, "").trim();
      if (!targetName) {
        api.sendMessage("⚠️ اكتب الاسم بعد الأمر، مثال: حماية الاسم الأبطال", threadID, event.messageID);
        return;
      }
      settings.protectedName = targetName;
      try {
        await setGroupTitleSafely(api, threadID, targetName);
        api.sendMessage(`✅ تم تفعيل حماية اسم المجموعة وضبطه على: ${targetName}`, threadID, event.messageID);
      } catch (e) {
        api.sendMessage(`✅ تم حفظ حماية الاسم (${targetName})، تعذر تغييره الآن: ${e.message}`, threadID, event.messageID);
      }
      return;
    }

    if (firstLine === "إلغاء حماية الاسم" || firstLine === "الغاء حماية الاسم") {
      settings.protectedName = null;
      api.sendMessage("🔓 تم إلغاء حماية اسم المجموعة.", threadID, event.messageID);
      return;
    }

    // تغيير الكنية
    if (cmd === "كنية") {
      if (!restText) {
        api.sendMessage("⚠️ اكتب الكنية، مثال: كنية الصقر", threadID, event.messageID);
        return;
      }
      const targetUserID =
        event.type === "message_reply" && event.messageReply?.senderID
          ? String(event.messageReply.senderID)
          : senderID;

      try {
        await setNicknameSafely(api, threadID, targetUserID, restText);
        api.sendMessage(`🏷️ تم تغيير الكنية إلى: ${restText}`, threadID, event.messageID);
      } catch (e) {
        api.sendMessage(`❌ تعذر تغيير الكنية: ${e.message}`, threadID, event.messageID);
      }
      return;
    }

    // حماية الكنية
    if (firstLine.startsWith("حماية كنية")) {
      const targetNick = firstLine.replace(/^حماية كنية\s*/i, "").trim();
      if (!targetNick) {
        api.sendMessage("⚠️ اكتب الكنية المطلوب حمايتها، مثال: حماية كنية الأسد", threadID, event.messageID);
        return;
      }
      const targetUserID =
        event.type === "message_reply" && event.messageReply?.senderID
          ? String(event.messageReply.senderID)
          : senderID;

      settings.protectedNicknames.set(targetUserID, targetNick);
      try {
        await setNicknameSafely(api, threadID, targetUserID, targetNick);
        api.sendMessage(`🔒 تم تفعيل حماية الكنية (${targetNick}) للمستخدم.`, threadID, event.messageID);
      } catch (e) {
        api.sendMessage(`🔒 تم حفظ حماية الكنية (${targetNick})، تعذر تطبيقها الآن: ${e.message}`, threadID, event.messageID);
      }
      return;
    }

    if (firstLine === "إلغاء حماية كنية" || firstLine === "الغاء حماية كنية") {
      const targetUserID =
        event.type === "message_reply" && event.messageReply?.senderID
          ? String(event.messageReply.senderID)
          : senderID;
      settings.protectedNicknames.delete(targetUserID);
      api.sendMessage("🔓 تم إلغاء حماية الكنية.", threadID, event.messageID);
      return;
    }

    // الحرب: حرب [بداية_ثواني] [تأخير_ثواني] [الجملة أو رقم_الجريدة]
    if (cmd === "حرب") {
      const startDelay = Number(parts[1]);
      const interval = Number(parts[2]);
      const phraseArg = text.replace(/^\S+\s+\S+\s+\S+\s*/, "");

      if (
        Number.isNaN(startDelay) ||
        startDelay < 0 ||
        startDelay > 3600 ||
        Number.isNaN(interval) ||
        interval < 1 ||
        interval > 3600 ||
        !phraseArg.trim()
      ) {
        api.sendMessage(
          "⚠️ الصيغة: حرب [البداية_ثواني] [التأخير_ثواني] [الجملة أو رقم الجريدة]\nمثال: حرب 2 4 هجوم مستمر",
          threadID,
          event.messageID
        );
        return;
      }

      const trimmed = phraseArg.trim();
      const isJournal = savedJournals.has(trimmed);
      const finalPhrase = isJournal ? savedJournals.get(trimmed) : phraseArg;
      startWarLoop(api, threadID, startDelay, interval, finalPhrase, isJournal ? trimmed : null);
      return;
    }

    if (text === "ايقاف الحرب" || text === "إيقاف الحرب") {
      const stopped = stopWarLoop(threadID);
      api.sendMessage(stopped ? "🛑 تم إيقاف الحرب." : "ℹ️ لا توجد حرب نشطة حالياً.", threadID, event.messageID);
      return;
    }

    // حفظ جريدة وعرضها
    if (cmd === "حفظ") {
      const num = (parts[1] || "").trim();
      const inlineText = text.replace(/^\S+\s+\S+\s*/, "");
      const repliedText =
        event.type === "message_reply" && event.messageReply?.body
          ? String(event.messageReply.body)
          : "";
      const content = inlineText.trim() ? inlineText : repliedText;

      if (!num || !content.trim()) {
        api.sendMessage("⚠️ مثال: حفظ 2 نص الجريدة (أو بالرد على رسالة مع: حفظ 2)", threadID, event.messageID);
        return;
      }

      savedJournals.set(num, content);
      api.sendMessage(`💾 تم حفظ الجريدة رقم (${num}).`, threadID, event.messageID);
      return;
    }

    if (cmd === "الجرائد" || cmd === "جرائد") {
      const list = Array.from(savedJournals.keys()).map((k) => `• جريدة #${k}`).join("\n");
      api.sendMessage(list ? `📰 الجرائد المحفوظة:\n${list}` : "📰 لا توجد جرائد.", threadID, event.messageID);
      return;
    }

    // سلام في مجموعة فيسبوك
    if (cmd === "سلام") {
      api.sendMessage(`🌿 وعليكم السلام ورحمة الله وبركاته، أهلاً بكم في المجموعة مع ${BOT_NAME}`, threadID, event.messageID);
      return;
    }

    // حالة البوت
    if (cmd === "حالة" || cmd === "status") {
      const activeWar = warLoops.get(threadID);
      const statusMsg =
        `📊 حالة البوت (${BOT_NAME}):\n` +
        `• التشغيل: ${botEnabled ? "يعمل ✅" : "متوقف ⏸️"}\n` +
        `• حماية الاسم: ${settings.protectedName ? `مفعلة (${settings.protectedName})` : "غير مفعلة"}\n` +
        `• الكنيات المحمية: ${settings.protectedNicknames.size}\n` +
        `• الترحيب التلقائي: ${settings.welcomeEnabled ? "مفعل" : "متوقف"}\n` +
        `• الحرب: ${activeWar ? `نشطة (بداية ${activeWar.startDelay}ث / كل ${activeWar.interval}ث)` : "متوقفة"}\n` +
        `• عدد الأدمن: ${botAdmins.size}`;

      api.sendMessage(statusMsg, threadID, event.messageID);
      return;
    }

    // تفعيل أو إيقاف الترحيب
    if (cmd === "ترحيب") {
      const mode = (parts[1] || "").toLowerCase();
      if (mode === "ايقاف" || mode === "إيقاف" || mode === "off") {
        settings.welcomeEnabled = false;
        api.sendMessage("👋 تم إيقاف الترحيب التلقائي.", threadID, event.messageID);
      } else {
        settings.welcomeEnabled = true;
        api.sendMessage("👋 تم تفعيل الترحيب التلقائي.", threadID, event.messageID);
      }
      return;
    }

    // إدارة الأدمن للمالك فقط
    if (isOwner) {
      if (cmd === "ادمن" || cmd === "أدمن") {
        const targetID = extractTargetUserID(event, restText);
        if (!targetID || targetID === effectiveOwnerID) {
          api.sendMessage("⚠️ رد على رسالة الشخص أو اكتب الآيدي لإعطائه أدمن
