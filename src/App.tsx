import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { FirebaseVaultProvider } from './context/FirebaseVaultContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { FloatingSocialStack } from './components/FloatingSocialStack';
import { HomePage } from './pages/HomePage';

const AboutPage = lazy(() => import('./pages/AboutGoalsPages').then((m) => ({ default: m.AboutPage })));
const GoalsPage = lazy(() => import('./pages/AboutGoalsPages').then((m) => ({ default: m.GoalsPage })));
const CommitteesPage = lazy(() => import('./pages/LeadershipCommitteesPages').then((m) => ({ default: m.CommitteesPage })));
const LeadershipPage = lazy(() => import('./pages/LeadershipCommitteesPages').then((m) => ({ default: m.LeadershipPage })));
const EventsPage = lazy(() => import('./pages/ProgramsPages').then((m) => ({ default: m.EventsPage })));
const ProjectsPage = lazy(() => import('./pages/ProgramsPages').then((m) => ({ default: m.ProjectsPage })));
const TrainingsPage = lazy(() => import('./pages/ProgramsPages').then((m) => ({ default: m.TrainingsPage })));
const GalleryPage = lazy(() => import('./pages/MediaPages').then((m) => ({ default: m.GalleryPage })));
const LibraryPage = lazy(() => import('./pages/MediaPages').then((m) => ({ default: m.LibraryPage })));
const NewsAndEventsPage = lazy(() => import('./pages/MediaPages').then((m) => ({ default: m.NewsAndEventsPage })));
const NewsPage = lazy(() => import('./pages/MediaPages').then((m) => ({ default: m.NewsPage })));
const ContactPage = lazy(() => import('./pages/JoinPartnersContactPages').then((m) => ({ default: m.ContactPage })));
const JoinPage = lazy(() => import('./pages/JoinPartnersContactPages').then((m) => ({ default: m.JoinPage })));
const PartnersPage = lazy(() => import('./pages/JoinPartnersContactPages').then((m) => ({ default: m.PartnersPage })));
const LoginPage = lazy(() => import('./pages/VerifyMemberLoginPages').then((m) => ({ default: m.LoginPage })));
const MemberPortalPage = lazy(() => import('./pages/VerifyMemberLoginPages').then((m) => ({ default: m.MemberPortalPage })));
const VerifyPage = lazy(() => import('./pages/VerifyMemberLoginPages').then((m) => ({ default: m.VerifyPage })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const StudentDashboardHome = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentDashboardHome })));
const StudentAllExamsPage = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentAllExamsPage })));
const StudentAllAssignmentsPage = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentAllAssignmentsPage })));
const StudentCertificatesPage = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentCertificatesPage })));
const StudentNotificationsPage = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentNotificationsPage })));
const StudentProfilePage = lazy(() => import('./pages/lms/StudentPortalPages').then((m) => ({ default: m.StudentProfilePage })));
const StudentCoursesPage = lazy(() => import('./pages/lms/StudentCoursesPage').then((m) => ({ default: m.StudentCoursesPage })));
const StudentCourseDetailsPage = lazy(() => import('./pages/lms/StudentCourseDetailsPage').then((m) => ({ default: m.StudentCourseDetailsPage })));
const PublicTrainingCatalogPage = lazy(() => import('./pages/lms/PublicCoursesPages').then((m) => ({ default: m.PublicTrainingCatalogPage })));
const PublicCourseDetailPage = lazy(() => import('./pages/lms/PublicCoursesPages').then((m) => ({ default: m.PublicCourseDetailPage })));
const PublicCourseRegisterPage = lazy(() => import('./pages/lms/PublicCoursesPages').then((m) => ({ default: m.PublicCourseRegisterPage })));
const RegistrationStatusPage = lazy(() => import('./pages/lms/PublicCoursesPages').then((m) => ({ default: m.RegistrationStatusPage })));
const VerifyCertificatePage = lazy(() => import('./pages/lms/PublicCoursesPages').then((m) => ({ default: m.VerifyCertificatePage })));
const AdminLmsDashboard = lazy(() => import('./pages/lms/AdminLmsDashboard').then((m) => ({ default: m.AdminLmsDashboard })));
const InstructorPortalPage = lazy(() => import('./pages/lms/InstructorPortalPage').then((m) => ({ default: m.InstructorPortalPage })));

const RouteFallback: React.FC = () => (
  <div className="min-h-[55vh] flex items-center justify-center bg-slate-50 text-slate-600 text-sm" role="status">
    جارٍ التحميل...
  </div>
);

