import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import wweb from 'whatsapp-web.js';
import { config } from './config.js';
import { apiClient } from './apiClient.js';

const { Client, LocalAuth } = wweb;
type WaClient = InstanceType<typeof Client>;
type WaMessage = {
  id?: { _serialized: string };
  body: string;
  fromMe: boolean;
  hasMedia: boolean;
  timestamp: number;
  from: string;
  author?: string;
  getChat(): Promise<{
    id: { _serialized: string };
    name: string;
    isGroup: boolean;
  }>;
  getContact(): Promise<{
    pushname?: string;
    name?: string;
    number?: string;
  }>;
  downloadMedia(): Promise<
    { data: string; mimetype: string; filename?: string } | undefined
  >;
  reply(content: string): Promise<unknown>;
};

type LiveStatus =
  | 'bagli_degil'
  | 'qr_bekleniyor'
  | 'baglaniyor'
  | 'baglandi'
  | 'baglanti_koptu';

interface GroupInfo {
  id: string;
  name: string;
  participantCount: number;
}

class WhatsappManager {
  private client: WaClient | null = null;
  private status: LiveStatus = 'bagli_degil';
  private qrDataUrl: string | null = null;
  private connectedPhone: string | null = null;
  private listening = false;
  private sourceGroupId: string | null = null;
  private teamGroupId: string | null = null;
  private teamGroupEnabled = false;
  private disconnectAt: number | null = null;
  private processedIds = new Set<string>();
  private starting = false;
  private lastError: string | null = null;
  private bootGeneration = 0;
  private clientId = 'itdestek';
  private intentionalDisconnect = false;
  private reconnectAttempt = 0;
  private backgroundReconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  /** IP/failover sonrası daha hızlı fark et (varsayılan 90sn). */
  private readonly keepAliveMs = Number(process.env.WHATSAPP_KEEPALIVE_MS ?? 90_000);
  /** Hızlı deneme sayısı; bitince arka plan retry devam eder. */
  private readonly burstReconnectMax = Number(
    process.env.WHATSAPP_RECONNECT_MAX ?? 20,
  );
  /** Burst sonrası / ağ yokken deneme aralığı (varsayılan 2dk). */
  private readonly backgroundReconnectMs = Number(
    process.env.WHATSAPP_RECONNECT_BACKGROUND_MS ?? 120_000,
  );

  getState() {
    return {
      status: this.status,
      qr: this.qrDataUrl,
      connectedPhone: this.connectedPhone,
      listening: this.listening,
      sourceGroupId: this.sourceGroupId,
      sessionInvalid: this.status === 'bagli_degil' && !this.hasSessionFiles(),
      lastError: this.lastError,
      reachable: true,
      starting: this.starting,
      reconnectAttempt: this.reconnectAttempt,
      backgroundReconnect: this.backgroundReconnect,
    };
  }

  /** Servis açılışında kalıcı oturum varsa otomatik bağlan. */
  async autoConnectIfSession() {
    if (!this.hasSessionFiles()) {
      console.log('Kayıtlı WhatsApp oturumu yok; panelden Bağlan gerekli.');
      return this.getState();
    }
    if (this.status === 'baglandi' || this.starting) return this.getState();
    console.log('Kayıtlı oturum bulundu; otomatik bağlanılıyor…');
    return this.connect({ force: true });
  }

  private sessionDir() {
    return path.join(config.SESSION_PATH, `session-${this.clientId}`);
  }

  private hasSessionFiles(): boolean {
    // LocalAuth klasörü Client oluşturulunca hemen açılır; gerçek oturum
    // işaretleri (Cookies / Local Storage) yoksa QR gerekir.
    try {
      const dir = this.sessionDir();
      const markers = [
        path.join(dir, 'Default', 'Cookies'),
        path.join(dir, 'Default', 'Network', 'Cookies'),
        path.join(dir, 'Default', 'Local Storage'),
      ];
      return markers.some((p) => fs.existsSync(p));
    } catch {
      return false;
    }
  }

