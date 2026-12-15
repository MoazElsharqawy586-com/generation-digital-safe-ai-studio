import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  HelpCircle,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/authFetch';

function fmt(v?: string | null) {
  if (!v) return '—';
  return String(v).replace('T', ' ').slice(0, 16);
}

export const InstructorLiveSection: React.FC<{ selectedCourseId?: number }> = ({ selectedCourseId }) => {
  const { navigate, liveVersion } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    course_id: selectedCourseId ? String(selectedCourseId) : '',
    title_ar: '',
    description_ar: '',
    day_number: '1',
    scheduled_start: '',
    duration_minutes: '60',
    allow_trainee_mic: true,
    allow_trainee_camera: true,
    allow_trainee_screenshare: false,
    allow_all_members: true,
    start_immediately: false
  });

  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [matTitle, setMatTitle] = useState('');
  const [matLectureId, setMatLectureId] = useState('');
  const [activeAttendance, setActiveAttendance] = useState<{ lecture: any; records: any[] } | null>(null);

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrMsg(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setErrMsg('');
    }
  };

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch('/api/academy/instructor/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل بيانات قاعات المحاضر');
      setData(json);
      if ((json.courses || []).length > 0 && !form.course_id) {
        setForm((p) => ({ ...p, course_id: String(selectedCourseId || json.courses[0].id) }));
      }
    } catch (e: any) {
      setErrMsg(e.message);
    } finally {
      setLoading(false);
    }
  }, [form.course_id, selectedCourseId]);

  useEffect(() => {
    loadData();
  }, [loadData, liveVersion]);

  useEffect(() => {
    if (selectedCourseId) {
      setForm((p) => ({ ...p, course_id: String(selectedCourseId) }));
    }
  }, [selectedCourseId]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
        جارٍ تحميل قاعات البث المباشر...
      </div>
    );
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-700';
  const courses = data?.courses || [];
  const lectures = data?.lectures || [];
  const questions = (data?.questions || []).filter((q: any) => !q.is_deleted);
  const materials = data?.materials || [];

  return (
    <div className="space-y-6" dir="rtl">
      {notice && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-sm">{notice}</div>}
      {errMsg && <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 text-sm">{errMsg}</div>}

      {/* Create & Launch Live Lecture */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await apiFetch('/api/academy/lectures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...form,
              course_id: Number(form.course_id),
              day_number: Number(form.day_number || 1),
              duration_minutes: Number(form.duration_minutes || 60)
            })
          });
          const d = await res.json();
          if (!res.ok) {
            flash(d.error || 'تعذر إنشاء المحاضرة', true);
            return;
          }
          setForm((p) => ({ ...p, title_ar: '', description_ar: '', scheduled_start: '', start_immediately: false }));
          flash('تم إنشاء المحاضرة المباشرة وإشعار الأعضاء المسجلين');
          loadData();
        }}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
      >
        <h2 className="text-sm font-bold text-[#0a192f] flex items-center gap-2">
          <Plus className="w-4 h-4 text-blue-700" />
          إنشاء محاضرة مباشرة جديدة
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select required value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })} className={inputCls}>
            <option value="">اختر البرنامج / الدورة...</option>
            {courses.map((c: any) => (
              <option key={c.id} value={c.id}>{c.title_ar}</option>
            ))}
          </select>
          <input type="text" required placeholder="عنوان المحاضرة" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className={inputCls} />
          <input type="number" min={1} max={180} placeholder="رقم اليوم التدريبي" value={form.day_number} onChange={(e) => setForm({ ...form, day_number: e.target.value })} className={inputCls} />
          <input type="datetime-local" value={form.scheduled_start} onChange={(e) => setForm({ ...form, scheduled_start: e.target.value })} className={inputCls} />
          <input type="number" min={10} max={480} placeholder="المدة (بالدقائق)" value={form.duration_minutes} onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })} className={inputCls} />
          <div className="flex flex-wrap gap-2">
            <label className="flex-1 flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.start_immediately} onChange={(e) => setForm({ ...form, start_immediately: e.target.checked })} />
              <span>بث مباشر فوري</span>
            </label>
            <label className="flex-1 flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.allow_trainee_screenshare} onChange={(e) => setForm({ ...form, allow_trainee_screenshare: e.target.checked })} />
              <span>مشاركة الشاشة</span>
            </label>
            <label className="flex-1 flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-blue-800 cursor-pointer">
              <input type="checkbox" checked={form.allow_all_members} onChange={(e) => setForm({ ...form, allow_all_members: e.target.checked })} />
              <span>متاحة لجميع الأعضاء المعتمدين</span>
            </label>
          </div>
        </div>
        <textarea rows={2} placeholder="وصف المحاضرة والمحاور..." value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className={inputCls} />
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-sm font-bold transition-colors">
          حفظ وجدولة المحاضرة
        </button>
      </form>

      {/* Instructor Lectures List */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-[#0a192f] text-sm">قائمة محاضراتك المباشرة ({lectures.length})</h3>
        </div>
        {lectures.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">لم تقم بإنشاء محاضرات مباشرة بعد.</p>
        ) : (
          lectures.map((l: any) => (
            <div key={l.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="font-bold text-slate-950 text-sm">
                  {l.title_ar} {l.day_number ? <span className="text-xs font-normal text-blue-700">· اليوم {l.day_number}</span> : null}
                </p>
                <p className="text-xs text-slate-500 font-mono-num">
                  {l.course_title} · {fmt(l.scheduled_start)} · {l.duration_minutes} د · الحضور: {l.attendance_count || 0} · المشاركات: {l.questions_count || 0}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {l.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/lectures/${l.id}/start`, { method: 'POST' });
                      flash('تم بدء البث المباشر');
                      loadData();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-700 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5" /> بدء البث
                  </button>
                )}
                {l.status === 'live' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/lectures/${l.id}/end`, { method: 'POST' });
                      flash('تم إنهاء المحاضرة وإغلاق الحضور');
                      loadData();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Square className="w-3.5 h-3.5" /> إنهاء
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/academy/room/${l.id}`)}
                  className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold inline-flex items-center gap-1"
                >
                  <Video className="w-3.5 h-3.5 text-[#c89b3c]" /> دخول القاعة ({l.active_participants || 0})
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch(`/api/academy/lectures/${l.id}/attendance`);
                    const d = await res.json();
                    if (res.ok) setActiveAttendance(d);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" /> سجل الحضور
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Unified Questions & Comments Archive for Instructor */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#0a192f] flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#c89b3c]" />
          أسئلة وتعليقات الأعضاء والمتدربين ({questions.length})
        </h3>
        {questions.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد أسئلة أو تعليقات واردة من المحاضرات بعد.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {questions.slice(0, 25).map((q: any) => (
              <div key={q.id} className="py-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-950">
                    {q.sender_name}{' '}
                    {q.participant_identifier ? <span className="font-mono-num text-blue-700">({q.participant_identifier})</span> : null} ·{' '}
                    <span className="font-normal text-slate-500">{q.lecture_title}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className={q.is_answered ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                      {q.is_answered ? 'تم الرد' : 'بانتظار الإجابة'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/academy/comments/${q.id}`, { method: 'DELETE' });
                        flash('تم إخفاء المشاركة من القاعة مع حفظ سجلها بالأرشيف');
                        loadData();
                      }}
                      className="text-rose-600 hover:text-rose-700"
                      title="حذف من القاعة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-800 whitespace-pre-wrap">{q.body}</p>
                {!q.is_answered ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="اكتب الرد..."
                      value={answerDrafts[q.id] || ''}
                      onChange={(e) => setAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                      className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ans = (answerDrafts[q.id] || '').trim();
                        if (!ans) return;
                        await apiFetch(`/api/academy/messages/${q.id}/answer`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ answer_text: ans })
                        });
                        setAnswerDrafts((p) => ({ ...p, [q.id]: '' }));
                        flash('تم حفظ الرد وإضافته للأرشيف');
                        loadData();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold"
                    >
                      إرسال الرد
                    </button>
                  </div>
                ) : (
                  <p className="text-[#0a192f] bg-blue-50 border border-blue-200 rounded-lg p-2">الرد: {q.answer_text}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Materials Upload */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#0a192f] flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-700" />
          مواد ومرفقات المحاضرات ({materials.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select value={matLectureId} onChange={(e) => setMatLectureId(e.target.value)} className={inputCls}>
            <option value="">لكل البرنامج المختار</option>
            {lectures.map((l: any) => (
              <option key={l.id} value={l.id}>{l.title_ar}</option>
            ))}
          </select>
          <input type="text" placeholder="عنوان المادة أو الملف" value={matTitle} onChange={(e) => setMatTitle(e.target.value)} className={inputCls} />
          <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0a192f] text-white text-xs font-bold cursor-pointer">
            <Upload className="w-4 h-4 text-[#c89b3c]" />
            <span>{uploading ? 'جارٍ الرفع...' : 'رفع مرفق PDF / عرض'}</span>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xlsx,.zip,.png,.jpg,.jpeg"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                const cid = Number(form.course_id || courses[0]?.id || 0);
                if (!file || !cid) return;
                setUploading(true);
                try {
                  const fd = new FormData();
                  fd.append('file', file);
                  const upRes = await apiFetch('/api/lms/admin/upload/docs', { method: 'POST', body: fd });
                  const up = await upRes.json();
                  if (!upRes.ok) throw new Error(up.error || 'تعذر رفع الملف');
                  await apiFetch('/api/academy/materials', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      course_id: cid,
                      lecture_id: matLectureId ? Number(matLectureId) : null,
                      title_ar: matTitle || up.file_name,
                      file_url: up.url,
                      file_name: up.file_name,
                      file_type: up.file_type,
                      file_size: up.file_size
                    })
                  });
                  setMatTitle('');
                  setMatLectureId('');
                  flash('تم رفع المادة التدريبية');
                  loadData();
                } catch (err: any) {
                  flash(err.message, true);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>
        </div>

        {materials.length > 0 && (
          <div className="divide-y divide-slate-100 pt-2">
            {materials.map((m: any) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">{m.title_ar} {m.lecture_title ? `· ${m.lecture_title}` : ''}</span>
                <div className="flex items-center gap-3">
                  <a href={m.file_url} target="_blank" rel="noreferrer" className="text-blue-700 font-bold inline-flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" /> تحميل
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/materials/${m.id}`, { method: 'DELETE' });
                      loadData();
                    }}
                    className="text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Attendance Modal */}
      {activeAttendance && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setActiveAttendance(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-950">{activeAttendance.lecture.title_ar}</h3>
                <p className="text-xs text-slate-500">سجل حضور القاعة المباشرة ({activeAttendance.records.length})</p>
              </div>
              <button type="button" onClick={() => setActiveAttendance(null)} className="text-xs font-bold text-slate-500">إغلاق</button>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {activeAttendance.records.length === 0 ? (
                <p className="py-6 text-center text-slate-500">لا توجد سجلات حضور مسجلة لهذه المحاضرة بعد.</p>
              ) : (
                activeAttendance.records.map((r: any) => (
                  <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{r.participant_name}</p>
                      <p className="text-slate-500 font-mono-num">{r.participant_identifier} · دخول: {fmt(r.joined_at)} · مدة: {Math.max(1, Math.round(Number(r.duration_seconds || 0) / 60))} د</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-blue-700 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {r.attendance_status === 'present' ? 'حاضر' : r.attendance_status === 'partial' ? 'جزئي' : r.attendance_status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
