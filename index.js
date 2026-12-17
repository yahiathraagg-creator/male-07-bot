require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();

let botEnabled = true;

// قائمة الأدمن الذين يمكنهم استخدام أوامر البوت مثل المالك
const botAdmins = new Set();

// مجموعة كبيرة ومتنوعة من الإيموجيات للتفاعل مع جميع رسائلك
const OWNER_REACTIONS = [
  "❤️", "🔥", "😂", "👍", "😮", "👏", "💯", "✨",
  "🤩", "😎", "🙌", "🥳", "⚡", "💥", "🌟", "💫",
  "🫡", "🤝", "👌", "🫶", "🎉", "🎶", "🧠", "🦋",
  "💎", "👑", "🍀", "🌈", "☀️", "🌙", "🤍", "💙"
];
let reactionIndex = 0;

// الجرائد المحفوظة حسب الرقم (مضبوطة مسبقاً على الجريدة رقم 1)
const savedJournals = new Map([
  [
    "1",
    `𝑨𝒖𝒕𝒐⃝🔴⃝𝑹𝒆𝒑𝒍𝒚 ⃝🔴

𒅒🔥꙰ -𝐊꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐑꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐍꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐊꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐑꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐍꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐊꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐑꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐍꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐊꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐑꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐍꙰- 𒌐🔴꙰

➥ 🔴𒆜

⏤͟͟͞͞🔴 𝑮𝑰𝑵𝑮 𝑲𝑹𝑰𝑳𝑳𝑰𝑵↝🔥↜

𒀱 𝑺𝑶𝑼𝑳┋𝑷𝑶𝑾𝑬𝑹〖🩸〗`
  ]
]);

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
    if (existing.startTimeout) {
      clearTimeout(existing.startTimeout);
    }
    if (existing.intervalTimer) {
      clearInterval(existing.intervalTimer);
    }
    warLoops.delete(threadID);
    return true;
  }
  return false;
}

