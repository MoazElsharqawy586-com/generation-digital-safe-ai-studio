import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Radio,
  ShieldAlert,
  UserCheck,
  Video
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/authFetch';
import { CertificateView } from './CertificateView';

type AcademySubTab = 'overview' | 'programs' | 'lectures' | 'attendance' | 'materials' | 'certificates';

function fmtDt(v?: string | null): string {
  if (!v) return '—';
  return String(v).replace('T', ' ').slice(0, 16);
}

function fmtMinutes(sec?: number): string {
  const s = Number(sec || 0);
  if (s <= 0) return 'أقل من دقيقة';
  return `${Math.max(1, Math.round(s / 60))} دقيقة`;
}

export const MyAcademyTab: React.FC = () => {
  const { navigate, liveVersion } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<AcademySubTab>('overview');
  const [expandedDays, setExpandedDays] = useState<Record<number, boolean>>({});
  const [submittingProgramId, setSubmittingProgramId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadMyAcademy = useCallback(async () => {
    try {
      const res = await apiFetch('/api/academy/member/my-academy');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل بيانات الأكاديمية');
      setData(json);
      setErrMsg('');
    } catch (e: any) {
      setErrMsg(e.message || 'تعذر الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMyAcademy();
  }, [loadMyAcademy, liveVersion]);

  const applyToProgram = async (programId: number) => {
    setSubmittingProgramId(programId);
    setNotice('');
    setErrMsg('');
    try {
      const res = await apiFetch(`/api/academy/programs/${programId}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'تعذر إرسال طلب الالتحاق');
      }
      setNotice(json.message || 'تم تسجيل طلب الالتحاق بنجاح وهو قيد المراجعة الإدارية');
      await loadMyAcademy();
    } catch (e: any) {
      setErrMsg(e.message || 'تعذر تقديم طلب الالتحاق');
    } finally {
      setSubmittingProgramId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        جارٍ تحميل بوابة أكاديميتي التدريبية...
      </div>
    );
  }

  const isActiveMember = Boolean(data?.isActiveMember);
  const member = data?.member;
  const availablePrograms: any[] = data?.availablePrograms || [];
  const enrollments: any[] = data?.enrollments || [];
  const liveLectures: any[] = data?.liveLectures || [];
  const upcomingLectures: any[] = data?.upcomingLectures || [];
  const pastLectures: any[] = data?.pastLectures || [];
  const materials: any[] = data?.materials || [];
  const attendanceLogs: any[] = data?.attendanceLogs || [];
  const eligibilityList: any[] = data?.eligibilityList || [];
  const certificates: any[] = data?.certificates || [];
  const myApplications: any[] = data?.myApplications || [];

  const tabs: Array<{ id: AcademySubTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'النظرة العامة', icon: GraduationCap },
    { id: 'programs', label: 'البرامج المتاحة والمسجلة', count: availablePrograms.length, icon: BookOpen },
    { id: 'lectures', label: 'المحاضرات والقاعات', count: liveLectures.length + upcomingLectures.length, icon: Video },
    { id: 'attendance', label: 'سجل الحضور', count: attendanceLogs.length, icon: ClipboardCheck },
    { id: 'materials', label: 'المرفقات التدريبية', count: materials.length, icon: FileText },
    { id: 'certificates', label: 'الشهادات والأهلية', count: certificates.length, icon: Award }
  ];

  const renderRegBadge = (status?: string) => {
    switch (status) {
      case 'accepted':
      case 'completed':
        return <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">مقبول ومسجل</span>;
      case 'pending':
        return <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">قيد المراجعة</span>;
      case 'rejected':
        return <span className="px-2.5 py-0.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">مرفوض</span>;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Executive Navy & Gold Academy Banner */}
      <section className="rounded-2xl bg-gradient-to-l from-[#0a192f] via-[#13294b] to-[#1e3a8a] text-white p-6 border border-slate-800 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#e6c473]">الأكاديمية التدريبية المعتمدة · مبادرة جيل رقمي آمن</p>
            <h2 className="text-xl sm:text-2xl font-bold font-display">بوابة أكاديميتي التدريبية</h2>
            <p className="text-xs sm:text-sm text-slate-200 max-w-2xl">
              تابع برامجك التدريبية والمعسكرات وورش العمل، ادخل قاعات البث المباشر ببيانات عضويتك الموثقة، وراجع نسبة حضورك وشهاداتك.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data?.isHost && (
              <button
                type="button"
                onClick={() => navigate('/instructor')}
                className="px-4 py-2 rounded-xl bg-[#c89b3c] hover:bg-[#b5892e] text-slate-950 text-xs font-bold"
              >
                لوحة المحاضر
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/student-portal/academy')}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold"
            >
              فتح بوابة المتدرب الكاملة
            </button>
          </div>
        </div>

        {/* Live Banner */}
        {liveLectures.length > 0 && (
          <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-pulse shrink-0" />
              <span className="font-bold text-[#e6c473]">محاضرة مباشرة الآن:</span>
              <span className="font-semibold text-white">{liveLectures[0].title_ar}</span>
              <span className="text-xs text-slate-300">({liveLectures[0].course_title})</span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/academy/room/${liveLectures[0].id}`)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Video className="w-4 h-4 text-[#e6c473]" />
              دخول القاعة المباشرة
            </button>
          </div>
        )}
      </section>

      {/* Membership Verification Banner */}
      {isActiveMember && member ? (
        <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-[#0a192f]">
            <UserCheck className="w-5 h-5 text-blue-700 shrink-0" />
            <span>
              عضوية مفعلة ومعتمدة: <strong>{member.full_name}</strong> · رقم العضوية:{' '}
              <strong className="font-mono-num text-blue-800">{member.member_number}</strong>
            </span>
          </div>
          <span className="text-xs font-semibold text-blue-800">مؤهل للتقديم في جميع البرامج والدورات والمعسكرات</span>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-amber-950">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
            <span>
              التسجيل في برامج الأكاديمية مقتصر حصريًا على الأعضاء المعتمدين أصحاب العضوية السارية. يرجى تفعيل عضويتك أو انتظار اعتماد الإدارة.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/join')}
            className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold shrink-0"
          >
            استكمال طلب العضوية
          </button>
        </div>
      )}

      {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm">{notice}</div>}
      {errMsg && <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 text-sm">{errMsg}</div>}

      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 flex gap-1.5 overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#c89b3c]' : 'text-blue-700'}`} />
              <span>{t.label}</span>
              {typeof t.count === 'number' && t.count > 0 && (
                <span className={`font-mono-num text-[11px] ${active ? 'text-[#e6c473]' : 'text-slate-500'}`}>({t.count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs text-slate-500">محاضرات مباشرة الآن</p>
              <p className="text-2xl font-bold text-blue-700 font-mono-num mt-1">{liveLectures.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs text-slate-500">البرامج المسجل بها</p>
              <p className="text-2xl font-bold text-[#0a192f] font-mono-num mt-1">{enrollments.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs text-slate-500">سجلات الحضور المباشر</p>
              <p className="text-2xl font-bold text-sky-700 font-mono-num mt-1">{attendanceLogs.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs text-slate-500">الشهادات الصادرة</p>
              <p className="text-2xl font-bold text-[#c89b3c] font-mono-num mt-1">{certificates.length}</p>
            </div>
          </div>

          {myApplications.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0a192f]">حالة طلبات الالتحاق بالبرامج التدريبية ({myApplications.length})</h3>
              <div className="divide-y divide-slate-100">
                {myApplications.slice(0, 6).map((app) => (
                  <div key={app.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                    <div>
                      <p className="font-bold text-slate-900">{app.course_title || app.training_title}</p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        {app.program_type === 'camp'
                          ? 'معسكر تدريبي'
                          : app.program_type === 'workshop'
                            ? 'ورشة عمل'
                            : app.program_type === 'program'
                              ? 'برنامج تدريبي'
                              : app.program_type === 'seminar'
                                ? 'ندوة'
                                : app.program_type === 'meetup'
                                  ? 'لقاء تدريبي'
                                  : 'دورة تدريبية'}{' '}
                        · تاريخ الطلب: {fmtDt(app.created_at)}
                      </p>
                      {app.status === 'rejected' && app.notes && (
                        <p className="text-xs text-rose-700 mt-1">ملاحظة الإدارة: {app.notes}</p>
                      )}
                    </div>
                    {renderRegBadge(app.status)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {enrollments.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0a192f]">برامجي النشطة ونسبة الحضور</h3>
                <button type="button" onClick={() => setSubTab('certificates')} className="text-xs font-bold text-blue-700 hover:underline">
                  متابعة أهلية الشهادات
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {enrollments.map((enr) => (
                  <div key={enr.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-blue-700">{enr.program_type_label || 'دورة تدريبية'}</span>
                        <h4 className="font-bold text-slate-950 text-sm">{enr.title_ar}</h4>
                      </div>
                      <span className="text-xs font-mono-num font-bold text-[#0a192f]">
                        حضور {Math.round(enr.attendance_percent || 0)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {enr.days_count || 1} أيام · {enr.hours || 0} ساعة · الإنجاز {Math.round(enr.progress_percent || 0)}%
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate(`/student-portal/courses/${enr.course_id}`)}
                      className="w-full py-2 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                    >
                      فتح محتوى البرنامج والدروس
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'programs' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {availablePrograms.length === 0 ? (
            <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لا توجد برامج أو دورات أو معسكرات متاحة حاليًا.
            </div>
          ) : (
            availablePrograms.map((prog) => {
              const days: any[] = prog.days || [];
              const regStatus = prog.my_registration?.status;
              const isExpanded = Boolean(expandedDays[prog.id]);
              return (
                <div key={prog.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-blue-700">{prog.program_type_label || 'برنامج تدريبي'}</span>
                      {regStatus && renderRegBadge(regStatus)}
                    </div>
                    <h3 className="text-base font-bold text-slate-950 font-display">{prog.title_ar}</h3>
                    {prog.description_ar && <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{prog.description_ar}</p>}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 font-mono-num">
                      <span>المدة: {prog.days_count || 1} أيام ({prog.hours || 0} س)</span>
                      {prog.start_date && <span>من: {prog.start_date}</span>}
                      {prog.end_date && <span>إلى: {prog.end_date}</span>}
                      <span>المقاعد: {prog.seats_taken || 0} / {prog.seats_total || 0}</span>
                    </div>

                    {days.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setExpandedDays((p) => ({ ...p, [prog.id]: !p[prog.id] }))}
                          className="text-xs font-bold text-[#0a192f] inline-flex items-center gap-1 hover:underline"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>جدول الأيام التدريبية ({days.length})</span>
                        </button>
                        {isExpanded && (
                          <div className="mt-2 space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                            {days.map((d) => (
                              <div key={d.id} className="text-xs flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  اليوم {d.day_number}: {d.title_ar || `محور اليوم ${d.day_number}`}
                                </span>
                                <span className="text-slate-500 font-mono-num">{d.day_date || ''}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/courses/${prog.id}`)}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      عرض التفاصيل الكاملة
                    </button>
                    {prog.is_enrolled ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/student-portal/courses/${prog.id}`)}
                        className="px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold"
                      >
                        دخول البرنامج
                      </button>
                    ) : regStatus === 'pending' ? (
                      <span className="text-xs font-bold text-amber-700">طلبك قيد المراجعة الإدارية</span>
                    ) : regStatus === 'accepted' ? (
                      <span className="text-xs font-bold text-emerald-700">تم القبول ✓</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!isActiveMember || submittingProgramId === prog.id || prog.registration_status !== 'open'}
                        onClick={() => applyToProgram(prog.id)}
                        className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-45"
                      >
                        {submittingProgramId === prog.id
                          ? 'جارٍ الإرسال...'
                          : prog.registration_status !== 'open'
                            ? 'التسجيل مغلق'
                            : !isActiveMember
                              ? 'للأعضاء المعتمدين فقط'
                              : 'تقديم طلب التحاق بالبرنامج'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {subTab === 'lectures' && (
        <div className="space-y-6">
          {[
            { title: 'المحاضرات المباشرة الآن', list: liveLectures, mode: 'live' as const },
            { title: 'المحاضرات القادمة', list: upcomingLectures, mode: 'upcoming' as const },
            { title: 'المحاضرات السابقة', list: pastLectures, mode: 'past' as const }
          ].map((sec) => (
            <div key={sec.title} className="space-y-3">
              <h3 className="text-sm font-bold text-[#0a192f] flex items-center gap-2">
                {sec.mode === 'live' ? <Radio className="w-4 h-4 text-blue-600" /> : <Calendar className="w-4 h-4 text-slate-600" />}
                <span>{sec.title} ({sec.list.length})</span>
              </h3>
              {sec.list.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs text-slate-500">لا توجد محاضرات في هذا القسم حاليًا.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sec.list.map((lec) => (
                    <div key={lec.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-blue-700">
                          {lec.course_title} {lec.day_number ? `· اليوم ${lec.day_number}` : ''}
                        </p>
                        <h4 className="font-bold text-slate-950 text-sm">{lec.title_ar}</h4>
                        <p className="text-xs text-slate-500 font-mono-num">
                          المحاضر: {lec.instructor_name || 'فريق التدريب'} · {fmtDt(lec.scheduled_start)} · {lec.duration_minutes || 60} د
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-xs font-mono-num text-slate-600">
                          {sec.mode === 'live' ? `${lec.active_participants || 0} مشارك متصل` : sec.mode === 'past' ? 'انتهت' : 'مجدولة'}
                        </span>
                        {sec.mode !== 'past' ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/academy/room/${lec.id}`)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                              sec.mode === 'live' ? 'bg-blue-700 hover:bg-blue-800 text-white' : 'border border-slate-300 text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            {sec.mode === 'live' ? <Video className="w-3.5 h-3.5 text-[#e6c473]" /> : <Clock className="w-3.5 h-3.5" />}
                            <span>{sec.mode === 'live' ? 'دخول القاعة الآن' : 'معاينة القاعة'}</span>
                          </button>
                        ) : lec.my_attendance_count > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" /> تم رصد حضورك
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-start">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-start">البرنامج</th>
                <th className="px-4 py-3 text-start">المحاضرة</th>
                <th className="px-4 py-3 text-start">الدخول</th>
                <th className="px-4 py-3 text-start">الخروج</th>
                <th className="px-4 py-3 text-start">المدة</th>
                <th className="px-4 py-3 text-start">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendanceLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    لا توجد سجلات حضور مسجلة لحسابك حتى الآن.
                  </td>
                </tr>
              ) : (
                attendanceLogs.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{a.course_title}</td>
                    <td className="px-4 py-3 text-slate-700">{a.lecture_title}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{fmtDt(a.joined_at)}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-600">{a.left_at ? fmtDt(a.left_at) : 'متصل الآن'}</td>
                    <td className="px-4 py-3 font-mono-num text-slate-700">{fmtMinutes(a.duration_seconds)}</td>
                    <td className="px-4 py-3 text-xs font-bold text-blue-800">
                      {a.attendance_status === 'present' ? 'حاضر' : a.attendance_status === 'partial' ? 'حضور جزئي' : a.attendance_status}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'materials' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {materials.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">لا توجد مرفقات تدريبية متاحة لبرامجك حاليًا.</div>
          ) : (
            materials.map((m) => (
              <div key={`${m.id}_${m.file_url}`} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-950 text-sm">{m.title_ar}</p>
                  <p className="text-xs text-slate-500">
                    {m.course_title}
                    {m.lecture_title ? ` · ${m.lecture_title}` : ''}
                  </p>
                </div>
                <a
                  href={m.file_url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0a192f] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-blue-700" />
                  تحميل الملف
                </a>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'certificates' && (
        <div className="space-y-6">
          {eligibilityList.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0a192f]">متابعة استحقاق الشهادات في البرامج المسجلة</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {eligibilityList.map((el) => (
                  <div key={el.course_id} className="border border-slate-200 rounded-xl p-4 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{el.course_title}</span>
                      <span className={el.eligible ? 'text-emerald-700 font-bold' : el.alreadyIssued ? 'text-blue-700 font-bold' : 'text-amber-700 font-semibold'}>
                        {el.alreadyIssued ? 'صدرت الشهادة ✓' : el.eligible ? 'مستحق للإصدار' : 'قيد استيفاء الشروط'}
                      </span>
                    </div>
                    <p className="text-slate-600 font-mono-num">
                      نسبة الحضور: {el.actualAttendance}% (المطلوب: {el.minAttendance}%) · انتهاء البرنامج: {el.programEnded ? 'تم ✓' : 'مستمر'} · الاختبار: {el.examsOk ? 'مجتاز ✓' : 'غير مكتمل'}
                    </p>
                    {Array.isArray(el.reasons) && el.reasons.length > 0 && !el.alreadyIssued && (
                      <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {el.reasons.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {certificates.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              لم تصدر لك شهادات تدريبية معتمدة حتى الآن. تصدر الشهادة مرة واحدة فور انتهاء البرنامج واستيفاء نسبة الحضور والاختبار.
            </div>
          ) : (
            <div className="space-y-6">
              {certificates.map((cert) => (
                <div key={cert.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
                  <CertificateView cert={cert} qrDataUrl={cert.qrDataUrl || ''} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
