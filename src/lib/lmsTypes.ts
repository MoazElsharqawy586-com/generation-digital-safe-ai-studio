import { jsPDF } from 'jspdf';

export interface LmsCourse {
  id: number;
  title_ar: string;
  title_en?: string;
  slug?: string;
  track?: string;
  level?: string;
  trainer_name?: string;
  instructor_id?: number | null;
  organizer_ar?: string;
  summary_ar?: string;
  summary_en?: string;
  description_ar?: string;
  description_en?: string;
  objectives_ar?: string;
  syllabus_ar?: string;
  target_audience_ar?: string;
  prerequisites_ar?: string;
  qualifications_ar?: string;
  required_docs_ar?: string;
  pass_requirements_ar?: string;
  cover_image?: string;
  start_date?: string;
  end_date?: string;
  duration_text?: string;
  hours?: number;
  sessions_count?: number;
  delivery_mode?: 'online' | 'onsite' | 'hybrid' | string;
  location?: string;
  location_url?: string;
  meeting_url?: string;
  registration_deadline?: string;
  seats_total?: number;
  seats_taken?: number;
  registration_status?: 'open' | 'closed' | 'upcoming' | 'completed' | string;
  is_published?: number;
  is_archived?: number;
  allow_public_registration?: number;
  min_attendance_percent?: number;
  pass_score_percent?: number;
  modules_count?: number;
  lessons_count?: number;
  enrolled_count?: number;
  applications_count?: number;
  form_fields_count?: number;
}

export interface LmsTraineeProfile {
  id: number;
  user_id: number;
  member_id?: number | null;
  trainee_number: string;
  member_number?: string;
  member_status?: string;
  member_position?: string;
  is_instructor?: boolean;
  full_name: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  governorate?: string;
  gender?: string;
  birth_date?: string;
  qualification?: string;
  job_title?: string;
  organization?: string;
  specialization?: string;
  bio?: string;
  avatar_url?: string;
  status: string;
  created_at?: string;
}

export interface LmsFormField {
  id: number;
  course_id?: number;
  field_key: string;
  label_ar: string;
  label_en?: string;
  field_type: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'radio' | 'checkbox' | 'file' | 'url';
  placeholder_ar?: string;
  options: string[];
  is_required: number;
  max_file_mb: number;
  sort_order: number;
  is_active?: number;
}

export function deliveryModeLabel(mode?: string, lang: 'ar' | 'en' = 'ar'): string {
  if (mode === 'onsite' || mode === 'حضوري') return lang === 'ar' ? 'حضوري' : 'In-Person';
  if (mode === 'hybrid' || mode === 'هجين') return lang === 'ar' ? 'هجين (حضوري وأونلاين)' : 'Hybrid';
  return lang === 'ar' ? 'أونلاين (عن بُعد)' : 'Online';
}

export function levelLabel(level?: string, lang: 'ar' | 'en' = 'ar'): string {
  if (level === 'intermediate') return lang === 'ar' ? 'متوسط' : 'Intermediate';
  if (level === 'advanced') return lang === 'ar' ? 'متقدم' : 'Advanced';
  if (level === 'executive') return lang === 'ar' ? 'قيادي / تنفيذي' : 'Executive';
  return lang === 'ar' ? 'تأسيسي / مبتدئ' : 'Foundational';
}

export function regStatusLabel(status?: string, lang: 'ar' | 'en' = 'ar'): string {
  switch (status) {
    case 'open':
      return lang === 'ar' ? 'مفتوح للتقديم' : 'Open for Registration';
    case 'upcoming':
      return lang === 'ar' ? 'قريباً' : 'Upcoming';
    case 'closed':
      return lang === 'ar' ? 'التسجيل مغلق' : 'Closed';
    case 'completed':
      return lang === 'ar' ? 'منتهية' : 'Completed';
    default:
      return status || (lang === 'ar' ? 'مفتوح' : 'Open');
  }
}

export function portalStatusLabel(status?: string, lang: 'ar' | 'en' = 'ar'): string {
  switch (status) {
    case 'active':
      return lang === 'ar' ? 'جارية' : 'In Progress';
    case 'completed':
      return lang === 'ar' ? 'مكتملة' : 'Completed';
    case 'new':
      return lang === 'ar' ? 'طلب جديد' : 'New Application';
    case 'pending':
      return lang === 'ar' ? 'قيد المراجعة' : 'Under Review';
    case 'accepted':
      return lang === 'ar' ? 'مقبول' : 'Accepted';
    case 'waitlist':
      return lang === 'ar' ? 'قائمة انتظار' : 'Waitlisted';
    case 'rejected':
      return lang === 'ar' ? 'مرفوض' : 'Declined';
    default:
      return status || '—';
  }
}

