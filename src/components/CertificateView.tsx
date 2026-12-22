import React, { useState } from 'react';
import { Award, CheckCircle2, Download, ExternalLink, FileText, Printer, ShieldAlert } from 'lucide-react';
import { downloadCertificatePdf } from '../lib/certificatePdf';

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
  pdf_url?: string;
}

interface CertificateViewProps {
  cert: CertificateDisplayData;
  qrDataUrl: string;
  compactActions?: boolean;
}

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
  const canDownloadPdf = Boolean(cert.pdf_url || (hasUploadedCert && isPdfFile));
  const canDownloadImage = Boolean(hasUploadedCert && !isPdfFile);

  const handleDownloadPdf = async () => {
    if (!isValid || !canDownloadPdf) return;
    setExporting(true);
    try {
      if (cert.pdf_url) {
        const link = document.createElement('a');
        link.href = cert.pdf_url;
        link.download = `${cert.certificate_number}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
      }
      await downloadCertificatePdf(cert, qrDataUrl);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadImage = () => {
    if (!isValid || !canDownloadImage) return;
    const link = document.createElement('a');
    link.href = uploadedUrl;
    link.download = `${cert.certificate_number}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  // ==================== OFFICIAL UPLOADED CERTIFICATE FILE VIEW ====================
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
            {canDownloadPdf && (
              <button
                type="button"
                disabled={exporting || !isValid}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg"
              >
                <Download className="w-4 h-4" />
                <span>{exporting ? 'جارٍ التحميل...' : 'تحميل الشهادة PDF'}</span>
              </button>
            )}
            {canDownloadImage && (
              <button
                type="button"
                disabled={!isValid}
                onClick={handleDownloadImage}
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

  // ==================== VERIFICATION RECORD ONLY (NO GENERATED CERTIFICATE DESIGN) ====================
  return (
    <div className="print-area bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm max-w-3xl mx-auto">
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Award className="w-4 h-4 text-slate-700 shrink-0" />
          <span>بيانات التحقق من الشهادة</span>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
            isValid
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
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

      <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm flex-1">
          <div>
            <p className="text-xs text-slate-500">الاسم</p>
            <p className="font-bold text-slate-950">{cert.recipient_name}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">رقم الشهادة</p>
            <p className="font-bold text-slate-900 font-mono-num">{cert.certificate_number}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">البرنامج / الورشة</p>
            <p className="font-bold text-slate-900">{displayTrainingTitle}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">تاريخ الإصدار</p>
            <p className="font-bold text-slate-900 font-mono-num">{displayTrainingDate}</p>
          </div>
        </div>

        {qrDataUrl && (
          <div className="flex flex-col items-center gap-1 shrink-0">
            <img src={qrDataUrl} alt="QR" className="w-20 h-20 border border-slate-200 rounded-lg p-1 bg-white" />
            <span className="text-[11px] text-slate-500">تحقق إلكتروني</span>
          </div>
        )}
      </div>

      <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
        لا يوجد ملف تصميم مرفق لهذه الشهادة حاليًا؛ بانتظار اعتماد ورفع القالب الأصلي.
      </div>
    </div>
  );
};
