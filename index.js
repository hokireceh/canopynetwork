const axios = require('axios');
const { Webhook } = require('discord.js');
const schedule = require('node-schedule');
const fs = require('fs').promises;
const { ethers } = require('ethers');
require('dotenv').config();

const KONFIGURASI = {
  userId: process.env.USER_ID,
  sessionToken: process.env.SESSION_TOKEN,
  privateKey: process.env.PRIVATE_KEY,
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL,
  baseUrl: 'https://rewards.canopynetwork.org',
  jadwalWaktu: process.env.JADWAL_WAKTU || '0 0 * * *',
  zonaWaktu: process.env.ZONA_WAKTU || 'Asia/Jakarta'
};

function validateConfig() {
  const required = ['USER_ID', 'SESSION_TOKEN', 'DISCORD_WEBHOOK_URL'];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length > 0) {
    console.error(`❌ Missing: ${missing.join(', ')}`);
    console.error('📋 Diperlukan: USER_ID, SESSION_TOKEN, DISCORD_WEBHOOK_URL');
    process.exit(1);
  }
  if (process.env.PRIVATE_KEY) {
    console.log('✅ PRIVATE_KEY found - auto-refresh enabled');
  } else {
    console.warn('⚠️ PRIVATE_KEY not found - auto-refresh disabled');
  }
}
validateConfig();

class PencatatDiscord {
  constructor(urlWebhook) {
    try {
      this.webhook = new Webhook({ url: urlWebhook });
      this.active = true;
    } catch (e) {
      this.active = false;
      console.warn('⚠️ Discord invalid');
    }
    this.warna = { sukses: 0x00FF00, error: 0xFF0000, peringatan: 0xFFFF00, info: 0x0099FF };
  }

  async kirimLog(level, judul, deskripsi) {
    const waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });
    const embed = {
      color: this.warna[level] || this.warna.info,
      title: `${this.getEmoji(level)} ${judul}`,
      description: `${waktu}\n${deskripsi}`,
      timestamp: new Date()
    };
    try {
      if (this.active) await this.webhook.send({ embeds: [embed] });
      console.log(`[${level.toUpperCase()}] ${judul}: ${deskripsi}`);
    } catch (error) {
      console.error('Discord:', error.message);
    }
  }

  getEmoji(level) {
    const emoji = { sukses: '✅', error: '❌', peringatan: '⚠️', info: 'ℹ️' };
    return emoji[level] || '📝';
  }
}

class KlientCanopy {
  constructor(konfig) {
    this.konfig = konfig;
    this.pencatat = new PencatatDiscord(konfig.discordWebhookUrl);
    this.userId = konfig.userId;
    this.currentSessionToken = konfig.sessionToken;
  }

  getHeaders() {
    return {
      'Accept': 'text/x-component, application/json',
      'Content-Type': 'text/plain;charset=UTF-8',
      'User-Agent': 'Mozilla/5.0',
      'Origin': this.konfig.baseUrl,
      'Referer': `${this.konfig.baseUrl}/`,
      'Cookie': `__Secure-authjs.session-token=${this.currentSessionToken}`
    };
  }

  async refreshSession() {
    if (!this.konfig.privateKey) {
      console.log('⚠️ PRIVATE_KEY not available - cannot refresh');
      return false;
    }

    try {
      console.log('🔄 Attempting to refresh session with SIWE...');
      const wallet = new ethers.Wallet(this.konfig.privateKey);
      
      // 1. Get CSRF token
      const csrfResponse = await axios.get(
        `${this.konfig.baseUrl}/api/auth/csrf`,
        { validateStatus: () => true }
      );
      
      if (csrfResponse.status !== 200 || !csrfResponse.data?.csrfToken) {
        console.log('❌ Failed to get CSRF token');
        return false;
      }

      const csrfToken = csrfResponse.data.csrfToken;
      const timestamp = new Date().toISOString();
      
      // 2. Create SIWE message
      const message = {
        domain: 'rewards.canopynetwork.org',
        address: wallet.address,
        statement: 'The Canopy Network Questing Platform is requesting access',
        uri: 'https://rewards.canopynetwork.org',
        version: '1',
        chainId: 1,
        nonce: csrfToken,
        issuedAt: timestamp
      };

      // 3. Sign message
      const messageString = JSON.stringify(message);
      const signature = await wallet.signMessage(messageString);

      // 4. Login via credentials callback
      const loginResponse = await axios.post(
        `${this.konfig.baseUrl}/api/auth/callback/credentials`,
        new URLSearchParams({
          message: messageString,
          accessToken: signature
        }),
        { 
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          validateStatus: () => true 
        }
      );

      if (loginResponse.status === 200) {
        const setCookieHeader = loginResponse.headers['set-cookie'];
        if (setCookieHeader) {
          const tokenMatch = setCookieHeader[0]?.match(/__Secure-authjs\.session-token=([^;]+)/);
          if (tokenMatch && tokenMatch[1]) {
            this.currentSessionToken = tokenMatch[1];
            console.log('✅ Session refreshed successfully');
            await this.pencatat.kirimLog('sukses', 'Session', 'Refreshed dengan SIWE');
            return true;
          }
        }
      }
      
      console.log('❌ Session refresh failed');
      return false;
    } catch (error) {
      console.log(`❌ Refresh error: ${error.message}`);
      await this.pencatat.kirimLog('peringatan', 'Refresh', error.message);
      return false;
    }
  }

