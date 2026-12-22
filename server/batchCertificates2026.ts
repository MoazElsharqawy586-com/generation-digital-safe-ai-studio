import { db } from './db.ts';
import { OFFICIAL_SITE_ORIGIN } from './seo.ts';

export interface Batch2026CertificateItem {
  index: number;
  certificateNumber: string;
  recipientName: string;
  qrToken: string;
  verifyUrl: string;
  pngUrl: string;
  pdfUrl: string;
}

export const BATCH_2026_META = {
  entityAr: 'وزارة التضامن الاجتماعي',
  initiativeAr: 'مبادرة جيل رقمي آمن',
  titleAr: 'شهادة شكر وتقدير',
  workshopTitleAr: 'مهارات التواصل الفعال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير',
  issueDateDisplay: '19/12/2026',
  issueDateIso: '2026-12-19',
  directorateSignerAr: 'أ/ أماني عبد الفتاح حسين',
  directorateTitleAr: 'المديرية',
  initiativeHeadAr: 'م/ معاذ محمود الشرقاوي',
  initiativeHeadTitleAr: 'رئيس المبادرة',
  templateImagePath: 'public/assets/aistudio/IMG-20261220-WA0106_4845ece8.jpg',
  publicBaseDir: '/downloads/certificates-gd-2026',
  combinedPdfUrl: '/downloads/certificates-gd-2026/GD-2026-ALL-22-CERTIFICATES.pdf',
  excelRegistryUrl: '/downloads/certificates-gd-2026/GD-2026-CERTIFICATES-REGISTRY.xlsx'
} as const;

const RAW_RECIPIENTS: readonly { number: string; name: string }[] = [
  { number: 'GD-2026-001', name: 'رقية عمرو عيسى عبدالرااضي' },
  { number: 'GD-2026-002', name: 'ملك علي أحمد علي' },
  { number: 'GD-2026-003', name: 'علي إبراهيم محمد إبراهيم' },
  { number: 'GD-2026-004', name: 'فاطمة سعد محمد موسى' },
  { number: 'GD-2026-005', name: 'ميار محمد عثمان' },
  { number: 'GD-2026-006', name: 'منى قوشتي علي عمر' },
  { number: 'GD-2026-007', name: 'عمرو خالد عبد الحكم نصر' },
  { number: 'GD-2026-008', name: 'هنا النجار' },
  { number: 'GD-2026-009', name: 'مروة محمود مرسي' },
  { number: 'GD-2026-010', name: 'أميرة محمد خيري بدوي' },
  { number: 'GD-2026-011', name: 'يوسف جلال عبد الفتاح بدر' },
  { number: 'GD-2026-012', name: 'حبيبة أحمد محمد' },
  { number: 'GD-2026-013', name: 'دنيا محمد صلاح الدين إبراهيم' },
  { number: 'GD-2026-014', name: 'أسماء محمد إسماعيل محمد' },
  { number: 'GD-2026-015', name: 'أميرة أحمد محمد محمد' },
  { number: 'GD-2026-016', name: 'أماني عاكف علي علي' },
  { number: 'GD-2026-017', name: 'عبدالرحمن فرج الله محمد' },
  { number: 'GD-2026-018', name: 'مروى محمود يسري محمد عبد العظيم' },
  { number: 'GD-2026-019', name: 'علي شعبان علي حسن' },
  { number: 'GD-2026-020', name: 'رحاب محمد الخطيب' },
  { number: 'GD-2026-021', name: 'محمد حسين' },
  { number: 'GD-2026-022', name: 'أسماء صلاح فارس حسن' }
];

export const BATCH_2026_CERTIFICATES: Batch2026CertificateItem[] = RAW_RECIPIENTS.map((item, idx) => ({
  index: idx + 1,
  certificateNumber: item.number,
  recipientName: item.name,
  qrToken: `QR-${item.number}`,
  verifyUrl: `${OFFICIAL_SITE_ORIGIN}/verify-certificate?code=${encodeURIComponent(item.number)}`,
  pngUrl: `${BATCH_2026_META.publicBaseDir}/png/${item.number}.png`,
  pdfUrl: `${BATCH_2026_META.publicBaseDir}/pdf/${item.number}.pdf`
}));

