import React, { useEffect, useState } from 'react';
import {
  ArrowUpLeft,
  Award,
  Building2,
  Calendar,
  CreditCard,
  FileText,
  GraduationCap,
  Plus,
  Settings,
  ShieldCheck,
  Users
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';

export const AdminOverviewSection: React.FC<{ onJump: (tab: string) => void }> = ({ onJump }) => {
  const { liveVersion } = useApp();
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
  }, [liveVersion]);

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-600 text-sm">جارٍ تحميل إحصائيات المنصة...</div>;
  }

  const c = data.counts || {};
  const kpis = [
    { label: 'إجمالي الأعضاء', val: c.totalMembers ?? 0, icon: Users, tab: 'members', sub: 'أعضاء معتمدون' },
    { label: 'طلبات عضوية جديدة', val: c.pendingApplications ?? 0, icon: ShieldCheck, tab: 'applications', sub: 'تنتظر المراجعة' },
    { label: 'الأنشطة والفعاليات', val: c.totalEvents ?? 0, icon: Calendar, tab: 'events', sub: 'فعاليات مسجلة' },
    { label: 'البرامج التدريبية', val: c.totalTrainings ?? 0, icon: GraduationCap, tab: 'trainings', sub: 'مسارات تدريبية' },
    { label: 'الأخبار المنشورة', val: c.totalNews ?? 0, icon: FileText, tab: 'news', sub: 'تغطيات إعلامية' },
    { label: 'اللجان التخصصية', val: c.totalCommittees ?? 0, icon: Building2, tab: 'committees', sub: 'لجان عاملة' },
    { label: 'الشهادات الصادرة', val: c.totalCertificates ?? 0, icon: Award, tab: 'certificates', sub: 'شهادات موثقة' },
    { label: 'الشركاء والداعمون', val: c.totalPartners ?? 0, icon: Building2, tab: 'partners', sub: 'جهات شريكة' }
  ];

  const maxCommitteeMembers = Math.max(
    1,
    ...((data.committeeDistribution || []).map((cd: any) => Number(cd.members_count || 0)))
  );

  const quickActions = [
    { label: 'إضافة خبر جديد', tab: 'news', icon: Plus },
    { label: 'مراجعة طلبات العضوية', tab: 'applications', icon: ShieldCheck },
    { label: 'إصدار كارنيه / شهادة', tab: 'cards', icon: CreditCard },
    { label: 'إعدادات الموقع والنسخ الاحتياطي', tab: 'settings', icon: Settings }
  ];

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="نظرة عامة"
        notice={notice}
        saveLabel="تحديث الإحصائيات"
        onSave={async () => {
          await loadDashboard();
          setNotice('تم تحديث ملخص المنصة بنجاح ✓');
          setTimeout(() => setNotice(''), 3000);
        }}
      />

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {quickActions.map((qa) => {
          const Icon = qa.icon;
          return (
            <button
              key={qa.tab}
              type="button"
              onClick={() => onJump(qa.tab)}
              className="flex items-center justify-between gap-2 bg-[#0a192f] hover:bg-slate-900 text-white rounded-xl px-4 py-3 text-xs font-semibold transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Icon className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="truncate">{qa.label}</span>
              </span>
              <ArrowUpLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((k, idx) => {
          const Icon = k.icon;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onJump(k.tab)}
              className="group text-start bg-white border border-slate-200 hover:border-blue-500 rounded-2xl p-4 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-slate-600 mb-3 w-full">
                <span className="text-xs font-semibold">{k.label}</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center group-hover:bg-blue-700 group-hover:text-white transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-950 font-mono-num">{k.val}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{k.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Applications */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-950 font-display">أحدث طلبات الانضمام</h3>
            <button type="button" onClick={() => onJump('applications')} className="text-xs font-semibold text-blue-700 hover:underline">
              مراجعة الطلبات
            </button>
          </div>
          {data.recentApplications?.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">لا توجد طلبات جديدة حتى الآن.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentApplications.map((app: any) => (
                <div key={app.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-950 truncate">{app.full_name}</p>
                    <p className="text-slate-600 truncate">
                      {app.preferred_committee_name || 'غير محدد'} · <span className="font-mono-num">{app.application_number}</span>
                    </p>
                  </div>
                  <span
                    className={`font-semibold shrink-0 ${
                      app.status === 'accepted'
                        ? 'text-emerald-700'
                        : app.status === 'rejected'
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    {app.status === 'accepted' ? 'مقبول' : app.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Committee Distribution with Proportional Bars */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-bold text-slate-950 font-display">توزيع الأعضاء على اللجان</h3>
            <button type="button" onClick={() => onJump('committees')} className="text-xs font-semibold text-blue-700 hover:underline">
              إدارة اللجان
            </button>
          </div>
          <div className="space-y-3">
            {data.committeeDistribution?.map((cd: any, i: number) => {
              const count = Number(cd.members_count || 0);
              const pct = Math.min(100, Math.round((count / maxCommitteeMembers) * 100));
              return (
                <div key={i} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-800 font-medium">{cd.name_ar}</span>
                    <span className="font-mono-num font-bold text-slate-950">{count} عضو</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 rounded-full transition-all duration-300"
                      style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-950 font-display">أحدث العمليات الإدارية</h3>
          <button type="button" onClick={() => onJump('audit')} className="text-xs font-semibold text-blue-700 hover:underline">
            السجل الكامل
          </button>
        </div>
        {data.recentLogs?.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">لا توجد عمليات مسجلة بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-start">المشرف</th>
                  <th className="py-2.5 px-3 text-start">الإجراء</th>
                  <th className="py-2.5 px-3 text-start">العنصر</th>
                  <th className="py-2.5 px-3 text-start">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentLogs?.map((log: any) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">{log.admin_email}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{log.action}</td>
                    <td className="py-2.5 px-3 text-slate-600 font-mono-num">
                      {log.entity_type} #{log.entity_id}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-500">{log.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
