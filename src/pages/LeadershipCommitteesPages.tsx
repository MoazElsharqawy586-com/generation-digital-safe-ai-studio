import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Crown,
  FlaskConical,
  GraduationCap,
  Handshake,
  MapPin,
  Megaphone,
  Palette,
  PenTool,
  Presentation,
  Shield,
  ShieldCheck,
  Users
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import { applyItemSeoMeta } from '../components/LiveUpdatesWidget';
import { OFFICIAL_SITE_ORIGIN, trackPageView } from '../lib/analytics';
import type { Committee, CommitteeMember, EventItem, LeadershipItem, NewsItem } from '../types';

export function getCommitteeIcon(iconKey?: string) {
  switch (iconKey) {
    case 'users':
      return Users;
    case 'calendar-check':
      return CalendarCheck;
    case 'graduation-cap':
      return GraduationCap;
    case 'cpu':
      return Cpu;
    case 'handshake':
      return Handshake;
    case 'palette':
      return Palette;
    case 'megaphone':
      return Megaphone;
    case 'clipboard-check':
      return ClipboardCheck;
    case 'flask-conical':
      return FlaskConical;
    case 'camera':
      return Camera;
    case 'building-2':
      return Building2;
    case 'presentation':
      return Presentation;
    case 'pen-tool':
      return PenTool;
    default:
      return ShieldCheck;
  }
}