export function splitLines(text?: string): string[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => s.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

export function getEmbedVideoUrl(raw?: string): string | null {
  const url = String(raw || '').trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith('/embed/')) return url;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

export const EGYPT_GOVERNORATES = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'البحر الأحمر', 'البحيرة', 'الفيوم',
  'الغربية', 'الإسماعيلية', 'المنوفية', 'المنيا', 'القليوبية', 'الوادي الجديد', 'السويس',
  'أسوان', 'أسيوط', 'بني سويف', 'بورسعيد', 'دمياط', 'الشرقية', 'جنوب سيناء', 'كفر الشيخ',
  'مطروح', 'الأقصر', 'قنا', 'شمال سيناء', 'سوهاج', 'خارج مصر'
];

/**
 * Generates a clean landscape certificate PDF rendered via HTML Canvas (supports native Arabic RTL shaping!)
 * wrapped cleanly inside jsPDF so Arabic names, titles, and QR verification codes appear crisp and accurate.
 */
export async function downloadCertificatePdf(cert: {
  certificate_number: string;
  recipient_name: string;
  course_title: string;
  trainer_name?: string;
  issue_date?: string;
  hours_count?: number;
  grade_ar?: string;
  qrDataUrl?: string;
}): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1130;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Base white surface
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Executive navy frame
  ctx.strokeStyle = '#0a192f';
  ctx.lineWidth = 22;
  ctx.strokeRect(42, 42, canvas.width - 84, canvas.height - 84);

  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 4;
  ctx.strokeRect(72, 72, canvas.width - 144, canvas.height - 144);

  // Top navy header ribbon
  ctx.fillStyle = '#0a192f';
  ctx.fillRect(74, 74, canvas.width - 148, 175);

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('مبادرة جيل رقمي آمن', canvas.width / 2, 152);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '600 22px "IBM Plex Mono", sans-serif';
  ctx.fillText('SAFE DIGITAL GENERATION — TRAINING ACADEMY', canvas.width / 2, 204);

  // Certificate heading
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 54px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('شهادة إتمام برنامج تدريبي', canvas.width / 2, 355);

  ctx.fillStyle = '#475569';
  ctx.font = '500 28px "IBM Plex Sans Arabic", Cairo, sans-serif';
  ctx.fillText('تُشهد إدارة التدريب بمبادرة جيل رقمي آمن بأن المتدرب / المتدربة', canvas.width / 2, 430);

  // Recipient name
  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 62px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(cert.recipient_name, canvas.width / 2, 535);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(420, 565);
  ctx.lineTo(1180, 565);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '500 28px "IBM Plex Sans Arabic", Cairo, sans-serif';
  ctx.fillText('قد أتمّ بنجاح كافة متطلبات البرنامج التدريبي', canvas.width / 2, 635);

  // Course title
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 44px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(cert.course_title, canvas.width / 2, 715);

  // Metadata row
  ctx.fillStyle = '#334155';
  ctx.font = '600 24px "IBM Plex Sans Arabic", Cairo, sans-serif';
  const metaParts = [
    cert.hours_count ? `عدد الساعات: ${cert.hours_count} ساعة تدريبية` : '',
    cert.grade_ar ? `التقدير: ${cert.grade_ar}` : '',
    cert.issue_date ? `تاريخ الإصدار: ${cert.issue_date}` : ''
  ].filter(Boolean);
  ctx.fillText(metaParts.join('   •   '), canvas.width / 2, 790);

  // Signatures & QR footer
  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 26px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('المدرب المسؤول', 1240, 920);
  ctx.fillStyle = '#475569';
  ctx.font = '500 24px "IBM Plex Sans Arabic", Cairo, sans-serif';
  ctx.fillText(cert.trainer_name || 'هيئة التدريب المعتمدة', 1240, 965);

  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 26px Cairo, "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('إدارة مبادرة جيل رقمي آمن', 360, 920);
  ctx.fillStyle = '#475569';
  ctx.font = '500 22px "IBM Plex Mono", sans-serif';
  ctx.fillText(cert.certificate_number, 360, 965);

  if (cert.qrDataUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, canvas.width / 2 - 75, 845, 150, 150);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = cert.qrDataUrl!;
    });
    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('امسح للتحقق من صحة الشهادة', canvas.width / 2, 1020);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1600, 1130] });
  pdf.addImage(dataUrl, 'PNG', 0, 0, 1600, 1130);
  pdf.save(`certificate-${cert.certificate_number}.pdf`);
}
