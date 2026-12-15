import React, { useState } from 'react';
import { Award, CheckCircle2, Download, ExternalLink, FileText, Printer, ShieldAlert } from 'lucide-react';
import { SafeImage } from './SafeImage';
import { downloadCertificatePdf, renderCertificateCanvas } from '../lib/certificatePdf';

export interface CertificateDisplayData {
  certificate_number: string;
  recipient_name: string;
  course_title: string;
  issue_date: string;
  trainer_name?: string;
  template_style?: string;
  activity_type?: string;
  program_type?: string;
  hours_count?: number;
  days_count?: number;
  start_date?: string;
  end_date?: string;
  official_signer_name?: string;
  official_signer_title?: string;
  signature_url?: string;
  stamp_url?: string;
  grade_ar?: string;
  title_ar?: string;
  subtitle_ar?: string;
  body_text_ar?: string;
  primary_color?: string;
  accent_color?: string;
  status: string;
  status_reason?: string;
  revocation_reason?: string;
  is_published?: number;
  certificate_image_url?: string;
  certificate_image_mime?: string;
  training_title_snapshot?: string;
  training_date_snapshot?: string;
  organizer_snapshot?: string;
}

interface CertificateViewProps {
  cert: CertificateDisplayData;
  qrDataUrl: string;
  compactActions?: boolean;
}

const STYLE_PRESETS: Record<string, { primary: string; accent: string; bgTint: string }> = {
  official_navy: { primary: '#0a192f', accent: '#c89b3c', bgTint: '#f8fafc' },
  cyber_cyan: { primary: '#0f172a', accent: '#1d4ed8', bgTint: '#f0f9ff' },
  royal_gold: { primary: '#0a192f', accent: '#c89b3c', bgTint: '#fffbeb' },
  emerald_honor: { primary: '#0a192f', accent: '#0284c7', bgTint: '#f8fafc' }
};

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  training: 'برنامج تدريبي معتمد',
  course: 'دورة تدريبية معتمدة',
  camp: 'معسكر تدريبي متخصص',
  workshop: 'ورشة عمل تطبيقية',
  program: 'برنامج تدريبي متكامل',
  seminar: 'ندوة توعوية وتثقيفية',
  meetup: 'لقاء تدريبي',
  periodic: 'دورة / دوري توعوي',
  honor: 'شهادة تكريم وتميز'
};