export function getBatch2026PdfUrlForCertNumber(certNumber: string): string {
  const match = BATCH_2026_CERTIFICATES.find(
    (c) => c.certificateNumber.toUpperCase() === String(certNumber || '').trim().toUpperCase()
  );
  return match ? match.pdfUrl : '';
}

export function seedBatch2026Certificates(): { inserted: number; updated: number; total: number } {
  const existingStmt = db.prepare(
    'SELECT id, certificate_image_url, status FROM certificates WHERE upper(certificate_number) = upper(?) LIMIT 1'
  );

  const insertStmt = db.prepare(
    `INSERT INTO certificates (
       certificate_number, member_id, recipient_name, recipient_email, course_title, issue_date,
       trainer_name, template_style, status, qr_token, activity_type, program_type,
       title_ar, subtitle_ar, body_text_ar, primary_color, accent_color,
       certificate_image_url, certificate_image_mime,
       training_title_snapshot, training_date_snapshot, organizer_snapshot,
       official_signer_name, official_signer_title, is_published, updated_by, updated_at
     ) VALUES (
       ?, NULL, ?, '', ?, ?,
       ?, 'official_navy', 'valid', ?, 'workshop', 'workshop',
       ?, ?, ?, '#0a192f', '#c89b3c',
       ?, 'image/png',
       ?, ?, ?,
       ?, ?, 1, 'batch_2026_seed', datetime('now')
     )`
  );

  const syncStmt = db.prepare(
    `UPDATE certificates
     SET recipient_name = ?,
         course_title = ?,
         issue_date = ?,
         title_ar = ?,
         certificate_image_url = ?,
         certificate_image_mime = 'image/png',
         training_title_snapshot = ?,
         training_date_snapshot = ?,
         organizer_snapshot = ?,
         official_signer_name = ?,
         official_signer_title = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  );

  const bodyText =
    'وذلك تقديرًا لمشاركته الفعالة وحضوره المتميز في الورشة التدريبية بعنوان: مهارات التواصل الفعّال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير.';
  const subtitleText = `${BATCH_2026_META.entityAr} — ${BATCH_2026_META.initiativeAr}`;
  const organizerText = `${BATCH_2026_META.entityAr} — ${BATCH_2026_META.initiativeAr} — حكاية وطن`;

  let inserted = 0;
  let updated = 0;

  const tx = db.transaction(() => {
    for (const cert of BATCH_2026_CERTIFICATES) {
      const existing = existingStmt.get(cert.certificateNumber) as { id: number; certificate_image_url?: string } | undefined;
      if (!existing) {
        insertStmt.run(
          cert.certificateNumber,
          cert.recipientName,
          BATCH_2026_META.workshopTitleAr,
          BATCH_2026_META.issueDateDisplay,
          BATCH_2026_META.initiativeHeadAr,
          cert.qrToken,
          BATCH_2026_META.titleAr,
          subtitleText,
          bodyText,
          cert.pngUrl,
          BATCH_2026_META.workshopTitleAr,
          BATCH_2026_META.issueDateDisplay,
          organizerText,
          BATCH_2026_META.initiativeHeadAr,
          BATCH_2026_META.initiativeHeadTitleAr
        );
        inserted++;
      } else {
        syncStmt.run(
          cert.recipientName,
          BATCH_2026_META.workshopTitleAr,
          BATCH_2026_META.issueDateDisplay,
          BATCH_2026_META.titleAr,
          cert.pngUrl,
          BATCH_2026_META.workshopTitleAr,
          BATCH_2026_META.issueDateDisplay,
          organizerText,
          BATCH_2026_META.initiativeHeadAr,
          BATCH_2026_META.initiativeHeadTitleAr,
          existing.id
        );
        updated++;
      }
    }
  });

  tx();
  return { inserted, updated, total: BATCH_2026_CERTIFICATES.length };
}
