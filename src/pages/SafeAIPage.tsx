import React, { useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Eye,
  GraduationCap,
  Layers,
  Lock,
  ShieldCheck,
  Target,
  UserCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { SafeImage } from '../components/SafeImage';
import { applyItemSeoMeta } from '../components/LiveUpdatesWidget';

export const SafeAIPage: React.FC = () => {
  const { t, lang, navigate, settings } = useApp();
  const ArrowIcon = lang === 'ar' ? ArrowLeft : ArrowRight;

  useEffect(() => {
    applyItemSeoMeta({
      title: 'الذكاء الاصطناعي في خدمة الأمان الرقمي | مبادرة جيل رقمي آمن',
      description:
        'اكتشف رؤية مبادرة جيل رقمي آمن في التوعية بالذكاء الاصطناعي الأخلاقي والحماية من التزييف العميق والاحتيال الإلكتروني وخصوصية البيانات عبر 3 مسارات تطبيقية للشباب في مصر.',
      path: '/safe-ai',
      image: '/assets/images/safe_ai_hero_1797873858083.jpg',
      type: 'website',
      siteUrl: settings.site_url,
      keywords:
        'الذكاء الاصطناعي الآمن, التزييف العميق, الاحتيال الإلكتروني, خصوصية البيانات, جيل رقمي آمن, الأمن السيبراني, الشباب, الجيزة, مصر'
    });
  }, [settings.site_url]);

  const navClick = (path: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      navigate(path);
    }
  };

  const objectives = [
    {
      num: '01',
      icon: Eye,
      title_ar: 'كشف التزييف العميق والمحتوى المولّد',
      title_en: 'Detecting Deepfakes & Synthetic Media',
      desc_ar:
        'تدريب الشباب والأسر على تمييز الصور والفيديوهات والتسجيلات الصوتية المفبركة بالذكاء الاصطناعي والتحقق من مصداقية المصادر الرقمية.'
    },
    {
      num: '02',
      icon: ShieldCheck,
      title_ar: 'مكافحة الاحتيال والهندسة الاجتماعية',
      title_en: 'Combating AI-Powered Fraud',
      desc_ar:
        'رفع الوعي بأساليب التصيد الذكي والرسائل الاحتيالية وانتحال الشخصية الرقمية وطرق الإبلاغ والاستجابة الآمنة للحوادث.'
    },
    {
      num: '03',
      icon: Lock,
      title_ar: 'حماية خصوصية البيانات الشخصية',
      title_en: 'Safeguarding Personal Data Privacy',
      desc_ar:
        'ترسيخ ممارسات حماية البيانات عند التعامل مع أدوات الذكاء الاصطناعي والمنصات السحابية، وتقليل مخاطر التسريب والاستغلال.'
    },
    {
      num: '04',
      icon: UserCheck,
      title_ar: 'بناء ثقافة الاستخدام الأخلاقي المسؤول',
      title_en: 'Promoting Responsible & Ethical AI Use',
      desc_ar:
        'تعزيز النزاهة الأكاديمية والمهنية والمسؤولية المجتمعية عند توظيف الأنظمة الذكية في التعليم والإعلام وريادة الأعمال.'
    }
  ];

  const tracks = [
    {
      num: '01',
      icon: Cpu,
      title_ar: 'المسار التأسيسي',
      title_en: 'Foundation Track',
      focus_ar: 'المفاهيم الأساسية والوعي الأخلاقي',
      desc_ar:
        'مدخل عملي مبسّط لفهم آلية عمل أدوات الذكاء الاصطناعي التوليدي، ومبادئ الاستخدام الآمن والأخلاقي، وحدود البيانات التي يُنصح بمشاركتها.',
      outcomes_ar: [
        'فهم أساسيات الذكاء الاصطناعي الحديث وتطبيقاته اليومية',
        'التمييز بين الاستخدام المسؤول والممارسات عالية المخاطر',
        'إعداد سياسة شخصية آمنة للتعامل مع المنصات الذكية'
      ]
    },
    {
      num: '02',
      icon: ShieldCheck,
      title_ar: 'مسار الأمان والتحقق',
      title_en: 'Safety & Verification Track',
      focus_ar: 'مواجهة التزييف العميق والاحتيال الرقمي',
      desc_ar:
        'تطبيقات عملية للتحقق من الأخبار والصور والمقاطع المرئية والصوتية، واكتشاف محاولات التصيد والابتزاز الإلكتروني المدعومة بالذكاء الاصطناعي.',
      outcomes_ar: [
        'منهجيات التحقق من الصور والفيديوهات والمحتوى المولّد',
        'حماية الحسابات الشخصية والمؤسسية من الانتحال والاحتيال',
        'إجراءات التعامل القانوني والتقني مع الحوادث الرقمية'
      ]
    },
    {
      num: '03',
      icon: Layers,
      title_ar: 'مسار التطبيق والإنتاج',
      title_en: 'Applied Production Track',
      focus_ar: 'الابتكار وتطوير حلول مجتمعية آمنة',
      desc_ar:
        'توظيف أدوات الذكاء الاصطناعي لإنتاج محتوى توعوي، وبناء مشاريع شبابية تخدم التعليم والتنمية المجتمعية مع الالتزام بمعايير الخصوصية والجودة.',
      outcomes_ar: [
        'تصميم حملات ومبادرات توعوية رقمية مدعومة بالبيانات',
        'تطبيق معايير الحوكمة والجودة في مخرجات المشاريع التقنية',
        'تطوير مشروع تطبيقي متكامل قابل للتقييم والاعتماد'
      ]
    }
  ];

  const risks = [
    {
      title_ar: 'التزييف العميق (Deepfakes)',
      desc_ar: 'مقاطع مرئية أو صوتية مُولّدة اصطناعيًا لانتحال الشخصيات أو تضليل الرأي العام.'
    },
    {
      title_ar: 'الاحتيال الإلكتروني الذكي',
      desc_ar: 'رسائل تصيد مقنعة ومحادثات آلية تستهدف سرقة البيانات المالية أو كلمات المرور.'
    },
    {
      title_ar: 'انتهاك خصوصية البيانات',
      desc_ar: 'رفع بيانات حساسة أو شخصية داخل أدوات غير موثوقة مما يعرّضها للاستغلال أو التسريب.'
    }
  ];

  return (
    <div className="bg-[#F3F4F6] min-h-screen">
      {/* Institutional Hero */}
      <section className="bg-[#0B2545] text-white border-b-4 border-[#13A89E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="mb-6">
            <Breadcrumbs
              items={[{ label: t('الذكاء الاصطناعي في خدمة الأمان الرقمي', 'Safe & Ethical AI') }]}
            />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
              <p className="text-xs font-bold text-[#5EEAD4]">
                {t('محور استراتيجي · مبادرة جيل رقمي آمن', 'Strategic Pillar · Safe Digital Generation')}
              </p>
              <h1
                className="font-display font-extrabold leading-[1.2] text-white"
                style={{ fontSize: 'clamp(1.9rem, 3.4vw, 2.9rem)' }}
              >
                {t('الذكاء الاصطناعي في خدمة الأمان الرقمي', 'Artificial Intelligence for Digital Safety')}
              </h1>
              <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
                {t(
                  'نعمل على تأهيل الشباب والأسر لتوظيف الذكاء الاصطناعي بوعي ومسؤولية، وحماية المجتمع من مخاطر التزييف العميق والاحتيال الإلكتروني وانتهاك خصوصية البيانات.',
                  'We empower youth and families to adopt AI responsibly while protecting communities from deepfakes, online fraud, and data privacy violations.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="/courses"
                  onClick={navClick('/courses')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#13A89E] hover:bg-[#0E877F] text-white text-sm font-bold transition-colors whitespace-nowrap"
                >
                  <GraduationCap className="w-4 h-4" aria-hidden="true" />
                  <span>{t('استكشف الأكاديمية الرقمية', 'Explore Digital Academy')}</span>
                </a>
                <a
                  href="/join"
                  onClick={navClick('/join')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/30 hover:border-[#13A89E] hover:bg-white/10 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{t('انضم للمبادرة', 'Join Initiative')}</span>
                  <ArrowIcon className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] rounded-xl overflow-hidden border border-white/15 bg-[#0B2545]">
                <SafeImage
                  src="/assets/images/safe_ai_hero_1797873858083.jpg"
                  alt="الذكاء الاصطناعي الآمن والأخلاقي وحماية البيانات في مبادرة جيل رقمي آمن"
                  fallbackTitle="الذكاء الاصطناعي في خدمة الأمان الرقمي"
                  width={1280}
                  height={720}
                  loading="eager"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Overview Card: Vision & Risk Protection */}
      <section className="bg-white border-b border-gray-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#F3F4F6] border border-gray-200 rounded-xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-bold text-[#13A89E]">
                {t('رؤية المبادرة للذكاء الاصطناعي الأخلاقي', 'Ethical AI Vision')}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                {t('تمكين رقمي مسؤول يضع سلامة الإنسان أولًا', 'Responsible Innovation Centered on Human Safety')}
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-2xl">
                {t(
                  'تتبنّى مبادرة «جيل رقمي آمن» نهجًا عمليًا يوازن بين الاستفادة من قدرات الذكاء الاصطناعي في التعليم والعمل والتنمية المجتمعية، وبين بناء درع معرفي يحمي الشباب والأسر والمؤسسات من المخاطر التقنية المتسارعة في مصر والمنطقة.',
                  'Safe Digital Generation balances harnessing AI for education, employment, and development with building practical literacy that shields youth, families, and institutions from emerging digital threats.'
                )}
              </p>
            </div>

            <div className="lg:col-span-5 divide-y divide-gray-300/70 bg-white border border-gray-200 rounded-xl p-5">
              {risks.map((risk, idx) => (
                <div key={idx} className={idx === 0 ? 'pb-3.5' : idx === risks.length - 1 ? 'pt-3.5' : 'py-3.5'}>
                  <h3 className="text-sm font-bold text-[#0B2545] font-display">{risk.title_ar}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">{risk.desc_ar}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Equal-Height Strategic Objectives */}
      <section className="py-14 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold text-[#13A89E]">{t('الأهداف الاستراتيجية', 'Strategic Objectives')}</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
              {t('أربعة أهداف محورية لحماية المجتمع الرقمي', 'Four Strategic Objectives for Digital Protection')}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {objectives.map((obj) => {
              const Icon = obj.icon;
              return (
                <article
                  key={obj.num}
                  className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col h-full transition-colors hover:border-[#13A89E]"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-11 h-11 rounded-lg bg-[#0B2545] text-[#5EEAD4] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-500">{obj.num}</span>
                  </div>
                  <h3 className="text-base font-bold text-[#0B2545] font-display leading-snug mb-2">
                    {t(obj.title_ar, obj.title_en)}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed flex-1">{obj.desc_ar}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3 Applied Learning Tracks */}
      <section className="bg-white py-14 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold text-[#13A89E]">{t('برامج التأهيل العملي', 'Applied Learning Pathways')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545] font-display">
                {t('ثلاثة مسارات تعلم تطبيقية في الذكاء الاصطناعي الآمن', 'Three Applied Learning Tracks')}
              </h2>
            </div>
            <a
              href="/courses"
              onClick={navClick('/courses')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B2545] hover:text-[#13A89E] transition-colors whitespace-nowrap"
            >
              <span>{t('الانتقال إلى الدورات التدريبية', 'Go to Courses')}</span>
              <ArrowIcon className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {tracks.map((track) => {
              const Icon = track.icon;
              return (
                <article
                  key={track.num}
                  className="bg-[#F3F4F6]/70 border border-gray-200 rounded-xl p-6 flex flex-col h-full justify-between"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#13A89E]">
                        {t(`المسار ${track.num}`, `Track ${track.num}`)}
                      </span>
                      <div className="w-10 h-10 rounded-lg bg-[#13A89E]/15 text-[#0B2545] flex items-center justify-center">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-[#0B2545] font-display">{t(track.title_ar, track.title_en)}</h3>
                      <p className="text-xs font-semibold text-slate-600 mt-1">{track.focus_ar}</p>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">{track.desc_ar}</p>
                    <ul className="space-y-2 pt-2 border-t border-gray-200">
                      {track.outcomes_ar.map((out, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-[#13A89E] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{out}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-6">
                    <a
                      href="/join"
                      onClick={navClick('/join')}
                      className="inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B2545] hover:bg-[#13315C] text-white text-xs font-bold transition-colors"
                    >
                      <Target className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('سجّل اهتمامك بالمسار', 'Register Interest')}</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Institutional CTA */}
      <section className="py-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#0B2545] text-white rounded-xl p-6 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-xl sm:text-2xl font-bold font-display">
                {t('شارك في نشر ثقافة الذكاء الاصطناعي الآمن', 'Join Our Safe AI Awareness Mission')}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                {t(
                  'انضم إلى فرق التوعية والتدريب في مبادرة جيل رقمي آمن أو تواصل معنا لتنفيذ ورش عمل متخصصة داخل المدارس والجامعات ومراكز الشباب.',
                  'Join our awareness and training teams or contact us to host specialized workshops at schools, universities, and youth centers.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="/join"
                onClick={navClick('/join')}
                className="px-5 py-2.5 rounded-lg bg-[#13A89E] hover:bg-[#0E877F] text-white text-sm font-bold whitespace-nowrap"
              >
                {t('انضم للمبادرة', 'Join Initiative')}
              </a>
              <a
                href="/contact"
                onClick={navClick('/contact')}
                className="px-5 py-2.5 rounded-lg border border-white/30 hover:border-[#13A89E] text-white text-sm font-semibold whitespace-nowrap"
              >
                {t('تواصل معنا', 'Contact Us')}
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