function startWarLoop(api, threadID, startDelaySeconds, intervalSeconds, phrase, journalNumber = null) {
  stopWarLoop(threadID);

  const state = {
    startDelaySeconds,
    intervalSeconds,
    phrase,
    journalNumber,
    startTimeout: null,
    intervalTimer: null
  };

  api.sendMessage("جاري بدأ الحرب", threadID, (startErr) => {
    if (startErr) {
      console.error("Failed to send war start notice:", startErr);
    }
  });

  const sendOnce = () => {
    const active = warLoops.get(threadID);
    if (!active || active !== state) return;

    api.sendMessage(phrase, threadID, (err) => {
      if (err) {
        console.error("War loop send error:", err);
      } else {
        console.log(`War message sent to ${threadID}`);
      }
    });
  };

  state.startTimeout = setTimeout(() => {
    const active = warLoops.get(threadID);
    if (!active || active !== state) return;

    sendOnce();
    state.intervalTimer = setInterval(sendOnce, intervalSeconds * 1000);
  }, startDelaySeconds * 1000);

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
  if (!titleMethod) {
    throw new Error("No title method found in ws3-fca api");
  }
  await invokeApiMethod(titleMethod.fn, [
    [title, threadID],
    [threadID, title]
  ]);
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

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function generateHumanLikeReply(messageText) {
  const clean = messageText.trim().replace(/\s+/g, " ");
  const lower = clean.toLowerCase();

  if (!clean) {
    return pickRandom([
      "نعم؟ قول لي وش في بالك أو وش تحب نحكي فيه.",
      "أنا هنا معك، اكتب جملتك وخلينا نكمل الحديث.",
      "سمعتك، وش الموضوع اللي حاب نبدأ فيه؟"
    ]);
  }

  if (
    /^(سلام|السلام|مرحبا|اهلا|أهلا|هلا|صباح|مساء|bonjour|salut|hi|hello)\b/i.test(clean)
  ) {
    return pickRandom([
      "أهلاً بك! كيف يومك وأجواؤك اليوم؟",
      "يا هلا، منوّر. وش أخبارك وكيف ماشية الأمور معك؟",
      "أهلاً وسهلاً، أنا جاهز للحديث. وش تحب نحكي فيه؟"
    ]);
  }

  if (
    lower.includes("كيف حالك") ||
    lower.includes("كيفاش راك") ||
    lower.includes("واش راك") ||
    lower.includes("شخبارك") ||
    lower.includes("عامل ايه") ||
    lower.includes("كيفك")
  ) {
    return pickRandom([
      "بخير الحمد لله، مصحصح وجاهز معك. أنت وش أخبارك وكيف يومك؟",
      "تمام التمام، موجود ومستعد. احكِ لي وش الجديد عندك؟",
      "أموري ممتازة، تسأل عنك العافية. وش اللي شاغلك اليوم؟"
    ]);
  }

  if (
    lower.includes("شكرا") ||
    lower.includes("شكراً") ||
    lower.includes("يعطيك الصحة") ||
    lower.includes("merci")
  ) {
    return pickRandom([
      "العفو، في أي وقت تحتاجني أنا موجود.",
      "ما سوينا إلا الواجب، كمل كلامك ولا يهمك.",
      "الله يعافيك، تحب نكمل في نفس الموضوع ولا نغيره؟"
    ]);
  }

  if (
    lower.includes("رأي") ||
    lower.includes("رايك") ||
    lower.includes("وش تظن") ||
    lower.includes("ما رأيك")
  ) {
    return pickRandom([
      `بصراحة الفكرة في "${clean}" فيها جانب منطقي، بس الأهم كيف تشوف تطبيقها على أرض الواقع؟`,
      `أشوف أن "${clean}" موضوع يستحق النقاش، وش أكثر نقطة عاجبتك فيه؟`,
      `من وجهة نظري "${clean}" فكرة قابلة للتطوير، تحب نرتبها خطوة بخطوة؟`
    ]);
  }

  if (
    clean.endsWith("?") ||
    clean.endsWith("؟") ||
    /^(ليش|لماذا|كيف|وش|شو|متى|وين|هل|why|how|what)\b/i.test(clean)
  ) {
    return pickRandom([
      `سؤال في محله؛ بخصوص "${clean}"، وش النتيجة أو الفكرة اللي تميل لها أكثر؟`,
      `بخصوص "${clean}"، الموضوع يعتمد على التفاصيل، تحب نشرحه ببساطة ولا ندخل في التفاصيل؟`,
      `فهمت سؤالك عن "${clean}"، قل لي وش هدفك بالضبط حتى نعطيك جواب أدق.`
    ]);
  }

  if (lower.includes("تعبان") || lower.includes("زهقان") || lower.includes("ملل") || lower.includes("ضغط")) {
    return pickRandom([
      "الله يعينك، خذ نفس وريّح شوي. تحب نسولف في شيء خفيف يغير الجو؟",
      "مفهوم، أحياناً الواحد يحتاج يهدي شوي. وش اللي مسبب لك هذا الإحساس؟",
      "سلامتك من التعب، إذا حاب تفضفض أو نفتح موضوع ثاني أنا معك."
    ]);
  }

  return pickRandom([
    `فهمت عليك لما قلت "${clean}". كمل كلامك، وش يصير بعدها؟`,
    `واضح قصدك في "${clean}"، تحب نكمل نقاش فيه ولا ناخذ زاوية ثانية؟`,
    `سمعتك كويس بخصوص "${clean}"، وش رأيك نرتب الخطوة الجاية؟`
  ]);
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
          await setGroupTitleSafely(api, threadID, settings.protectedName);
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

    // تفاعل البوت بإيموجيات كثيرة ومتنوعة على جميع رسائلك
    if (isOwner && event.messageID) {
      const chosenEmoji = OWNER_REACTIONS[reactionIndex % OWNER_REACTIONS.length];
      reactionIndex += 1;
      await reactToMessage(api, event.messageID, threadID, chosenEmoji);
    }

    // البوت لا يرد ولا ينفذ أوامر لغير المالك والأدمن المضافين
    if (!isOwner && !isAdmin) {
      return;
    }

    const rawBody = event.body;
    let text = rawBody.trim();
    if (text.startsWith("!")) {
      text = text.slice(1).trim();
    }

    const firstLine = text.split(/\r?\n/)[0].trim();
    const parts = firstLine.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const restText = firstLine.slice(parts[0].length).trim();

    if (!botEnabled && !(isOwner && (cmd === "تشغيل" || cmd === "on"))) return;

    // محادثة طبيعية عند كتابة: مالي 07 [جملة] أو مالي07 [جملة]
    const malePrefixMatch = rawBody.trim().match(/^(?:مالي|male)\s*07(?:\s+([\s\S]*))?$/i);
    if (malePrefixMatch) {
      const promptText = (malePrefixMatch[1] || "").trim();
      const replyText = generateHumanLikeReply(promptText);
      api.sendMessage(replyText, threadID, event.messageID);
      return;
    }

    // أمر عرض الأوامر
    if (cmd === "اوامر" || cmd === "أوامر") {
      const protectedStatus = settings.protectedName
        ? `مفعّلة (${settings.protectedName})`
        : "متوقفة";
      const activeWar = warLoops.get(threadID);
      const warStatus = activeWar
        ? `نشط (بداية ${activeWar.startDelaySeconds}ث - كل ${activeWar.intervalSeconds}ث${activeWar.journalNumber ? ` - جريدة #${activeWar.journalNumber}` : ""})`
        : "متوقف";

      const helpMsg =
        `📜 قائمة أوامر (${BOT_NAME}):\n\n` +
        `• اوامر : عرض هذه القائمة\n` +
        `• مالي 07 [الجملة] : التحدث مع البوت كإنسان والحصول على رد\n` +
        `• حفظ [الرقم] [الجريدة أو بالرد على رسالة] : حفظ جريدة برقم\n` +
        `• الجرائد : عرض أرقام الجرائد المحفوظة\n` +
        `• حذف جريدة [الرقم] : حذف جريدة محفوظة\n` +
        `• حرب [بداية_ثواني] [تأخير_ثواني] [رقم_الجريدة أو نص] : بدء التكرار\n` +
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
        `⚙️ الحماية: ${protectedStatus} | 🔁 الحرب: ${warStatus} | 📰 الجرائد: ${savedJournals.size}`;

      api.sendMessage(helpMsg, threadID, event.messageID);
      return;
    }

    // حفظ جريدة برقم: حفظ [رقم] [نص] أو بالرد على رسالة مع كتابة: حفظ [رقم]
    if (cmd === "حفظ") {
      const journalNum = (parts[1] || "").trim();
      if (!journalNum) {
        api.sendMessage(
          "⚠️ اكتب رقم الجريدة، مثال:\nحفظ 2 [نص الجريدة]\nأو بالرد على رسالة واكتب: حفظ 2",
          threadID,
          event.messageID
        );
        return;
      }

      const inlineAfterNum = text.replace(/^\S+\s+\S+\s*/, "");
      const repliedBody =
        event.type === "message_reply" && event.messageReply?.body
          ? String(event.messageReply.body)
          : "";

      const contentToSave = inlineAfterNum.trim().length > 0 ? inlineAfterNum : repliedBody;
      if (!contentToSave || !contentToSave.trim()) {
        api.sendMessage(
          "⚠️ لم أجد نص الجريدة. اكتب النص بعد الرقم أو رد على رسالة الجريدة واكتب: حفظ " + journalNum,
          threadID,
          event.messageID
        );
        return;
      }

      savedJournals.set(journalNum, contentToSave);
      api.sendMessage(
        `📰 تم حفظ الجريدة تحت الرقم (${journalNum}).\nلتشغيلها في الحرب اكتب:\nحرب [مدة_البداية] [التأخير] ${journalNum}`,
        threadID,
        event.messageID
      );
      return;
    }

    // عرض قائمة الجرائد المحفوظة
    if (cmd === "الجرائد" || cmd === "جرائد") {
      if (savedJournals.size === 0) {
        api.sendMessage("📰 لا توجد جرائد محفوظة حالياً.", threadID, event.messageID);
        return;
      }

      const entries = Array.from(savedJournals.entries()).map(([num, content]) => {
        const preview = content.replace(/\s+/g, " ").trim().slice(0, 45);
        return `• رقم (${num}): ${preview}${content.length > 45 ? "..." : ""}`;
      });

      api.sendMessage(`📰 الجرائد المحفوظة:\n\n${entries.join("\n")}`, threadID, event.messageID);
      return;
    }

    // حذف جريدة محفوظة
    if (/^(?:حذف\s+جريدة|حذف_جريدة)\s+/i.test(firstLine)) {
      const targetNum = firstLine.replace(/^(?:حذف\s+جريدة|حذف_جريدة)\s+/i, "").trim();
      if (!targetNum || !savedJournals.has(targetNum)) {
        api.sendMessage("⚠️ لم يتم العثور على جريدة بهذا الرقم.", threadID, event.messageID);
        return;
      }
      savedJournals.delete(targetNum);
      api.sendMessage(`🗑️ تم حذف الجريدة رقم (${targetNum}).`, threadID, event.messageID);
      return;
    }

    // أمر الحرب: حرب [مدة_البداية] [مدة_التأخير] [رقم_الجريدة أو نص]
    if (cmd === "حرب" || cmd === "تكرار") {
      const startDelaySeconds = Number(parts[1]);
      const intervalSeconds = Number(parts[2]);
      const targetArg = text.replace(/^\S+\s+\S+\s+\S+\s*/, "");

      if (
        isNaN(startDelaySeconds) ||
        startDelaySeconds < 0 ||
        startDelaySeconds > 3600 ||
        isNaN(intervalSeconds) ||
        intervalSeconds < 1 ||
        intervalSeconds > 3600 ||
        !targetArg.trim()
      ) {
        api.sendMessage(
          "⚠️ الصيغة الصحيحة:\nحرب [مدة_البداية_ثواني] [تأخير_ثواني] [رقم_الجريدة أو الجملة]\nمثال:\nحرب 3 5 1",
          threadID,
          event.messageID
        );
        return;
      }

      const trimmedArg = targetArg.trim();
      let phraseToSend = targetArg;
      let journalNumber = null;

      if (savedJournals.has(trimmedArg)) {
        phraseToSend = savedJournals.get(trimmedArg);
        journalNumber = trimmedArg;
      }

      startWarLoop(api, threadID, startDelaySeconds, intervalSeconds, phraseToSend, journalNumber);
      return;
    }

    // أمر إيقاف الحرب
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

    // أمر حماية اسم المجموعة
    if (firstLine.startsWith("حماية الاسم")) {
      const targetName = firstLine.replace(/^حماية الاسم\s*/i, "").trim();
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
        await setGroupTitleSafely(api, threadID, targetName);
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
    if (firstLine === "إلغاء حماية الاسم" || firstLine === "الغاء حماية الاسم") {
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
        `${BOT_NAME} Status:\n• State: ${botEnabled ? "Online" : "Paused"}\n• War: ${activeWar ? `start ${activeWar.startDelaySeconds}s / every ${activeWar.intervalSeconds}s` : "Off"}\n• Protected Name: ${settings.protectedName || "None"}\n• Admins: ${botAdmins.size}\n• Saved Journals: ${savedJournals.size}`,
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
    }
  });
});
