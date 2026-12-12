import React, { useEffect, useState } from 'react';
import { Award, Building2, Calendar, FileText, GraduationCap, Printer, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';

export const AdminOverviewSection: React.FC<{ onJump: (tab: string) => void }> = ({ onJump }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const loadDashboard = async () => {
    const r = await apiFetch('/api/admin/dashboard');
    const d = await r.json();
    setData(d);
    setLoading(false);
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500 text-sm">جارٍ تحميل إحصائيات المنصة...</div>;
  }

  const c = data.counts || {};
  const kpis = [
    { label: 'إجمالي الأعضاء المعتمدين', val: c.totalMembers ?? 0, icon: Users, tab: 'members' },
    { label: 'المدربون المعتمدون', val: c.certifiedTrainers ?? 0, icon: UserCheck, tab: 'members' },
    { label: 'المتدربون المسجلون (LMS)', val: c.totalTrainees ?? 0, icon: GraduationCap, tab: 'lms' },
    { label: 'اللجان التخصصية النشطة', val: c.totalCommittees ?? 0, icon: Building2, tab: 'committees' },
    { label: 'البرامج التدريبية', val: c.totalTrainings ?? 0, icon: GraduationCap, tab: 'lms' },
    { label: 'الشهادات الصادرة', val: c.totalCertificates ?? 0, icon: Award, tab: 'certificates' },
    { label: 'الأنشطة والفعاليات', val: c.totalEvents ?? 0, icon: Calendar, tab: 'events' },
    { label: 'الأخبار المنشورة', val: c.totalNews ?? 0, icon: FileText, tab: 'news' }
  ];

  const appStatusBreakdown = [
    { label: 'طلبات جديدة', val: c.newApplications ?? 0, tone: 'text-blue-700 bg-blue-50 border-blue-200' },
    { label: 'قيد المراجعة', val: c.underReviewApplications ?? 0, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
    { label: 'استكمال بيانات', val: c.needsInfoApplications ?? 0, tone: 'text-sky-700 bg-sky-50 border-sky-200' },
    { label: 'طلبات مقبولة', val: c.acceptedApplications ?? 0, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { label: 'طلبات مرفوضة', val: c.rejectedApplications ?? 0, tone: 'text-rose-700 bg-rose-50 border-rose-200' }
  ];

  const appStatusLabel = (status: string) => {
    if (status === 'accepted') return { text: 'مقبول', cls: 'text-emerald-700' };
    if (status === 'rejected') return { text: 'مرفوض', cls: 'text-rose-600' };
    if (status === 'under_review') return { text: 'قيد المراجعة', cls: 'text-amber-700' };
    if (status === 'needs_info') return { text: 'استكمال بيانات', cls: 'text-sky-700' };
    return { text: 'جديد', cls: 'text-blue-700' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[260px]">
          <AdminSectionSaveBar
            sectionName="نظرة عامة"
            notice={notice}
            saveLabel="حفظ وتحديث الإحصائيات"
            onSave={async () => {
              await loadDashboard();
              setNotice('تم تحديث وحفظ ملخص المنصة بنجاح ✓');
              setTimeout(() => setNotice(''), 3000);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-xl inline-flex items-center gap-1.5 print:hidden"
        >
          <Printer className="w-4 h-4" /> طباعة التقرير
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((k, idx) => {
          const Icon = k.icon;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onJump(k.tab)}
              className="text-start bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-medium">{k.label}</span>
                <Icon className="w-4 h-4 text-blue-700" />
              </div>
              <p className="text-2xl font-extrabold text-slate-950 font-mono-num tabular-nums">{k.val}</p>
            </button>
          );
        })}
      </div>

      {/* 5-Status Application Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-950 font-display">تصنيف طلبات الانضمام ({c.totalApplications ?? 0} إجمالي)</h3>
          </div>
          <button type="button" onClick={() => onJump('applications')} className="text-xs font-semibold text-blue-700 hover:underline">
            إدارة الطلبات
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {appStatusBreakdown.map((st, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onJump('applications')}
              className={`border rounded-xl p-3 text-start transition-colors hover:opacity-90 ${st.tone}`}
            >
              <p className="text-[11px] font-semibold">{st.label}</p>
              <p className="text-xl font-extrabold font-mono-num tabular-nums mt-1">{st.val}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Applications */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-950 font-display">أحدث طلبات الانضمام</h3>
            <button type="button" onClick={() => onJump('applications')} className="text-xs font-semibold text-blue-700 hover:underline">
              مراجعة الطلبات
            </button>
          </div>
          {data.recentApplications?.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">لا توجد طلبات جديدة حتى الآن.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentApplications.map((app: any) => {
                const st = appStatusLabel(app.status);
                return (
                  <div key={app.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{app.full_name}</p>
                      <p className="text-slate-500">{app.preferred_committee_name || 'غير محدد'} · <span className="font-mono-num">{app.application_number}</span></p>
                    </div>
                    <span className={`font-semibold ${st.cls}`}>
                      {st.text}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 13-Committee Distribution */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-950 font-display">توزيع الأعضاء والطلبات على اللجان ({data.committeeDistribution?.length || 0})</h3>
            <button type="button" onClick={() => onJump('committees')} className="text-xs font-semibold text-blue-700 hover:underline">
              عرض اللجان
            </button>
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-2 text-start">اللجنة / الوحدة</th>
                  <th className="py-2 px-2 text-start">الأعضاء</th>
                  <th className="py-2 px-2 text-start">الطلبات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.committeeDistribution?.map((cd: any, i: number) => (
                  <tr key={cd.id || i}>
                    <td className="py-2 px-2 font-medium text-slate-800">{cd.name_ar}</td>
                    <td className="py-2 px-2 font-mono-num tabular-nums font-bold text-slate-950">{cd.members_count ?? 0} عضو</td>
                    <td className="py-2 px-2 font-mono-num tabular-nums text-blue-700 font-semibold">{cd.applications_count ?? 0} طلب</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-950 font-display">أحدث العمليات الإدارية</h3>
          <button type="button" onClick={() => onJump('audit')} className="text-xs font-semibold text-blue-700 hover:underline">
            السجل الكامل
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">المشرف</th>
                <th className="py-2 px-3 text-start">الإجراء</th>
                <th className="py-2 px-3 text-start">العنصر</th>
                <th className="py-2 px-3 text-start">التوقيت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentLogs?.map((log: any) => (
                <tr key={log.id}>
                  <td className="py-2 px-3 font-mono-num">{log.admin_email}</td>
                  <td className="py-2 px-3 font-semibold text-slate-800">{log.action}</td>
                  <td className="py-2 px-3 text-slate-600">{log.entity_type} #{log.entity_id}</td>
                  <td className="py-2 px-3 font-mono-num text-slate-500">{log.created_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