function parseJsonArray(raw?: string): string[] {
  if (!raw) return [];
  try {
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return raw
      .split(/\r?\n|،/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

// ============================================================================
// 1. ORGANIZATIONAL HIERARCHY & LEADERSHIP PAGE (/org-structure & /leadership)
// ============================================================================
export const OrgStructurePage: React.FC<{ leaderId?: number }> = ({ leaderId }) => {
  const { t, lang, navigate, settings, liveVersion } = useApp();
  const [orgData, setOrgData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/public/org-structure')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setOrgData(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [liveVersion]);

  useEffect(() => {
    if (!leaderId || !orgData) return;
    const execData = orgData.initiativeLeadership || {};
    const boardList: LeadershipItem[] = Array.isArray(execData.board) ? execData.board : [];
    const boardMatch = boardList.find((p) => p.id === leaderId);
    const execPool: any[] = [
      ...(Array.isArray(execData.president) ? execData.president : []),
      ...(Array.isArray(execData.vice_presidents) ? execData.vice_presidents : []),
      ...(Array.isArray(execData.assistants) ? execData.assistants : [])
    ];
    const execMatch = execPool.find((p) => p.id === leaderId);
    const name = boardMatch ? boardMatch.name_ar : execMatch?.full_name || '';
    const role = boardMatch ? boardMatch.role_ar : execMatch?.position_title || '';
    const avatar = boardMatch?.avatar_url || execMatch?.avatar_url || '';
    if (!name) return;
    const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
    applyItemSeoMeta({
      title: `${name} | ${siteTitle}`,
      description: role || name,
      path: `/leadership/${leaderId}`,
      image: avatar || settings.og_image_url || settings.logo_url || '',
      type: 'article',
      siteUrl: settings.site_url
    });
  }, [leaderId, orgData, settings.site_name_ar, settings.site_url, settings.og_image_url, settings.logo_url]);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const exec = orgData?.initiativeLeadership || { president: [], vice_presidents: [], assistants: [], board: [] };
  const structuredCommittees: any[] = orgData?.committees || [];

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-[#0a192f] text-white py-14 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <p className="text-xs font-semibold text-amber-300">{t('الحوكمة والهيكل المؤسسي', 'Institutional Governance')}</p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display">
              {t('الهيكل الإداري والتنظيمي للمبادرة', 'Organizational Structure & Hierarchy')}
            </h1>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
              {t(
                'التسلسل القيادي والإداري لمبادرة جيل رقمي آمن: القيادة التنفيذية العليا، رؤساء ونواب ومساعدو اللجان، وجميع فرق العمل التخصصية الـ 13.',
                'Official leadership chain across executive administration, committee heads, deputies, assistants, and all 13 specialized units.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/committees"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/committees');
                }
              }}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors"
            >
              {t('تصفح اللجان الـ 13', 'Browse All 13 Units')}
            </a>
            <a
              href="/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/join');
                }
              }}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium border border-slate-700 hover:border-sky-400 text-slate-200 rounded-xl transition-colors"
            >
              {t('تقديم طلب انضمام', 'Join Initiative')}
            </a>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            {t('جارٍ تحميل الهيكل التنظيمي المباشر...', 'Loading organizational chart...')}
          </div>
        ) : (
          <>
            {/* Tier 1: Executive Leadership */}
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-600" />
                  <span>{t('القيادة العليا للمبادرة', 'Executive Initiative Leadership')}</span>
                </h2>
                <span className="text-xs font-mono-num text-slate-500">
                  {t('إجمالي الأعضاء المعتمدين:', 'Total Active Members:')} {orgData?.totalActiveMembers ?? 0}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[
                  { titleAr: 'رئيس المبادرة', titleEn: 'Initiative President', list: exec.president || [] },
                  { titleAr: 'نواب رئيس المبادرة', titleEn: 'Vice Presidents', list: exec.vice_presidents || [] },
                  { titleAr: 'مساعدو رئيس المبادرة', titleEn: 'Executive Assistants', list: exec.assistants || [] }
                ].map((tier, idx) => (
                  <div key={idx} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                    <h3 className="text-sm font-bold text-blue-800 border-b border-slate-100 pb-2">
                      {t(tier.titleAr, tier.titleEn)}
                    </h3>
                    {tier.list.length === 0 ? (
                      <p className="text-xs text-slate-500">{t('يتم تحديث التعيينات من لوحة الإدارة.', 'Managed through Admin Hierarchy.')}</p>
                    ) : (
                      <div className="space-y-3">
                        {tier.list.map((person: any) => (
                          <div key={person.id} className="flex items-center gap-3">
                            <SafeImage
                              src={person.avatar_url}
                              alt={person.full_name}
                              fallbackTitle={person.full_name}
                              className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-950 truncate">{person.full_name}</p>
                              <p className="text-xs text-slate-600 truncate">{person.position_title}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Advisory / Directory Board Entries if present */}
              {(exec.board || []).length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
                  {exec.board.map((person: LeadershipItem) => (
                    <div key={person.id} className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center gap-4">
                      <SafeImage
                        src={person.avatar_url}
                        alt={person.name_ar}
                        fallbackTitle={person.name_ar}
                        className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-950 truncate">{t(person.name_ar, person.name_en)}</h3>
                        <p className="text-xs font-semibold text-blue-700 truncate">{t(person.role_ar, person.role_en)}</p>
                        {(person.governorate || person.committee_name) && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {[person.governorate, person.committee_name].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Tier 2: All 13 Committees & Teams Hierarchy */}
            <section className="space-y-6">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 font-display flex items-center gap-2">
                  <Shield className="w-5 h-5 text-blue-700" />
                  <span>{t('هيكل اللجان وفرق العمل (13 وحدة)', 'Committees & Teams Hierarchy (13 Units)')}</span>
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {structuredCommittees.map((c) => {
                  const Icon = getCommitteeIcon(c.icon_key);
                  return (
                    <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-slate-950 font-display">{t(c.name_ar, c.name_en)}</h3>
                            <p className="text-xs text-slate-500 font-mono-num">
                              {c.membersCount ?? 0} {t('عضو معتمد', 'active members')}
                            </p>
                          </div>
                        </div>
                        <a
                          href={`/committees/${c.slug}`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              navigate(`/committees/${c.slug}`);
                            }
                          }}
                          className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <span>{t('صفحة اللجنة', 'Open')}</span>
                          <ArrowIcon className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                        <div>
                          <p className="text-slate-500 mb-0.5">{t('رئيس اللجنة', 'Head')}</p>
                          <p className="font-bold text-slate-900">{c.head?.full_name || c.head_name || t('شاغر / قيد التعيين', 'Pending')}</p>
                        </div>
                        <div>
                          <p className="text-slate-500 mb-0.5">{t('نائب رئيس اللجنة', 'Deputies')}</p>
                          <p className="font-semibold text-slate-800">
                            {c.vps?.length > 0 ? c.vps.map((v: any) => v.full_name).join(' ، ') : c.deputy_head_name || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 mb-0.5">{t('مساعدو اللجنة', 'Assistants')}</p>
                          <p className="font-semibold text-slate-800">
                            {c.assistants?.length > 0 ? c.assistants.map((a: any) => a.full_name).join(' ، ') : c.coordinator_name || '—'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export const LeadershipPage: React.FC<{ leaderId?: number }> = ({ leaderId }) => (
  <OrgStructurePage leaderId={leaderId} />
);

// ============================================================================
// 2. COMMITTEES & TEAMS DIRECTORY & DETAIL (/committees & /committees/:slug)
// ============================================================================
export const CommitteesPage: React.FC<{ slug?: string }> = ({ slug }) => {
  const { committees, t, lang, navigate, settings, liveVersion } = useApp();
  const [unitFilter, setUnitFilter] = useState<'all' | 'committee' | 'team' | 'structure'>('all');
  const [detail, setDetail] = useState<{
    committee: Committee;
    members: CommitteeMember[];
    activeMembers?: any[];
    head?: any;
    vps?: any[];
    assistants?: any[];
    events: EventItem[];
    news: NewsItem[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  useEffect(() => {
    if (!slug) {
      setDetail(null);
      return;
    }
    setLoading(true);
    fetch(`/api/public/committees/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setDetail(d);
        if (d?.committee) {
          const com = d.committee as Committee;
          const siteTitle = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
          const pageTitle = `${com.name_ar} | ${siteTitle}`;
          const pageDesc = (com.description_ar || settings.seo_description || com.name_ar).slice(0, 165);
          const rawSiteUrl = (settings.site_url || '').trim().replace(/\/+$/, '');
          const isInternal = /(localhost|127\.0\.0\.1|ais-dev-|ais-pre-)/i.test(rawSiteUrl);
          const canonicalOrigin = rawSiteUrl && !isInternal ? rawSiteUrl : OFFICIAL_SITE_ORIGIN;
          const canonicalUrl = `${canonicalOrigin}/committees/${encodeURIComponent(com.slug)}`;
          document.title = pageTitle;
          const canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
          if (canonicalEl) canonicalEl.href = canonicalUrl;
          const rawImg = com.logo_url || settings.og_image_url || settings.logo_url || '';
          const fullImg = rawImg ? (rawImg.startsWith('http') ? rawImg : `${canonicalOrigin}${rawImg.startsWith('/') ? rawImg : `/${rawImg}`}`) : '';
          const updateMeta = (attr: 'name' | 'property', key: string, content: string) => {
            if (!content) return;
            let el = document.querySelector(`meta[${attr}="${key}"]`);
            if (!el) {
              el = document.createElement('meta');
              el.setAttribute(attr, key);
              document.head.appendChild(el);
            }
            el.setAttribute('content', content);
          };
          updateMeta('name', 'description', pageDesc);
          updateMeta('name', 'robots', 'index, follow');
          updateMeta('property', 'og:title', pageTitle);
          updateMeta('property', 'og:description', pageDesc);
          updateMeta('property', 'og:url', canonicalUrl);
          updateMeta('name', 'twitter:title', pageTitle);
          updateMeta('name', 'twitter:description', pageDesc);
          if (fullImg) {
            updateMeta('property', 'og:image', fullImg);
            updateMeta('property', 'og:image:secure_url', fullImg);
            updateMeta('name', 'twitter:image', fullImg);
          }
          trackPageView(`/committees/${encodeURIComponent(com.slug)}`, pageTitle);
        }
      })
      .finally(() => setLoading(false));
  }, [slug, settings, liveVersion]);

  if (slug) {
    if (loading) {
      return <div className="max-w-7xl mx-auto px-4 py-20 text-center text-slate-500">{t('جارٍ التحميل...', 'Loading...')}</div>;
    }
    if (!detail) {
      return (
        <div className="max-w-7xl mx-auto px-4 py-20 text-center space-y-4">
          <p className="text-slate-600">{t('اللجنة أو الفريق غير موجود', 'Committee or team not found')}</p>
          <a
            href="/committees"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigate('/committees');
              }
            }}
            className="inline-block px-4 py-2 bg-blue-700 text-white rounded-lg text-sm"
          >
            {t('العودة إلى اللجان وفرق العمل', 'Back to Committees')}
          </a>
        </div>
      );
    }

    const { committee, members, activeMembers = [], head, vps = [], assistants = [], events, news } = detail;
    const Icon = getCommitteeIcon(committee.icon_key);
    const tasks = parseJsonArray(committee.tasks_ar);
    const objectives = parseJsonArray(committee.objectives_ar);
    const skills = parseJsonArray(committee.skills_ar);
    const isGeoRestricted = committee.slug === 'photography' || Boolean(committee.requires_governorate);
    const isTrainerOnly = committee.slug === 'training-education' || committee.requires_trainer_cert === 1;
    const isAdminStruct = committee.slug === 'administrative-structure' || committee.is_admin_structure === 1;

    return (
      <div className="bg-slate-50 min-h-screen">
        <section className="bg-[#0a192f] text-white py-14 border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Icon className="w-8 h-8 sm:w-10 sm:h-10 text-sky-300" />
              </div>
              <div className="space-y-2">
                <a
                  href="/committees"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/committees');
                    }
                  }}
                  className="inline-block text-xs text-sky-300 hover:underline"
                >
                  {t('← جميع اللجان وفرق العمل (13)', '← All 13 Committees & Teams')}
                </a>
                <h1 className="text-2xl sm:text-4xl font-bold font-display">{t(committee.name_ar, committee.name_en)}</h1>
                <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">{t(committee.description_ar, committee.description_en)}</p>
              </div>
            </div>
            <a
              href={`/join?committee=${committee.id}`}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate(`/join?committee=${committee.id}`);
                }
              }}
              className="px-6 py-3 text-sm font-semibold text-white rounded-xl shrink-0 bg-blue-600 hover:bg-blue-500 transition-colors"
            >
              {t('تقديم للانضمام لهذه اللجنة', 'Apply to Join')}
            </a>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
          {/* Special Governance / Condition Alert Banner */}
          {(isGeoRestricted || isTrainerOnly || isAdminStruct) && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3 text-sm text-amber-950">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  {isGeoRestricted
                    ? t('شرط الانضمام: محافظة الجيزة فقط', 'Special Geographic Requirement: Giza Governorate Only')
                    : isTrainerOnly
                      ? t('شرط اعتماد المدربين: إرفاق شهادة مدرب معتمد', 'Special Requirement: Certified Trainer Verification')
                      : t('ضوابط الهيكل الإداري والحوكمة', 'Administrative Structure Governance')}
                </p>
                <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                  {isGeoRestricted
                    ? committee.conditions_ar || 'يُشترط للانضمام إلى لجنة التصوير أن يكون المتقدم من محافظة الجيزة فقط لدعم التغطيات الميدانية المباشرة.'
                    : isTrainerOnly
                      ? committee.conditions_ar || 'يُشترط للانضمام إلى لجنة التدريب أن يكون المتقدم مدربًا معتمدًا مع إرفاق شهادة الاعتماد لمراجعتها واعتمادها من الإدارة.'
                      : committee.conditions_ar ||
                        'يتم اختيار النواب والمساعدين ومراجعتهم من الإدارة العليا للمبادرة، ولا يمنح التقديم أو القبول باللجنة صلاحيات دخول لوحة التحكم تلقائيًا.'}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              {objectives.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <h2 className="text-lg font-bold text-slate-950 font-display">{t('أهداف اللجنة', 'Committee Objectives')}</h2>
                  <ul className="space-y-2.5">
                    {objectives.map((obj, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-950 font-display">{t('المهام والمسؤوليات الأساسية', 'Core Tasks & Responsibilities')}</h2>
                <ul className="space-y-2.5">
                  {tasks.map((task, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <span className="font-mono-num text-xs font-bold text-blue-700 mt-0.5">{String(idx + 1).padStart(2, '0')}.</span>
                      <span>{task}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {(skills.length > 0 || committee.conditions_ar) && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                  {skills.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-bold text-slate-950 font-display">{t('المهارات المطلوبة', 'Required Skills')}</h3>
                      <ul className="space-y-1.5 text-sm text-slate-700 list-disc list-inside">
                        {skills.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {committee.conditions_ar && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-bold text-slate-950 font-display">{t('شروط وضوابط الانضمام', 'Eligibility & Conditions')}</h3>
                      <p className="text-sm text-slate-700 leading-relaxed">{committee.conditions_ar}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Committee Leadership Sidebar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 h-fit">
              <h2 className="text-lg font-bold text-slate-950 font-display">{t('قيادة اللجنة', 'Committee Leadership')}</h2>
              <div>
                <p className="text-xs text-slate-500">{committee.head_title || t('رئيس اللجنة', 'Committee Head')}</p>
                <p className="text-base font-bold text-blue-800 mt-0.5">
                  {head?.full_name || committee.head_name || t('يُحدَّث عبر الإدارة العليا', 'Assigned by Leadership')}
                </p>
              </div>
              {(vps.length > 0 || committee.deputy_head_name) && (
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs text-slate-500">{t('نواب رئيس اللجنة', 'Deputy Heads')}</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {vps.length > 0 ? vps.map((v: any) => v.full_name).join(' ، ') : committee.deputy_head_name}
                  </p>
                </div>
              )}
              {(assistants.length > 0 || committee.coordinator_name) && (
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs text-slate-500">{t('مساعدو اللجنة والمنسقون', 'Assistants & Coordinators')}</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {assistants.length > 0 ? assistants.map((a: any) => a.full_name).join(' ، ') : committee.coordinator_name}
                  </p>
                </div>
              )}
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs text-slate-500">{t('إجمالي الأعضاء المعتمدين:', 'Active Members:')}</p>
                <p className="text-2xl font-extrabold font-mono-num text-slate-950 mt-1">
                  {activeMembers.length || members.length}
                </p>
              </div>
              <a
                href={`/join?committee=${committee.id}`}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    navigate(`/join?committee=${committee.id}`);
                  }
                }}
                className="block text-center w-full py-2.5 text-xs font-semibold text-white bg-[#0a192f] hover:bg-blue-800 rounded-xl transition-colors"
              >
                {t('تقديم طلب انضمام للجنة', 'Apply for This Unit')}
              </a>
            </div>
          </div>

          {/* Active Committee Members */}
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-slate-950 font-display">{t('أعضاء اللجنة المعتمدون', 'Active Committee Members')}</h2>
            {activeMembers.length === 0 && members.length === 0 ? (
              <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6">
                {t('يتم إدراج الأعضاء المقبولين والمعتمدين في هذا القسم فور مراجعة الطلب واعتماده من الإدارة.', 'Approved members appear here after administrative approval.')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(activeMembers.length > 0 ? activeMembers : members).map((m: any) => (
                  <div key={m.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3">
                    <SafeImage
                      src={m.avatar_url}
                      alt={m.full_name || m.person_name}
                      fallbackTitle={m.full_name || m.person_name}
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{m.full_name || m.person_name}</p>
                      <p className="text-xs text-blue-700 truncate">{m.position_title || m.role_title}</p>
                      {m.governorate && <p className="text-[11px] text-slate-500 truncate">{m.governorate}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Related Events & News */}
          {(events.length > 0 || news.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {events.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <h3 className="font-bold text-slate-950 font-display">{t('أنشطة اللجنة', 'Committee Events')}</h3>
                  {events.map((ev) => (
                    <div key={ev.id} className="py-2 border-b border-slate-100 last:border-0">
                      <p className="text-sm font-semibold text-slate-900">{ev.title_ar}</p>
                      <p className="text-xs text-slate-500 font-mono-num">{ev.event_date}</p>
                    </div>
                  ))}
                </div>
              )}
              {news.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
                  <h3 className="font-bold text-slate-950 font-display">{t('أخبار اللجنة', 'Committee News')}</h3>
                  {news.map((n) => (
                    <a
                      key={n.id}
                      href={`/news/${n.slug}`}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          navigate(`/news/${n.slug}`);
                        }
                      }}
                      className="block w-full text-start py-2 border-b border-slate-100 last:border-0 hover:text-blue-700"
                    >
                      <p className="text-sm font-semibold">{n.title_ar}</p>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const filteredCommittees = committees.filter((c) => {
    if (unitFilter === 'all') return true;
    const type = c.unit_type || (c.is_admin_structure ? 'structure' : 'committee');
    return type === unitFilter;
  });

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-[#0a192f] text-white py-14 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <p className="text-xs font-semibold text-amber-300">{t('الهيكل التنظيمي والتخصصي', 'Organizational Committees & Teams')}</p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display">
              {t('اللجان وفرق العمل (13 لجنة وفريق)', 'Committees & Working Teams (13)')}
            </h1>
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
              {t(
                'تعمل مبادرة جيل رقمي آمن عبر 13 لجنة وفريق عمل تخصصي متكامل لتغطية الموارد البشرية، التنظيم، التدريب، التكنولوجيا، العلاقات العامة، التصميم والجرافيك، السوشيال ميديا، المتابعة والتقييم، البحث والتطوير، التصوير، الهيكل الإداري، العروض التقديمية، وكتابة المحتوى.',
                'Safe Digital Generation operates through 13 specialized committees and teams spanning HR, organization, training, technology, PR, design, marketing, M&E, R&D, photography, administrative leadership, presentations, and content writing.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/org-structure"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/org-structure');
                }
              }}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium border border-slate-700 hover:border-sky-400 text-slate-200 rounded-xl transition-colors"
            >
              {t('الهيكل التنظيمي', 'Org Chart')}
            </a>
            <a
              href="/join"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  navigate('/join');
                }
              }}
              className="px-5 py-2.5 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-xl transition-colors"
            >
              {t('انضم لإحدى اللجان', 'Apply Now')}
            </a>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        {/* Segmented Filter */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
            {(
              [
                ['all', t(`الكل (${committees.length})`, `All (${committees.length})`)],
                ['committee', t('اللجان التخصصية', 'Committees')],
                ['team', t('الفرق المتخصصة', 'Specialized Teams')],
                ['structure', t('الهيكل الإداري', 'Administrative Structure')]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setUnitFilter(key)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  unitFilter === key ? 'bg-[#0a192f] text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 font-mono-num">
            {t('المعروض:', 'Showing')} {filteredCommittees.length} / {committees.length}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCommittees.map((c, idx) => {
            const Icon = getCommitteeIcon(c.icon_key);
            const isGeoRestricted = c.slug === 'photography' || Boolean(c.requires_governorate);
            const isTrainer = c.slug === 'training-education' || c.requires_trainer_cert === 1;
            const isAdminStruct = c.slug === 'administrative-structure' || c.is_admin_structure === 1;
            return (
              <article
                key={c.id}
                className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-5 hover:border-blue-400 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-400">{String(idx + 1).padStart(2, '0')}</span>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mb-1">
                      <span>
                        {isAdminStruct
                          ? t('هيكل قيادي', 'Executive Structure')
                          : c.unit_type === 'team'
                            ? t('فريق تخصصي', 'Specialized Team')
                            : t('لجنة تخصصية', 'Specialized Committee')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{c.members_count ?? 0} {t('عضو', 'members')}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-950 font-display">{t(c.name_ar, c.name_en)}</h2>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">{t(c.description_ar, c.description_en)}</p>

                  {isGeoRestricted && (
                    <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5 pt-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>{t('شرط الانضمام: محافظة الجيزة فقط', 'Requirement: Giza Governorate only')}</span>
                    </p>
                  )}
                  {isTrainer && (
                    <p className="text-xs font-semibold text-blue-800 flex items-center gap-1.5 pt-1">
                      <Award className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      <span>{t('شرط الانضمام: مدرب معتمد مع إرفاق الشهادة', 'Requirement: Certified trainer certificate')}</span>
                    </p>
                  )}
                  {c.head_name && (
                    <p className="text-xs text-slate-500 pt-1">
                      {t('رئيس الوحدة:', 'Head:')} <strong className="text-slate-800">{c.head_name}</strong>
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                  <a
                    href={`/committees/${c.slug}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate(`/committees/${c.slug}`);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-blue-700 hover:underline"
                  >
                    <span>{t('عرض التفاصيل', 'View Details')}</span>
                    <ArrowIcon className="w-4 h-4" />
                  </a>
                  <a
                    href={`/join?committee=${c.id}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault();
                        navigate(`/join?committee=${c.id}`);
                      }
                    }}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#0a192f] hover:bg-blue-800 text-white rounded-lg transition-colors whitespace-nowrap"
                  >
                    {t('تقديم للانضمام', 'Apply')}
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
