import React, { useEffect, useState } from 'react';
import { Award, Bell, BookOpen, CheckCircle2, ClipboardList, FileCheck2, KeyRound, Save } from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';
import { StudentPortalShell } from './StudentPortalLayout';

export const StudentDashboardHome: React.FC = () => {
  const { navigate } = useApp();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/lms/student/dashboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d));
  }, []);

  return (
    <StudentPortalShell title="لوحة المتدرب — الرئيسية">
      {!data ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">جارٍ تحميل لوحة المتدرب...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'الدورات المسجلة', val: data.enrollments?.length || 0, icon: BookOpen, path: '/student-portal/courses' },
              { label: 'الاختبارات المتاحة', val: data.upcomingExams?.length || 0, icon: FileCheck2, path: '/student-portal/exams' },
              { label: 'الواجبات', val: data.pendingAssignments?.length || 0, icon: ClipboardList, path: '/student-portal/assignments' },
              { label: 'الشهادات المعتمدة', val: data.certificatesCount || 0, icon: Award, path: '/student-portal/certificates' }
            ].map((k, idx) => {
              const Icon = k.icon;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => navigate(k.path)}
                  className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-4 text-start transition-colors"
                >
                  <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                    <span>{k.label}</span>
                    <Icon className="w-4 h-4 text-blue-700" />
                  </div>
                  <p className="text-2xl font-extrabold font-mono-num text-slate-950">{k.val}</p>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950 font-display">دوراتي النشطة</h2>
              <button type="button" onClick={() => navigate('/student-portal/courses')} className="text-xs font-semibold text-blue-700 hover:underline">
                عرض الكل
              </button>
            </div>
            {(data.enrollments || []).length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد دورات نشطة حاليًا.</p>
            ) : (
              <div className="space-y-3">
                {data.enrollments.map((enr: any) => (
                  <div key={enr.id} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900 text-sm">{enr.title_ar}</p>
                      <p className="text-xs text-slate-500 font-mono-num">التقدم: {Math.round(enr.progress_percent || 0)}% · الحضور: {Math.round(enr.attendance_percent || 0)}%</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/student-portal/courses/${enr.course_id}`)}
                      className="px-4 py-2 bg-[#0a192f] text-white rounded-xl text-xs font-semibold"
                    >
                      متابعة
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(data.announcements || []).length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-950 font-display">أحدث التعميمات التدريبية</h2>
              {data.announcements.map((a: any) => (
                <div key={a.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                  <p className="font-bold text-slate-900">{a.title_ar} {a.course_title ? `— ${a.course_title}` : ''}</p>
                  <p className="text-slate-600">{a.body_ar}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </StudentPortalShell>
  );
};

export const StudentAllExamsPage: React.FC = () => {
  const { navigate } = useApp();
  const [exams, setExams] = useState<any[]>([]);
  useEffect(() => {
    apiFetch('/api/lms/student/exams')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setExams(Array.isArray(d) ? d : []));
  }, []);

  return (
    <StudentPortalShell title="الاختبارات والتقييمات">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h1 className="text-lg font-bold text-slate-950 font-display">جميع الاختبارات</h1>
        {exams.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد اختبارات متاحة في دوراتك حاليًا.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {exams.map((ex) => (
              <div key={ex.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900 text-sm">{ex.title_ar}</p>
                  <p className="text-slate-500">{ex.course_title} · <span className="font-mono-num">{ex.duration_minutes} دقيقة</span></p>
                </div>
                <div className="flex items-center gap-3">
                  {ex.last_percentage !== null && ex.last_percentage !== undefined && (
                    <span className="font-mono-num font-bold text-blue-700">{ex.last_percentage}%</span>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/student-portal/courses/${ex.course_id}`)}
                    className="px-3.5 py-2 bg-[#0a192f] text-white rounded-xl font-semibold"
                  >
                    فتح الاختبار
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
};

export const StudentAllAssignmentsPage: React.FC = () => {
  const { navigate } = useApp();
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    apiFetch('/api/lms/student/assignments')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setList(Array.isArray(d) ? d : []));
  }, []);

  return (
    <StudentPortalShell title="الواجبات والمهام العملية">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h1 className="text-lg font-bold text-slate-950 font-display">الواجبات والمشروعات العملية</h1>
        {list.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد واجبات مطلوبة حاليًا.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {list.map((a) => (
              <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900 text-sm">{a.title_ar}</p>
                  <p className="text-slate-500">{a.course_title} · الدرجة العظمى: {a.max_score}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-blue-700">{a.submission_status || 'لم يُسلم'}</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/student-portal/courses/${a.course_id}`)}
                    className="px-3.5 py-2 bg-[#0a192f] text-white rounded-xl font-semibold"
                  >
                    تسليم / عرض
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
};

export const StudentCertificatesPage: React.FC = () => {
  const [certs, setCerts] = useState<any[]>([]);
  useEffect(() => {
    apiFetch('/api/lms/student/certificates')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setCerts(Array.isArray(d) ? d : []));
  }, []);

  return (
    <StudentPortalShell title="شهاداتي المعتمدة">
      <div className="space-y-4">
        <h1 className="text-lg font-bold text-slate-950 font-display">الشهادات الموثقة الصادرة ({certs.length})</h1>
        {certs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
            لم تُصدر شهادات تدريبية لهذا الحساب بعد.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certs.map((c) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-slate-950 text-sm">{c.course_title}</p>
                  <p className="font-mono-num text-blue-700 font-bold">{c.certificate_number}</p>
                  <p className="text-slate-500">تاريخ الإصدار: {c.issue_date} · التقدير: {c.grade_ar || 'اجتياز معتمد'}</p>
                </div>
                {c.qrDataUrl && <img src={c.qrDataUrl} alt="QR" className="w-20 h-20 rounded-xl border border-slate-200" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
};

export const StudentNotificationsPage: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const load = () => {
    apiFetch('/api/lms/student/notifications')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setItems(Array.isArray(d) ? d : []));
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <StudentPortalShell title="الإشعارات والتنبيهات">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h1 className="text-lg font-bold text-slate-950 font-display flex items-center gap-2">
          <Bell className="w-5 h-5 text-blue-700" />
          <span>الإشعارات ({items.length})</span>
        </h1>
        {items.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد إشعارات جديدة.</p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {items.map((n) => (
              <div
                key={n.id}
                onClick={async () => {
                  if (!n.is_read) {
                    await apiFetch(`/api/lms/student/notifications/${n.id}/read`, { method: 'PATCH' });
                    load();
                  }
                }}
                className={`p-4 rounded-xl border cursor-pointer ${
                  n.is_read ? 'bg-white border-slate-200' : 'bg-blue-50/60 border-blue-200'
                }`}
              >
                <p className="font-bold text-slate-900">{n.title_ar}</p>
                <p className="text-slate-600 mt-1">{n.message_ar}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
};

export const StudentProfilePage: React.FC = () => {
  const [form, setForm] = useState({ full_name: '', phone: '', whatsapp: '', governorate: '', qualification: '', organization: '', specialization: '' });
  const [pwd, setPwd] = useState({ current_password: '', new_password: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    apiFetch('/api/lms/student/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.trainee) {
          setForm({
            full_name: d.trainee.full_name || '',
            phone: d.trainee.phone || '',
            whatsapp: d.trainee.whatsapp || '',
            governorate: d.trainee.governorate || '',
            qualification: d.trainee.qualification || '',
            organization: d.trainee.organization || '',
            specialization: d.trainee.specialization || ''
          });
        } else if (d?.user) {
          setForm((prev) => ({ ...prev, full_name: d.user.name || '' }));
        }
      });
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const res = await apiFetch('/api/lms/student/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    if (res.ok) setMsg('تم حفظ بيانات الملف الشخصي بنجاح ✓');
  };

  const changePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const res = await apiFetch('/api/lms/student/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pwd)
    });
    const d = await res.json();
    if (res.ok) {
      setMsg(d.message);
      setPwd({ current_password: '', new_password: '' });
    } else {
      setErr(d.error || 'تعذر تغيير كلمة المرور');
    }
  };

  return (
    <StudentPortalShell title="الملف الشخصي للمتدرب">
      <div className="space-y-6 text-xs">
        {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-semibold flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{msg}</div>}
        {err && <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-semibold">{err}</div>}

        <form onSubmit={saveProfile} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-950 font-display">البيانات الشخصية والأكاديمية</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input placeholder="الاسم الكامل" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input placeholder="رقم الهاتف" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input placeholder="واتساب" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input placeholder="المحافظة" value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input placeholder="المؤهل" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input placeholder="الجهة / الجامعة" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
          </div>
          <button type="submit" className="px-5 py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center gap-1.5">
            <Save className="w-4 h-4" /> حفظ التعديلات
          </button>
        </form>

        <form onSubmit={changePwd} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-950 font-display flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-blue-700" /> تغيير كلمة المرور
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required type="password" placeholder="كلمة المرور الحالية" value={pwd.current_password} onChange={(e) => setPwd({ ...pwd, current_password: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
            <input required type="password" minLength={8} placeholder="كلمة المرور الجديدة (8+ أحرف)" value={pwd.new_password} onChange={(e) => setPwd({ ...pwd, new_password: e.target.value })} className="px-3 py-2.5 border border-slate-300 rounded-xl" />
          </div>
          <button type="submit" className="px-5 py-2.5 bg-[#0a192f] text-white rounded-xl font-semibold">تحديث كلمة المرور</button>
        </form>
      </div>
    </StudentPortalShell>
  );
};
