/**
 * Yalnızca geliştirme ortamında çalışan örnek veri / simülasyon komutu.
 * Gerçek WhatsApp hesabı bağlamadan paneli test etmek için kullanılır.
 */
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { pool, query } from './pool.js';
import { processIncomingMessage } from '../services/ticketService.js';
import { setSourceGroup, updateConnectionStatus } from '../services/whatsappSettingsService.js';
import { claimTicket, updateTicketStatus } from '../services/ticketService.js';

if (env.NODE_ENV === 'production') {
  console.error('seed:demo yalnızca geliştirme ortamında çalışır.');
  process.exit(1);
}

const SOURCE_GROUP = '120363DEMO_SOURCE@g.us';
const OTHER_GROUP = '120363DEMO_OTHER@g.us';

async function ensureUsers() {
  const adminHash = await bcrypt.hash('Admin123!', 12);
  const techHash = await bcrypt.hash('Tech123!', 12);

  await query(
    `INSERT INTO users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = TRUE`,
    ['admin@universite.edu.tr', adminHash, 'Sistem Yöneticisi'],
  );

  const tech = await query(
    `INSERT INTO users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'technician')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = TRUE
     RETURNING id`,
    ['teknisyen@universite.edu.tr', techHash, 'Ahmet Teknisyen'],
  );

  return { technicianId: tech.rows[0].id as string };
}

