import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCopy, Cloud, Database, Download, Globe, RefreshCw, Upload, AlertTriangle } from 'lucide-react';
import { adminRequest } from './adminHelpers';
import { useApp } from '../../context/AppContext';
import { useFirebaseVault } from '../../context/FirebaseVaultContext';

interface WorkspaceStatus {
  host: string;
  auditCount: number;
  lastAudit: { action: string; entity_type: string; admin_email: string; created_at: string } | null;
  counts: Record<string, number>;
}

export const WorkspaceSyncCard: React.FC<{ onSynced?: () => void }> = ({ onSynced }) => {
  const { refreshBootstrap } = useApp();
  const {
    firebaseUser,
    cloudMeta,
    syncing,
    restoring,
    externalSyncing,
    autoSyncActive,
    lastMessage,
    lastError,
    connectGoogleVault,
    disconnectGoogleVault,
    pullExternalNow,
    syncBothWaysNow
  } = useFirebaseVault();
  const [status, setStatus] = useState<WorkspaceStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isDevWorkspace = hostname.includes('ais-dev-') || hostname === 'localhost' || hostname === '127.0.0.1';
  const isSharedPreview = hostname.includes('ais-pre-');

  const loadStatus = async () => {
    try {
      const data = await adminRequest<WorkspaceStatus>('/api/admin/workspace-status');
      setStatus(data);
    } catch {
      // ignore if user lacks permission or loading
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const exportSnapshotFile = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const snap = await adminRequest('/api/admin/workspace-snapshot?includeFiles=1');
      const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sdg-edits-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('تم تصدير ملف التعديلات الكامل بنجاح ✓ يمكنك استيراده في بيئة التطوير أو إرساله.');
    } catch (err: any) {
      setError(err?.message || 'تعذر تصدير التعديلات');
    } finally {
      setBusy(false);
    }
  };

  const copyForChat = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const snap = await adminRequest('/api/admin/workspace-snapshot?includeFiles=0');
      const text = JSON.stringify(snap);
      await navigator.clipboard.writeText(text);
      setNotice('تم نسخ كود التعديلات للحافظة ✓ يمكنك الآن لصقه في الشات أو في خانة الاستيراد ببيئة التطوير.');
    } catch (err: any) {
      setError(err?.message || 'تعذر نسخ التعديلات — استخدم زر تصدير ملف JSON بدلاً من ذلك');
    } finally {
      setBusy(false);
    }
  };

  const applySnapshotPayload = async (rawJson: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const parsed = JSON.parse(rawJson);
      const res = await adminRequest('/api/admin/workspace-snapshot/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      await refreshBootstrap();
      await loadStatus();
      onSynced?.();
      setPasteOpen(false);
      setPasteText('');
      setNotice(
        `تم استيراد وتطبيق جميع التعديلات بنجاح (${res.importedTables?.length || 0} أقسام${
          res.restoredFiles ? ` + ${res.restoredFiles} ملفات` : ''
        }) ✓`
      );
    } catch (err: any) {
      setError(err?.message || 'صيغة ملف أو نص التعديلات غير صالحة');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Database className="w-4 h-4 text-blue-700 shrink-0" />
            <h3 className="text-sm font-bold text-slate-950 font-display">
              حالة الحفظ ومزامنة التعديلات بين المعاينة والشات
            </h3>
            {isDevWorkspace ? (
              <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold rounded text-[11px]">
                بيئة التطوير المتصلة بالشات (Dev)
              </span>
            ) : isSharedPreview ? (
              <span className="px-2 py-0.5 bg-amber-50 border border-amber-300 text-amber-900 font-bold rounded text-[11px]">
                رابط المعاينة المشترك (منفصل عن الشات)
              </span>
            ) : (
              <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 text-slate-700 font-bold rounded text-[11px]">
                {hostname || 'البيئة الحالية'}
              </span>
            )}
          </div>
          <p className="text-slate-600 leading-relaxed">
            {isSharedPreview
              ? 'أنت تفتح الآن رابط المشاركة المنشور (ais-pre). أي تعديل تجريه هنا يُحفظ في قاعدة بيانات هذا الرابط فقط ولا ينتقل تلقائيًا إلى مساحة الشات. لنقل تعديلاتك هناك: اضغط «تصدير» أو «نسخ للشات» ثم الصقها في الشات أو استوردها داخل بيئة التطوير.'
              : 'كل تعديل أو إضافة أو حذف تقوم به هنا داخل بيئة التطوير يُحفظ مباشرة في قاعدة بيانات المشروع ويظهر عند التعديل عبر الشات.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" /> تحديث الحالة
        </button>
      </div>

      {status && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
          <div>
            <span className="text-slate-500 block">العمليات المسجلة هنا</span>
            <strong className="text-slate-950 font-mono-num">{status.auditCount} عملية</strong>
          </div>
          <div>
            <span className="text-slate-500 block">الأعضاء / الشهادات</span>
            <strong className="text-slate-950 font-mono-num">
              {status.counts.members ?? 0} عضو · {status.counts.certificates ?? 0} شهادة
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block">المحتوى المنشور</span>
            <strong className="text-slate-950 font-mono-num">
              {status.counts.news ?? 0} أخبار · {status.counts.events ?? 0} فعاليات · {status.counts.trainings ?? 0} دورات
            </strong>
          </div>
          <div>
            <span className="text-slate-500 block">آخر تعديل محفوظ</span>
            <strong className="text-slate-950 font-mono-num truncate block">
              {status.lastAudit ? status.lastAudit.created_at : 'لا توجد تعديلات يدوية بعد'}
            </strong>
          </div>
        </div>
      )}

      {(error || lastError) && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error || lastError}</span>
        </div>
      )}

      {(notice || lastMessage) && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice || lastMessage}</span>
        </div>
      )}

      {/* Live External <-> Preview Sync Bar */}
      <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="font-bold text-slate-900">
              المزامنة الحية التلقائية مع الموقع المنشور (generation-digital-safe.ai.studio)
            </span>
          </div>
          {autoSyncActive && (
            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[11px]">
              مزامنة فورية مفعّلة ({firebaseUser?.email})
            </span>
          )}
        </div>
        <p className="text-slate-600 leading-relaxed">
          يتم سحب الأخبار والفعاليات والدورات والمحتوى العام تلقائيًا من الموقع المنشور إلى المعاينة أولًا بأول. ولتزامن طلبات الانضمام الفوري والبيانات المتبادلة بين الموقعين، اربط حساب الإدارة السحابي.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {!isDevWorkspace ? null : (
            <button
              type="button"
              disabled={externalSyncing}
              onClick={async () => {
                const ok = await pullExternalNow(false, true);
                if (ok) {
                  await loadStatus();
                  onSynced?.();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${externalSyncing ? 'animate-spin' : ''}`} />
              <span>{externalSyncing ? 'جارٍ سحب المنشورات...' : 'جلب منشورات الموقع الخارجي الآن'}</span>
            </button>
          )}

          {!firebaseUser ? (
            <button
              type="button"
              onClick={connectGoogleVault}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>تفعيل مزامنة طلبات الانضمام والمحتوى عبر Google</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={syncing || restoring}
                onClick={async () => {
                  await syncBothWaysNow();
                  await loadStatus();
                  onSynced?.();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-60"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{syncing || restoring ? 'جارٍ المزامنة الثنائية...' : 'مزامنة شاملة الآن (طلبات الانضمام والمحتوى)'}</span>
              </button>
              <button
                type="button"
                onClick={disconnectGoogleVault}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg font-medium"
              >
                فصل الاتصال
              </button>
            </>
          )}
        </div>
        {cloudMeta && (
          <p className="text-[11px] text-slate-500 font-mono-num">
            آخر مزامنة سحابية: {cloudMeta.updatedAtText || 'الآن'} · {cloudMeta.applicationsCount} طلب · {cloudMeta.membersCount} عضو · {cloudMeta.cmsSectionsCount} أقسام محتوى
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={exportSnapshotFile}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" /> تصدير ملف التعديلات (JSON)
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={copyForChat}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold disabled:opacity-60"
        >
          <ClipboardCopy className="w-3.5 h-3.5" /> نسخ التعديلات لإرسالها في الشات
        </button>

        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg font-semibold cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>استيراد تعديلات من ملف JSON</span>
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const txt = await f.text();
              await applySnapshotPayload(txt);
              e.target.value = '';
            }}
          />
        </label>

        <button
          type="button"
          onClick={() => setPasteOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg font-semibold"
        >
          {pasteOpen ? 'إخفاء خانة اللصق' : 'لصق كود تعديلات مستورد'}
        </button>
      </div>

      {pasteOpen && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <textarea
            rows={4}
            dir="ltr"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder='{"version":1,"tables":{...}}'
            className="w-full p-2.5 border border-slate-300 rounded-lg bg-white font-mono-num text-[11px]"
          />
          <button
            type="button"
            disabled={busy || !pasteText.trim()}
            onClick={() => applySnapshotPayload(pasteText.trim())}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold disabled:opacity-50"
          >
            {busy ? 'جارٍ الاستيراد...' : 'تطبيق التعديلات الآن على قاعدة البيانات'}
          </button>
        </div>
      )}
    </div>
  );
};
