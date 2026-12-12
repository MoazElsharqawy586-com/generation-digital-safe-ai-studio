import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Award,
  BookOpen,
  Building2,
  Calendar,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  FolderKanban,
  GraduationCap,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Settings,
  Shield,
  ShieldCheck,
  UserCheck,
  Users
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth, googleProvider } from '../firebase';
import { apiFetch } from '../lib/authFetch';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import { AdminApplicationsTab, AdminMembersTab } from './admin/AdminMembershipSection';
import { AdminCardDesignerSection } from './admin/AdminCardDesignerSection';
import {
  AdminCommitteesTab,
  AdminEventsTab,
  AdminLeadershipTab,
  AdminNewsTab,
  AdminTrainingsProjectsTab
} from './admin/AdminOrgContentSection';
import {
  AdminCertificatesTab,
  AdminMediaLibraryTab,
  AdminPartnersTab
} from './admin/AdminMediaCertsPartnersSection';
import {
  AdminAuditLogsTab,
  AdminContactsTab,
  AdminSettingsTab,
  AdminUsersRbacTab
} from './admin/AdminSettingsRbacSection';
import { AdminLogosIdentitySection } from './admin/AdminLogosIdentitySection';
import { AdminCommitteesWorkspaceTab, AdminOrgHierarchyTab } from './admin/AdminOrgHierarchySection';

