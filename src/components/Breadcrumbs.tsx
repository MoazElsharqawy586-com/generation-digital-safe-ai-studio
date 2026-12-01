import React from 'react';
import { ChevronLeft, ChevronRight, Home } from 'lucide-react';
import { useApp } from '../context/AppContext';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export const Breadcrumbs: React.FC<{ items: BreadcrumbItem[]; variant?: 'dark' | 'light' }> = ({
  items,
  variant = 'dark'
}) => {
  const { lang, navigate, t } = useApp();
  const Sep = lang === 'ar' ? ChevronLeft : ChevronRight;
  const linkColor = variant === 'dark' ? 'text-cyan-300 hover:text-white' : 'text-blue-700 hover:text-blue-900';
  const currentColor = variant === 'dark' ? 'text-slate-200' : 'text-slate-700';
  const sepColor = variant === 'dark' ? 'text-slate-500' : 'text-slate-400';

  return (
    <nav aria-label={t('مسار التنقل', 'Breadcrumb')} className="text-xs font-medium">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li className="inline-flex items-center">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className={`inline-flex items-center gap-1 transition-colors ${linkColor}`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>{t('الرئيسية', 'Home')}</span>
          </a>
        </li>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
              <Sep className={`w-3.5 h-3.5 ${sepColor}`} aria-hidden="true" />
              {item.to && !isLast ? (
                <a
                  href={item.to}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(item.to!);
                  }}
                  className={`transition-colors ${linkColor}`}
                >
                  {item.label}
                </a>
              ) : (
                <span className={currentColor} aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
