require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();
const GEMINI_API_KEY = String(process.env.GEMINI_API_KEY || "").trim();
const WEDDING_IMAGE_URL = String(process.env.WEDDING_IMAGE_URL || "").trim();

let botEnabled = true;
const botAdmins = new Set();

const OWNER_REACTIONS = [
  "❤️", "🔥", "😂", "👍", "😮", "👏", "💯", "✨",
  "🤩", "😎", "🙌", "🥳", "⚡", "💥", "🌟", "💫",
  "🫡", "🤝", "👌", "🫶", "🎉", "🎶", "🧠", "🦋"
];
let reactionIndex = 0;

const savedJournals = new Map([
  [
    "1",
    `𝑨𝒖𝒕𝒐⃝🔴⃝𝑹𝒆𝒑𝒍𝒚 ⃝🔴
🔥 -𝐊- 🩸 -𝐑- 🔴 -𝐈- 🩸 -𝐋- 🔴 -𝐋- 🩸 -𝐈- 🔴 -𝐍- 🔥
➥ 🔴𒆜
⏤͟͟͞͞🔴 𝑮𝑰𝑵𝑮 𝑲𝑹𝑰𝑳𝑳𝑰𝑵↝🔥↜
𒀱 𝑺𝑶𝑼𝑳┋𝑷𝑶𝑾𝑬𝑹〖🩸〗`
  ]
]);

const groupSettings = new Map();
const warLoops = new Map();
const threadParticipants = new Map();

function getSettings(threadID) {
  if (!groupSettings.has(threadID)) {
    groupSettings.set(threadID, { protectedName: null });
  }
  return groupSettings.get(threadID);
}