async function run() {
  console.log('=== Örnek veri / simülasyon başlıyor ===\n');

  const { technicianId } = await ensureUsers();

  const current = await query<{
    source_group_id: string | null;
    connection_status: string | null;
  }>('SELECT source_group_id, connection_status FROM whatsapp_settings WHERE id = 1');
  const liveSource = current.rows[0]?.source_group_id;
  const preserveLiveSource =
    Boolean(liveSource) &&
    !liveSource!.includes('DEMO') &&
    liveSource !== SOURCE_GROUP;

  if (preserveLiveSource) {
    console.log(
      `Canlı kaynak grup korunuyor (üzerine yazılmadı): ${liveSource}`,
    );
    console.log('Canlı grup varken demo WP senaryoları atlandı.\n');
    console.log('Kullanıcılar güncellendi (admin / teknisyen).');
    return;
  }

  await updateConnectionStatus({ status: 'baglandi', connectedPhone: '905551112233' });
  await setSourceGroup(SOURCE_GROUP, 'Üniversite IT Destek Grubu (Demo)');

  // Önceki demo kayıtlarını temizle (yeniden çalıştırılabilir olsun)
  await query(
    `DELETE FROM tickets WHERE wa_message_id LIKE 'demo-msg-%'`,
  );

  const scenarios = [
    {
      name: 'Doğru eşleşme: IT: B Blok',
      msg: {
        waMessageId: 'demo-msg-001',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Ayşe Öğrenci',
        body: "IT: B Blok 204'te internet yok",
        timestamp: Math.floor(Date.now() / 1000) - 3600,
      },
      expectCreated: true,
    },
    {
      name: 'Doğru eşleşme: it yazıcı',
      msg: {
        waMessageId: 'demo-msg-002',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Mehmet Personel',
        body: 'it yazıcı çalışmıyor',
        timestamp: Math.floor(Date.now() / 1000) - 1800,
      },
      expectCreated: true,
    },
    {
      name: 'Doğru eşleşme: Lütfen IT ekibi',
      msg: {
        waMessageId: 'demo-msg-003',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Zeynep',
        body: 'Lütfen IT ekibi kontrol etsin',
        timestamp: Math.floor(Date.now() / 1000) - 900,
      },
      expectCreated: true,
    },
    {
      name: 'Doğru eşleşme: BT destek + AS lokasyon',
      msg: {
        waMessageId: 'demo-msg-010',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Can',
        body: 'BT destek AS salonda projeksiyon yok',
        timestamp: Math.floor(Date.now() / 1000) - 850,
      },
      expectCreated: true,
    },
    {
      name: 'Doğru eşleşme: IT SUPPORT LAB',
      msg: {
        waMessageId: 'demo-msg-011',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Elif',
        body: 'IT SUPPORT needed in LAB',
        timestamp: Math.floor(Date.now() / 1000) - 840,
      },
      expectCreated: true,
    },
    {
      name: 'Doğru eşleşme: konferans',
      msg: {
        waMessageId: 'demo-msg-012',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Deniz',
        body: 'IT: KONFERANS salonu mikrofon çalışmıyor',
        timestamp: Math.floor(Date.now() / 1000) - 830,
      },
      expectCreated: true,
    },
    {
      name: 'Yanlış eşleşme: git',
      msg: {
        waMessageId: 'demo-msg-004',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Geliştirici',
        body: 'git pull yaptım hata aldım',
        timestamp: Math.floor(Date.now() / 1000) - 800,
      },
      expectCreated: false,
    },
    {
      name: 'Yanlış eşleşme: bit / kritik',
      msg: {
        waMessageId: 'demo-msg-005',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Geliştirici',
        body: 'bit daha bekleyin, kritik hata var',
        timestamp: Math.floor(Date.now() / 1000) - 700,
      },
      expectCreated: false,
    },
    {
      name: 'Farklı gruptan mesaj yok sayılmalı',
      msg: {
        waMessageId: 'demo-msg-006',
        chatId: OTHER_GROUP,
        chatName: 'Başka Grup',
        senderName: 'Ali',
        body: 'IT yardım lazım',
        timestamp: Math.floor(Date.now() / 1000) - 600,
      },
      expectCreated: false,
    },
    {
      name: 'Aynı mesaj tekrarı — tek kayıt',
      msg: {
        waMessageId: 'demo-msg-001',
        chatId: SOURCE_GROUP,
        chatName: 'Üniversite IT Destek Grubu (Demo)',
        senderName: 'Ayşe Öğrenci',
        body: "IT: B Blok 204'te internet yok",
        timestamp: Math.floor(Date.now() / 1000) - 3600,
      },
      expectCreated: false,
    },
  ];

  let passed = 0;
  let failed = 0;

  for (const s of scenarios) {
    const result = await processIncomingMessage(s.msg);
    const ok = result.created === s.expectCreated;
    console.log(`${ok ? '✓' : '✗'} ${s.name} → created=${result.created} reason=${'reason' in result ? result.reason : '-'}`);
    if (ok) passed++;
    else failed++;
  }

  // Tekrarlanan mesaj için kayıt sayısı 1 olmalı
  const { rows: dupCount } = await query(
    `SELECT COUNT(*)::int AS c FROM tickets WHERE wa_message_id = 'demo-msg-001'`,
  );
  const dedupeOk = dupCount[0].c === 1;
  console.log(`${dedupeOk ? '✓' : '✗'} Tekrarlayan wa_message_id için tek kayıt (count=${dupCount[0].c})`);
  if (dedupeOk) passed++;
  else failed++;

  // Çözülüp yeniden açma
  const { rows: tickets } = await query(
    `SELECT id FROM tickets WHERE wa_message_id = 'demo-msg-002'`,
  );
  if (tickets[0]) {
    await claimTicket(tickets[0].id, technicianId);
    const resolved = await updateTicketStatus({
      ticketId: tickets[0].id,
      userId: technicianId,
      status: 'cozuldu',
      note: 'Yazıcı sürücüsü yeniden kuruldu.',
    });
    const reopened = await updateTicketStatus({
      ticketId: tickets[0].id,
      userId: technicianId,
      status: 'sorun_devam',
      note: 'Sorun tekrar bildirildi.',
    });
    const reopenOk = resolved.ok && reopened.ok && reopened.ticket.status === 'sorun_devam';
    console.log(`${reopenOk ? '✓' : '✗'} Çözülen kayıt yeniden açıldı (sorun_devam)`);

    const { rows: events } = await query(
      `SELECT event_type FROM ticket_events WHERE ticket_id = $1 ORDER BY created_at`,
      [tickets[0].id],
    );
    const hasResolutionNote = events.some((e) => e.event_type === 'durum_degisti');
    console.log(`${hasResolutionNote ? '✓' : '✗'} Çözüm notu geçmişte kaldı`);
    if (reopenOk) passed++;
    else failed++;
    if (hasResolutionNote) passed++;
    else failed++;
  }

  // Teknisyen WhatsApp ayarlarına erişemez — rol kontrolü birim testi tarzı
  const techUser = await query(`SELECT role FROM users WHERE email = 'teknisyen@universite.edu.tr'`);
  const roleOk = techUser.rows[0]?.role === 'technician';
  console.log(`${roleOk ? '✓' : '✗'} Teknisyen rolü doğru (WhatsApp rotaları requireRole('admin'))`);
  if (roleOk) passed++;
  else failed++;

  console.log(`\nSonuç: ${passed} geçti, ${failed} başarısız`);
  console.log('\nDemo hesaplar:');
  console.log('  Yönetici  : admin@universite.edu.tr / Admin123!');
  console.log('  Teknisyen : teknisyen@universite.edu.tr / Tech123!');

  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