const AdminLoginGate: React.FC = () => {
  const { user, applyAuthSession, logout, navigate, settings } = useApp();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupMode, setSetupMode] = useState(false);
  const [form, setForm] = useState({ name: 'المدير العام — جيل رقمي آمن', email: 'generationdigitalsafe@gmail.com', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    apiFetch('/api/auth/setup-status')
      .then((r) => r.json())
      .then((d) => {
        if (d.needsAdminSetup) {
          setNeedsSetup(true);
          setForm((prev) => ({ ...prev, email: d.officialAdminEmail || 'generationdigitalsafe@gmail.com' }));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const endpoint = setupMode ? '/api/auth/bootstrap-admin' : '/api/auth/login';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'بيانات الدخول غير صحيحة');
      if (!data.user?.adminRole) {
        applyAuthSession(data.user || null, data.token || null);
        throw new Error('هذا الحساب لا يملك صلاحية إدارية للوصول إلى لوحة التحكم.');
      }
      applyAuthSession(data.user, data.token || null);
    } catch (err: any) {
      setError(err.message || 'تعذر تسجيل الدخول');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminGoogleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch('/api/auth/google-recover-or-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_token: idToken, action: 'login' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر التحقق من حساب جوجل');
      if (!data.user?.adminRole) {
        applyAuthSession(data.user || null, data.token || null);
        throw new Error('هذا الحساب لا يملك صلاحية إدارية للوصول إلى لوحة التحكم.');
      }
      applyAuthSession(data.user, data.token || null);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        setError('تم إغلاق نافذة التحقق من جوجل قبل إتمام تسجيل الدخول.');
      } else if (code === 'auth/popup-blocked') {
        setError('حظر المتصفح النافذة المنبثقة؛ يرجى السماح بالنوافذ المنبثقة لهذا الموقع وإعادة المحاولة.');
      } else {
        setError(err?.message || 'تعذر تسجيل الدخول بحساب جوجل');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] bg-[#0a192f] sdg-tech-grid flex items-center justify-center px-4 py-12" dir="rtl">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-950 font-display">
            {setupMode ? 'تفعيل حساب المدير العام' : 'بوابة إدارة مبادرة جيل رقمي آمن'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {settings.site_name_ar || 'جيل رقمي آمن'} — سجّل الدخول بحساب إداري مصرح له لإدارة الأعضاء والمحتوى والمنصة.
          </p>
        </div>

        {user && !user.adminRole && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between gap-2">
            <span>أنت مسجل حاليًا بحساب عضو ({user.email}) بدون صلاحيات إدارية.</span>
            <button type="button" onClick={logout} className="font-semibold underline shrink-0">
              خروج
            </button>
          </div>
        )}

        {needsSetup && !setupMode && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 space-y-2">
            <p className="font-semibold">لم يتم تفعيل حساب المدير العام بعد.</p>
            <button
              type="button"
              onClick={() => setSetupMode(true)}
              className="px-3 py-1.5 bg-blue-700 text-white rounded-lg font-semibold"
            >
              تفعيل حساب المدير العام الآن
            </button>
          </div>
        )}

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {setupMode && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإداري</label>
            <input
              required
              type="email"
              readOnly={setupMode}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="generationdigitalsafe@gmail.com"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl read-only:bg-slate-100 font-mono-num"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">كلمة المرور</label>
              <button
                type="button"
                onClick={() => navigate('/login?recover=1')}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                نسيت كلمة المرور أو الإيميل؟
              </button>
            </div>
            <input
              required
              type="password"
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="********"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold hover:bg-blue-800 transition-colors disabled:opacity-60"
          >
            {loading ? 'جارٍ التحقق...' : setupMode ? 'تفعيل والدخول للوحة الإدارة' : 'دخول لوحة الإدارة'}
          </button>
        </form>

        {!setupMode && (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleAdminGoogleLogin()}
              className="w-full py-2.5 px-4 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              <span>الدخول بحساب جوجل الموثق (Google)</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/login?recover=1')}
              className="w-full py-2 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-blue-700" />
              <span>استرجاع كلمة المرور أو الإيميل المستخدم</span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
          {setupMode ? (
            <button type="button" onClick={() => setSetupMode(false)} className="text-blue-700 font-medium hover:underline">
              العودة لتسجيل الدخول
            </button>
          ) : (
            <button type="button" onClick={() => navigate('/login')} className="text-slate-600 hover:underline">
              صفحة تسجيل الدخول العامة
            </button>
          )}
          <button type="button" onClick={() => navigate('/')} className="text-slate-600 hover:underline">
            العودة للرئيسية
          </button>
        </div>
      </div>
    </div>
  );
};

interface NavItemDef {
  id: string;
  label: string;
  group: 'core' | 'membership' | 'content' | 'system';
  icon: React.ComponentType<{ className?: string }>;
  perm: string;
}

const GROUP_LABELS: Record<NavItemDef['group'], string> = {
  core: 'لوحة القيادة والهوية',
  membership: 'العضوية والتوثيق',
  content: 'البرامج والمحتوى والإعلام',
  system: 'التواصل والإعدادات والحوكمة'
};

export const AdminDashboard: React.FC = () => {
  const { user, authLoading, hasPermission, navigate, logout, settings, liveVersion } = useApp();
  const [activeTab, setActiveTab] = useState('overview');

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-600 text-sm">جارٍ التحقق من الجلسة...</div>;
  }

  if (!user || !user.adminRole) {
    return <AdminLoginGate />;
  }

  const allNavItems: NavItemDef[] = [
    { id: 'overview', label: 'نظرة عامة', group: 'core', icon: LayoutDashboard, perm: 'dashboard' },
    { id: 'logos', label: 'الشعارات والهوية البصرية', group: 'core', icon: ImageIcon, perm: 'logos' },
    { id: 'applications', label: 'إدارة طلبات الانضمام', group: 'membership', icon: UserCheck, perm: 'applications' },
    { id: 'members', label: 'إدارة الأعضاء والكروت', group: 'membership', icon: Users, perm: 'members' },
    { id: 'org_hierarchy', label: 'الهيكل التنظيمي والمناصب', group: 'membership', icon: Crown, perm: 'org:manage' },
    { id: 'committees_workspace', label: 'مساحة عمل اللجان العشر', group: 'membership', icon: Layers, perm: 'committees:workspace' },
    { id: 'cards', label: 'الكارنيهات والشعارات', group: 'membership', icon: CreditCard, perm: 'cards' },
    { id: 'certificates', label: 'الشهادات الإلكترونية', group: 'membership', icon: Award, perm: 'certificates' },
    { id: 'leadership', label: 'القيادات', group: 'content', icon: Shield, perm: 'leadership' },
    { id: 'committees', label: 'اللجان', group: 'content', icon: Building2, perm: 'committees' },
    { id: 'news', label: 'الأخبار', group: 'content', icon: FileText, perm: 'news' },
    { id: 'events', label: 'الأنشطة والفعاليات', group: 'content', icon: Calendar, perm: 'events' },
    { id: 'trainings', label: 'البرامج التدريبية', group: 'content', icon: GraduationCap, perm: 'trainings' },
    { id: 'projects', label: 'المشروعات', group: 'content', icon: FolderKanban, perm: 'projects' },
    { id: 'media', label: 'المعرض والمكتبة', group: 'content', icon: ImageIcon, perm: 'media' },
    { id: 'partners', label: 'الشركاء والشريط المتحرك', group: 'content', icon: BookOpen, perm: 'partners' },
    { id: 'contacts', label: 'رسائل التواصل', group: 'system', icon: Mail, perm: 'contacts' },
    { id: 'settings', label: 'إعدادات الموقع و SEO', group: 'system', icon: Settings, perm: 'settings' },
    { id: 'admins', label: 'المشرفون والصلاحيات', group: 'system', icon: Shield, perm: 'admins' },
    { id: 'audit', label: 'سجل العمليات', group: 'system', icon: History, perm: 'audit' }
  ];

  const navItems = allNavItems.filter((item) => {
    if (item.id === 'logos') return hasPermission('logos') || hasPermission('settings');
    if (item.id === 'org_hierarchy') return hasPermission('org:manage') || hasPermission('leadership');
    if (item.id === 'committees_workspace') return hasPermission('committees:workspace') || hasPermission('committees');
    return hasPermission(item.perm);
  });

  const groupsOrder: NavItemDef['group'][] = ['core', 'membership', 'content', 'system'];
  const currentItem = navItems.find((i) => i.id === activeTab);
  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row" dir="rtl">
      {/* Enterprise Sidebar */}
      <aside className="w-full lg:w-68 bg-[#0a192f] text-slate-200 shrink-0 border-e border-slate-800 flex flex-col justify-between">
        <div>
          <div className="p-4 sm:p-5 border-b border-slate-800/90 flex items-center gap-3">
            <img
              src={logoUrl}
              alt="شعار جيل رقمي آمن"
              width={40}
              height={40}
              className="w-10 h-10 rounded-xl object-contain bg-white p-0.5 border border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white font-display truncate">إدارة جيل رقمي آمن</p>
              <p className="text-[11px] text-sky-400 font-mono-num truncate">{user.email}</p>
              <p className="text-[11px] text-slate-400 truncate">
                الدور: {user.adminRole}
                {user.committeeName ? ` · ${user.committeeName}` : ''}
              </p>
            </div>
          </div>

          <nav className="p-3 space-y-4 lg:max-h-[calc(100vh-195px)] lg:overflow-y-auto">
            {/* Mobile compact horizontal bar */}
            <div className="flex lg:hidden overflow-x-auto gap-1.5 pb-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      active ? 'bg-blue-700 text-white' : 'bg-slate-900/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Desktop grouped sections */}
            <div className="hidden lg:block space-y-4">
              {groupsOrder.map((grp) => {
                const items = navItems.filter((i) => i.group === grp);
                if (items.length === 0) return null;
                return (
                  <div key={grp} className="space-y-1">
                    <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
                      {GROUP_LABELS[grp]}
                    </p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors text-start ${
                            active
                              ? 'bg-blue-700 text-white shadow-xs'
                              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 hidden lg:flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/lms')}
            className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-700/90 hover:bg-blue-700 rounded-lg inline-flex items-center justify-between transition-colors"
          >
            <span>لوحة إدارة التدريب LMS</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/news-and-events')}
            className="w-full py-2 px-3 text-xs text-sky-300 border border-slate-700/80 rounded-lg hover:bg-slate-800/80 inline-flex items-center justify-between transition-colors"
          >
            <span>الأخبار والفعاليات</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full py-2 px-3 text-xs text-slate-200 border border-slate-700/80 rounded-lg hover:bg-slate-800/80 inline-flex items-center justify-between transition-colors"
          >
            <span>عرض الموقع العام</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full py-2 text-xs text-red-300 border border-slate-800 rounded-lg hover:bg-slate-800/80 inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" /> تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-blue-700 truncate">
              {currentItem ? GROUP_LABELS[currentItem.group] : 'لوحة التحكم'}
            </p>
            <h1 className="text-lg sm:text-xl font-bold text-slate-950 font-display truncate">
              {currentItem?.label || 'لوحة الإدارة'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-block text-[11px] text-slate-500 font-mono-num">
              مزامنة فورية #{liveVersion}
            </span>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:border-blue-500 bg-white rounded-lg transition-colors whitespace-nowrap"
            >
              معاينة الموقع
            </button>
            <button
              type="button"
              onClick={logout}
              className="lg:hidden px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg whitespace-nowrap"
            >
              خروج
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {activeTab === 'overview' && <AdminOverviewSection onJump={setActiveTab} />}
          {activeTab === 'logos' && <AdminLogosIdentitySection />}
          {activeTab === 'applications' && <AdminApplicationsTab />}
          {activeTab === 'members' && <AdminMembersTab />}
          {activeTab === 'org_hierarchy' && <AdminOrgHierarchyTab />}
          {activeTab === 'committees_workspace' && <AdminCommitteesWorkspaceTab />}
          {activeTab === 'cards' && <AdminCardDesignerSection />}
          {activeTab === 'leadership' && <AdminLeadershipTab />}
          {activeTab === 'committees' && <AdminCommitteesTab />}
          {activeTab === 'news' && <AdminNewsTab />}
          {activeTab === 'events' && <AdminEventsTab />}
          {activeTab === 'trainings' && <AdminTrainingsProjectsTab mode="trainings" />}
          {activeTab === 'projects' && <AdminTrainingsProjectsTab mode="projects" />}
          {activeTab === 'media' && <AdminMediaLibraryTab />}
          {activeTab === 'certificates' && <AdminCertificatesTab />}
          {activeTab === 'partners' && <AdminPartnersTab />}
          {activeTab === 'contacts' && <AdminContactsTab />}
          {activeTab === 'settings' && <AdminSettingsTab />}
          {activeTab === 'admins' && <AdminUsersRbacTab />}
          {activeTab === 'audit' && <AdminAuditLogsTab />}
        </main>
      </div>
    </div>
  );
};
