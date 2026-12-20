require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = String(process.env.OWNER_ID || "").trim();

const DEFAULT_NEWSPAPER =
  `𝑨𝒖𝒕𝒐⃝🔴⃝𝑹𝒆𝒑𝒍𝒚 ⃝🔴\n\n` +
  `𒅒🔥꙰ -𝐊꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐑꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐍꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐊꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐑꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐍꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐊꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐑꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐍꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐊꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐑꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐈꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐋꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐋꙰- 𒌐🔴꙰ 𒅒🔥꙰ -𝐈꙰- 𒌐🩸꙰ 𒅒👹꙰ -𝐍꙰- 𒌐🔴꙰\n\n` +
  `➥ 🔴𒆜\n\n` +
  `⏤͟͟͞͞🔴 𝑮𝑰𝑵𝑮 𝑲𝑹𝑰𝑳𝑳𝑰𝑵↝🔥↜\n\n` +
  `𒀱 𝑺𝑶𝑼𝑳┋𝑷𝑶𝑾𝑬𝑹〖🩸〗`;

let active = true;
const admins = new Set();
const groups = new Map();
const wars = new Map();
const leftGroups = new Set();

const REACTION_EMOJIS = [
  "❤️", "🔥", "😂", "🤣", "👍", "😮", "👏", "💯",
  "✨", "🤩", "😎", "🙌", "🥳", "⚡", "💥", "🌟",
  "💫", "🫡", "🤝", "👌", "🫶", "🎉", "🎶", "🧠",
  "🦋", "💎", "👑", "🍀", "🌈", "☀️", "🌙", "🤍"
];
let emojiIdx = 0;

function getGroup(id) {
  if (!groups.has(id)) {
    groups.set(id, {
      title: null,
      nicks: new Map(),
      newspaper: DEFAULT_NEWSPAPER,
      newspaperInterval: 3
    });
  }
  return groups.get(id);
}

function stopWar(id) {
  const w = wars.get(id);
  if (!w) return false;
  clearTimeout(w.t1);
  clearInterval(w.t2);
  wars.delete(id);
  return true;
}

function startWar(api, id, delay, every, text, isNewspaper = false) {
  stopWar(id);
  api.sendMessage(isNewspaper ? "جاري إرسال جريدة" : "جاري بدأ الحرب", id);
  const send = () => api.sendMessage(text, id, (e) => e && console.error(e));
  const t1 = setTimeout(() => {
    send();
    const t2 = setInterval(send, every * 1000);
    wars.set(id, { t1, t2 });
  }, delay * 1000);
  wars.set(id, { t1, t2: null });
}

function callFn(fn, list) {
  return new Promise((res, rej) => {
    let i = 0;
    const next = (err) => {
      if (i >= list.length) return rej(err || new Error("No signature matched"));
      const args = list[i++];
      let done = false;
      const cb = (e, d) => {
        if (done) return;
        done = true;
        e ? next(e) : res(d);
      };
      try {
        const r = fn(...args, cb);
        if (r && typeof r.then === "function") r.then((d) => cb(null, d)).catch(cb);
        else if (fn.length <= args.length) cb(null, r);
      } catch (e) {
        cb(e);
      }
    };
    next();
  });
}

function pickMethod(api, names) {
  for (const name of names) {
    if (typeof api[name] === "function") {
      return { name, fn: api[name].bind(api) };
    }
  }
  return null;
}

async function getThreadInfoSafe(api, threadID) {
  const infoMethod = pickMethod(api, ["getThreadInfo"]);
  if (!infoMethod) return null;
  try {
    return await callFn(infoMethod.fn, [[threadID]]);
  } catch (_) {
    return null;
  }
}

async function getThreadName(api, threadID, event) {
  const fromEvent = event?.logMessageData?.name || event?.threadName || event?.name || "";
  if (String(fromEvent).trim()) return String(fromEvent).trim();

  const info = await getThreadInfoSafe(api, threadID);
  if (info?.threadName && String(info.threadName).trim()) return String(info.threadName).trim();
  if (info?.name && String(info.name).trim()) return String(info.name).trim();

  return "هذه المجموعة";
}

