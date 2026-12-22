import crypto from 'crypto';
import { db } from './db.ts';

export interface GdBatchCertificateEntry {
  certificate_number: string;
  recipient_name: string;
}

export const GD_2026_CERTIFICATES: GdBatchCertificateEntry[] = [
  { certificate_number: 'GD-2026-001', recipient_name: 'رقية عمرو عيسى عبدالرااضي' },
  { certificate_number: 'GD-2026-002', recipient_name: 'ملك علي أحمد علي' },
  { certificate_number: 'GD-2026-003', recipient_name: 'علي إبراهيم محمد إبراهيم' },
  { certificate_number: 'GD-2026-004', recipient_name: 'فاطمة سعد محمد موسى' },
  { certificate_number: 'GD-2026-005', recipient_name: 'ميار محمد عثمان' },
  { certificate_number: 'GD-2026-006', recipient_name: 'منى قوشتي علي عمر' },
  { certificate_number: 'GD-2026-007', recipient_name: 'عمرو خالد عبد الحكم نصر' },
  { certificate_number: 'GD-2026-008', recipient_name: 'هنا النجار' },
  { certificate_number: 'GD-2026-009', recipient_name: 'مروة محمود مرسي' },
  { certificate_number: 'GD-2026-010', recipient_name: 'أميرة محمد خيري بدوي' },
  { certificate_number: 'GD-2026-011', recipient_name: 'يوسف جلال عبد الفتاح بدر' },
  { certificate_number: 'GD-2026-012', recipient_name: 'حبيبة أحمد محمد' },
  { certificate_number: 'GD-2026-013', recipient_name: 'دنيا محمد صلاح الدين إبراهيم' },
  { certificate_number: 'GD-2026-014', recipient_name: 'أسماء محمد إسماعيل محمد' },
  { certificate_number: 'GD-2026-015', recipient_name: 'أميرة أحمد محمد محمد' },
  { certificate_number: 'GD-2026-016', recipient_name: 'أماني عاكف علي علي' },
  { certificate_number: 'GD-2026-017', recipient_name: 'عبدالرحمن فرج الله محمد' },
  { certificate_number: 'GD-2026-018', recipient_name: 'مروى محمود يسري محمد عبد العظيم' },
  { certificate_number: 'GD-2026-019', recipient_name: 'علي شعبان علي حسن' },
  { certificate_number: 'GD-2026-020', recipient_name: 'رحاب محمد الخطيب' },
  { certificate_number: 'GD-2026-021', recipient_name: 'محمد حسين' },
  { certificate_number: 'GD-2026-022', recipient_name: 'أسماء صلاح فارس حسن' }
];

const SEED_FLAG_KEY = 'gd_2026_certificates_seeded_v1';

export function seedGd2026CertificatesOnce(): number {
  const already = db
    .prepare('SELECT value FROM settings WHERE key = ? LIMIT 1')
    .get(SEED_FLAG_KEY) as { value?: string } | undefined;
  if (already?.value === '1') return 0;

  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO certificates (
       certificate_number, member_id, recipient_name, recipient_email, course_title,
       issue_date, trainer_name, template_style, activity_type, hours_count,
       grade_ar, title_ar, subtitle_ar, body_text_ar, primary_color, accent_color,
       status, qr_token, training_title_snapshot, training_date_snapshot, organizer_snapshot,
       official_signer_name, official_signer_title, is_published, updated_by
     ) VALUES (?, NULL, ?, '', ?, ?, ?, 'official_navy', 'certificate', 0, '', ?, ?, ?, '#0A192F', '#06B6D4', 'valid', ?, ?, ?, ?, ?, ?, 1, 'system_seed')`
  );

  let inserted = 0;
  const issueDate = '2026-12-22';
  const courseTitle = 'مبادرة جيل رقمي آمن';
  const titleAr = 'شهادة إتمام وتقدير رسمية';
  const subtitleAr = 'تحت مظلة الاتحاد النوعي حكاية وطن — إشهار رقم 1279 لسنة 2025';
  const bodyTextAr = 'تشهد مبادرة جيل رقمي آمن بأن الاسم الموضح أعلاه موثق ومعتمد ضمن سجل الشهادات الرسمي للمبادرة لعام 2026.';
  const signerName = 'م. معاذ محمود الشرقاوي';
  const signerTitle = 'مؤسس ورئيس مبادرة جيل رقمي آمن';

  const tx = db.transaction(() => {
    for (const entry of GD_2026_CERTIFICATES) {
      const qrToken = crypto.randomBytes(12).toString('hex');
      const info = insertStmt.run(
        entry.certificate_number,
        entry.recipient_name,
        courseTitle,
        issueDate,
        signerName,
        titleAr,
        subtitleAr,
        bodyTextAr,
        qrToken,
        courseTitle,
        issueDate,
        courseTitle,
        signerName,
        signerTitle
      );
      if (Number(info.changes) > 0) inserted += 1;
    }
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run(SEED_FLAG_KEY);
  });

  tx();
  return inserted;
}