  async cekSession() {
    console.log('📝 Checking session...');
    try {
      const response = await axios.get(`${this.konfig.baseUrl}/api/auth/session`, {
        headers: {
          'Accept': 'application/json',
          'Cookie': `__Secure-authjs.session-token=${this.currentSessionToken}`
        },
        validateStatus: () => true
      });
      
      if (response.status === 200 && response.data?.user?.id) {
        console.log(`✅ Session valid: ${response.data.user.id}`);
        await this.pencatat.kirimLog('sukses', 'Session', 'Valid');
        return true;
      } else if (response.status === 401 || response.status === 403) {
        console.log(`⚠️ Session expired (${response.status}) - attempting refresh...`);
        const refreshSuccess = await this.refreshSession();
        if (refreshSuccess) {
          return await this.cekSession();
        }
        await this.pencatat.kirimLog('error', 'Session', 'Expired and refresh failed');
        return false;
      } else {
        console.log(`❌ Session invalid: ${response.status}`);
        await this.pencatat.kirimLog('error', 'Session', `Invalid (${response.status})`);
        return false;
      }
    } catch (error) {
      console.log(`❌ Session error: ${error.message}`);
      await this.pencatat.kirimLog('error', 'Session', error.message);
      return false;
    }
  }

  async dapatkanProfilUser() {
    await this.pencatat.kirimLog('info', 'Profil', 'Loading...');
    try {
      const response = await axios.post(`${this.konfig.baseUrl}/`, 
        JSON.stringify(["d6ecdaab-53a5-4b32-a937-57d3586d1730", { userId: this.userId }]),
        { headers: this.getHeaders(), validateStatus: () => true }
      );
      
      console.log(`📥 Profil: ${response.status}`);
      await this.pencatat.kirimLog('sukses', 'Profil', 'OK');
      return response.data;
    } catch (error) {
      await this.pencatat.kirimLog('error', 'Profil', error.message);
      throw error;
    }
  }

  async klaimTask() {
    await this.pencatat.kirimLog('info', 'Klaim', 'Daily task...');
    await new Promise(r => setTimeout(r, 1500));
    
    try {
      const response = await axios.post(`${this.konfig.baseUrl}/`, 
        JSON.stringify(["d6ecdaab-53a5-4b32-a937-57d3586d1730", { 
          userId: this.userId, 
          action: 'complete_daily_quest',
          timestamp: new Date().toISOString() 
        }]),
        { headers: this.getHeaders(), validateStatus: () => true }
      );
      
      console.log(`📥 Klaim: ${response.status}`);
      console.log(`Response:`, response.data);
      
      if (response.status === 200) {
        const isSuccess = response.data?.ok === true || response.data?.message?.includes('added to queue');
        if (isSuccess) {
          const msg = response.data?.message || 'Daily task completed';
          await this.pencatat.kirimLog('sukses', 'Daily Check In ✅', msg);
          return { sukses: true, msg };
        } else {
          await this.pencatat.kirimLog('peringatan', 'Task', 'Response 200 tapi tidak ada konfirmasi');
          return { sukses: false };
        }
      } else if (response.status === 401 || response.status === 403) {
        console.log(`⚠️ Session expired on claim - attempting refresh...`);
        const refreshSuccess = await this.refreshSession();
        if (refreshSuccess) {
          return await this.klaimTask();
        }
        await this.pencatat.kirimLog('error', 'Task', 'Session expired dan refresh failed');
        return { sukses: false };
      } else {
        await this.pencatat.kirimLog('peringatan', 'Task', `Status ${response.status}`);
        return { sukses: false };
      }
    } catch (error) {
      await this.pencatat.kirimLog('error', 'Task', error.message);
      return { sukses: false };
    }
  }

