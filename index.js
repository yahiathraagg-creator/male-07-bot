require("dotenv").config();
const { login } = require("ws3-fca");

const BOT_NAME = process.env.BOT_NAME || "Male_07";
const OWNER_ID = process.env.OWNER_ID || "";
const PREFIX = "!";

let botEnabled = true;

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

  api.setOptions({
    listenEvents: true,
    selfListen: false,
    updatePresence: false
  });

  console.log(`${BOT_NAME} is online and listening...`);

  api.listenMqtt((listenErr, event) => {
    if (listenErr) {
      console.error("Listen error:", listenErr);
      return;
    }

    if (event.type !== "message" && event.type !== "message_reply") return;
    if (!event.body) return;

    const body = event.body.trim();
    if (!body.startsWith(PREFIX)) return;

    const args = body.slice(PREFIX.length).trim().split(/\s+/);
    const command = (args.shift() || "").toLowerCase();
    const senderID = String(event.senderID);
    const threadID = event.threadID;

    if (!botEnabled && command !== "on") return;

    if (command === "ping") {
      api.sendMessage(`${BOT_NAME}: Pong!`, threadID, event.messageID);
      return;
    }

    if (command === "status") {
      api.sendMessage(
        `${BOT_NAME} Status:\n• State: ${botEnabled ? "Online" : "Paused"}\n• Prefix: ${PREFIX}`,
        threadID,
        event.messageID
      );
      return;
    }

    if (OWNER_ID && senderID === String(OWNER_ID)) {
      if (command === "off") {
        botEnabled = false;
        api.sendMessage(`${BOT_NAME}: Bot paused.`, threadID, event.messageID);
      } else if (command === "on") {
        botEnabled = true;
        api.sendMessage(`${BOT_NAME}: Bot resumed.`, threadID, event.messageID);
      }
    }
  });
});