const NotFoundPage: React.FC = () => {
  const { t, navigate } = useApp();
  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center space-y-6">
      <p className="text-sm font-mono-num font-bold text-blue-700">404</p>
      <h1 className="text-3xl sm:text-4xl font-bold text-slate-950 font-display">
        {t('الصفحة غير موجودة', 'Page Not Found')}
      </h1>
      <p className="text-slate-600 text-base leading-relaxed">
        {t(
          'عذراً، الرابط الذي طلبته غير متوفر أو تم نقله. يمكنك العودة إلى الصفحة الرئيسية أو استكشاف أقسام مبادرة جيل رقمي آمن.',
          'Sorry, the requested page could not be found. Return to the homepage or browse our sections below.'
        )}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
          className="px-6 py-2.5 text-sm font-semibold text-white rounded-xl"
          style={{ backgroundColor: 'var(--sdg-primary, #1d4ed8)' }}
        >
          {t('العودة للرئيسية', 'Back to Home')}
        </a>
        <a
          href="/news"
          onClick={(e) => {
            e.preventDefault();
            navigate('/news');
          }}
          className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 rounded-xl"
        >
          {t('الأخبار والبيانات', 'News')}
        </a>
        <a
          href="/trainings"
          onClick={(e) => {
            e.preventDefault();
            navigate('/trainings');
          }}
          className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 rounded-xl"
        >
          {t('البرامج التدريبية', 'Trainings')}
        </a>
        <a
          href="/contact"
          onClick={(e) => {
            e.preventDefault();
            navigate('/contact');
          }}
          className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 rounded-xl"
        >
          {t('تواصل معنا', 'Contact')}
        </a>
      </div>
    </section>
  );
};

const RouterView: React.FC = () => {
  const { currentPath } = useApp();
  const path = currentPath.replace(/\/+$/, '') || '/';

  const fullFallback = (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
      جارٍ التحميل...
    </div>
  );

  if (path === '/admin' || path === '/dashboard') {
    return (
      <Suspense fallback={fullFallback}>
        <AdminDashboard />
      </Suspense>
    );
  }
  if (path === '/admin/lms') {
    return (
      <Suspense fallback={fullFallback}>
        <AdminLmsDashboard />
      </Suspense>
    );
  }
  if (path === '/instructor') {
    return (
      <Suspense fallback={fullFallback}>
        <InstructorPortalPage />
      </Suspense>
    );
  }
  if (path === '/student-portal' || path.startsWith('/student-portal/')) {
    let portalNode: React.ReactNode = <StudentDashboardHome />;
    if (path === '/student-portal/courses' || path === '/student-portal/my-courses') {
      portalNode = <StudentCoursesPage />;
    } else if (/^\/student-portal\/courses\/\d+$/.test(path)) {
      portalNode = <StudentCourseDetailsPage courseId={Number(path.replace('/student-portal/courses/', ''))} />;
    } else if (path === '/student-portal/lessons') {
      portalNode = <StudentCourseDetailsPage />;
    } else if (path === '/student-portal/exams') {
      portalNode = <StudentAllExamsPage />;
    } else if (path === '/student-portal/assignments') {
      portalNode = <StudentAllAssignmentsPage />;
    } else if (path === '/student-portal/certificates') {
      portalNode = <StudentCertificatesPage />;
    } else if (path === '/student-portal/notifications') {
      portalNode = <StudentNotificationsPage />;
    } else if (path === '/student-portal/profile') {
      portalNode = <StudentProfilePage />;
    }
    return <Suspense fallback={fullFallback}>{portalNode}</Suspense>;
  }

  let content: React.ReactNode = <NotFoundPage />;

  if (path === '/') content = <HomePage />;
  else if (path === '/about') content = <AboutPage />;
  else if (path === '/goals') content = <GoalsPage />;
  else if (path === '/leadership') content = <LeadershipPage />;
  else if (path === '/committees') content = <CommitteesPage />;
  else if (path.startsWith('/committees/')) content = <CommitteesPage slug={decodeURIComponent(path.replace('/committees/', ''))} />;
  else if (path === '/events') content = <EventsPage />;
  else if (/^\/events\/\d+$/.test(path)) content = <EventsPage eventId={Number(path.replace('/events/', ''))} />;
  else if (path === '/trainings') content = <TrainingsPage />;
  else if (path === '/training' || path === '/courses') content = <PublicTrainingCatalogPage />;
  else if (/^\/courses\/\d+$/.test(path)) content = <PublicCourseDetailPage courseId={Number(path.replace('/courses/', ''))} />;
  else if (/^\/courses\/\d+\/register$/.test(path)) content = <PublicCourseRegisterPage courseId={Number(path.replace('/courses/', '').replace('/register', ''))} />;
  else if (path === '/registration-status') content = <RegistrationStatusPage />;
  else if (path === '/verify-certificate') content = <VerifyCertificatePage />;
  else if (path === '/news') content = <NewsPage />;
  else if (path === '/news-and-events') content = <NewsAndEventsPage />;
  else if (path.startsWith('/news/')) content = <NewsPage slug={decodeURIComponent(path.replace('/news/', ''))} />;
  else if (path === '/projects') content = <ProjectsPage />;
  else if (path === '/gallery') content = <GalleryPage />;
  else if (path === '/join') content = <JoinPage />;
  else if (path === '/partners') content = <PartnersPage />;
  else if (path === '/library') content = <LibraryPage />;
  else if (path === '/contact') content = <ContactPage />;
  else if (path === '/verify') content = <VerifyPage />;
  else if (path === '/member') content = <MemberPortalPage />;
  else if (path === '/login') content = <LoginPage />;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<RouteFallback />}>{content}</Suspense>
      </main>
      <Footer />
      <FloatingSocialStack />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <FirebaseVaultProvider>
          <RouterView />
        </FirebaseVaultProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
