import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  Megaphone,
  PlayCircle,
  QrCode,
  Star,
  Upload
} from 'lucide-react';
import { apiFetch } from '../../lib/authFetch';
import { useApp } from '../../context/AppContext';
import { StudentPortalShell } from './StudentPortalLayout';

export const StudentCourseDetailsPage: React.FC<{ courseId: number }> = ({ courseId }) => {
  const { navigate } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'lessons' | 'exams' | 'assignments' | 'attendance' | 'announcements' | 'evaluate'>('lessons');
  const [activeLesson, setActiveLesson] = useState<any>(null);

  // Exam state
  const [examSession, setExamSession] = useState<any>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [examResult, setExamResult] = useState<any>(null);
  const [examErr, setExamErr] = useState('');

  // Assignment submit state
  const [submittingAssId, setSubmittingAssId] = useState<number | null>(null);
  const [assAnswer, setAssAnswer] = useState('');
  const [assFile, setAssFile] = useState<{ url: string; name: string } | null>(null);

  // Attendance QR check-in
  const [qrInput, setQrInput] = useState('');
  const [attMsg, setAttMsg] = useState('');

  // Evaluation
  const [evalForm, setEvalForm] = useState({ rating: 5, instructor_rating: 5, content_rating: 5, feedback_ar: '' });
  const [evalSaved, setEvalSaved] = useState('');

  const load = async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await apiFetch(`/api/lms/student/courses/${courseId}`);
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'تعذر فتح غرفة الدورة');
      } else {
        setData(d);
        if (!activeLesson && d.modules?.[0]?.lessons?.[0]) {
          setActiveLesson(d.modules[0].lessons[0]);
        }
        if (d.evaluation) {
          setEvalForm({
            rating: d.evaluation.rating,
            instructor_rating: d.evaluation.instructor_rating,
            content_rating: d.evaluation.content_rating,
            feedback_ar: d.evaluation.feedback_ar || ''
          });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [courseId]);

  const markLessonComplete = async (lessonId: number) => {
    const res = await apiFetch(`/api/lms/student/courses/${courseId}/lessons/${lessonId}/complete`, { method: 'POST' });
    if (res.ok) await load();
  };

  const startExam = async (examId: number) => {
    setExamResult(null);
    setExamErr('');
    const res = await apiFetch(`/api/lms/student/exams/${examId}/start`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      setExamErr(d.error || 'تعذر بدء الاختبار');
      return;
    }
    setExamSession(d);
    setExamAnswers({});
  };

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examSession) return;
    const res = await apiFetch(`/api/lms/student/exams/${examSession.exam.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attempt_id: examSession.attempt.id, answers: examAnswers })
    });
    const d = await res.json();
    if (res.ok) {
      setExamResult(d);
      setExamSession(null);
      await load();
    }
  };

  const uploadAssFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/lms/public/upload', { method: 'POST', body: fd });
    const d = await res.json();
    if (res.ok && d.url) setAssFile({ url: d.url, name: d.file_name || file.name });
  };

  const submitAssignment = async (assignmentId: number) => {
    const res = await apiFetch(`/api/lms/student/assignments/${assignmentId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer_text: assAnswer, file_url: assFile?.url || '', file_name: assFile?.name || '' })
    });
    if (res.ok) {
      setSubmittingAssId(null);
      setAssAnswer('');
      setAssFile(null);
      await load();
    }
  };

  const checkinQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttMsg('');
    const res = await apiFetch('/api/lms/student/attendance/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: qrInput })
    });
    const d = await res.json();
    setAttMsg(d.message || d.error || '');
    if (res.ok) {
      setQrInput('');
      await load();
    }
  };

  const saveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch(`/api/lms/student/courses/${courseId}/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evalForm)
    });
    if (res.ok) {
      setEvalSaved('تم حفظ تقييمك للدورة التدريبية بنجاح ✓');
      await load();
    }
  };

  return (
    <StudentPortalShell title={data?.course?.title_ar || 'القاعة التدريبية'}>
      {loading && !data ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">جارٍ تحميل القاعة التدريبية...</div>
      ) : err ? (
        <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-rose-700 font-semibold">{err}</p>
          <button type="button" onClick={() => navigate('/student-portal/courses')} className="px-4 py-2 bg-[#0a192f] text-white rounded-xl text-xs font-semibold">
            العودة إلى دوراتي
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-950 font-display">{data.course.title_ar}</h1>
              <p className="text-xs text-slate-500 mt-1">
                نسبة الإنجاز: <strong className="font-mono-num text-blue-700">{Math.round(data.enrollment.progress_percent || 0)}%</strong> · الحضور:{' '}
                <strong className="font-mono-num text-emerald-700">{Math.round(data.enrollment.attendance_percent || 0)}%</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['lessons', 'المحتوى والدروس', BookOpen],
                  ['exams', `الاختبارات (${data.exams?.length || 0})`, FileCheck2],
                  ['assignments', `الواجبات (${data.assignments?.length || 0})`, ClipboardList],
                  ['attendance', 'الحضور QR', QrCode],
                  ['announcements', 'الإعلانات', Megaphone],
                  ['evaluate', 'تقييم الدورة', Star]
                ] as const
              ).map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`px-3 py-2 rounded-xl font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    tab === k ? 'bg-[#0a192f] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {tab === 'lessons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 space-y-3">
                {(data.modules || []).length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 text-xs text-slate-500">لم تُضف وحدات دراسية بعد.</div>
                ) : (
                  data.modules.map((mod: any, idx: number) => (
                    <div key={mod.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-900">
                        {idx + 1}. {mod.title_ar}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {(mod.lessons || []).map((ls: any) => {
                          const isSelected = activeLesson?.id === ls.id;
                          const done = ls.progress?.is_completed === 1;
                          return (
                            <button
                              key={ls.id}
                              type="button"
                              onClick={() => setActiveLesson(ls)}
                              className={`w-full text-start px-4 py-3 text-xs flex items-center justify-between gap-2 transition-colors ${
                                isSelected ? 'bg-blue-50 text-blue-900 font-bold' : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {done ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <PlayCircle className="w-4 h-4 text-blue-600 shrink-0" />}
                                <span className="truncate">{ls.title_ar}</span>
                              </span>
                              <span className="font-mono-num text-[11px] text-slate-400 shrink-0">{ls.duration_minutes}د</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                {activeLesson ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <h2 className="text-lg font-bold text-slate-950 font-display">{activeLesson.title_ar}</h2>
                      <button
                        type="button"
                        onClick={() => markLessonComplete(activeLesson.id)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                          activeLesson.progress?.is_completed === 1
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-blue-700 hover:bg-blue-800 text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{activeLesson.progress?.is_completed === 1 ? 'مكتمل ✓' : 'تحديد الدرس كمكتمل'}</span>
                      </button>
                    </div>
                    {activeLesson.video_url && (
                      <div className="p-4 bg-slate-950 text-white rounded-xl flex items-center justify-between gap-3 text-xs">
                        <span>رابط الفيديو / المحاضرة المسجلة:</span>
                        <a href={activeLesson.video_url} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-blue-600 rounded-lg font-semibold">
                          تشغيل الفيديو
                        </a>
                      </div>
                    )}
                    {activeLesson.meeting_url && (
                      <div className="p-4 bg-cyan-50 border border-cyan-200 rounded-xl flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-cyan-950">جلسة مباشرة مجدولة {activeLesson.scheduled_at ? `(${activeLesson.scheduled_at})` : ''}</span>
                        <a href={activeLesson.meeting_url} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 bg-cyan-700 text-white rounded-lg font-semibold">
                          انضمام للبث
                        </a>
                      </div>
                    )}
                    <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {activeLesson.content_ar || activeLesson.summary_ar || 'لا يوجد نص إضافي لهذا الدرس.'}
                    </div>
                    {(activeLesson.attachments || []).length > 0 && (
                      <div className="pt-4 border-t border-slate-100 space-y-2">
                        <p className="text-xs font-bold text-slate-900">المرفقات والملفات التعليمية</p>
                        {activeLesson.attachments.map((att: any) => (
                          <a
                            key={att.id}
                            href={att.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between p-3 border border-slate-200 rounded-xl text-xs hover:border-blue-400"
                          >
                            <span className="font-semibold">{att.title_ar || att.file_name}</span>
                            <Download className="w-4 h-4 text-blue-700" />
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500 text-center py-12">اختر درسًا من القائمة لعرض محتواه.</p>
                )}
              </div>
            </div>
          )}

          {tab === 'exams' && (
            <div className="space-y-4">
              {examErr && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700">
                  {examErr}
                </div>
              )}
              {examResult && (
                <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl text-sm space-y-1">
                  <p className="font-bold text-emerald-900">تم تسليم الاختبار بنجاح ✓</p>
                  <p>
                    الدرجة: <strong className="font-mono-num">{examResult.total_score} / {examResult.max_score}</strong> ({examResult.percentage}%) —{' '}
                    <strong>{examResult.passed ? 'ناجح' : examResult.status === 'submitted' ? 'قيد التصحيح اليدوي' : 'لم يحقق درجة النجاح'}</strong>
                  </p>
                </div>
              )}

              {examSession ? (
                <form onSubmit={submitExam} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-lg font-bold font-display">{examSession.exam.title_ar}</h2>
                    <span className="text-xs font-mono-num text-blue-700 font-bold">المدة: {examSession.exam.duration_minutes} دقيقة</span>
                  </div>
                  {examSession.questions.map((q: any, idx: number) => {
                    let opts: string[] = [];
                    try {
                      opts = JSON.parse(q.options_json || '[]');
                    } catch {
                      opts = [];
                    }
                    if (q.question_type === 'true_false' && opts.length === 0) opts = ['صح', 'خطأ'];
                    return (
                      <div key={q.id} className="p-4 border border-slate-200 rounded-xl space-y-3 text-sm">
                        <p className="font-bold text-slate-900">
                          <span className="font-mono-num text-blue-700 me-2">{idx + 1}.</span>
                          {q.question_text} <span className="text-xs text-slate-400 font-mono-num">({q.points} درجة)</span>
                        </p>
                        {q.question_type === 'mcq' || q.question_type === 'true_false' ? (
                          <div className="space-y-2">
                            {opts.map((opt, oi) => (
                              <label key={oi} className="flex items-center gap-2 cursor-pointer text-xs sm:text-sm">
                                <input
                                  type="radio"
                                  name={`q_${q.id}`}
                                  required
                                  checked={examAnswers[q.id] === opt}
                                  onChange={() => setExamAnswers({ ...examAnswers, [q.id]: opt })}
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <textarea
                            rows={3}
                            required
                            value={examAnswers[q.id] || ''}
                            onChange={(e) => setExamAnswers({ ...examAnswers, [q.id]: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setExamSession(null)} className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold">
                      إلغاء
                    </button>
                    <button type="submit" className="px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-semibold">
                      تسليم الإجابات
                    </button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(data.exams || []).map((ex: any) => (
                    <div key={ex.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <h3 className="font-bold text-slate-950">{ex.title_ar}</h3>
                      <p className="text-xs text-slate-500 font-mono-num">
                        المدة: {ex.duration_minutes} د · النجاح: {ex.pass_score}% · المحاولات: {ex.attempts?.length || 0} / {ex.max_attempts}
                      </p>
                      {ex.attempts?.[0] && (
                        <p className="text-xs font-semibold text-blue-700 font-mono-num">
                          آخر نتيجة: {ex.attempts[0].percentage}% ({ex.attempts[0].passed ? 'ناجح ✓' : ex.attempts[0].status})
                        </p>
                      )}
                      {(ex.attempts?.length || 0) < ex.max_attempts && (
                        <button
                          type="button"
                          onClick={() => startExam(ex.id)}
                          className="px-4 py-2 bg-[#0a192f] hover:bg-blue-800 text-white rounded-xl text-xs font-semibold"
                        >
                          بدء الاختبار الآن
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'assignments' && (
            <div className="space-y-4">
              {(data.assignments || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-950">{a.title_ar}</h3>
                    <span className="text-xs font-mono-num text-slate-500">الدرجة العظمى: {a.max_score}</span>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-line">{a.description_ar || a.instructions_ar}</p>
                  {a.submission && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                      <p className="font-bold text-blue-800">حالة التسليم: {a.submission.status}</p>
                      {a.submission.score !== null && a.submission.score !== undefined && (
                        <p className="font-mono-num text-emerald-700 font-bold">الدرجة: {a.submission.score} / {a.max_score}</p>
                      )}
                      {a.submission.feedback_ar && <p className="text-slate-600">ملاحظة المدرب: {a.submission.feedback_ar}</p>}
                    </div>
                  )}
                  {submittingAssId === a.id ? (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <textarea rows={3} placeholder="اكتب إجابتك هنا..." value={assAnswer} onChange={(e) => setAssAnswer(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs" />
                      <label className="inline-flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-xl cursor-pointer text-xs">
                        <Upload className="w-4 h-4 text-blue-700" />
                        <span>{assFile ? `تم إرفاق: ${assFile.name}` : 'رفع ملف الحل (اختياري)'}</span>
                        <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAssFile(e.target.files[0])} />
                      </label>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => submitAssignment(a.id)} className="px-4 py-2 bg-blue-700 text-white rounded-xl text-xs font-semibold">إرسال الحل</button>
                        <button type="button" onClick={() => setSubmittingAssId(null)} className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold">إلغاء</button>
                      </div>
                    </div>
                  ) : (
                    (!a.submission || a.allow_resubmit === 1) && (
                      <button type="button" onClick={() => setSubmittingAssId(a.id)} className="px-4 py-2 bg-[#0a192f] text-white rounded-xl text-xs font-semibold">
                        {a.submission ? 'تحديث الحل' : 'تسليم الواجب'}
                      </button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'attendance' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
              <form onSubmit={checkinQr} className="flex flex-wrap gap-2 items-center">
                <input
                  required
                  placeholder="أدخل رمز الحضور QR الذي يشاركه المدرب"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-mono-num"
                />
                <button type="submit" className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-sm font-semibold">
                  تسجيل حضوري
                </button>
              </form>
              {attMsg && <p className="text-xs font-bold text-blue-800">{attMsg}</p>}
              <div className="divide-y divide-slate-100 text-xs">
                {(data.attendanceSessions || []).map((s: any) => (
                  <div key={s.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-900">{s.title_ar}</p>
                      <p className="font-mono-num text-slate-500">{s.session_date} · {s.session_mode}</p>
                    </div>
                    <span className={`font-bold ${s.my_status === 'present' ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {s.my_status === 'present' ? 'حاضر ✓' : s.my_status || 'لم يُسجل'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'announcements' && (
            <div className="space-y-3">
              {(data.announcements || []).map((a: any) => (
                <div key={a.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-1">
                  <h3 className="font-bold text-slate-950 text-sm">{a.title_ar}</h3>
                  <p className="text-xs text-slate-600 whitespace-pre-line">{a.body_ar}</p>
                  <p className="text-[11px] text-slate-400 font-mono-num">{a.author_name} · {String(a.created_at || '').slice(0, 16)}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'evaluate' && (
            <form onSubmit={saveEvaluation} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-sm">
              <h2 className="font-bold text-slate-950 font-display">تقييم الدورة التدريبية والمدرب</h2>
              {evalSaved && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">{evalSaved}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">التقييم العام (1-5)</label>
                  <input type="number" min={1} max={5} value={evalForm.rating} onChange={(e) => setEvalForm({ ...evalForm, rating: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">تقييم المدرب (1-5)</label>
                  <input type="number" min={1} max={5} value={evalForm.instructor_rating} onChange={(e) => setEvalForm({ ...evalForm, instructor_rating: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">تقييم المحتوى (1-5)</label>
                  <input type="number" min={1} max={5} value={evalForm.content_rating} onChange={(e) => setEvalForm({ ...evalForm, content_rating: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
              </div>
              <textarea rows={3} placeholder="ملاحظاتك ومقترحاتك..." value={evalForm.feedback_ar} onChange={(e) => setEvalForm({ ...evalForm, feedback_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              <button type="submit" className="px-5 py-2.5 bg-blue-700 text-white rounded-xl text-xs font-semibold">حفظ التقييم</button>
            </form>
          )}
        </div>
      )}
    </StudentPortalShell>
  );
};
