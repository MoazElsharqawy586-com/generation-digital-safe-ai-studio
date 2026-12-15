import React from 'react';
import {
  Award,
  Bell,
  BookOpen,
  ClipboardList,
  FileCheck2,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  User,
  Video
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LiveSessionBanner } from '../../components/LiveSessionBanner';

export const StudentPortalShell: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => {
  const { user, currentPath, navigate, logout } = useApp();

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0a192f] text-cyan-300 flex items-center justify-center">
            <GraduationCap className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-950 font-display">بوابة المتدرب — نظام إدارة التعلم LMS</h1>
          <p className="text-sm text-slate-600">يلزم تسجيل الدخول بحسابك لمتابعة الدورات والدروس والاختبارات والشهادات.</p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-sm font-semibold"
            >
              تسجيل الدخول الآن
            </button>
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="w-full py-2.5 border border-slate-300 text-slate-700 rounded-xl text-sm font-semibold"
            >
              تصفح الدورات التدريبية المتاحة
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems = [
    { label: 'الأكاديمية التدريبية', path: '/student-portal/academy', icon: Video },
    { label: 'لوحة المتدرب', path: '/student-portal', icon: LayoutDashboard },
    { label: 'دوراتي التدريبية', path: '/student-portal/courses', icon: BookOpen },
    { label: 'الاختبارات', path: '/student-portal/exams', icon: FileCheck2 },
    { label: 'الواجبات والمهام', path: '/student-portal/assignments', icon: ClipboardList },
    { label: 'شهاداتي المعتمدة', path: '/student-portal/certificates', icon: Award },
    { label: 'الإشعارات', path: '/student-portal/notifications', icon: Bell },
    { label: 'الملف الشخصي', path: '/student-portal/profile', icon: User }
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-[#0a192f] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => navigate('/')} className="p-2 rounded-lg hover:bg-white/10" title="الموقع الرئيسي">
              <Home className="w-4 h-4 text-cyan-300" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate font-display">{title}</p>
              <p className="text-[11px] text-slate-400 truncate">{user.name} · {user.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-700 hover:border-cyan-400 rounded-lg"
            >
              دليل الدورات
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 text-xs font-semibold bg-rose-600/90 hover:bg-rose-600 rounded-lg inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> خروج
            </button>
          </div>
        </div>
      </header>
      <LiveSessionBanner />

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        <aside className="lg:col-span-3">
          <nav className="bg-white border border-slate-200 rounded-2xl p-2 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.path === '/student-portal'
                  ? currentPath === '/student-portal'
                  : currentPath === item.path || currentPath.startsWith(`${item.path}/`);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                    active ? 'bg-[#0a192f] text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-cyan-300' : 'text-blue-700'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>
        <main className="lg:col-span-9 min-w-0">{children}</main>
      </div>
    </div>
  );
};
