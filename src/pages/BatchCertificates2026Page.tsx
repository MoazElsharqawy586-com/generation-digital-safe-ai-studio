import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  QrCode,
  Search,
  X
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { matchesArabicQuery } from '../lib/arabicNormalize';

interface BatchCertItem {
  index: number;
  certificateNumber: string;
  recipientName: string;
  issueDate: string;
  workshopTitle: string;
  status: string;
  verifiedCount: number;
  verifyUrl: string;
  publicVerifyUrl: string;
  pngUrl: string;
  pdfUrl: string;
}

interface BatchMeta {
  entityAr: string;
  initiativeAr: string;
  titleAr: string;
  workshopTitleAr: string;
  issueDateDisplay: string;
  directorateSignerAr: string;
  initiativeHeadAr: string;
  combinedPdfUrl: string;
  excelRegistryUrl: string;
  totalCount: number;
}

export const BatchCertificates2026Page: React.FC = () => {
  const { navigate } = useApp();
  const [meta, setMeta] = useState<BatchMeta | null>(null);
  const [items, setItems] = useState<BatchCertItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [previewItem, setPreviewItem] = useState<BatchCertItem | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/public/certificates-batch-2026')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.meta) setMeta(data.meta);
        if (Array.isArray(data?.certificates)) setItems(data.certificates);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim();
    if (!q) return items;
    return items.filter(
      (c) =>
        matchesArabicQuery(c.recipientName, q) ||
        c.certificateNumber.toLowerCase().includes(q.toLowerCase())
    );
  }, [items, search]);

  return (
    <div className="bg-slate-50 min-h-screen" dir="rtl">
      <section className="bg-[#0a192f] text-white py-12 border-b-4 border-[#c89b3c]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-[#e2be69] text-xs font-bold">
            <Award className="w-4 h-4" />
            <span>{meta ? `${meta.entityAr} — ${meta.initiativeAr}` : 'وزارة التضامن الاجتماعي — مبادرة جيل رقمي آمن'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-display">
            سجل وتحميل شهادات الشكر والتقدير الرسمية (22 شهادة)
          </h1>
          <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
            الورشة التدريبية: <strong className="text-white">{meta?.workshopTitleAr || 'مهارات التواصل الفعال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير'}</strong>
            {' · '}تاريخ الإصدار: <span className="font-mono-num text-[#e2be69] font-bold">{meta?.issueDateDisplay || '19/12/2026'}</span>
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={meta?.combinedPdfUrl || '/downloads/certificates-gd-2026/GD-2026-ALL-22-CERTIFICATES.pdf'}
              download="GD-2026-ALL-22-CERTIFICATES.pdf"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c89b3c] hover:bg-[#b58b32] text-[#0a192f] text-sm font-extrabold transition-colors"
            >
              <FileText className="w-4 h-4" />
              <span>تحميل الملف المجمّع (22 شهادة PDF)</span>
            </a>
            <a
              href={meta?.excelRegistryUrl || '/downloads/certificates-gd-2026/GD-2026-CERTIFICATES-REGISTRY.xlsx'}
              download="GD-2026-CERTIFICATES-REGISTRY.xlsx"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-sm font-bold transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
              <span>تحميل سجل Excel (الأسماء والروابط)</span>
            </a>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الشهادة (مثال: GD-2026-001)..."
              className="w-full pr-10 pl-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
            <span>إجمالي الشهادات: <strong className="font-mono-num text-slate-950">{items.length}</strong></span>
            <span>المديرية: <strong className="text-slate-900">{meta?.directorateSignerAr || 'أ/ أماني عبد الفتاح حسين'}</strong></span>
            <span>رئيس المبادرة: <strong className="text-slate-900">{meta?.initiativeHeadAr || 'م/ معاذ محمود الشرقاوي'}</strong></span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">جارٍ تحميل سجل الشهادات...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right border-collapse">
                <thead className="bg-slate-100 text-slate-700 text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-4 font-bold">#</th>
                    <th className="py-3.5 px-4 font-bold">رقم الشهادة</th>
                    <th className="py-3.5 px-4 font-bold">اسم المستفيد</th>
                    <th className="py-3.5 px-4 font-bold">الحالة</th>
                    <th className="py-3.5 px-4 font-bold text-center">التحقق والتحميل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((cert) => (
                    <tr key={cert.certificateNumber} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono-num text-slate-500">{cert.index}</td>
                      <td className="py-3 px-4 font-mono-num font-bold text-blue-900" dir="ltr">
                        {cert.certificateNumber}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-950">{cert.recipientName}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{cert.status === 'valid' ? 'سارية ومعتمدة' : cert.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>معاينة</span>
                          </button>
                          <a
                            href={cert.pdfUrl}
                            download={`${cert.certificateNumber}.pdf`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0a192f] hover:bg-blue-900 text-white font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </a>
                          <a
                            href={cert.pngUrl}
                            download={`${cert.certificateNumber}.png`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 font-semibold"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>PNG</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => navigate(cert.verifyUrl)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-semibold"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>التحقق</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        لا توجد نتائج مطابقة للبحث.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#0a192f] text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{previewItem.recipientName}</p>
                <p className="text-xs text-[#e2be69] font-mono-num">{previewItem.certificateNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg hover:bg-white/10"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100">
              <img
                src={previewItem.pngUrl}
                alt={`شهادة ${previewItem.recipientName} — ${previewItem.certificateNumber}`}
                className="w-full h-auto rounded-lg shadow border border-slate-200"
              />
            </div>
            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 text-xs">
              <a
                href={previewItem.pdfUrl}
                download={`${previewItem.certificateNumber}.pdf`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0a192f] text-white font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تحميل PDF</span>
              </a>
              <a
                href={previewItem.pngUrl}
                download={`${previewItem.certificateNumber}.png`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 font-bold"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>تحميل PNG</span>
              </a>
              <a
                href={previewItem.verifyUrl}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>صفحة التحقق</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