function recordThreadParticipant(threadID, userID) {
  if (!threadID || !userID) return;
  if (!threadParticipants.has(threadID)) {
    threadParticipants.set(threadID, new Set());
  }
  threadParticipants.get(threadID).add(String(userID).trim());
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
    if (startErr) console.error("Failed to send war start notice:", startErr);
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
  if (!titleMethod) throw new Error("No title method found in ws3-fca api");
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
    if (mentionKeys.length > 0) return String(mentionKeys[0]).trim();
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

async function getRandomCoupleIDs(api, threadID, botUserID, fallbackID) {
  const pool = new Set(threadParticipants.get(threadID) || []);

  const threadInfoMethod = findMethod(api, ["getThreadInfo"]);
  if (threadInfoMethod) {
    try {
      const info = await invokeApiMethod(threadInfoMethod.fn, [[threadID]]);
      const ids = Array.isArray(info?.participantIDs) ? info.participantIDs : [];
      for (const id of ids) {
        if (id) pool.add(String(id).trim());
      }
    } catch (_) {}
  }

  pool.delete(String(botUserID || "").trim());

  const candidates = Array.from(pool).filter(Boolean);
  if (candidates.length >= 2) {
    const firstIdx = Math.floor(Math.random() * candidates.length);
    const firstID = candidates[firstIdx];
    const remaining = candidates.filter((_, idx) => idx !== firstIdx);
    const secondID = remaining[Math.floor(Math.random() * remaining.length)];
    return [firstID, secondID];
  }

  const singleID = candidates[0] || String(fallbackID || botUserID || "");
  return [singleID, singleID];
}

async function getUserProfileInfo(api, userID) {
  const infoMethod = findMethod(api, ["getUserInfo"]);
  let userName = `المستخدم (${userID})`;
  let avatarUrl = `https://graph.facebook.com/${userID}/picture?width=720&height=720`;

  if (infoMethod) {
    try {
      const info = await invokeApiMethod(infoMethod.fn, [[userID], [[userID]]]);
      const entry = info && (info[userID] || info[String(userID)]);
      if (entry) {
        if (entry.name) userName = String(entry.name);
        if (entry.thumbSrc) avatarUrl = String(entry.thumbSrc);
      }
    } catch (_) {}
  }

  return { userName, avatarUrl };
}

async function fetchImageStream(url, fileBaseName = "image") {
  if (!url || typeof fetch !== "function") return null;
  const res = await fetch(url);
  if (!res.ok || !res.body) return null;

  const contentType = res.headers.get("content-type") || "image/jpeg";
  const ext = contentType.includes("png") ? "png" : "jpg";
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const stream = Readable.from(buffer);
  stream.path = `${fileBaseName}.${ext}`;
  return stream;
}

function getWeddingAttachment() {
  const localWeddingPath = path.join(__dirname, "wedding.jpg");
  const localWeddingPngPath = path.join(__dirname, "wedding.png");

  if (fs.existsSync(localWeddingPath)) {
    const stream = fs.createReadStream(localWeddingPath);
    stream.path = "wedding.jpg";
    return Promise.resolve(stream);
  }
  if (fs.existsSync(localWeddingPngPath)) {
    const stream = fs.createReadStream(localWeddingPngPath);
    stream.path = "wedding.png";
    return Promise.resolve(stream);
  }
  if (WEDDING_IMAGE_URL) {
    return fetchImageStream(WEDDING_IMAGE_URL, "wedding").catch(() => null);
  }
  return Promise.resolve(null);
}

async function generateAIReply(promptText) {
  const clean = promptText.trim();
  if (!clean) {
    return "أهلاً بك، اسألني عن أي شيء تحب تعرفه أو نتناقش فيه.";
  }

  if (GEMINI_API_KEY && typeof fetch === "function") {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: "أجب بأسلوب طبيعي ومباشر وواضح بالعربية دون تكلف أو مقدمات طويلة."
              }
            ]
          },
          contents: [{ parts: [{ text: clean }] }]
        })
      });

      if (response.ok) {
        const data = await response.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText && candidateText.trim()) {
          return candidateText.trim();
        }
      }
    } catch (err) {
      console.error("AI model request error:", err.message || err);
    }
  }

  return `بخصوص "${clean}"، يمكنك توضيح سؤالك أكثر أو إضافة مفتاح GEMINI_API_KEY في إعدادات Railway لتفعيل إجابات النموذج المباشرة على كل الأسئلة.`;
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

    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.body) return;

    const senderID = String(event.senderID || "").trim();
    recordThreadParticipant(threadID, senderID);

    const isOwner = senderID === effectiveOwnerID;
    const isAdmin = botAdmins.has(senderID);

    if (isOwner && event.messageID) {
      const chosenEmoji = OWNER_REACTIONS[reactionIndex % OWNER_REACTIONS.length];
      reactionIndex += 1;
      await reactToMessage(api, event.messageID, threadID, chosenEmoji);
    }

    if (!isOwner && !isAdmin) return;

    const rawBody = event.body;
    let text = rawBody.trim();
    if (text.startsWith("!")) text = text.slice(1).trim();

    const firstLine = text.split(/\r?\n/)[0].trim();
    const parts = firstLine.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const restText = firstLine.slice(parts[0].length).trim();

    if (!botEnabled && !(isOwner && (cmd === "تشغيل" || cmd === "on"))) return;

    // أمر زواج: يشتغل بمجرد كتابة "زواج" فقط ويختار حسابين عشوائيين
    if (firstLine === "زواج") {
      const [idOne, idTwo] = await getRandomCoupleIDs(api, threadID, botUserID, senderID);
      const [userOne, userTwo] = await Promise.all([
        getUserProfileInfo(api, idOne),
        getUserProfileInfo(api, idTwo)
      ]);

      const [weddingStream, avatarOneStream, avatarTwoStream] = await Promise.all([
        getWeddingAttachment(),
        fetchImageStream(userOne.avatarUrl, "user_one").catch(() => null),
        fetchImageStream(userTwo.avatarUrl, "user_two").catch(() => null)
      ]);

      const congratsText = `💍 مبروك زواج ${userOne.userName} و ${userTwo.userName}! 🎉`;
      const attachments = [weddingStream, avatarOneStream, avatarTwoStream].filter(Boolean);

      if (attachments.length > 0) {
        api.sendMessage(
          { body: congratsText, attachment: attachments },
          threadID,
          (sendErr) => {
            if (sendErr) {
              api.sendMessage(
                `${congratsText}\n${userOne.avatarUrl}\n${userTwo.avatarUrl}`,
                threadID,
                event.messageID
              );
            }
          }
        );
      } else {
        api.sendMessage(
          `${congratsText}\n${userOne.avatarUrl}\n${userTwo.avatarUrl}`,
          threadID,
          event.messageID
        );
      }
      return;
    }

    // محادثة ذكية عند كتابة: مالي 07 [السؤال]
    const malePrefixMatch = rawBody.trim().match(/^(?:مالي|male)\s*07(?:\s+([\s\S]*))?$/i);
    if (malePrefixMatch) {
      const promptText = (malePrefixMatch[1] || "").trim();
      const replyText = await generateAIReply(promptText);
      api.sendMessage(replyText, threadID, event.messageID);
      return;
    }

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
        `• مالي 07 [السؤال] : سؤال البوت والحصول على رد ذكي\n` +
        `• زواج : اختيار حسابين عشوائيين وإرسال صورة الزواج وصورتيهما واسميهما مع "مبروك"\n` +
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
     
