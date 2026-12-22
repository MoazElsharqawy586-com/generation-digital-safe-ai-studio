import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, FileSpreadsheet, FileText, QrCode, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { applyItemSeoMeta } from '../components/LiveUpdatesWidget';
import { formatDateISO } from '../lib/dateFormat';
import { matchesArabicQuery } from '../lib/arabicNormalize';

interface BatchCertItem {
  certificateNumber: string;
  recipientName: string;
  verifyUrl: string;
  pngUrl?: string;
  pdfUrl?: string;
}

interface BatchMeta {
  titleAr: string;
  workshopTitleAr: string;
  issueDate: string;
  totalCount: number;
  combinedPdfUrl: string;
  excelRegistryUrl: string;
}

export const AchievementsPage: React.FC = () => {
  const { t, navigate, settings } = useApp();
  const [certs, setCerts] = useState<BatchCertItem[]>([]);
  const [meta, setMeta] = useState<BatchMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    applyItemSeoMeta({
      title: 'الشهادات والإنجازات المعتمدة | مبادرة جيل رقمي آمن',
      description:
        'استعرض جميع الشهادات والإنجازات الرسمية الصادرة عن مبادرة جيل رقمي آمن مع إمكانية التحقق الإلكتروني الفوري عبر رقم الشهادة أو رمز QR.',
      path: '/achievements',
      type: 'website',
      siteUrl: settings.site_url,
      keywords:
        'شهادات جيل رقمي آمن, إنجازات المبادرة, التحقق من الشهادات, QR, الأمان الرقمي, الشباب, مصر'
    });

    fetch('/api/public/certificates-batch-2026')
      .then((r) => r.json())
      .then((d) => {
        if (d?.meta) setMeta(d.meta);
        if (Array.isArray(d?.certificates)) setCerts(d.certificates);
        else if (Array.isArray(d?.items)) setCerts(d.items);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [settings.site_url]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return certs;
    return certs.filter(
      (c) =>
        matchesArabicQuery(c.recipientName, q) ||
        c.certificateNumber.toLowerCase().includes(q.toLowerCase())
    );
  }, [certs, query]);

  const navClick = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      navigate(path);
    }
  };

  const formattedDate = formatDateISO(meta?.issueDate || '2026-12-19');

  return (
    <div className="bg-[#F3F4F6] min-h-screen">
      {/* Header Banner */}
      <section className="bg-[#0B2545] text-white border-b-4 border-[#13A89E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-5">
          <Breadcrumbs items={[{ label: t('الشهادات والإنجازات', 'Certificates & Achievements') }]} />
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <p className="text-xs font-bold text-[#5EEAD4]">
                {t('السجل الرسمي للاعتماد والتوثيق', 'Official Accreditation & Recognition Archive')}
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold font-display leading-tight">
                {t('الشهادات والإنجازات المعتمدة', 'Verified Certificates & Achievements')}
              </h1>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                {t(
                  'يعرض هذا القسم كافة الشهادات الرسمية والإنجازات المسجلة بقاعدة بيانات مبادرة جيل رقمي آمن، مع إتاحة التحقق الإلكتروني الفوري عبر رقم الشهادة أو رمز QR.',
                  'This archive displays all official certificates and achievements recorded in the Safe Digital Generation database, verifiable online via serial number or QR code.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="/verify-certificate"
                onClick={navClick('/verify-certificate')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#13A89E] hover:bg-[#0E877F] text-white text-sm font-bold whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>{t('التحقق من شهادة برقمها', 'Verify Certificate')}</span>
              </a>
              <a
                href="/certificates-2026"
                onClick={navClick('/certificates-2026')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-white/30 hover:border-[#13A89E] text-white text-sm font-semibold whitespace-nowrap"
              >
                <Award className="w-4 h-4" aria-hidden="true" />
                <span>{t('أرشيف الملفات الكامل', 'Download Archive')}</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Main Archive Content */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        {/* Highlighted Batch Summary */}
        <article className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-bold text-[#13A89E]">{t('إنجاز موثّق', 'Verified Batch')}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{formattedDate}</span>
              {certs.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-[#0B2545]">
                    {certs.length} {t('شهادة معتمدة', 'Certified Recipients')}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0B2545] font-display">
              {meta?.workshopTitleAr || 'مهارات التواصل الفعّال، وتطوير الذات، والتخطيط للأهداف وصناعة التأثير'}
            </h2>
            <p className="text-sm text-slate-600">
              {t(
                'تم إصدار وتوثيق جميع الشهادات داخل قاعدة البيانات الرسمية للمبادرة برموز تحقق QR فريدة لكل مستفيد.',
                'All certificates are registered in the official initiative database with unique QR verification codes.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {meta?.combinedPdfUrl && (
              <a
                href={meta.combinedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white text-xs font-bold whitespace-nowrap"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>{t('الملف المجمع (PDF)', 'Combined PDF')}</span>
              </a>
            )}
            {meta?.excelRegistryUrl && (
              <a
                href={meta.excelRegistryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-gray-300 bg-white hover:bg-[#F3F4F6] text-[#0B2545] text-xs font-bold whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                <span>{t('سجل Excel', 'Excel Registry')}</span>
              </a>
            )}
          </div>
        </article>

        {/* Search & Certificates Grid */}
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">
              {t('قائمة الشهادات الموثّقة بالكامل', 'All Verified Certificates')}
            </h2>
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('ابحث بالاسم أو رقم الشهادة...', 'Search by name or code...')}
                className="w-full ps-9 pe-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:border-[#13A89E] focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-slate-600">
              {t('جارٍ تحميل سجل الشهادات...', 'Loading certificates archive...')}
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-10 text-center text-sm text-slate-600">
              {t('لا توجد شهادات مطابقة لبحثك.', 'No certificates match your search.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((cert) => (
                <article
                  key={cert.certificateNumber}
                  className="bg-white border border-gray-200 hover:border-[#13A89E] rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono-num font-bold text-[#0B2545]">{cert.certificateNumber}</span>
                      <span className="font-mono-num">{formattedDate}</span>
                    </div>
                    <h3 className="text-base font-bold text-[#0B2545] font-display leading-snug">
                      {cert.recipientName}
                    </h3>
                    <p className="text-xs text-slate-600 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#13A89E] shrink-0" aria-hidden="true" />
                      <span>{t('شهادة موثقة ومرتبطة بقاعدة البيانات', 'Verified database record')}</span>
                    </p>
                  </div>
                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs">
                    <a
                      href={`/verify-certificate?code=${encodeURIComponent(cert.certificateNumber)}`}
                      onClick={navClick(`/verify-certificate?code=${encodeURIComponent(cert.certificateNumber)}`)}
                      className="inline-flex items-center gap-1.5 font-bold text-[#0B2545] hover:text-[#13A89E]"
                    >
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('التحقق عبر QR', 'Verify via QR')}</span>
                    </a>
                    {cert.pdfUrl && (
                      <a
                        href={cert.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-slate-600 hover:text-[#0B2545]"
                      >
                        PDF
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
