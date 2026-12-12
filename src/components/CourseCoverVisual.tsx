import React from 'react';
import { Code2, Cpu, Globe, GraduationCap, ShieldCheck, Sparkles } from 'lucide-react';
import { SafeImage } from './SafeImage';

export interface CourseCoverVisualProps {
  src?: string | null;
  title: string;
  track?: string;
  hours?: number | string;
  className?: string;
  compact?: boolean;
}

const TRACK_META: Record<string, { label: string; gradient: string }> = {
  cybersecurity: {
    label: 'الأمن السيبراني',
    gradient: 'from-[#0a192f] via-[#102a4c] to-[#0284c7]'
  },
  programming: {
    label: 'البرمجة والتطوير',
    gradient: 'from-[#0a192f] via-[#172554] to-[#1d4ed8]'
  },
  ai: {
    label: 'الذكاء الاصطناعي',
    gradient: 'from-[#0a192f] via-[#1e293b] to-[#0369a1]'
  },
  digital_safety: {
    label: 'السلامة الرقمية',
    gradient: 'from-[#0a192f] via-[#0f2942] to-[#0284c7]'
  },
  digital_transformation: {
    label: 'التحول الرقمي',
    gradient: 'from-[#0a192f] via-[#162a45] to-[#2563eb]'
  },
  anti_cyber_violence: {
    label: 'مكافحة العنف الرقمي',
    gradient: 'from-[#0a192f] via-[#1e293b] to-[#0c4a6e]'
  },
  job_market: {
    label: 'مهارات سوق العمل',
    gradient: 'from-[#0a192f] via-[#1e293b] to-[#1d4ed8]'
  }
};

function renderTrackIcon(track?: string) {
  switch (track) {
    case 'cybersecurity':
    case 'digital_safety':
    case 'anti_cyber_violence':
      return ShieldCheck;
    case 'programming':
      return Code2;
    case 'ai':
      return Cpu;
    case 'digital_transformation':
      return Globe;
    default:
      return GraduationCap;
  }
}

export const CourseCoverVisual: React.FC<CourseCoverVisualProps> = ({
  src,
  title,
  track,
  hours,
  className = '',
  compact = false
}) => {
  const cleanSrc = String(src || '').trim();
  const meta = TRACK_META[String(track || '')] || {
    label: 'برنامج تدريبي معتمد',
    gradient: 'from-[#0a192f] via-[#112645] to-[#0284c7]'
  };
  const Icon = renderTrackIcon(track);

  return (
    <div className={`relative overflow-hidden bg-slate-900 ${className || 'aspect-[16/9]'}`}>
      {cleanSrc ? (
        <>
          <SafeImage
            src={cleanSrc}
            alt={title}
            fallbackTitle={title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a192f]/80 via-[#0a192f]/15 to-transparent pointer-events-none" />
        </>
      ) : (
        <div className={`w-full h-full bg-gradient-to-br ${meta.gradient} flex flex-col justify-between p-4 text-white relative`}>
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle at 80% 20%, rgba(200, 155, 60, 0.45), transparent 45%), linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 22px 22px, 22px 22px'
            }}
          />
          <div className="relative flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
              <Icon className="w-4 h-4 shrink-0" />
              {!compact && <span className="truncate">{meta.label}</span>}
            </span>
            {hours && !compact && (
              <span className="text-[11px] font-mono-num text-sky-200">{hours} ساعة</span>
            )}
          </div>
          {!compact && (
            <div className="relative space-y-1">
              <div className="w-8 h-0.5 bg-amber-400/80 rounded-full" />
              <p className="text-sm font-bold font-display leading-snug line-clamp-2 text-white">{title}</p>
            </div>
          )}
        </div>
      )}
      {!compact && cleanSrc && (
        <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-[11px] text-slate-100 pointer-events-none">
          <span className="inline-flex items-center gap-1 font-semibold text-amber-300 truncate">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">{meta.label}</span>
          </span>
          {hours && <span className="font-mono-num text-sky-200 shrink-0">{hours} ساعة</span>}
        </div>
      )}
    </div>
  );
};
