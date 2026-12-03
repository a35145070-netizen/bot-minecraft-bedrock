const http = require('http');
const bedrock = require('bedrock-protocol');

// === إعدادات السيرفر والبوت ===
const SERVER_IP = process.env.SERVER_IP || 'play.example.com';
const SERVER_PORT = parseInt(process.env.SERVER_PORT || '19132', 10);
const BOT_NAME = process.env.BOT_NAME || 'AFK_Bot';
const DURATION_DAYS = parseInt(process.env.DURATION_DAYS || '100', 10);
const OFFLINE_MODE = (process.env.OFFLINE_MODE || 'true') === 'true';
const RECONNECT_DELAY_MS = 15000;
const WEB_PORT = parseInt(process.env.PORT || '3000', 10);

const endTime = Date.now() + DURATION_DAYS * 24 * 60 * 60 * 1000;
let antiAfkInterval = null;
let reconnectTimeout = null;
let isShuttingDown = false;
let botStatus = 'Starting...';

// خادم HTTP بسيط لكي تبقى خدمة Render نشطة وتستجيب لفحوصات الحالة
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({
    status: botStatus,
    server: `${SERVER_IP}:${SERVER_PORT}`,
    botName: BOT_NAME,
    remainingDays: Math.max(0, ((endTime - Date.now()) / (24 * 60 * 60 * 1000)).toFixed(2))
  }));
});

server.listen(WEB_PORT, () => {
  console.log(`🌐 خادم الحالة يعمل على المنفذ ${WEB_PORT}`);
});

function cleanupTimers() {
  if (antiAfkInterval) {
    clearInterval(antiAfkInterval);
    antiAfkInterval = null;
  }
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }
}

function scheduleReconnect(reason) {
  if (isShuttingDown) return;
  cleanupTimers();

  if (Date.now() >= endTime) {
    console.log('⏰ انتهت المدة المحددة. إيقاف البوت.');
    botStatus = 'Finished';
    isShuttingDown = true;
    process.exit(0);
  }

  botStatus = `Reconnecting (${reason})`;
  console.log(`🔁 انقطع الاتصال (${reason}). إعادة المحاولة خلال ${RECONNECT_DELAY_MS / 1000} ثانية...`);
  reconnectTimeout = setTimeout(connectBot, RECONNECT_DELAY_MS);
}

function connectBot() {
  if (isShuttingDown) return;

  if (Date.now() >= endTime) {
    console.log('⏰ انتهت المدة المحددة.');
    botStatus = 'Finished';
    process.exit(0);
  }

  botStatus = 'Connecting';
  console.log(`🔌 جاري الاتصال بـ ${SERVER_IP}:${SERVER_PORT} باسم ${BOT_NAME}...`);

  const client = bedrock.createClient({
    host: SERVER_IP,
    port: SERVER_PORT,
    username: BOT_NAME,
    offline: OFFLINE_MODE
  });

  client.on('spawn', () => {
    botStatus = 'Connected & AFK';
    console.log(`✅ دخل البوت (${BOT_NAME}) إلى السيرفر بنجاح!`);

    antiAfkInterval = setInterval(() => {
      if (Date.now() >= endTime) {
        console.log('⏰ اكتملت المدة! جاري فصل البوت...');
        botStatus = 'Finished';
        isShuttingDown = true;
        cleanupTimers();
        try {
          client.disconnect('انتهت مدة التشغيل');
        } catch (_) {}
        process.exit(0);
      }

      try {
        client.queue('animate', {
          action_id: 1,
          runtime_entity_id: client.entityId
        });
      } catch (err) {
        console.error('⚠️ خطأ أثناء حركة Anti-AFK:', err.message);
      }
    }, 30000);
  });

  client.on('kick', (reason) => {
    scheduleReconnect(`تم الطرد: ${JSON.stringify(reason)}`);
  });

  client.on('close', () => {
    scheduleReconnect('إغلاق الاتصال');
  });

  client.on('error', (err) => {
    console.error('⚠️ خطأ:', err.message);
    scheduleReconnect(err.message);
  });
}

process.on('SIGTERM', () => {
  console.log('🛑 تم استلام إشارة إيقاف من Render...');
  isShuttingDown = true;
  cleanupTimers();
  process.exit(0);
});

connectBot();
