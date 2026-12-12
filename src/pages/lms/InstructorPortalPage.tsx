import React, { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, Home, LogOut, QrCode } from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';

export const InstructorPortalPage: React.FC = () => {
  const { user, navigate, logout } = useApp();
  const [data, setData] = useState<any>(null);
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [qrSession, setQrSession] = useState<any>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    apiFetch('/api/lms/instructor/dashboard')
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'غير مصرح بالدخول لبوابة المدرب');
        setData(d);
      })
      .catch((e) => setErr(e?.message || 'غير مصرح'))
      .finally(() => setLoading(false));
  }, [user]);

  const openCourse = async (id: number) => {
    const res = await apiFetch(`/api/lms/admin/courses/${id}/full`);
    if (res.ok) setSelectedCourse(await res.json());
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <GraduationCap className="w-10 h-10 text-blue-700 mx-auto" />
          <h1 className="text-xl font-bold font-display">بوابة المدربين والمحاضرين</h1>
          <p className="text-sm text-slate-600">سجل الدخول بحساب المدرب المعتمد للوصول إلى الدورات المسندة.</p>
          <button type="button" onClick={() => navigate('/login')} className="w-full py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold">
            تسجيل الدخول
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#0a192f] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate('/')} className="p-2 rounded-lg hover:bg-white/10">
              <Home className="w-4 h-4 text-cyan-300" />
            </button>
            <div>
              <p className="text-sm font-bold font-display">بوابة المدرب — أكاديمية جيل رقمي آمن</p>
              <p className="text-[11px] text-slate-400">{data?.instructor?.full_name || user.name}</p>
            </div>
          </div>
          <button type="button" onClick={logout} className="px-3 py-1.5 text-xs font-semibold bg-rose-600 rounded-lg inline-flex items-center gap-1">
            <LogOut className="w-3.5 h-3.5" /> خروج
          </button>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">جارٍ التحميل...</div>
        ) : err ? (
          <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center text-sm text-rose-700">{err}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(data?.courses || []).map((c: any) => (
                <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h2 className="font-bold text-slate-950 font-display">{c.title_ar}</h2>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {c.enrollments_count ?? 0} متدرب · {c.lessons_count ?? 0} دروس · {c.exams_count ?? 0} اختبارات
                  </p>
                  <button
                    type="button"
                    onClick={() => openCourse(c.id)}
                    className="w-full py-2 bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> إدارة القاعة والمتدربين
                  </button>
                </div>
              ))}
            </div>

            {selectedCourse && (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <h3 className="text-base font-bold text-slate-950 font-display">{selectedCourse.course.title_ar}</h3>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch(`/api/lms/admin/courses/${selectedCourse.course.id}/attendance-sessions`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ title_ar: `جلسة حضور ${new Date().toISOString().slice(0, 10)}` })
                      });
                      if (res.ok) setQrSession(await res.json());
                    }}
                    className="px-4 py-2 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4" /> توليد QR حضور فوري
                  </button>
                </div>
                {qrSession && (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between">
                    <div>
                      <p className="font-bold text-blue-950">{qrSession.title_ar}</p>
                      <p className="font-mono-num text-blue-700 font-bold text-base">{qrSession.qr_token}</p>
                    </div>
                    {qrSession.qrDataUrl && <img src={qrSession.qrDataUrl} alt="QR" className="w-24 h-24 rounded-lg border border-blue-200" />}
                  </div>
                )}
                <p className="font-bold text-slate-800">المتدربون المقيدون ({selectedCourse.enrollments?.length || 0})</p>
                <div className="divide-y divide-slate-100">
                  {(selectedCourse.enrollments || []).map((e: any) => (
                    <div key={e.id} className="py-2 flex items-center justify-between">
                      <span className="font-semibold">{e.full_name} ({e.trainee_number})</span>
                      <span className="font-mono-num text-slate-500">تقدم {Math.round(e.progress_percent || 0)}% · حضور {Math.round(e.attendance_percent || 0)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
