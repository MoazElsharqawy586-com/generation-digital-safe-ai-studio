export interface RouteSeoMeta {
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  keywordsAr: string;
  schemaType?: 'WebPage' | 'AboutPage' | 'CollectionPage' | 'ContactPage';
  breadcrumbLabelAr: string;
  breadcrumbLabelEn: string;
  noindex?: boolean;
}

export const DEFAULT_HOME_SEO_TITLE =
  'مبادرة جيل رقمي آمن | SAFE DIGITAL GENERATION – معاً لمستقبل رقمي آمن';

export const DEFAULT_HOME_SEO_DESC =
  'الموقع الرسمي لمبادرة جيل رقمي آمن في مصر، للتوعية بالأمن والسلامة الرقمية وتعزيز الثقافة التكنولوجية ومهارات الشباب في البرمجة والذكاء الاصطناعي والتصميم، نحو فضاء رقمي آمن للجميع.';

export const DEFAULT_KEYWORDS_AR =
  'جيل رقمي آمن، الأمان الرقمي، الأمن السيبراني، التوعية الرقمية، الذكاء الاصطناعي الآمن، الشباب، الجيزة، مصر، مبادرة جيل رقمي آمن، SAFE DIGITAL GENERATION، السلامة الرقمية، الثقافة الرقمية، تمكين الشباب رقمياً';