async function getThreadParticipantIDs(api, threadID) {
  const info = await getThreadInfoSafe(api, threadID);
  if (!info) return [];
  const rawList =
    info.participantIDs ||
    info.userInfo ||
    info.participants ||
    info.members ||
    [];
  const ids = new Set();
  for (const item of rawList) {
    if (!item) continue;
    if (typeof item === "string" || typeof item === "number") {
      const id = String(item).trim();
      if (/^\d{5,}$/.test(id)) ids.add(id);
    } else if (typeof item === "object") {
      const id = String(item.userID || item.id || item.fbid || item.userFbId || "").trim();
      if (/^\d{5,}$/.test(id)) ids.add(id);
    }
  }
  return Array.from(ids);
}

function muteAndStopInGroup(threadID) {
  stopWar(threadID);
  leftGroups.add(threadID);
}

async function applyGroupTitle(api, threadID, title) {
  const m = pickMethod(api, ["gcname", "setTitle", "changeThreadTitle"]);
  if (!m) throw new Error("دالة تغيير اسم المجموعة غير متوفرة");
  await callFn(m.fn, [
    [title, threadID],
    [threadID, title]
  ]);
  return m.name;
}

async function applyNickname(api, threadID, userID, nick) {
  const m = pickMethod(api, ["nickname", "changeNickname", "setNickname"]);
  if (!m) throw new Error("دالة تغيير الكنية غير متوفرة");
  await callFn(m.fn, [
    [nick, threadID, userID],
    [threadID, userID, nick],
    [nick, threadID]
  ]);
  return m.name;
}

function getTargetID(ev, txt) {
  if (ev.type === "message_reply" && ev.messageReply?.senderID) return String(ev.messageReply.senderID).trim();
  if (ev.mentions && Object.keys(ev.mentions).length) return String(Object.keys(ev.mentions)[0]).trim();
  const m = String(txt || "").match(/\d{5,}/);
  return m ? m[0] : "";
}

async function reactMsg(api, msgID, threadID, emoji) {
  if (!msgID) return;
  const m = pickMethod(api, ["setMessageReaction", "setMessageReactionMqtt", "react"]);
  if (!m) return;
  await callFn(m.fn, [
    [emoji, msgID, threadID, true],
    [emoji, msgID, () => {}],
    [emoji, msgID, threadID],
    [emoji, msgID]
  ]).catch(() => {});
}

