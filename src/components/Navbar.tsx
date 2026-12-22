import React, { useState } from 'react';
import { Globe, LogIn, Menu, Shield, UserCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from './SafeImage';

export const Navbar: React.FC = () => {
  const { lang, setLang, t, currentPath, navigate, settings, user } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = t(settings.site_name_ar || 'جيل رقمي آمن', settings.site_name_en || 'Safe Digital Generation');
  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  const primaryLinks = [
    { label: t('الرئيسية', 'Home'), path: '/' },
    { label: t('عن المبادرة', 'About'), path: '/about' },
    { label: t('الأكاديمية الرقمية', 'Academy'), path: '/courses' },
    { label: t('الذكاء الاصطناعي الآمن', 'Safe AI'), path: '/safe-ai' },
    { label: t('الشهادات والإنجازات', 'Achievements'), path: '/achievements' },
    { label: t('المركز الإعلامي', 'Media'), path: '/news-and-events' },
    { label: t('تواصل معنا', 'Contact'), path: '/contact' }
  ];

  const isLinkActive = (path: string) => {
    if (path === '/') return currentPath === '/';
    if (path === '/about') return ['/about', '/goals', '/leadership', '/org-structure', '/committees'].some((p) => currentPath === p || currentPath.startsWith('/committees/'));
    if (path === '/courses') return ['/courses', '/trainings', '/student-portal'].some((p) => currentPath.startsWith(p));
    if (path === '/achievements') return ['/achievements', '/certificates-2026', '/verify-certificate', '/verify'].some((p) => currentPath.startsWith(p));
    if (path === '/news-and-events') return ['/news-and-events', '/news', '/events', '/gallery', '/library'].some((p) => currentPath.startsWith(p));
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };

  const navClick = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      setMobileOpen(false);
      navigate(path);
    }
  };

  const portalPath = user ? (user.adminRole ? '/admin' : '/member') : '/login';

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Wordmark */}
        <a
          href="/"
          onClick={navClick('/')}
          className="flex items-center gap-2.5 text-[#0B2545] font-display font-extrabold text-base sm:text-lg tracking-tight whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#13A89E]"
        >
          <SafeImage
            src={logoUrl}
            alt={brandName}
            width={36}
            height={36}
            loading="eager"
            className="w-9 h-9 rounded-lg object-contain border border-gray-200 bg-white p-0.5 shrink-0"
          />
          <span>{brandName}</span>
        </a>

        {/* Desktop Primary Navigation (all crawlable <a href>) */}
        <nav
          className="hidden xl:flex items-center gap-5 text-[13px] font-semibold text-slate-700"
          aria-label={t('القائمة الرئيسية', 'Main Navigation')}
        >
          {primaryLinks.map((item) => {
            const active = isLinkActive(item.path);
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={navClick(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 ${
                  active
                    ? 'border-[#13A89E] text-[#0B2545] font-bold'
                    : 'border-transparent hover:text-[#0B2545] hover:border-[#13A89E]/50'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Actions Zone */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#0B2545] hover:bg-[#F3F4F6] border border-gray-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            aria-label={t('تغيير اللغة إلى الإنجليزية', 'Switch language to Arabic')}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          <a
            href={portalPath}
            onClick={navClick(portalPath)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2545] border border-gray-200 hover:border-[#13A89E] hover:bg-[#F3F4F6] rounded-lg transition-colors whitespace-nowrap shrink-0"
            aria-label={user ? (user.adminRole ? t('لوحة الإدارة', 'Admin') : t('بوابة العضو', 'Portal')) : t('تسجيل الدخول', 'Login')}
          >
            {user ? (
              user.adminRole ? <Shield className="w-3.5 h-3.5 text-[#13A89E]" aria-hidden="true" /> : <UserCheck className="w-3.5 h-3.5 text-[#13A89E]" aria-hidden="true" />
            ) : (
              <LogIn className="w-3.5 h-3.5 text-[#13A89E]" aria-hidden="true" />
            )}
            <span>{user ? (user.adminRole ? t('الإدارة', 'Admin') : t('حسابي', 'Portal')) : t('دخول', 'Login')}</span>
          </a>

          <a
            href="/join"
            onClick={navClick('/join')}
            className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2545] hover:bg-[#13315C] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {t('انضم للمبادرة', 'Join Initiative')}
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="xl:hidden p-2 text-[#0B2545] hover:bg-[#F3F4F6] rounded-lg border border-gray-200"
            aria-label={t('فتح القائمة', 'Toggle Menu')}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Drawer */}
      {mobileOpen && (
        <nav
          aria-label={t('القائمة الجانبية', 'Mobile Navigation')}
          className="xl:hidden border-t border-gray-200 bg-white px-4 py-4 space-y-3 max-h-[80vh] overflow-y-auto shadow-lg"
        >
          <div className="flex flex-wrap gap-2">
            <a
              href="/join"
              onClick={navClick('/join')}
              className="flex-1 px-4 py-2.5 text-sm font-bold text-white bg-[#0B2545] hover:bg-[#13315C] rounded-lg text-center"
            >
              {t('انضم للمبادرة', 'Join Initiative')}
            </a>
            <a
              href={portalPath}
              onClick={navClick(portalPath)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#0B2545] border border-gray-300 rounded-lg"
            >
              <LogIn className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
              <span>{user ? (user.adminRole ? t('لوحة الإدارة', 'Admin') : t('بوابة العضو', 'Portal')) : t('دخول', 'Login')}</span>
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
            {primaryLinks.map((item) => {
              const active = isLinkActive(item.path);
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={navClick(item.path)}
                  className={`block px-3.5 py-2.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-[#13A89E] bg-[#13A89E]/10 text-[#0B2545] font-bold'
                      : 'border-gray-100 bg-[#F3F4F6]/60 text-slate-800 hover:border-gray-300'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            {[
              ['/committees', t('اللجان وفرق العمل (13)', 'Committees (13)')],
              ['/goals', t('الأهداف الاستراتيجية', 'Strategic Goals')],
              ['/verify-certificate', t('التحقق من الشهادات', 'Verify Certificate')],
              ['/trainers/join', t('انضم كمدرب معتمد', 'Certified Trainers')]
            ].map(([p, label]) => (
              <a
                key={p}
                href={p}
                onClick={navClick(p)}
                className="block px-3.5 py-2.5 rounded-lg border border-gray-100 text-slate-700 hover:bg-[#F3F4F6]"
              >
                {label}
              </a>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
};