export const CertificateView: React.FC<CertificateViewProps> = ({ cert, qrDataUrl, compactActions = false }) => {
  const [exporting, setExporting] = useState(false);

  const uploadedUrl = String(cert.certificate_image_url || '').trim();
  const hasUploadedCert = Boolean(uploadedUrl);
  const isPdfFile = Boolean(
    cert.certificate_image_mime?.toLowerCase().includes('pdf') || /\.pdf(\?|$)/i.test(uploadedUrl)
  );
  const displayTrainingTitle = cert.training_title_snapshot || cert.course_title;
  const displayTrainingDate =
    cert.start_date && cert.end_date
      ? `من ${cert.start_date} إلى ${cert.end_date}`
      : cert.training_date_snapshot || cert.issue_date;
  const displayOrganizer = cert.organizer_snapshot || cert.trainer_name || 'مبادرة جيل رقمي آمن';
  const isValid = cert.status === 'valid' && Number(cert.is_published ?? 1) === 1;
  const revokeReason = cert.revocation_reason || cert.status_reason;

  const preset = STYLE_PRESETS[cert.template_style || 'official_navy'] || STYLE_PRESETS.official_navy;
  const primaryColor = cert.primary_color || preset.primary;
  const accentColor = cert.accent_color || preset.accent;
  const titleAr = cert.title_ar || 'شهادة إتمام وتقدير رسمية';
  const subtitleAr = cert.subtitle_ar || 'SAFE DIGITAL GENERATION — شهادة معتمدة';
  const activityLabel =
    ACTIVITY_TYPE_LABELS[cert.program_type || cert.activity_type || 'training'] || 'برنامج معتمد';
  const bodyTextAr =
    cert.body_text_ar ||
    'تشهد إدارة مبادرة جيل رقمي آمن بأن المشارك / المتدرب قد أتم بنجاح جميع المتطلبات والمهارات العملية المقررة في:';

  const handleDownloadPdf = async () => {
    if (!isValid) return;
    setExporting(true);
    try {
      await downloadCertificatePdf(cert, qrDataUrl);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!isValid) return;
    setExporting(true);
    try {
      const canvas = await renderCertificateCanvas(cert, qrDataUrl);
      const link = document.createElement('a');
      link.download = `SDG-Certificate-${cert.certificate_number}.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      link.click();
    } finally {
      setExporting(false);
    }
  };

  // ==================== OFFICIAL ADMIN-UPLOADED TEMPLATE VIEW ====================
  if (hasUploadedCert) {
    return (
      <div className="space-y-4">
        <div className="print-area bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-lg max-w-4xl mx-auto">
          <div className="px-5 py-4 bg-[#0a192f] text-white flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#c89b3c]">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs text-[#e2be69] font-semibold">
                <Award className="w-4 h-4 shrink-0" />
                <span>الشهادة التدريبية الرسمية المعتمدة — {displayOrganizer}</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold font-display text-white">{displayTrainingTitle}</h3>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                isValid
                  ? 'bg-blue-500/20 text-sky-100 border border-blue-400/40'
                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
              }`}
            >
              {isValid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
              <span>{isValid ? 'شهادة سارية ومعتمدة' : cert.status === 'revoked' ? 'شهادة ملغاة / مسحوبة' : 'موقوفة / غير متاحة'}</span>
            </span>
          </div>

          {!isValid && revokeReason && (
            <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 font-semibold">
              سبب الإيقاف / السحب: {revokeReason}
            </div>
          )}

          <div className="p-4 sm:p-6 bg-slate-50 flex flex-col items-center justify-center">
            {isPdfFile ? (
              <div className="w-full space-y-3">
                <div className="flex items-center justify-between px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <FileText className="w-4 h-4 text-rose-600" />
                    <span>ملف الشهادة الرسمي (PDF)</span>
                  </span>
                  <a
                    href={uploadedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                  >
                    <span>فتح الملف بحجم كامل</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <iframe
                  src={uploadedUrl}
                  title={`شهادة ${displayTrainingTitle}`}
                  className="w-full h-[540px] rounded-xl border border-slate-200 bg-white"
                />
              </div>
            ) : (
              <div className="w-full bg-white rounded-xl border border-slate-200 p-2 shadow-sm">
                <img
                  src={uploadedUrl}
                  alt={`شهادة ${displayTrainingTitle} — ${cert.recipient_name}`}
                  className="w-full max-h-[680px] object-contain mx-auto rounded-lg"
                />
              </div>
            )}
          </div>

          <div className="px-5 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-xs flex-1">
              <div>
                <p className="text-slate-500">اسم العضو</p>
                <p className="font-bold text-slate-950 text-sm">{cert.recipient_name}</p>
              </div>
              <div>
                <p className="text-slate-500">البرنامج</p>
                <p className="font-bold text-slate-900">{displayTrainingTitle}</p>
              </div>
              <div>
                <p className="text-slate-500">الفترة / الإصدار</p>
                <p className="font-bold text-slate-900 font-mono-num">{displayTrainingDate}</p>
              </div>
              <div>
                <p className="text-slate-500">رقم الشهادة</p>
                <p className="font-bold text-blue-800 font-mono-num">{cert.certificate_number}</p>
              </div>
            </div>
            {qrDataUrl && (
              <div className="flex items-center gap-2 shrink-0 border-s border-slate-200 ps-4">
                <img src={qrDataUrl} alt="QR" className="w-16 h-16 border border-slate-200 rounded-lg p-1 bg-white" />
                <div className="text-[11px] text-slate-500 leading-tight">
                  <p className="font-bold text-slate-800">تحقق إلكتروني</p>
                  <p>امسح الرمز</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {!compactActions && (
          <div className="flex flex-wrap items-center justify-center gap-3 no-print">
            <button
              type="button"
              disabled={exporting || !isValid}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'جارٍ إعداد PDF...' : 'تحميل الشهادة PDF'}</span>
            </button>
            {!isPdfFile && (
              <button
                type="button"
                disabled={exporting || !isValid}
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-900 rounded-lg"
              >
                <Download className="w-4 h-4" />
                <span>تحميل صورة PNG</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة الشهادة</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // ==================== EXECUTIVE NAVY / GOLD CERTIFICATE TEMPLATE ====================
  return (
    <div className="space-y-4">
      <div
        className="print-area bg-white rounded-xl p-5 sm:p-8 shadow-xl max-w-4xl mx-auto relative"
        style={{ border: `10px solid ${primaryColor}` }}
      >
        <div
          className="rounded-lg p-5 sm:p-8 space-y-5 text-center"
          style={{
            border: `2px solid ${accentColor}`,
            background: `linear-gradient(135deg, ${preset.bgTint} 0%, #ffffff 48%, ${preset.bgTint} 100%)`
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <SafeImage src="/assets/aistudio/FB_IMG_1790438684231_64912c2d.jpg" alt="حكاية وطن" className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-lg bg-white p-1 border border-slate-100" />
            <SafeImage src="/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg" alt="مبادرة جيل رقمي آمن" className="w-20 h-20 sm:w-24 sm:h-24 object-contain rounded-lg bg-white p-1 border border-slate-100" />
            <SafeImage src="/assets/aistudio/FB_IMG_1792797530698_77e851bd.jpg" alt="وزارة التضامن الاجتماعي" className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-lg bg-white p-1 border border-slate-100" />
          </div>

          {!isValid && revokeReason && (
            <div className="px-4 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
              شهادة {cert.status === 'revoked' ? 'ملغاة / مسحوبة' : 'موقوفة'}: {revokeReason}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[#c89b3c]">
              {subtitleAr} · {activityLabel}
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-display" style={{ color: primaryColor }}>
              {titleAr}
            </h2>
          </div>

          <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">{bodyTextAr}</p>
          <p className="text-2xl sm:text-4xl font-bold text-slate-950 font-display">{cert.recipient_name}</p>
          <p className="text-xl sm:text-2xl font-bold font-display text-[#1d4ed8]">
            {displayTrainingTitle}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
            {Number(cert.days_count || 0) > 0 && (
              <span className="font-mono-num font-bold">عدد الأيام: {cert.days_count} يوم</span>
            )}
            {Number(cert.hours_count || 0) > 0 && (
              <span className="font-mono-num font-bold">الساعات: {cert.hours_count} ساعة</span>
            )}
            {cert.grade_ar && <span className="font-bold text-[#0a192f]">التقدير: {cert.grade_ar}</span>}
            <span className="font-mono-num">الفترة/الإصدار: {displayTrainingDate}</span>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600">
            <div className="text-start space-y-1">
              <p>
                رقم الشهادة: <span className="font-mono-num font-bold text-slate-900">{cert.certificate_number}</span>
              </p>
              <p>
                تاريخ الإصدار: <span className="font-mono-num">{cert.issue_date}</span>
              </p>
              <p>المحاضر / المدرب: <strong className="text-slate-900">{cert.trainer_name || 'هيئة التدريب المعتمدة'}</strong></p>
              <p>الجهة المنظمة: {displayOrganizer}</p>
            </div>

            <div className="text-center space-y-1">
              {cert.signature_url && (
                <img src={cert.signature_url} alt="التوقيع" className="h-12 object-contain mx-auto" />
              )}
              {cert.stamp_url && (
                <img src={cert.stamp_url} alt="الختم" className="h-14 object-contain mx-auto" />
              )}
              <p className="font-bold text-[#0a192f]">{cert.official_signer_name || 'م. معاذ محمود الشرقاوي'}</p>
              <p className="text-[11px] text-slate-500">{cert.official_signer_title || 'مؤسس ورئيس مبادرة جيل رقمي آمن'}</p>
            </div>

            {qrDataUrl && (
              <div className="flex flex-col items-center gap-1">
                <img src={qrDataUrl} alt="QR" className="w-20 h-20 border border-slate-200 rounded-lg p-1 bg-white" />
                <span className="text-[10px] text-slate-500">تحقق إلكتروني فوري</span>
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 pt-1">
            تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي
          </p>
        </div>
      </div>

      {!compactActions && (
        <div className="flex flex-wrap items-center justify-center gap-3 no-print">
          <button
            type="button"
            disabled={exporting || !isValid}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'جارٍ إعداد PDF...' : 'تحميل الشهادة PDF'}</span>
          </button>
          <button
            type="button"
            disabled={exporting || !isValid}
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-blue-900 rounded-lg"
          >
            <Download className="w-4 h-4" />
            <span>تحميل PNG</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      )}
    </div>
  );
};

