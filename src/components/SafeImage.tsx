import React, { useState } from 'react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackTitle?: string;
}

const SDG_BRAND_LOGO = '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
  loading = 'lazy',
  decoding = 'async',
  ...rest
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#0B2545] text-white p-4 text-center relative overflow-hidden ${className}`}
        role="img"
        aria-label={alt || fallbackTitle || 'مبادرة جيل رقمي آمن'}
      >
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, #13A89E 0%, transparent 55%), radial-gradient(circle at 80% 80%, #13315C 0%, transparent 50%)'
          }}
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col items-center gap-2">
          <img
            src={SDG_BRAND_LOGO}
            alt="شعار مبادرة جيل رقمي آمن"
            width={44}
            height={44}
            className="w-11 h-11 rounded-lg object-contain bg-white p-1 border border-white/20"
            loading="lazy"
          />
          <span className="text-xs font-bold font-display text-white tracking-tight">جيل رقمي آمن</span>
          {fallbackTitle && (
            <span className="text-[11px] font-medium text-slate-200 line-clamp-2 max-w-[220px] leading-snug">
              {fallbackTitle}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || fallbackTitle || 'مبادرة جيل رقمي آمن'}
      referrerPolicy="no-referrer"
      loading={loading}
      decoding={decoding}
      onError={() => setFailed(true)}
      className={className}
      {...rest}
    />
  );
};