export function buildRouteSeoMap(settings: Record<string, string>): Record<string, RouteSeoMeta> {
  const siteShort = settings.site_name_ar || 'مبادرة جيل رقمي آمن';
  const siteBrand = siteShort.startsWith('مبادرة') ? siteShort : `مبادرة ${siteShort}`;
  const baseTitle =
    settings.seo_title &&
    settings.seo_title !== 'جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION' &&
    settings.seo_title !== 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION'
      ? settings.seo_title
      : DEFAULT_HOME_SEO_TITLE;

  const baseDesc =
    settings.seo_description &&
    settings.seo_description !==
      'المنصة الرسمية لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.'
      ? settings.seo_description
      : DEFAULT_HOME_SEO_DESC;

  return {
    '/': {
      titleAr: baseTitle,
      titleEn: 'Safe Digital Generation Initiative | SAFE DIGITAL GENERATION — Together for a Safe Digital Future',
      descAr: baseDesc,
      descEn:
        'Official website of Safe Digital Generation initiative in Egypt, advancing digital safety awareness, technological literacy, coding, AI, and youth empowerment.',
      keywordsAr: DEFAULT_KEYWORDS_AR,
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'الرئيسية',
      breadcrumbLabelEn: 'Home'
    },
    '/about': {
      titleAr: `من نحن والرؤية والمظلة الرسمية | ${siteBrand}`,
      titleEn: 'About Us, Vision & Official Umbrella | Safe Digital Generation',
      descAr:
        'تعرف على مبادرة جيل رقمي آمن في مصر، رؤيتها ورسالتها نحو فضاء رقمي آمن للجميع، ومظلتها الرسمية تحت الاتحاد النوعي حكاية وطن المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.',
      descEn:
        'Learn about Safe Digital Generation initiative in Egypt, its vision, mission, and official umbrella under Hikayat Watan Union (Reg. 1279/2025, Ministry of Social Solidarity).',
      keywordsAr:
        'من نحن مبادرة جيل رقمي آمن, مبادرة جيل رقمي آمن مصر, الاتحاد النوعي حكاية وطن 1279 لسنة 2025, وزارة التضامن الاجتماعي, نحو فضاء رقمي آمن للجميع',
      schemaType: 'AboutPage',
      breadcrumbLabelAr: 'من نحن والرؤية',
      breadcrumbLabelEn: 'About Us'
    },
    '/goals': {
      titleAr: `أهداف ${siteBrand} الاستراتيجية | 12 هدفاً للتمكين والأمن الرقمي`,
      titleEn: 'Strategic Goals | Safe Digital Generation Initiative',
      descAr:
        'استعرض الأهداف الاثني عشر لمبادرة جيل رقمي آمن في مصر لنشر الثقافة الرقمية والأمن السيبراني ومكافحة العنف الرقمي وتأهيل الشباب في البرمجة والذكاء الاصطناعي.',
      descEn:
        'Explore the 12 strategic goals of Safe Digital Generation in cybersecurity, digital citizenship, coding, and youth tech empowerment.',
      keywordsAr:
        'أهداف مبادرة جيل رقمي آمن, الأمن الرقمي, السلامة الرقمية, الثقافة الرقمية, تمكين الشباب رقمياً, مكافحة التنمر الإلكتروني',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'أهداف المبادرة',
      breadcrumbLabelEn: 'Initiative Goals'
    },
    '/leadership': {
      titleAr: `القيادات والهيكل التنظيمي | ${siteBrand}`,
      titleEn: 'Leadership & Organizational Structure | Safe Digital Generation',
      descAr:
        'تعرف على رئيس وقيادات مبادرة جيل رقمي آمن، مجلس الإدارة، منسقي المحافظات، ورؤساء اللجان التخصصية المسؤولة عن تنفيذ أنشطة التوعية والتدريب في مصر.',
      descEn:
        'Meet the president, vice presidents, board members, and specialized committee heads of Safe Digital Generation initiative.',
      keywordsAr:
        'قيادات مبادرة جيل رقمي آمن, الهيكل التنظيمي مبادرة جيل رقمي آمن, قيادات التوعية الرقمية في مصر, رؤساء اللجان',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'القيادات والهيكل التنظيمي',
      breadcrumbLabelEn: 'Leadership'
    },
    '/committees': {
      titleAr: `اللجان وفرق العمل الـ 13 | ${siteBrand}`,
      titleEn: '13 Specialized Committees & Teams | Safe Digital Generation',
      descAr:
        'استكشف اللجان وفرق العمل الـ 13 المتخصصة في مبادرة جيل رقمي آمن وتعرف على مهام كل لجنة وأهدافها في خدمة الأمان الرقمي وتمكين الشباب.',
      descEn:
        'Discover the 13 specialized committees driving digital safety awareness, tech training, media, and community impact across Egypt.',
      keywordsAr:
        'لجان مبادرة جيل رقمي آمن, اللجان وفرق العمل الـ 13, الأمن السيبراني, التكنولوجيا والبرمجة, التدريب, تمكين الشباب رقمياً',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'اللجان وفرق العمل الـ 13',
      breadcrumbLabelEn: 'Committees'
    },
    '/events': {
      titleAr: `الأنشطة والفعاليات والندوات | ${siteBrand}`,
      titleEn: 'Events, Workshops & Seminars | Safe Digital Generation',
      descAr:
        'جدول الندوات التوعوية، ورش العمل الميدانية والأونلاين، والمؤتمرات والحملات التي تنظمها مبادرة جيل رقمي آمن في الجامعات ومراكز الشباب بمصر.',
      descEn:
        'Schedule of awareness seminars, workshops, conferences, and digital safety campaigns by Safe Digital Generation across Egypt.',
      keywordsAr:
        'فعاليات مبادرة جيل رقمي آمن, مبادرات التوعية الرقمية في مصر, ندوات الأمن الرقمي, ورش السلامة الرقمية',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الأنشطة والفعاليات',
      breadcrumbLabelEn: 'Events & Activities'
    },
    '/news-and-events': {
      titleAr: `الأخبار والأنشطة والفعاليات | ${siteBrand}`,
      titleEn: 'News, Activities & Events | Safe Digital Generation',
      descAr:
        'بوابة المركز الإعلامي الموحدة لمتابعة أخبار مبادرة جيل رقمي آمن وبياناتها الرسمية إلى جانب جدول الندوات وورش العمل القادمة والتسجيل فيها.',
      descEn:
        'Unified hub for Safe Digital Generation news, press releases, and upcoming awareness events and workshops.',
      keywordsAr:
        'أخبار وفعاليات مبادرة جيل رقمي آمن, مبادرة جيل رقمي آمن مصر, التوعية الرقمية, الأمن الرقمي',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الأخبار والفعاليات',
      breadcrumbLabelEn: 'News & Events'
    },
    '/trainings': {
      titleAr: `البرامج التدريبية في التكنولوجيا والذكاء الاصطناعي والأمن الرقمي | ${siteBrand}`,
      titleEn: 'Training Programs in Tech, AI & Cybersecurity | Safe Digital Generation',
      descAr:
        'برامج ومسارات تدريبية مجانية لشباب مصر في الأمن السيبراني، البرمجة، الذكاء الاصطناعي، التصميم والميديا، والسلامة الرقمية من مبادرة جيل رقمي آمن.',
      descEn:
        'Free youth training programs in cybersecurity, programming, AI, design, and digital safety by Safe Digital Generation.',
      keywordsAr:
        'التدريب على التكنولوجيا والذكاء الاصطناعي, دورات الأمن السيبراني للشباب, دورات البرمجة مبادرة جيل رقمي آمن, تمكين الشباب رقمياً',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'البرامج التدريبية',
      breadcrumbLabelEn: 'Training Programs'
    },
    '/news': {
      titleAr: `الأخبار والبيانات الإعلامية الرسمية | ${siteBrand}`,
      titleEn: 'Official News & Press Releases | Safe Digital Generation',
      descAr:
        'المركز الإعلامي لمبادرة جيل رقمي آمن: تابع أحدث الأخبار، البيانات الرسمية، التقارير الميدانية، وإنجازات المبادرة في التوعية الرقمية وتدريب الشباب.',
      descEn:
        'Official newsroom and press releases of Safe Digital Generation initiative covering youth tech training and digital safety.',
      keywordsAr:
        'أخبار مبادرة جيل رقمي آمن, بيانات مبادرة جيل رقمي آمن, التوعية الرقمية في مصر, SAFE DIGITAL GENERATION news',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الأخبار والبيانات',
      breadcrumbLabelEn: 'News'
    },
    '/projects': {
      titleAr: `المبادرات والمشروعات المجتمعية والرقمية | ${siteBrand}`,
      titleEn: 'Community & Digital Projects | Safe Digital Generation',
      descAr:
        'تعرف على المشروعات والحملات الميدانية التي تنفذها مبادرة جيل رقمي آمن في المدارس والجامعات ومراكز الشباب لنشر السلامة الرقمية ومكافحة الابتزاز الإلكتروني.',
      descEn:
        'Community projects and digital safety campaigns led by Safe Digital Generation across schools, universities, and youth centers.',
      keywordsAr:
        'مشروعات مبادرة جيل رقمي آمن, مبادرات التوعية الرقمية في مصر, السلامة الرقمية للطلاب, مكافحة العنف الرقمي',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'المبادرات والمشروعات',
      breadcrumbLabelEn: 'Projects'
    },
    '/gallery': {
      titleAr: `معرض الصور والفيديوهات التوثيقي | ${siteBrand}`,
      titleEn: 'Photo & Video Gallery | Safe Digital Generation',
      descAr:
        'الأرشيف البصري لندوات التوعية الرقمية، ورش البرمجة والأمن السيبراني، والمشاركات المجتمعية لمبادرة جيل رقمي آمن في مختلف المحافظات.',
      descEn:
        'Visual documentation and media gallery of Safe Digital Generation seminars, workshops, and community engagements.',
      keywordsAr:
        'صور فعاليات مبادرة جيل رقمي آمن, معرض مبادرة جيل رقمي آمن, ورش التوعية الرقمية مصر',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'معرض الصور والفيديوهات',
      breadcrumbLabelEn: 'Media Gallery'
    },
    '/join': {
      titleAr: `انضم إلى ${siteBrand} | استمارة العضوية والتطوع والكارنيه الإلكتروني`,
      titleEn: 'Join Safe Digital Generation | Membership & Volunteering Form',
      descAr:
        'سجل الآن للانضمام والتطوع في لجان مبادرة جيل رقمي آمن في مصر، اختر تخصصك التقني أو التوعوي واحصل على رقم العضوية والكارنيه الإلكتروني الرسمي.',
      descEn:
        'Apply online to join and volunteer with Safe Digital Generation committees across Egypt and receive your electronic membership card.',
      keywordsAr:
        'انضم إلى مبادرة جيل رقمي آمن, التطوع في مبادرة جيل رقمي آمن, عضوية مبادرة جيل رقمي آمن مصر, كارنيه مبادرة جيل رقمي آمن',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'انضم إلى المبادرة',
      breadcrumbLabelEn: 'Join Initiative'
    },
    '/trainers/join': {
      titleAr: `انضم إلى فريق المدربين المعتمدين | ${siteBrand}`,
      titleEn: 'Join Certified Trainers Team | Safe Digital Generation',
      descAr:
        'استمارة التقديم الرسمية للانضمام إلى فريق المدربين المعتمدين بمبادرة جيل رقمي آمن في التكنولوجيا والذكاء الاصطناعي والأمن السيبراني والمهارات الرقمية.',
      descEn:
        'Apply to join the Certified Trainers Team of Safe Digital Generation in cybersecurity, AI, programming, and digital skills.',
      keywordsAr:
        'فريق المدربين المعتمدين, مدرب معتمد جيل رقمي آمن, اعتماد مدربين تكنولوجيا, مدرب أمن سيبراني, مدرب ذكاء اصطناعي',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'فريق المدربين المعتمدين',
      breadcrumbLabelEn: 'Certified Trainers Team'
    },
    '/partners': {
      titleAr: `الشركاء والمظلة الرسمية | ${siteBrand}`,
      titleEn: 'Partners & Official Umbrella | Safe Digital Generation',
      descAr:
        'الجهات الرسمية والشركاء والداعمون لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.',
      descEn:
        'Official institutions, umbrella federation, and strategic partners supporting Safe Digital Generation in Egypt.',
      keywordsAr:
        'شركاء مبادرة جيل رقمي آمن, الاتحاد النوعي حكاية وطن, وزارة التضامن الاجتماعي, إشهار 1279 لسنة 2025',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الشركاء والمظلة الرسمية',
      breadcrumbLabelEn: 'Partners'
    },
    '/library': {
      titleAr: `المكتبة الرقمية وأدلة السلامة والأمن السيبراني | ${siteBrand}`,
      titleEn: 'Digital Library & Cybersecurity Guides | Safe Digital Generation',
      descAr:
        'حمّل أدلة السلامة الرقمية، حقائب التوعية بمكافحة التنمر والابتزاز الإلكتروني، ومصادر تعلم البرمجة والذكاء الاصطناعي من المكتبة الرقمية لمبادرة جيل رقمي آمن.',
      descEn:
        'Download digital safety guides, anti-cyberbullying kits, and tech learning resources from Safe Digital Generation library.',
      keywordsAr:
        'المكتبة الرقمية مبادرة جيل رقمي آمن, أدلة السلامة الرقمية, الثقافة الرقمية, كتب الأمن الرقمي للشباب',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'المكتبة الرقمية',
      breadcrumbLabelEn: 'Digital Library'
    },
    '/contact': {
      titleAr: `تواصل معنا | الإدارة الرسمية لـ ${siteBrand}`,
      titleEn: 'Contact Us | Safe Digital Generation Official Channels',
      descAr:
        'تواصل مع إدارة مبادرة جيل رقمي آمن عبر البريد الرسمي أو واتساب أو نموذج المراسلة للاستفسارات والتعاون المؤسسي والفعاليات التدريبية في مصر.',
      descEn:
        'Contact Safe Digital Generation administration via email, WhatsApp, or contact form for inquiries and institutional partnerships.',
      keywordsAr:
        'تواصل مع مبادرة جيل رقمي آمن, بريد مبادرة جيل رقمي آمن, رقم مبادرة جيل رقمي آمن, شراكات التوعية الرقمية',
      schemaType: 'ContactPage',
      breadcrumbLabelAr: 'تواصل معنا',
      breadcrumbLabelEn: 'Contact Us'
    },
    '/verify': {
      titleAr: `التحقق من الكارنيه الإلكتروني والشهادات المعتمدة | ${siteBrand}`,
      titleEn: 'Verify Electronic Card & Certificates | Safe Digital Generation',
      descAr:
        'بوابة التحقق الرقمي الفوري من صحة كارنيه العضوية وشهادات التدريب الصادرة عن مبادرة جيل رقمي آمن باستخدام رقم العضوية أو رمز QR.',
      descEn:
        'Instant digital verification portal for Safe Digital Generation membership cards and training certificates.',
      keywordsAr:
        'التحقق من كارنيه مبادرة جيل رقمي آمن, التحقق من شهادات مبادرة جيل رقمي آمن, بوابة التوثيق الرقمي',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'التحقق من الكارنيه والشهادات',
      breadcrumbLabelEn: 'Verify Card & Certificate'
    },
    '/safe-ai': {
      titleAr: `الذكاء الاصطناعي في خدمة الأمان الرقمي | ${siteBrand}`,
      titleEn: 'Safe & Ethical AI for Digital Safety | Safe Digital Generation',
      descAr:
        'قسم الذكاء الاصطناعي الآمن في مبادرة جيل رقمي آمن: مواجهة التزييف العميق، كشف الاحتيال الإلكتروني، حماية خصوصية البيانات، وثلاثة مسارات تعليمية وتطبيقية للشباب في الجيزة ومصر.',
      descEn:
        'Safe and ethical AI program by Safe Digital Generation addressing deepfakes, online fraud detection, data privacy, and applied youth learning tracks.',
      keywordsAr:
        'الذكاء الاصطناعي الآمن، التزييف العميق، الأمان الرقمي، الأمن السيبراني، التوعية الرقمية، جيل رقمي آمن، الشباب، الجيزة، مصر',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الذكاء الاصطناعي الآمن',
      breadcrumbLabelEn: 'Safe AI'
    },
    '/ai-safety': {
      titleAr: `الذكاء الاصطناعي في خدمة الأمان الرقمي | ${siteBrand}`,
      titleEn: 'Safe & Ethical AI for Digital Safety | Safe Digital Generation',
      descAr:
        'قسم الذكاء الاصطناعي الآمن في مبادرة جيل رقمي آمن: مواجهة التزييف العميق، كشف الاحتيال الإلكتروني، حماية خصوصية البيانات، وثلاثة مسارات تعليمية وتطبيقية للشباب في الجيزة ومصر.',
      descEn:
        'Safe and ethical AI program by Safe Digital Generation addressing deepfakes, online fraud detection, data privacy, and applied youth learning tracks.',
      keywordsAr:
        'الذكاء الاصطناعي الآمن، التزييف العميق، الأمان الرقمي، الأمن السيبراني، التوعية الرقمية، جيل رقمي آمن، الشباب، الجيزة، مصر',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الذكاء الاصطناعي الآمن',
      breadcrumbLabelEn: 'Safe AI'
    },
    '/academy': {
      titleAr: `الأكاديمية الرقمية والدورات المعتمدة | ${siteBrand}`,
      titleEn: 'Digital Academy & Accredited Courses | Safe Digital Generation',
      descAr:
        'تصفح الدورات والبرامج التدريبية المعتمدة داخل الأكاديمية الرقمية لمبادرة جيل رقمي آمن في الأمن السيبراني والذكاء الاصطناعي الآمن والبرمجة للشباب.',
      descEn:
        'Browse accredited courses and training programs inside Safe Digital Generation Digital Academy.',
      keywordsAr: 'الأكاديمية الرقمية، دورات الأمن السيبراني، الذكاء الاصطناعي الآمن، جيل رقمي آمن',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الأكاديمية الرقمية',
      breadcrumbLabelEn: 'Digital Academy'
    },
    '/achievements': {
      titleAr: `الشهادات والإنجازات الموثقة | ${siteBrand}`,
      titleEn: 'Verified Certificates & Achievements | Safe Digital Generation',
      descAr:
        'السجل الرسمي الموثق لجميع شهادات الشكر والتقدير المعتمدة الصادرة عن مبادرة جيل رقمي آمن بما يشمل دفعة الـ 22 شهادة (GD-2026-001 حتى GD-2026-022) مع التحقق الفوري عبر QR.',
      descEn:
        'Verified registry of certificates and achievements issued by Safe Digital Generation including all 22 GD-2026 certificates with QR verification.',
      keywordsAr:
        'شهادات جيل رقمي آمن، إنجازات مبادرة جيل رقمي آمن، GD-2026-001، التحقق من الشهادات، QR',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الشهادات والإنجازات',
      breadcrumbLabelEn: 'Achievements'
    },
    '/certificates': {
      titleAr: `الشهادات والإنجازات الموثقة | ${siteBrand}`,
      titleEn: 'Verified Certificates & Achievements | Safe Digital Generation',
      descAr:
        'السجل الرسمي الموثق لجميع شهادات الشكر والتقدير المعتمدة الصادرة عن مبادرة جيل رقمي آمن بما يشمل دفعة الـ 22 شهادة (GD-2026-001 حتى GD-2026-022) مع التحقق الفوري عبر QR.',
      descEn:
        'Verified registry of certificates and achievements issued by Safe Digital Generation including all 22 GD-2026 certificates with QR verification.',
      keywordsAr:
        'شهادات جيل رقمي آمن، إنجازات مبادرة جيل رقمي آمن، GD-2026-001، التحقق من الشهادات، QR',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'الشهادات والإنجازات',
      breadcrumbLabelEn: 'Achievements'
    },
    '/teams': {
      titleAr: `اللجان وفرق العمل الـ 13 | ${siteBrand}`,
      titleEn: '13 Specialized Committees & Teams | Safe Digital Generation',
      descAr:
        'استكشف اللجان وفرق العمل الـ 13 المتخصصة في مبادرة جيل رقمي آمن وتعرف على مهام كل لجنة وأهدافها في خدمة الأمان الرقمي وتمكين الشباب.',
      descEn:
        'Discover the 13 specialized committees driving digital safety awareness, tech training, media, and community impact across Egypt.',
      keywordsAr: 'لجان مبادرة جيل رقمي آمن، فرق العمل الـ 13، الأمن السيبراني، التوعية الرقمية',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'اللجان وفرق العمل الـ 13',
      breadcrumbLabelEn: 'Committees & Teams'
    },
    '/media-center': {
      titleAr: `المركز الإعلامي والأخبار والفعاليات | ${siteBrand}`,
      titleEn: 'Media Center, News & Events | Safe Digital Generation',
      descAr:
        'المركز الإعلامي الرسمي لمتابعة أحدث أخبار وبيانات مبادرة جيل رقمي آمن والفعاليات والأنشطة والندوات القادمة.',
      descEn:
        'Official media center for Safe Digital Generation news, press releases, and upcoming events.',
      keywordsAr: 'المركز الإعلامي، أخبار جيل رقمي آمن، فعاليات المبادرة، التوعية الرقمية',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'المركز الإعلامي',
      breadcrumbLabelEn: 'Media Center'
    },
    '/certificates-2026': {
      titleAr: `شهادات شكر وتقدير 2026 (22 شهادة) | ${siteBrand}`,
      titleEn: 'Appreciation Certificates 2026 (22 Certificates) | Safe Digital Generation',
      descAr:
        'بوابة عرض وتحميل والتحقق من الـ 22 شهادة شكر وتقدير المعتمدة لورشة مهارات التواصل الفعّال وتطوير الذات والتخطيط للأهداف وصناعة التأثير بتاريخ 2026-12-19.',
      descEn:
        'Download and verify all 22 appreciation certificates from the 2026-12-19 workshop.',
      keywordsAr: 'شهادات 2026، GD-2026، جيل رقمي آمن، شهادات شكر وتقدير',
      schemaType: 'CollectionPage',
      breadcrumbLabelAr: 'شهادات 2026',
      breadcrumbLabelEn: 'Certificates 2026'
    },
    '/privacy-policy': {
      titleAr: `سياسة الخصوصية وحماية البيانات | ${siteBrand}`,
      titleEn: 'Privacy Policy | Safe Digital Generation',
      descAr:
        'سياسة الخصوصية وحماية البيانات الشخصية في منصة مبادرة جيل رقمي آمن.',
      descEn: 'Privacy and data protection policy of Safe Digital Generation.',
      keywordsAr: 'سياسة الخصوصية، حماية البيانات، جيل رقمي آمن',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'سياسة الخصوصية',
      breadcrumbLabelEn: 'Privacy Policy'
    },
    '/terms': {
      titleAr: `الشروط والأحكام | ${siteBrand}`,
      titleEn: 'Terms & Conditions | Safe Digital Generation',
      descAr:
        'الشروط والأحكام المنظمة لاستخدام المنصة الرسمية لمبادرة جيل رقمي آمن والأكاديمية الرقمية.',
      descEn: 'Terms and conditions for using Safe Digital Generation official platform.',
      keywordsAr: 'الشروط والأحكام، جيل رقمي آمن',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'الشروط والأحكام',
      breadcrumbLabelEn: 'Terms & Conditions'
    },
    '/member': {
      titleAr: `بوابة العضو والكارنيه الإلكتروني | ${siteBrand}`,
      titleEn: 'Member Portal | Safe Digital Generation',
      descAr: baseDesc,
      descEn: baseDesc,
      keywordsAr: '',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'بوابة العضو',
      breadcrumbLabelEn: 'Member Portal',
      noindex: true
    },
    '/admin': {
      titleAr: `لوحة الإدارة | ${siteBrand}`,
      titleEn: 'Admin Dashboard | Safe Digital Generation',
      descAr: baseDesc,
      descEn: baseDesc,
      keywordsAr: '',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'لوحة الإدارة',
      breadcrumbLabelEn: 'Admin Dashboard',
      noindex: true
    },
    '/dashboard': {
      titleAr: `لوحة التحكم | ${siteBrand}`,
      titleEn: 'Dashboard | Safe Digital Generation',
      descAr: baseDesc,
      descEn: baseDesc,
      keywordsAr: '',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'لوحة التحكم',
      breadcrumbLabelEn: 'Dashboard',
      noindex: true
    },
    '/login': {
      titleAr: `تسجيل الدخول | ${siteBrand}`,
      titleEn: 'Login | Safe Digital Generation',
      descAr: baseDesc,
      descEn: baseDesc,
      keywordsAr: '',
      schemaType: 'WebPage',
      breadcrumbLabelAr: 'تسجيل الدخول',
      breadcrumbLabelEn: 'Login',
      noindex: true
    }
  };
}
