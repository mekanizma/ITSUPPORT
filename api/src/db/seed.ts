import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

async function seed() {
  const email = process.env.ADMIN_EMAIL ?? 'admin@universite.edu.tr';
  const password = process.env.ADMIN_PASSWORD ?? 'Admin123!';
  const fullName = process.env.ADMIN_NAME ?? 'Sistem Yöneticisi';

  const hash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, full_name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           full_name = EXCLUDED.full_name,
           role = 'admin',
           is_active = TRUE,
           updated_at = NOW()
     RETURNING id, email, role`,
    [email, hash, fullName],
  );

  console.log('Yönetici hazır:');
  console.log(`  E-posta : ${rows[0].email}`);
  console.log(`  Şifre   : ${password}`);
  console.log(`  Rol     : ${rows[0].role}`);
  await pool.end();
}

seed().catch((err) => {
  console.error('Seed hatası:', err);
  process.exit(1);
});