  clearSessionFiles() {
    const dir = this.sessionDir();
    try {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
        console.log('WhatsApp oturum dosyaları temizlendi.');
      }
      // Yanlış iç içe path kalıntısını da temizle
      const nested = path.resolve(config.SESSION_PATH, '..', 'whatsapp-service', 'session');
      if (nested !== dir && fs.existsSync(nested)) {
        fs.rmSync(nested, { recursive: true, force: true });
      }
    } catch (err) {
      console.error('Oturum temizlenemedi:', (err as Error).message);
    }
  }

  async reloadConfig() {
    try {
      const data = (await apiClient.getSettings()) as {
        settings: {
          source_group_id: string | null;
          team_group_id: string | null;
          team_group_enabled: boolean;
        };
      };
      this.sourceGroupId = data.settings.source_group_id;
      this.teamGroupId = data.settings.team_group_id;
      this.teamGroupEnabled = data.settings.team_group_enabled;
      if (this.status === 'baglandi' && this.sourceGroupId) {
        this.listening = true;
        console.log('Mesaj dinleme aktif (kaynak grup seçili).');
      } else {
        this.listening = false;
      }
    } catch (err) {
      console.error('Ayarlar yüklenemedi:', (err as Error).message);
    }
  }

  async connect(options: { force?: boolean; clearSession?: boolean } = {}) {
    const force = Boolean(options.force);
    const clearSession = Boolean(options.clearSession);

    if (this.starting && !force) {
      return this.getState();
    }

    // Zaten bağlıysa ve zorlama yoksa mevcut durumu döndür
    if (this.status === 'baglandi' && !force && !clearSession) {
      return this.getState();
    }

    this.intentionalDisconnect = false;
    this.clearReconnectTimer();
    this.starting = true;
    this.lastError = null;
    this.qrDataUrl = null;
    fs.mkdirSync(config.SESSION_PATH, { recursive: true });
    fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });

    await this.destroyClient();

    if (clearSession) {
      await this.killSessionChrome();
      await new Promise((r) => setTimeout(r, 800));
      this.clearSessionFiles();
      this.reconnectAttempt = 0;
    } else {
      this.clearChromeLocks();
    }

    // initialize() hazır olana kadar sürebilir; HTTP cevabını bloklamamak için
    // arka planda başlatıp kısa süre QR bekle.
    void this.bootClient()
      .then(async () => {
        // initialize başarıyla bitti = ready
      })
      .catch(async (err) => {
        const message = (err as Error).message || String(err);
        console.error('WhatsApp başlatma hatası:', message);
        this.lastError = message;
        this.starting = false;
        this.qrDataUrl = null;

        // IP/failover / geçici ağ hatasında oturumu SİLME; yeniden dene.
        if (
          !clearSession &&
          !this.intentionalDisconnect &&
          this.hasSessionFiles()
        ) {
          this.status = 'baglaniyor';
          await this.safeStatus('baglaniyor', null, true, `boot_error:${message}`);
          this.scheduleReconnect(message);
          return;
        }

        this.status = 'bagli_degil';
        await this.safeStatus('bagli_degil');

        if (!clearSession) {
          console.log('Oturum temizlenip QR için yeniden deneniyor…');
          await this.destroyClient();
          await this.killSessionChrome();
          await new Promise((r) => setTimeout(r, 1000));
          this.clearSessionFiles();
          this.clientId = `itdestek${Date.now()}`;
          this.starting = true;
          try {
            await this.bootClient();
          } catch (err2) {
            const msg2 = (err2 as Error).message || String(err2);
            console.error('QR yeniden denemesi başarısız:', msg2);
            this.lastError =
              'QR üretilemedi. Panelden «Oturumu sıfırla + QR» ile tekrar deneyin.';
            this.status = 'bagli_degil';
            this.starting = false;
            await this.safeStatus('bagli_degil');
          }
        }
      });

    // Docker/Chromium ilk açılışta QR üretimi 30-40sn sürebilir.
    const waitMs = Number(process.env.WHATSAPP_QR_WAIT_MS ?? 45_000);
    const startedAt = Date.now();
    while (Date.now() - startedAt < waitMs) {
      if (this.qrDataUrl || this.status === 'baglandi' || this.lastError) break;
      await new Promise((r) => setTimeout(r, 500));
    }

    return this.getState();
  }

  private async bootClient() {
    const generation = ++this.bootGeneration;
    await this.killSessionChrome();
    await new Promise((r) => setTimeout(r, 600));
    // Not: headless/minimize Windows'ta WhatsApp Web'i dondurabiliyor.
    // Motor için Chrome gerekir; kullanıcı QR'ı panel qr-box'tan okutur.
    const systemChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const linuxChromeCandidates = [
      process.env.PUPPETEER_EXECUTABLE_PATH,
      process.env.CHROME_PATH,
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      systemChrome,
    ].filter((p): p is string => Boolean(p));
    const executablePath = linuxChromeCandidates.find((p) => fs.existsSync(p));

    const headlessEnv = process.env.WHATSAPP_HEADLESS;
    const headless =
      headlessEnv !== undefined
        ? headlessEnv !== 'false' && headlessEnv !== '0'
        : process.env.NODE_ENV === 'production';

    // --single-process / disable-background-networking canlıda kopmalara yol açabiliyor.
    const puppeteerArgs = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-extensions',
      '--disable-component-extensions-with-background-pages',
      '--disable-default-apps',
      '--mute-audio',
      '--no-default-browser-check',
      '--no-first-run',
      '--disable-features=TranslateUI,BlinkGenPropertyTrees',
      '--disable-blink-features=AutomationControlled',
      '--window-size=900,700',
      '--window-position=40,40',
    ];
    if (headless) {
      puppeteerArgs.push('--headless=new');
    }

    if (!executablePath && headless) {
      console.warn(
        'Chromium yolu bulunamadı; Puppeteer varsayılanına düşülecek. PUPPETEER_EXECUTABLE_PATH kontrol edin.',
      );
    } else {
      console.log(`Chromium yolu: ${executablePath || 'puppeteer-default'}`);
    }

    this.client = new Client({
      authStrategy: new LocalAuth({
        dataPath: config.SESSION_PATH,
        clientId: this.clientId,
      }),
      authTimeoutMs: 120_000,
      // true iken eski Web oturumu QR olmadan devralınıyor; panelde QR görünmüyor.
      takeoverOnConflict: false,
      qrMaxRetries: 10,
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      puppeteer: {
        headless,
        args: puppeteerArgs,
        defaultViewport: { width: 900, height: 700 },
        ...(executablePath ? { executablePath } : {}),
      },
    });

    console.log(
      `Chromium başlatılıyor (headless=${headless}; QR panel qr-box içinde gösterilecek).`,
    );

    this.bindClientEvents(this.client);

    if (this.hasSessionFiles()) {
      this.status = 'baglaniyor';
      // reason: boot:* → kopma maili atılmaz (yalnızca oturum açılıyor)
      await this.safeStatus('baglaniyor', null, undefined, 'boot:session_resume');
      console.log('Kayıtlı oturum ile bağlanılıyor…');
    } else {
      this.status = 'qr_bekleniyor';
      await this.safeStatus('qr_bekleniyor', null, undefined, 'boot:qr');
      console.log('Yeni oturum: QR kod bekleniyor…');
    }

    await this.client.initialize();
    if (generation !== this.bootGeneration) {
      throw new Error('Bağlantı yeni bir deneme ile iptal edildi.');
    }
  }

  private bindClientEvents(client: WaClient) {
    client.on('qr', async (qr: string) => {
      try {
        this.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
      } catch {
        this.qrDataUrl = null;
      }
      this.status = 'qr_bekleniyor';
      this.starting = false;
      this.lastError = null;
      await this.safeStatus('qr_bekleniyor');
      console.log('QR kod hazır (panelde gösteriliyor).');
    });

    client.on('loading_screen', (_percent: string, message: string) => {
      this.status = 'baglaniyor';
      this.qrDataUrl = null;
      console.log('WhatsApp yükleniyor…', message || '');
      void this.safeStatus(
        'baglaniyor',
        null,
        undefined,
        `boot:loading:${message || ''}`.slice(0, 180),
      );
    });

    client.on('authenticated', () => {
      this.status = 'baglaniyor';
      this.qrDataUrl = null;
      console.log('WhatsApp kimlik doğrulandı, oturum açılıyor…');
      void this.safeStatus('baglaniyor', null, undefined, 'boot:authenticated');
    });

    client.on('ready', async () => {
      this.status = 'baglandi';
      this.qrDataUrl = null;
      this.connectedPhone = this.client?.info?.wid?.user ?? null;
      this.starting = false;
      this.lastError = null;
      this.reconnectAttempt = 0;
      this.backgroundReconnect = false;
      this.clearReconnectTimer();

      let catchupUnverified = false;
      if (this.disconnectAt) {
        catchupUnverified = true;
        this.disconnectAt = null;
      }

      await this.safeStatus('baglandi', this.connectedPhone, catchupUnverified);
      await this.reloadConfig();
      this.startKeepAlive();
      void this.minimizeBrowserWindow();
      console.log('WhatsApp bağlantısı hazır. Eski sohbet geçmişi içe aktarılmıyor.');
    });

    client.on('auth_failure', async () => {
      console.error('WhatsApp oturumu geçersiz. Yeniden QR okutma gerekli.');
      this.stopKeepAlive();
      this.clearReconnectTimer();
      this.clearSessionFiles();
      this.status = 'baglanti_koptu';
      this.qrDataUrl = null;
      this.listening = false;
      this.starting = false;
      this.lastError = 'Oturum geçersiz. Bağlan ile yeni QR okutun.';
      await this.safeStatus('baglanti_koptu', null, true, 'auth_failure');
    });

    // CONFLICT / UNPAIRED: başka tarayıcı oturumu veya eşleşme düşmesi
    client.on('change_state', (state: string) => {
      const s = String(state || '');
      console.warn('WhatsApp change_state:', s);
      this.lastError = `WA state: ${s}`;
      if (!/^(CONFLICT|UNPAIRED|UNPAIRED_IDLE)$/i.test(s)) return;
      if (this.intentionalDisconnect || this.status !== 'baglandi') return;
      this.status = 'baglaniyor';
      this.disconnectAt = Date.now();
      void this.safeStatus('baglaniyor', null, true, `change_state:${s}`);
      this.scheduleReconnect(`change_state:${s}`);
    });

    client.on('disconnected', async (reason: string) => {
      console.warn('WhatsApp bağlantısı koptu:', reason);
      this.stopKeepAlive();
      this.qrDataUrl = null;
      this.listening = false;
      this.disconnectAt = Date.now();
      this.starting = false;
      this.lastError = `Bağlantı koptu: ${reason}`;

      const normalized = String(reason || '').toUpperCase();
      if (this.intentionalDisconnect) {
        this.status = 'bagli_degil';
        await this.safeStatus('bagli_degil', null, true, reason || 'disconnect');
        return;
      }

      // Telefondan cihaz çıkarıldıysa oturumu temizle; QR gerekir.
      if (normalized.includes('LOGOUT')) {
        this.clearSessionFiles();
        this.status = 'baglanti_koptu';
        this.lastError = 'WhatsApp oturumu telefondan kapatıldı. Yeniden QR okutun.';
        await this.safeStatus('baglanti_koptu', null, true, reason || 'LOGOUT');
        return;
      }

      this.status = 'baglaniyor';
      await this.safeStatus('baglaniyor', null, true, `reconnect:${reason || 'disconnected'}`);
      this.scheduleReconnect(reason || 'disconnected');
    });

    client.on('message_create', (message: WaMessage) => {
      void this.handleMessage(message);
    });

    client.on(
      'message_reaction',
      (reaction: {
        reaction: string;
        msgId?: { _serialized?: string; id?: string; remote?: string; fromMe?: boolean };
        senderId: string;
        timestamp?: number;
      }) => {
        void this.handleReaction(reaction);
      },
    );
  }

  async disconnect() {
    this.intentionalDisconnect = true;
    this.stopKeepAlive();
    this.clearReconnectTimer();
    this.listening = false;
    await this.destroyClient();
    this.status = 'bagli_degil';
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.starting = false;
    this.lastError = null;
    this.reconnectAttempt = 0;
    this.backgroundReconnect = false;
    await this.safeStatus('bagli_degil');
    return this.getState();
  }

  async resetAndConnect() {
    this.intentionalDisconnect = true;
    this.stopKeepAlive();
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    this.backgroundReconnect = false;
    await this.destroyClient();
    await this.killSessionChrome();
    await new Promise((r) => setTimeout(r, 1000));
    this.clearSessionFiles();
    // Yeni clientId = tamamen boş profil → panelde QR zorunlu
    this.clientId = `itdestek${Date.now()}`;
    console.log(`Yeni oturum profili: session-${this.clientId}`);
    this.status = 'bagli_degil';
    this.qrDataUrl = null;
    this.connectedPhone = null;
    this.starting = false;
    this.lastError = null;
    await this.safeStatus('bagli_degil');
    return this.connect({ force: true, clearSession: false });
  }

  private async isNetworkLikelyOnline(): Promise<boolean> {
    try {
      const dns = await import('node:dns/promises');
      await dns.lookup('web.whatsapp.com');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Kopma / failover sonrası yeniden bağlan.
   * Burst denemeler biterse vazgeçmez; arka planda (varsayılan 2dk) süresiz dener.
   * Ağ yoksa denemeyi erteler, oturumu silmez.
   */
  private scheduleReconnect(reason: string) {
    if (this.intentionalDisconnect) return;
    this.clearReconnectTimer();

    const nextAttempt = this.reconnectAttempt + 1;
    const enteringBackground =
      nextAttempt > this.burstReconnectMax && !this.backgroundReconnect;

    if (enteringBackground) {
      this.backgroundReconnect = true;
      this.status = 'baglanti_koptu';
      this.lastError =
        `Otomatik yeniden bağlanma sürüyor (${reason}). IP değişimi / failover sonrası toparlanır.`;
      console.warn(
        `WhatsApp hızlı denemeler bitti (${this.burstReconnectMax}); arka plan retry aktif.`,
      );
      void this.safeStatus(
        'baglanti_koptu',
        null,
        true,
        `reconnect_background:${reason}`,
      );
    }

    const delayMs = this.backgroundReconnect
      ? this.backgroundReconnectMs
      : Math.min(60_000, 2_000 * 2 ** Math.min(this.reconnectAttempt, 5));

    console.log(
      `WhatsApp ${delayMs}ms sonra yeniden bağlanacak (deneme ${nextAttempt}, background=${this.backgroundReconnect}, sebep: ${reason})`,
    );

    this.reconnectTimer = setTimeout(() => {
      void this.runReconnectAttempt(reason);
    }, delayMs);
  }

  private async runReconnectAttempt(reason: string) {
    this.reconnectTimer = null;
    if (this.intentionalDisconnect) return;
    if (this.status === 'baglandi' || this.starting) return;

    if (!(await this.isNetworkLikelyOnline())) {
      console.log('Ağ hazır değil (DNS); yeniden bağlanma ertelendi.');
      this.backgroundReconnect = true;
      this.reconnectTimer = setTimeout(() => {
        void this.runReconnectAttempt(reason);
      }, this.backgroundReconnectMs);
      return;
    }

    this.reconnectAttempt += 1;
    try {
      await this.connect({ force: true });
      // connect() this.status'u günceller; TS erken-return narrowing'i yanıltmasın.
      const after = String((this as WhatsappManager).status);
      if (
        after !== 'baglandi' &&
        after !== 'qr_bekleniyor' &&
        !this.starting &&
        !this.intentionalDisconnect
      ) {
        this.scheduleReconnect(reason);
      }
    } catch (err) {
      console.error('Yeniden bağlanma hatası:', (err as Error).message);
      this.scheduleReconnect((err as Error).message || reason);
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startKeepAlive() {
    this.stopKeepAlive();
    if (!Number.isFinite(this.keepAliveMs) || this.keepAliveMs <= 0) return;

    this.keepAliveTimer = setInterval(() => {
      void this.runKeepAlive();
    }, this.keepAliveMs);
  }

  private stopKeepAlive() {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private async runKeepAlive() {
    if (this.intentionalDisconnect || this.starting) return;
    if (this.status !== 'baglandi' || !this.client) return;

    try {
      const state = await this.client.getState();
      if (state !== 'CONNECTED') {
        console.warn(`WhatsApp keepalive: beklenmeyen durum ${state}`);
        this.stopKeepAlive();
        this.status = 'baglaniyor';
        this.disconnectAt = Date.now();
        this.lastError = `Keepalive: ${state ?? 'null'}`;
        await this.safeStatus('baglaniyor', null, true, `keepalive:${state ?? 'null'}`);
        this.scheduleReconnect(`keepalive:${state ?? 'null'}`);
      }
    } catch (err) {
      console.warn('WhatsApp keepalive hatası:', (err as Error).message);
      this.stopKeepAlive();
      this.status = 'baglaniyor';
      this.disconnectAt = Date.now();
      this.lastError = `Keepalive hata: ${(err as Error).message}`;
      await this.safeStatus(
        'baglaniyor',
        null,
        true,
        `keepalive_error:${(err as Error).message}`,
      );
      this.scheduleReconnect((err as Error).message || 'keepalive');
    }
  }

  private clearChromeLocks() {
    const dir = this.sessionDir();
    if (!fs.existsSync(dir)) return;
    for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
      try {
        fs.rmSync(path.join(dir, name), { force: true });
      } catch {
        // yoksay
      }
    }
  }

  private async killSessionChrome() {
    if (process.platform !== 'win32') return;
    try {
      const { execFile } = await import('node:child_process');
      await new Promise<void>((resolve) => {
        execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*session-itdestek*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
          ],
          { timeout: 8000 },
          () => resolve(),
        );
      });
    } catch {
      // yoksay
    }
  }

  private async minimizeBrowserWindow() {
    try {
      const page = (this.client as unknown as { pupPage?: { target: () => { createCDPSession: () => Promise<{
        send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
      }> } } }).pupPage;
      if (!page) return;
      const session = await page.target().createCDPSession();
      const { windowId } = (await session.send('Browser.getWindowForTarget')) as {
        windowId: number;
      };
      await session.send('Browser.setWindowBounds', {
        windowId,
        bounds: { windowState: 'minimized' },
      });
    } catch {
      // QR paneldedir; küçültme başarısız olsa da sorun değil
    }
  }

  private async destroyClient() {
    if (this.client) {
      try {
        await this.client.destroy();
      } catch {
        // yoksay
      }
      this.client = null;
    }
    await this.killSessionChrome();
  }

  async listGroups(): Promise<GroupInfo[]> {
    if (!this.client || this.status !== 'baglandi') {
      throw new Error('WhatsApp bağlı değil.');
    }
    const chats = await this.client.getChats();
    return chats
      .filter((c: { isGroup: boolean }) => c.isGroup)
      .map((c: { id: { _serialized: string }; name: string; participants?: unknown[] }) => ({
        id: c.id._serialized,
        name: c.name || c.id._serialized,
        participantCount: c.participants?.length ?? 0,
      }))
      .sort((a: GroupInfo, b: GroupInfo) => a.name.localeCompare(b.name, 'tr'));
  }

  private async handleMessage(message: WaMessage) {
    if (!this.listening || !this.sourceGroupId) return;
    if (message.fromMe) return;
    if (message.timestamp && Date.now() / 1000 - message.timestamp > 120) {
      return;
    }

    let chat;
    try {
      chat = await message.getChat();
    } catch {
      return;
    }
    if (!chat.isGroup) return;

    const chatId = chat.id._serialized;
    if (chatId !== this.sourceGroupId) return;

    const waMessageId = message.id?._serialized;
    if (!waMessageId || this.processedIds.has(waMessageId)) return;
    this.processedIds.add(waMessageId);
    if (this.processedIds.size > 5000) {
      const first = this.processedIds.values().next().value;
      if (first) this.processedIds.delete(first);
    }

    let senderName = 'Bilinmeyen';
    try {
      const contact = await message.getContact();
      senderName = contact.pushname || contact.name || contact.number || senderName;
    } catch {
      // yoksay
    }

    let attachment:
      | { filename: string; mime: string; path: string; status: 'hazir' | 'indirilemedi' }
      | undefined;

    if (message.hasMedia) {
      try {
        const media = await message.downloadMedia();
        if (media) {
          const ext = (media.mimetype?.split('/')[1] || 'bin').split(';')[0];
          const filename = `${Date.now()}-${waMessageId.replace(/[^a-zA-Z0-9_-]/g, '_')}.${ext}`;
          const rel = path.join('wa', filename);
          const abs = path.join(config.UPLOAD_DIR, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, Buffer.from(media.data, 'base64'));
          attachment = {
            filename: media.filename || filename,
            mime: media.mimetype || 'application/octet-stream',
            path: rel,
            status: 'hazir',
          };
        } else {
          attachment = {
            filename: 'ek',
            mime: 'application/octet-stream',
            path: '',
            status: 'indirilemedi',
          };
        }
      } catch {
        attachment = {
          filename: 'ek',
          mime: 'application/octet-stream',
          path: '',
          status: 'indirilemedi',
        };
      }
    }

    try {
      const preview = (message.body || '').slice(0, 80);
      console.log(`[wa] grup mesajı alındı: ${senderName} — "${preview}"`);
      const result = (await apiClient.postMessage({
        waMessageId,
        chatId,
        chatName: chat.name,
        senderName,
        senderWaId: message.author || message.from,
        body: message.body || '',
        timestamp: message.timestamp,
        hasMedia: message.hasMedia,
        attachment,
      })) as {
        created?: boolean;
        reason?: string;
        ticket?: { ticket_number?: string };
        notify?: {
          skipped?: boolean;
          teamGroupId?: string;
          text?: string;
          ticketId?: string;
        };
      };

      if (result.created) {
        console.log('[wa] destek kaydı oluşturuldu');
      } else {
        console.log(`[wa] kayıt açılmadı: ${result.reason || 'bilinmiyor'}`);
      }

      if (result.created && result.notify && !result.notify.skipped && result.notify.teamGroupId) {
        await this.notifyTeam(
          result.notify.teamGroupId,
          result.notify.text || '',
          result.notify.ticketId,
        );
      }
    } catch (err) {
      console.error('Mesaj işleme hatası:', (err as Error).message);
      this.processedIds.delete(waMessageId);
    }
  }

  async sendGroupMessage(groupId: string, text: string) {
    if (!this.client || this.status !== 'baglandi') {
      throw new Error('WhatsApp bağlı değil.');
    }
    const sent = (await this.client.sendMessage(groupId, text)) as {
      id?: { _serialized?: string };
    };
    return { waMessageId: sent?.id?._serialized || null };
  }

  /** Kaynak gruptaki orijinal talebe reply (veya gruba quoted mesaj). */
  async replyToMessage(params: {
    groupId: string;
    text: string;
    quotedMessageId?: string | null;
  }) {
    if (!this.client || this.status !== 'baglandi') {
      throw new Error('WhatsApp bağlı değil.');
    }
    const text = params.text.trim();
    if (!text) throw new Error('text gerekli.');
    if (!params.groupId) throw new Error('groupId gerekli.');

    const quotedId = params.quotedMessageId?.trim() || null;
    if (quotedId) {
      try {
        const original = await this.client.getMessageById(quotedId);
        if (original) {
          await original.reply(text);
          return { ok: true as const, mode: 'reply' as const };
        }
      } catch (err) {
        console.warn(
          'replyToMessage getMessageById başarısız, quoted fallback:',
          (err as Error).message,
        );
      }
    }

    await (
      this.client as WaClient & {
        sendMessage: (
          chatId: string,
          content: string,
          options?: { quotedMessageId?: string },
        ) => Promise<unknown>;
      }
    ).sendMessage(
      params.groupId,
      text,
      quotedId ? { quotedMessageId: quotedId } : undefined,
    );
    return {
      ok: true as const,
      mode: quotedId ? ('quoted' as const) : ('plain' as const),
    };
  }

  private async notifyTeam(groupId: string, text: string, ticketId?: string) {
    if (!this.client || this.status !== 'baglandi') {
      await apiClient.setNotificationError('WhatsApp bağlı değil; ekip bildirimi gönderilemedi.');
      return;
    }
    try {
      const sent = (await this.client.sendMessage(groupId, text)) as {
        id?: { _serialized?: string };
      };
      const notifyMsgId = sent?.id?._serialized;
      if (ticketId && notifyMsgId) {
        await apiClient.markTeamNotifySent({ ticketId, waMessageId: notifyMsgId });
        console.log(`[wa] hedef gruba bildirildi ticket=${ticketId} msg=${notifyMsgId}`);
      } else {
        console.log(`[wa] hedef gruba bildirildi (mesaj id alınamadı) ticket=${ticketId || '-'}`);
      }
      await apiClient.setNotificationError(null);
    } catch (err) {
      await apiClient.setNotificationError(
        `Hedef gruba bildirim gönderilemedi: ${(err as Error).message}`,
      );
    }
  }

  private isThumbsUp(reaction: string) {
    const value = (reaction || '').trim();
    if (!value) return false;
    const normalized = value.replace(/\uFE0F/g, '').replace(/\u200D/g, '').trim();
    if (/^👍[\u{1F3FB}-\u{1F3FF}]?$/u.test(normalized)) return true;
    if (normalized === '+1' || normalized.toLowerCase() === 'thumbsup') return true;
    const points = [...normalized].map((ch) => ch.codePointAt(0) || 0);
    return points.includes(0x1f44d) && points.length <= 2;
  }

  private serializeReactionMsgId(
    msgId?: {
      _serialized?: string;
      $1?: string;
      id?: string;
      remote?: string;
      fromMe?: boolean;
      _serialized_?: string;
    } | string | null,
  ): string | null {
    if (!msgId) return null;
    if (typeof msgId === 'string') return msgId.trim() || null;
    const direct =
      msgId._serialized ||
      msgId.$1 ||
      (msgId as { _serialized_?: string })._serialized_;
    if (direct) return String(direct);
    if (msgId.remote && msgId.id != null) {
      return `${msgId.fromMe ? 'true' : 'false'}_${msgId.remote}_${msgId.id}`;
    }
    return null;
  }

  private normalizeUsername(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const value = String(raw)
      .trim()
      .replace(/^@+/, '')
      .toLocaleLowerCase('en-US');
    if (value.length < 3 || value.length > 30) return null;
    // Boşluklu görünen ad (@username değil) username sayılmaz
    if (/\s/.test(value)) return null;
    if (!/^[a-z0-9._]+$/.test(value)) return null;
    return value;
  }

  /** Gerçek telefon: 7–15 hane. LID / dahili WA id'lerini telefon sanma. */
  private normalizePhoneDigits(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const digits = String(raw)
      .replace(/@.+$/, '')
      .replace(/\D+/g, '');
    if (digits.length < 7 || digits.length > 15) return null;
    return digits;
  }

  private async resolveReactor(senderId: string): Promise<{
    reactorWaId: string;
    reactorName: string | null;
    reactorUsername: string | null;
    reactorPhone: string | null;
  }> {
    let reactorName: string | null = null;
    let reactorUsername: string | null = null;
    let reactorPhone: string | null = null;
    let reactorWaId = senderId;

    try {
      if (this.client) {
        const contact = (await (
          this.client as WaClient & {
            getContactById: (id: string) => Promise<{
              pushname?: string;
              name?: string;
              shortName?: string;
              verifiedName?: string;
              number?: string;
              username?: string;
              handle?: string;
              id?: { _serialized?: string; user?: string; $1?: string };
            }>;
          }
        ).getContactById(senderId)) as {
          pushname?: string;
          name?: string;
          shortName?: string;
          verifiedName?: string;
          number?: string;
          username?: string;
          handle?: string;
          id?: { _serialized?: string; user?: string; $1?: string };
        };

        reactorName =
          contact.pushname ||
          contact.name ||
          contact.verifiedName ||
          contact.shortName ||
          contact.number ||
          null;
        // Sadece gerçek @username; pushname boşluklu olabilir, username sayma
        reactorUsername =
          this.normalizeUsername(contact.username) ||
          this.normalizeUsername(contact.handle) ||
          null;
        const numberDigits = this.normalizePhoneDigits(contact.number);
        if (numberDigits) {
          reactorPhone = numberDigits;
          reactorWaId = `${numberDigits}@c.us`;
        } else {
          const idSerialized =
            contact.id?._serialized || contact.id?.$1 || contact.id?.user || '';
          // @lid kimliklerini telefon sanma
          if (!String(idSerialized).includes('@lid') && !String(senderId).includes('@lid')) {
            const idDigits = this.normalizePhoneDigits(idSerialized);
            if (idDigits) {
              reactorPhone = idDigits;
              reactorWaId = `${idDigits}@c.us`;
            }
          }
        }
      }
    } catch {
      // contact çözülemezse senderId ile devam
    }

    // LID → telefon eşlemesi (yeni whatsapp-web.js)
    if (
      (!reactorPhone || String(senderId).includes('@lid')) &&
      this.client &&
      typeof (this.client as WaClient & {
        getContactLidAndPhone?: (ids: string[]) => Promise<Array<{ lid?: string; pn?: string }>>;
      }).getContactLidAndPhone === 'function'
    ) {
      try {
        const mapped = await (
          this.client as WaClient & {
            getContactLidAndPhone: (
              ids: string[],
            ) => Promise<Array<{ lid?: string; pn?: string }>>;
          }
        ).getContactLidAndPhone([senderId]);
        const pnDigits = this.normalizePhoneDigits(mapped?.[0]?.pn);
        if (pnDigits) {
          reactorPhone = pnDigits;
          reactorWaId = `${pnDigits}@c.us`;
        }
      } catch {
        // yok say
      }
    }

    if (!reactorPhone && !String(senderId).includes('@lid')) {
      const senderDigits = this.normalizePhoneDigits(senderId);
      if (senderDigits) reactorPhone = senderDigits;
    }

    return { reactorWaId, reactorName, reactorUsername, reactorPhone };
  }

  private async handleReaction(reaction: {
    reaction: string;
    msgId?: {
      _serialized?: string;
      $1?: string;
      id?: string;
      remote?: string;
      fromMe?: boolean;
    };
    senderId: string;
    timestamp?: number;
  }) {
    const emoji = (reaction.reaction || '').trim();
    if (!emoji) return; // tepki kaldırıldı
    if (!this.isThumbsUp(emoji)) {
      console.log(`[wa] reaksiyon yok sayıldı (👍 değil): ${JSON.stringify(emoji)}`);
      return;
    }

    const waMessageId = this.serializeReactionMsgId(reaction.msgId);
    if (!waMessageId) {
      console.warn(
        '[wa] 👍 geldi ama mesaj id okunamadı',
        JSON.stringify(reaction.msgId || null),
      );
      return;
    }

    const identity = await this.resolveReactor(reaction.senderId);

    // Kendi hesabımızın tepkisini yok say
    const myUser = this.client?.info?.wid?.user;
    const myDigits = String(myUser || '').replace(/\D+/g, '');
    if (myDigits && identity.reactorPhone && identity.reactorPhone === myDigits) {
      return;
    }

    console.log(
      `[wa] 👍 alındı msg=${waMessageId} sender=${reaction.senderId} phone=${identity.reactorPhone || '-'} user=${identity.reactorUsername || '-'} name=${identity.reactorName || '-'}`,
    );

    try {
      const result = (await apiClient.reactionClaim({
        waMessageId,
        reactorWaId: identity.reactorWaId,
        reactorName: identity.reactorName,
        reactorUsername: identity.reactorUsername,
        reactorPhone: identity.reactorPhone,
        reaction: emoji,
      })) as {
        ok?: boolean;
        skipped?: boolean;
        reason?: string;
        ticketNumber?: string;
        assigneeName?: string;
        sourceWaMessageId?: string | null;
        sourceGroupId?: string | null;
        sourceAck?: { text?: string };
      };

      if (result.ok) {
        console.log(
          `[wa] 👍 ile atandı ${result.ticketNumber} → ${result.assigneeName || reaction.senderId}`,
        );
        await this.replySourceAssignedAck(result);
      } else if (result.reason === 'user_not_matched') {
        console.warn(
          `[wa] 👍 geldi ama personel eşleşmedi (${identity.reactorUsername || identity.reactorName || reaction.senderId}) ticket=${result.ticketNumber || '-'}`,
        );
      } else if (result.reason === 'ticket_not_found') {
        console.warn(`[wa] 👍 için ticket bulunamadı msg=${waMessageId}`);
      } else if (result.skipped) {
        console.log(`[wa] 👍 atlandı: ${result.reason || 'skipped'}`);
      }
    } catch (err) {
      console.error('Reaksiyon atama hatası:', (err as Error).message);
    }
  }

  private async replySourceAssignedAck(result: {
    ticketNumber?: string;
    sourceWaMessageId?: string | null;
    sourceGroupId?: string | null;
    sourceAck?: { text?: string };
  }) {
    const text = result.sourceAck?.text?.trim();
    const groupId = result.sourceGroupId || this.sourceGroupId;
    if (!text || !groupId) {
      if (!groupId) {
        console.warn(
          `[wa] kaynak gruba atama reply atlandı (grup yok) ticket=${result.ticketNumber || '-'}`,
        );
      }
      return;
    }

    try {
      await this.replyToMessage({
        groupId,
        text,
        quotedMessageId: result.sourceWaMessageId,
      });
      console.log(
        `[wa] kaynak gruba atama reply gönderildi ${result.ticketNumber || ''}`,
      );
    } catch (err) {
      console.error(
        'Kaynak gruba atama reply gönderilemedi:',
        (err as Error).message,
      );
    }
  }

  private async safeStatus(
    status: LiveStatus,
    phone?: string | null,
    catchupUnverified?: boolean,
    reason?: string | null,
  ) {
    try {
      await apiClient.setConnectionStatus({
        status,
        connectedPhone: phone,
        catchupUnverified,
        reason,
      });
    } catch (err) {
      console.error('Durum güncellenemedi:', (err as Error).message);
    }
  }
}

export const whatsappManager = new WhatsappManager();