function attachBot(api, botID, ownerID) {
  api.listenMqtt(async (lErr, ev) => {
    if (lErr || !ev?.threadID) return;
    const tid = String(ev.threadID);

    if (ev.type === "event" && ev.logMessageType === "log:subscribe") {
      const added = ev.logMessageData?.addedParticipants || [];
      const botAdded = added.some((u) => String(u.userFbId || u.id || u.actorFbId || "") === botID);
      if (botAdded) {
        leftGroups.delete(tid);
        if (active) {
          const groupName = await getThreadName(api, tid, ev);
          api.sendMessage(`شكرا لكم على اضافتي المجموعة ${groupName}`, tid);
        }
      }
      return;
    }

    if (leftGroups.has(tid)) return;

    const g = getGroup(tid);

    if (ev.type === "event" && ev.logMessageType === "log:unsubscribe") {
      const leftID = String(
        ev.logMessageData?.leftParticipantFbId ||
        ev.logMessageData?.participant_id ||
        ev.author ||
        ""
      ).trim();
      if (ownerID && leftID === ownerID) {
        muteAndStopInGroup(tid);
      }
      return;
    }

    if (ev.type === "event" && ev.logMessageType === "log:thread-name" && g.title) {
      const name = ev.logMessageData?.name || "";
      if (String(ev.author || "") !== botID && name !== g.title) {
        try {
          await applyGroupTitle(api, tid, g.title);
        } catch (e) {
          console.error("Title restore failed:", e.message);
        }
      }
      return;
    }

    if (
      ev.type === "event" &&
      (ev.logMessageType === "log:user-nickname" || ev.logMessageType === "log:thread-nickname")
    ) {
      const uid = String(ev.logMessageData?.participant_id || ev.logMessageData?.user_id || "").trim();
      const nick = String(ev.logMessageData?.nickname || "");
      const want = g.nicks.get(uid);
      if (want && String(ev.author || "") !== botID && nick !== want) {
        try {
          await applyNickname(api, tid, uid, want);
        } catch (e) {
          console.error("Nickname restore failed:", e.message);
        }
      }
      return;
    }

    if (!ev.body || (ev.type !== "message" && ev.type !== "message_reply")) return;
    const sid = String(ev.senderID || "").trim();
    const isOwner = sid === ownerID;
    const isAdmin = admins.has(sid);

    if ((isOwner || isAdmin) && ev.messageID) {
      const chosen = REACTION_EMOJIS[emojiIdx % REACTION_EMOJIS.length];
      emojiIdx += 1;
      await reactMsg(api, ev.messageID, tid, chosen);
    }

    if (!isOwner && !isAdmin) return;

    const rawBody = ev.body.trim();
    const line = rawBody.split(/\r?\n/)[0].trim();
    const parts = line.split(/\s+/);
    const cmd = (parts[0] || "").toLowerCase();
    const rest = line.slice(parts[0].length).trim();

    if (!active && !(isOwner && (cmd === "تشغيل" || cmd === "on"))) return;

    if (cmd === "out" || cmd === "يغادر") {
      muteAndStopInGroup(tid);
      return;
    }

    if (cmd === "فحص") {
      const methods = Object.keys(api).filter((k) => typeof api[k] === "function");
      const filtered = methods.filter((k) => /title|nick|name|react|thread|gc/i.test(k));
      return api.sendMessage(
        `🔎 الدوال المتاحة في المكتبة:\n${filtered.length ? filtered.join(", ") : methods.slice(0, 25).join(", ")}`,
        tid,
        ev.messageID
      );
    }

    if (cmd === "اوامر" || cmd === "أوامر") {
      api.sendMessage(
        `📜 ${BOT_NAME}:\n` +
          `• اوامر\n` +
          `• حماية اسم [الاسم]\n` +
          `• الغاء حماية اسم\n` +
          `• كنية [اللقب]\n` +
          `• حماية كنية [اللقب]\n` +
          `• حماية كنية الكل [اللقب]\n` +
          `• حفظ جريدة [النص]\n` +
          `• مدة جريدة [الرقم]\n` +
          `• حرب [المدة] [الجملة] أو حرب [بداية] [المدة] [الجملة أو جريدة]\n` +
          `• الغاء حرب\n` +
          `• سلام\n` +
          `• حالة\n` +
          `• فحص\n` +
          `• out\n` +
          `• ادمن [رد/منشن/ID]\n` +
          `• سحب [رد/منشن/ID]\n` +
          `• الادمن\n` +
          `• ايقاف / تشغيل`,
        tid,
        ev.messageID
      );
      return;
    }

    if (/^(?:حفظ\s+جريدة|حفظ\s+الجريدة)(?:\s|$)/i.test(rawBody)) {
      const text = rawBody.replace(/^(?:حفظ\s+جريدة|حفظ\s+الجريدة)\s*/i, "").trim();
      if (!text) {
        return api.sendMessage("⚠️ مثال: حفظ جريدة [اكتب نص الجريدة هنا]", tid, ev.messageID);
      }
      g.newspaper = text;
      return api.sendMessage("📰 تم حفظ الجريدة بنجاح.", tid, ev.messageID);
    }

    if (/^(?:مدة\s+جريدة|مدة\s+الجريدة|تكرار\s+جريدة)(?:\s|$)/i.test(line)) {
      const sec = Number(line.replace(/^(?:مدة\s+جريدة|مدة\s+الجريدة|تكرار\s+جريدة)\s*/i, "").trim());
      if (Number.isNaN(sec) || sec < 1) {
        return api.sendMessage("⚠️ مثال: مدة جريدة 3", tid, ev.messageID);
      }
      g.newspaperInterval = sec;
      return api.sendMessage(`⏱️ تم تعيين مدة تكرار الجريدة إلى ${sec} ثانية.`, tid, ev.messageID);
    }

    if (/^(?:الغاء|إلغاء)\s+حماية\s+اسم$/i.test(line)) {
      g.title = null;
      return api.sendMessage("🔓 تم إلغاء حماية اسم المجموعة.", tid, ev.messageID);
    }

    if (line.startsWith("حماية اسم")) {
      const title = line.replace(/^حماية اسم\s*/i, "").trim();
      if (!title) return api.sendMessage("⚠️ مثال: حماية اسم الأبطال", tid, ev.messageID);
      g.title = title;
      try {
        await applyGroupTitle(api, tid, title);
        return api.sendMessage(`🛡️ تمت حماية وتغيير اسم المجموعة إلى: ${title}`, tid, ev.messageID);
      } catch (e) {
        return api.sendMessage(`⚠️ تم حفظ الحماية (${title})، لكن فشل التغيير: ${e.message}`, tid, ev.messageID);
      }
    }

    if (/^(?:حماية\s+كنية|كنية)\s+(?:الكل|الجميع)(?:\s|$)/i.test(line)) {
      const isProtect = /^حماية\s+كنية/i.test(line);
      const nick = line.replace(/^(?:حماية\s+كنية|كنية)\s+(?:الكل|الجميع)\s*/i, "").trim();
      if (!nick) {
        return api.sendMessage("⚠️ مثال: حماية كنية الكل الأسد", tid, ev.messageID);
      }
      const memberIDs = await getThreadParticipantIDs(api, tid);
      if (!memberIDs.length) {
        return api.sendMessage("⚠️ لم أتمكن من جلب قائمة أعضاء المجموعة.", tid, ev.messageID);
      }
      let successCount = 0;
      for (const uid of memberIDs) {
        if (uid === sid || (ownerID && uid === ownerID)) continue;
        if (isProtect) g.nicks.set(uid, nick);
        try {
          await applyNickname(api, tid, uid, nick);
          successCount += 1;
        } catch (_) {}
      }
      return api.sendMessage(
        `${isProtect ? "🔒 تمت حماية وتغيير" : "🏷️ تم تغيير"} كنية (${successCount}) عضو إلى: ${nick}`,
        tid,
        ev.messageID
      );
    }

    if (cmd === "كنية") {
      if (!rest) return api.sendMessage("⚠️ مثال: كنية الصقر", tid, ev.messageID);
      const uid = getTargetID(ev, rest) || sid;
      try {
        await applyNickname(api, tid, uid, rest);
        return api.sendMessage(`🏷️ تم تغيير الكنية إلى: ${rest}`, tid, ev.messageID);
      } catch (e) {
        return api.sendMessage(`⚠️ فشل تغيير الكنية: ${e.message}`, tid, ev.messageID);
      }
    }

    if (line.startsWith("حماية كنية")) {
      const nick = line.replace(/^حماية كنية\s*/i, "").trim();
      if (!nick) return api.sendMessage("⚠️ مثال: حماية كنية الأسد", tid, ev.messageID);
      const uid = getTargetID(ev, rest) || sid;
      g.nicks.set(uid, nick);
      try {
        await applyNickname(api, tid, uid, nick);
        return api.sendMessage(`🔒 تمت حماية وتغيير الكنية إلى: ${nick}`, tid, ev.messageID);
      } catch (e) {
        return api.sendMessage(`⚠️ تم حفظ حماية الكنية (${nick})، لكن فشل التغيير: ${e.message}`, tid, ev.messageID);
      }
    }

    if (cmd === "حرب") {
      const firstNum = Number(parts[1]);
      if (Number.isNaN(firstNum) || firstNum < 0) {
        return api.sendMessage("⚠️ مثال: حرب 3 هجوم مستمر أو حرب 2 3 هجوم مستمر", tid, ev.messageID);
      }

      const secondNum = Number(parts[2]);
      if (Number.isNaN(secondNum)) {
        const every = Math.max(1, firstNum);
        const msg = rawBody.replace(/^\S+\s+\S+\s+/, "").trim();
        if (!msg) {
          return api.sendMessage("⚠️ مثال: حرب 3 هجوم مستمر", tid, ev.messageID);
        }
        if (/^(?:جريدة|الجريدة)$/i.test(msg)) {
          g.newspaperInterval = every;
          startWar(api, tid, 0, every, g.newspaper, true);
          return;
        }
        startWar(api, tid, 0, every, msg, false);
        return;
      }

      const delay = firstNum;
      const every = Math.max(1, secondNum);
      const msg = rawBody.replace(/^\S+\s+\S+\s+\S+\s*/, "").trim();
      if (!msg) {
        return api.sendMessage("⚠️ مثال: حرب 2 3 هجوم مستمر", tid, ev.messageID);
      }
      if (/^(?:جريدة|الجريدة)$/i.test(msg)) {
        g.newspaperInterval = every;
        startWar(api, tid, delay, every, g.newspaper, true);
        return;
      }
      startWar(api, tid, delay, every, msg, false);
      return;
    }

    if (/^(?:الغاء|إلغاء|ايقاف|إيقاف)\s+الحرب$/i.test(line)) {
      return api.sendMessage(stopWar(tid) ? "🛑 تم إيقاف الحرب" : "ℹ️ لا توجد حرب", tid, ev.messageID);
    }

    if (cmd === "سلام") {
      return api.sendMessage(`🌿 وعليكم السلام ورحمة الله وبركاته (${BOT_NAME})`, tid, ev.messageID);
    }

    if (cmd === "حالة") {
      return api.sendMessage(
        `📊 ${BOT_NAME}: ${active ? "شغال" : "متوقف"} | حرب: ${wars.has(tid) ? "نعم" : "لا"} | مدة الجريدة: ${g.newspaperInterval}ث | اسم محمي: ${g.title || "لا"}`,
        tid,
        ev.messageID
      );
    }

    if (isOwner) {
      if (cmd === "ادمن" || cmd === "أدمن") {
        const uid = getTargetID(ev, rest);
        if (!uid || uid === ownerID) return api.sendMessage("⚠️ رد أو اكتب الآيدي", tid, ev.messageID);
        admins.add(uid);
        return api.sendMessage(`👑 تمت إضافة أدمن: ${uid}`, tid, ev.messageID);
      }
      if (cmd === "سحب") {
        const uid = getTargetID(ev, rest);
        if (!uid) return api.sendMessage("⚠️ رد أو اكتب الآيدي", tid, ev.messageID);
        admins.delete(uid);
        const replyTarget =
          ev.type === "message_reply" && ev.messageReply?.messageID ? ev.messageReply.messageID : ev.messageID;
        return api.sendMessage("تم طردك من ادمن🤣🤣", tid, replyTarget);
      }
      if (cmd === "الادمن" || cmd === "الأدمن") {
        const list = Array.from(admins).map((id, i) => `${i + 1}. ${id}`).join("\n");
        return api.sendMessage(list ? `👥 قائمة الأدمن:\n${list}` : "👥 لا يوجد أدمن مضافون حالياً.", tid, ev.messageID);
      }
      if (cmd === "ايقاف" || cmd === "إيقاف") {
        active = false;
        return api.sendMessage("⏸️ تم إيقاف البوت", tid, ev.messageID);
      }
      if (cmd === "تشغيل") {
        active = true;
        return api.sendMessage("▶️ تم تشغيل البوت", tid, ev.messageID);
      }
    }
  });
}

function parseCookiesList() {
  const rawList = [process.env.FB_COOKIES, process.env.FB_COOKIES_2].filter(Boolean);
  const parsed = [];
  for (const raw of rawList) {
    try {
      const data = JSON.parse(raw);
      if (Array.isArray(data) && data.length) {
        parsed.push(data);
      }
    } catch (e) {
      console.error("Invalid cookie JSON:", e.message);
    }
  }
  return parsed;
}

const cookieAccounts = parseCookiesList();
if (!cookieAccounts.length) {
  console.error("Missing FB_COOKIES");
  process.exit(1);
}

cookieAccounts.forEach((appState, idx) => {
  login({ appState }, { listenEvents: true }, (err, api) => {
    if (err) {
      console.error(`Login error (Account ${idx + 1}):`, err);
      return;
    }

    const botID = String(api.getCurrentUserID());
    const ownerID = OWNER_ID || botID;
    api.setOptions({ listenEvents: true, selfListen: false, updatePresence: false });
    console.log(`${BOT_NAME} online (Account ${idx + 1})`);
    attachBot(api, botID, ownerID);
  });
});