  async klaimRewards() {
    await this.pencatat.kirimLog('info', 'Rewards', 'Claiming...');
    await new Promise(r => setTimeout(r, 1500));
    
    try {
      const response = await axios.post(`${this.konfig.baseUrl}/`, 
        JSON.stringify(["d6ecdaab-53a5-4b32-a937-57d3586d1730", { 
          userId: this.userId, 
          action: 'claim_pending_rewards'
        }]),
        { headers: this.getHeaders(), validateStatus: () => true }
      );
      
      console.log(`📥 Rewards: ${response.status}`);
      console.log(`Response:`, response.data);
      
      if (response.status === 200) {
        const isSuccess = response.data?.ok === true || response.data?.message?.includes('added to queue');
        if (isSuccess) {
          const msg = response.data?.message || 'Rewards claimed';
          await this.pencatat.kirimLog('sukses', 'Rewards Claimed 💰', msg);
          return { sukses: true };
        } else {
          await this.pencatat.kirimLog('peringatan', 'Rewards', 'Response 200 tapi tidak ada konfirmasi');
          return { sukses: false };
        }
      } else if (response.status === 401 || response.status === 403) {
        console.log(`⚠️ Session expired on rewards claim - attempting refresh...`);
        const refreshSuccess = await this.refreshSession();
        if (refreshSuccess) {
          return await this.klaimRewards();
        }
        await this.pencatat.kirimLog('error', 'Rewards', 'Session expired dan refresh failed');
        return { sukses: false };
      } else {
        return { sukses: false };
      }
    } catch (error) {
      await this.pencatat.kirimLog('error', 'Rewards', error.message);
      return { sukses: false };
    }
  }
}

class Manajer {
  async initKlien() {
    this.klien = new KlientCanopy(KONFIGURASI);
    const sessionValid = await this.klien.cekSession();
    if (!sessionValid) throw new Error('Session token invalid or expired');
  }

  async jalankan() {
    const mulai = new Date();
    await this.klien.pencatat.kirimLog('info', '🚀 START', 'Auto claim tasks...');
    
    const hasil = { task: false, rewards: false, waktu: 0 };

    try {
      await this.klien.dapatkanProfilUser();
      
      const taskResult = await this.klien.klaimTask();
      hasil.task = taskResult.sukses;
      
      const rewardResult = await this.klien.klaimRewards();
      hasil.rewards = rewardResult.sukses;
      
      hasil.waktu = (new Date() - mulai) / 1000;
      await this.kirimLaporan(hasil);
    } catch (error) {
      await this.klien.pencatat.kirimLog('error', '❌ ERROR', error.message);
    }
    return hasil;
  }

  async kirimLaporan(hasil) {
    const embed = {
      color: (hasil.task || hasil.rewards) ? 0x00FF00 : 0xFFA500,
      title: (hasil.task && hasil.rewards) ? '🎉 SUKSES' : '⚠️ SELESAI',
      description: `Task: ${hasil.task ? '✅' : '❌'} | Rewards: ${hasil.rewards ? '✅' : '❌'} | ⏱️ ${hasil.waktu.toFixed(2)}s`,
      footer: { text: 'Canopy Bot Auto Claim' }
    };
    if (this.klien.pencatat.active) {
      try {
        await this.klien.pencatat.webhook.send({ embeds: [embed] });
      } catch (e) {}
    }
  }

  simpanRiwayat(hasil) {
    fs.writeFile(`riwayat_${new Date().toISOString().split('T')[0]}.json`, JSON.stringify({ tanggal: new Date().toISOString(), hasil }, null, 2)).catch(() => {});
  }
}

async function jalankan() {
  console.log('\n🚀 Canopy Auto Claim Bot\n');
  const manajer = new Manajer();
  await manajer.initKlien();
  const hasil = await manajer.jalankan();
  console.log(`\n📊 Task: ${hasil.task ? '✅' : '❌'} | Rewards: ${hasil.rewards ? '✅' : '❌'} | ${hasil.waktu.toFixed(2)}s\n`);
  manajer.simpanRiwayat(hasil);
}

async function startScheduler() {
  console.log(`⏰ Schedule: ${KONFIGURASI.jadwalWaktu} (${KONFIGURASI.zonaWaktu})`);
  console.log('✅ Bot ready\n');
  await jalankan();
  schedule.scheduleJob(KONFIGURASI.jadwalWaktu, async () => {
    console.log(`\n⏰ ${new Date().toLocaleString('id-ID')} - Running...`);
    await jalankan();
  });
}

startScheduler().catch(error => {
  console.error('❌ Fatal:', error.message);
  process.exit(1);
});
