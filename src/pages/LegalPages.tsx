import React, { useEffect } from 'react';
import { Mail, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { applyItemSeoMeta } from '../components/LiveUpdatesWidget';

export const PrivacyPolicyPage: React.FC = () => {
  const { t, settings } = useApp();

  useEffect(() => {
    applyItemSeoMeta({
      title: 'سياسة الخصوصية | مبادرة جيل رقمي آمن',
      description:
        'تعرف على سياسة الخصوصية وحماية البيانات الشخصية في منصة مبادرة جيل رقمي آمن، وكيفية التعامل الآمن مع بيانات الأعضاء والمتدربين.',
      path: '/privacy-policy',
      type: 'website',
      siteUrl: settings.site_url
    });
  }, [settings.site_url]);

  return (
    <div className="bg-[#F3F4F6] min-h-screen">
      <section className="bg-[#0B2545] text-white border-b-4 border-[#13A89E]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-4">
          <Breadcrumbs items={[{ label: t('سياسة الخصوصية', 'Privacy Policy') }]} />
          <h1 className="text-3xl sm:text-4xl font-extrabold font-display">
            {t('سياسة الخصوصية وحماية البيانات', 'Privacy & Data Protection Policy')}
          </h1>
          <p className="text-sm text-slate-300 font-mono-num">آخر تحديث: 2026-12-21</p>
        </div>
      </section>

      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-gray-200 rounded-xl p-6 sm:p-10 space-y-8 text-sm sm:text-base text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">1. التزامنا بحماية الخصوصية</h2>
            <p>
              تلتزم مبادرة «جيل رقمي آمن» بحماية سرية وخصوصية البيانات الشخصية الخاصة بالأعضاء والمتطوعين والمتدربين وزوار المنصة، وفق أفضل معايير الأمان الرقمي والممارسات المؤسسية المسؤولة.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">2. البيانات التي يتم جمعها</h2>
            <p>
              تقتصر البيانات المطلوبة في استمارات الانضمام أو التدريب أو التواصل على المعلومات الأساسية اللازمة لإتمام الخدمة، مثل الاسم الكامل، ووسيلة التواصل (البريد الإلكتروني أو رقم الهاتف)، والمحافظة، والاهتمامات التدريبية أو التطوعية.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">3. أغراض استخدام البيانات</h2>
            <p>
              تُستخدم البيانات حصريًا لإدارة العضويات واللجان، والتنسيق للدورات والفعاليات، وإصدار الشهادات المعتمدة والتحقق الإلكتروني منها، وإرسال التحديثات والنشرات لمن وافق على الاشتراك. لا يتم بيع أو تأجير أي بيانات شخصية لأطراف خارجية.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">4. تأمين المعلومات وحقوق المستخدم</h2>
            <p>
              تطبّق المنصة ضوابط تقنية وإدارية لحماية قواعد البيانات وصلاحيات الوصول، كما يحق لأي مستخدم طلب مراجعة بياناته أو تصحيحها أو إلغاء اشتراكه في النشرة البريدية في أي وقت.
            </p>
          </section>

          <section className="pt-6 border-t border-gray-200 space-y-2">
            <h2 className="text-lg font-bold text-[#0B2545] font-display">التواصل بخصوص الخصوصية</h2>
            <div className="flex flex-wrap gap-6 text-sm text-[#0B2545] font-semibold">
              <a href="mailto:generationdigitalsafe@gmail.com" className="inline-flex items-center gap-2 hover:text-[#13A89E]">
                <Mail className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                <span className="font-mono-num" dir="ltr">generationdigitalsafe@gmail.com</span>
              </a>
              <a href="tel:01277714301" className="inline-flex items-center gap-2 hover:text-[#13A89E]">
                <Phone className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                <span className="font-mono-num" dir="ltr">01277714301</span>
              </a>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
};

export const TermsPage: React.FC = () => {
  const { t, settings } = useApp();

  useEffect(() => {
    applyItemSeoMeta({
      title: 'الشروط والأحكام | مبادرة جيل رقمي آمن',
      description:
        'اطّلع على الشروط والأحكام المنظمة لاستخدام منصة مبادرة جيل رقمي آمن، وبرامج الأكاديمية الرقمية، ونظام التحقق من الشهادات والعضويات.',
      path: '/terms',
      type: 'website',
      siteUrl: settings.site_url
    });
  }, [settings.site_url]);

  return (
    <div className="bg-[#F3F4F6] min-h-screen">
      <section className="bg-[#0B2545] text-white border-b-4 border-[#13A89E]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-4">
          <Breadcrumbs items={[{ label: t('الشروط والأحكام', 'Terms & Conditions') }]} />
          <h1 className="text-3xl sm:text-4xl font-extrabold font-display">
            {t('الشروط والأحكام المنظمة لاستخدام المنصة', 'Terms & Conditions of Use')}
          </h1>
          <p className="text-sm text-slate-300 font-mono-num">آخر تحديث: 2026-12-21</p>
        </div>
      </section>

      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-white border border-gray-200 rounded-xl p-6 sm:p-10 space-y-8 text-sm sm:text-base text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">1. قبول الشروط</h2>
            <p>
              باستخدامك للمنصة الرسمية لمبادرة «جيل رقمي آمن»، فإنك توافق على الالتزام بهذه الشروط والأحكام واستخدام المنصة ومحتوياتها للأغراض التعليمية والتوعوية والمؤسسية المشروعة فقط.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">2. دقة البيانات والعضوية</h2>
            <p>
              يلتزم المتقدمون للانضمام أو التدريب بتقديم بيانات صحيحة ومحدّثة. تحتفظ إدارة المبادرة بحق مراجعة أو قبول أو تعليق أي طلب أو حساب يخالف قواعد السلوك المهني أو قيم المبادرة.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">3. الشهادات والتحقق الرقمي</h2>
            <p>
              جميع الشهادات الصادرة عن المبادرة تحمل أرقامًا مرجعية فريدة ورموز تحقق إلكتروني (QR) مرتبطة مباشرة بقاعدة البيانات الرسمية. يُحظر التلاعب بأي شهادة أو استخدامها بصورة غير مصرح بها.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-bold text-[#0B2545] font-display">4. الملكية الفكرية والتحديثات</h2>
            <p>
              تعود حقوق المحتوى والشعارات والأدلة التوعوية والدورات المنشورة إلى مبادرة «جيل رقمي آمن» والجهات الشريكة لها وفق القوانين المعمول بها، ويجوز تحديث هذه الشروط بما يتماشى مع تطور خدمات المنصة.
            </p>
          </section>

          <section className="pt-6 border-t border-gray-200 space-y-2">
            <h2 className="text-lg font-bold text-[#0B2545] font-display">للاستفسارات القانونية والإدارية</h2>
            <div className="flex flex-wrap gap-6 text-sm text-[#0B2545] font-semibold">
              <a href="mailto:generationdigitalsafe@gmail.com" className="inline-flex items-center gap-2 hover:text-[#13A89E]">
                <Mail className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                <span className="font-mono-num" dir="ltr">generationdigitalsafe@gmail.com</span>
              </a>
              <a href="tel:01277714301" className="inline-flex items-center gap-2 hover:text-[#13A89E]">
                <Phone className="w-4 h-4 text-[#13A89E]" aria-hidden="true" />
                <span className="font-mono-num" dir="ltr">01277714301</span>
              </a>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
};
