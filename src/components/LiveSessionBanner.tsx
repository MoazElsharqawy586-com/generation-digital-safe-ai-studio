import React, { useCallback, useEffect, useState } from 'react';
import { Radio, Video, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/authFetch';

export const LiveSessionBanner: React.FC = () => {
  const { user, liveVersion, navigate } = useApp();
  const [liveLectures, setLiveLectures] = useState<any[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Record<number, boolean>>({});

  const fetchLive = useCallback(async () => {
    if (!user) {
      setLiveLectures([]);
      return;
    }
    try {
      const res = await apiFetch('/api/academy/my-live-sessions');
      if (!res.ok) return;
      const json = await res.json();
      setLiveLectures(Array.isArray(json.liveLectures) ? json.liveLectures : []);
    } catch {
      // ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    fetchLive();
  }, [fetchLive, liveVersion]);

  const activeSession = liveLectures.find((l) => !dismissedIds[l.id]);
  if (!user || !activeSession) return null;

  return (
    <div
      className="bg-gradient-to-l from-[#0a192f] via-[#13294b] to-[#1e3a8a] text-white border-b border-[#c89b3c]/50 px-3 sm:px-6 py-2.5 shadow-sm"
      dir="rtl"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#c89b3c] text-slate-950 font-bold text-[11px] shrink-0">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            بث مباشر الآن
          </span>
          <div className="min-w-0 truncate">
            <span className="font-bold text-white">{activeSession.title_ar}</span>
            <span className="text-sky-200 ms-2 text-xs hidden sm:inline">
              · {activeSession.course_title} · المحاضر: {activeSession.instructor_name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate(`/academy/room/${activeSession.id}`)}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Video className="w-3.5 h-3.5 text-[#e6c473]" />
            انضم للجلسة المباشرة الآن
          </button>
          <button
            type="button"
            onClick={() => setDismissedIds((p) => ({ ...p, [activeSession.id]: true }))}
            title="إخفاء الإشعار مؤقتاً"
            className="p-1 text-sky-200 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
