import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, ExternalLink, GraduationCap } from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';
import { StudentPortalShell } from './StudentPortalLayout';
import { CourseCoverVisual } from '../../components/CourseCoverVisual';

export { CourseCoverVisual } from '../../components/CourseCoverVisual';

export const StudentCoursesPage: React.FC = () => {
  const { navigate } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/lms/student/courses')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StudentPortalShell title="دوراتي التدريبية">
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          جارٍ تحميل دوراتك...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-950 font-display">الدورات المقيد بها ({data?.enrollments?.length || 0})</h1>
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-xl"
            >
              تصفح دورات إضافية
            </button>
          </div>

          {(data?.enrollments || []).length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">لست مقيدًا في أي دورة تدريبية بعد.</p>
              <button
                type="button"
                onClick={() => navigate('/courses')}
                className="px-5 py-2.5 bg-[#0a192f] text-white rounded-xl text-xs font-semibold"
              >
                استعراض الدورات المتاحة للتسجيل
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {data.enrollments.map((enr: any) => (
                <div key={enr.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between">
                  <div>
                    <CourseCoverVisual
                      src={enr.cover_image}
                      title={enr.title_ar}
                      track={enr.track}
                      hours={enr.hours}
                      className="aspect-[16/9]"
                    />
                    <div className="p-5 space-y-3">
                      <h2 className="text-base font-bold text-slate-950 font-display">{enr.title_ar}</h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1"><GraduationCap className="w-3.5 h-3.5 text-blue-700" /> {enr.trainer_name}</span>
                        <span className="inline-flex items-center gap-1 font-mono-num"><Clock className="w-3.5 h-3.5" /> {enr.hours} ساعة</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>نسبة التقدم</span>
                          <span className="font-mono-num text-blue-700">{Math.round(enr.progress_percent || 0)}%</span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.min(100, Math.round(enr.progress_percent || 0))}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-xs font-mono-num text-slate-500">الحضور: {Math.round(enr.attendance_percent || 0)}%</span>
                    <div className="flex items-center gap-2">
                      {enr.meeting_url && (
                        <a
                          href={enr.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 text-xs font-semibold border border-cyan-200 bg-cyan-50 text-cyan-800 rounded-lg inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> رابط البث
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/student-portal/courses/${enr.course_id}`)}
                        className="px-4 py-1.5 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-lg inline-flex items-center gap-1"
                      >
                        <BookOpen className="w-3.5 h-3.5" /> دخول القاعة
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(data?.applications || []).length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-950 font-display">سجل طلبات التسجيل التدريبي</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {data.applications.map((app: any) => (
                  <div key={app.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">{app.course_title}</p>
                      <p className="font-mono-num text-slate-500">{app.application_number} · {String(app.created_at || '').slice(0, 10)}</p>
                    </div>
                    <span className="font-semibold text-blue-700">{app.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </StudentPortalShell>
  );
};
