import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { FirebaseVaultProvider } from './context/FirebaseVaultContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { FloatingSocialStack } from './components/FloatingSocialStack';
import { LiveSessionBanner } from './components/LiveSessionBanner';
import { UnsubscribePage } from './pages/UnsubscribePage';
import { HomePage } from './pages/HomePage';
import { AboutPage, GoalsPage } from './pages/AboutGoalsPages';
import { CommitteesPage, LeadershipPage, OrgStructurePage } from './pages/LeadershipCommitteesPages';
import { EventsPage, ProjectsPage, TrainingsPage } from './pages/ProgramsPages';
import { GalleryPage, LibraryPage, NewsAndEventsPage, NewsPage, UpdateDetailPage } from './pages/MediaPages';
import { ContactPage, JoinPage, PartnersPage } from './pages/JoinPartnersContactPages';
import { TrainerJoinPage } from './pages/TrainerJoinPage';
import { LoginPage, MemberPortalPage, VerifyPage } from './pages/VerifyMemberLoginPages';
import { AdminDashboard } from './pages/AdminDashboard';
import {
  PublicCourseDetailPage,
  PublicCourseRegisterPage,
  PublicTrainingCatalogPage,
  RegistrationStatusPage,
  VerifyCertificatePage
} from './pages/lms/PublicCoursesPages';
import { BatchCertificates2026Page } from './pages/BatchCertificates2026Page';
import { SafeAIPage } from './pages/SafeAIPage';
import { AchievementsPage } from './pages/AchievementsPage';
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages';
import { StudentCoursesPage } from './pages/lms/StudentCoursesPage';
import { StudentCourseDetailsPage } from './pages/lms/StudentCourseDetailsPage';
import {
  StudentAllAssignmentsPage,
  StudentAllExamsPage,
  StudentCertificatesPage,
  StudentDashboardHome,
  StudentNotificationsPage,
  StudentProfilePage
} from './pages/lms/StudentPortalPages';
import { InstructorPortalPage } from './pages/lms/InstructorPortalPage';
import { StudentAcademyPage } from './pages/academy/StudentAcademyPage';
import { LiveLectureRoomPage } from './pages/academy/LiveLectureRoomPage';

const NotFoundView: React.FC = () => {
  const { t, navigate } = useApp();
  return (
    <section className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
      <p className="text-5xl font-extrabold text-slate-900 font-mono-num">404</p>
      <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 font-display">
        {t('الصفحة غير موجودة', 'Page Not Found')}
      </h1>
      <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
        {t(
          'عذرًا، الرابط الذي تحاول الوصول إليه غير متاح أو تم نقله. يمكنك العودة إلى الصفحة الرئيسية أو استكشاف أقسام المبادرة.',
          'Sorry, the page you are looking for does not exist or has moved. You can return to the homepage or browse our sections.'
        )}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <a
          href="/"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/');
            }
          }}
          className="px-5 py-2.5 rounded-xl bg-[#0a192f] text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
        >
          {t('العودة إلى الرئيسية', 'Back to Homepage')}
        </a>
        <a
          href="/courses"
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/courses');
            }
          }}
          className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors"
        >
          {t('أكاديمية التدريب', 'Training Academy')}
        </a>
      </div>
    </section>
  );
};

const RouterView: React.FC = () => {
  const { currentPath } = useApp();
  const collapsed = currentPath.replace(/\/{2,}/g, '/');
  const rawPath = collapsed === '/' ? '/' : collapsed.replace(/\/+$/, '') || '/';
  const path = rawPath === '/index.html' || rawPath === '/index.htm' ? '/' : rawPath;

  if (path === '/admin' || path === '/dashboard' || path.startsWith('/admin/')) {
    return <AdminDashboard />;
  }

  if (path === '/instructor' || path.startsWith('/instructor/')) {
    return <InstructorPortalPage />;
  }

  const roomMatch = path.match(/^\/academy\/room\/(\d+)$/);
  if (roomMatch) {
    return <LiveLectureRoomPage lectureId={Number(roomMatch[1])} />;
  }

  if (path === '/student-portal' || path.startsWith('/student-portal/')) {
    if (path === '/student-portal') return <StudentDashboardHome />;
    if (path === '/student-portal/academy') return <StudentAcademyPage />;
    if (path === '/student-portal/courses' || path === '/student-portal/my-courses' || path === '/student-portal/lessons') {
      return <StudentCoursesPage />;
    }
    const courseMatch = path.match(/^\/student-portal\/courses\/(\d+)$/);
    if (courseMatch) {
      return <StudentCourseDetailsPage courseId={Number(courseMatch[1])} />;
    }
    if (path === '/student-portal/exams') return <StudentAllExamsPage />;
    if (path === '/student-portal/assignments') return <StudentAllAssignmentsPage />;
    if (path === '/student-portal/certificates') return <StudentCertificatesPage />;
    if (path === '/student-portal/notifications') return <StudentNotificationsPage />;
    if (path === '/student-portal/profile') return <StudentProfilePage />;
    return <StudentDashboardHome />;
  }

  let content: React.ReactNode = <NotFoundView />;

  if (path === '/') content = <HomePage />;
  else if (path === '/about') content = <AboutPage />;
  else if (path === '/goals') content = <GoalsPage />;
  else if (path === '/leadership' || path === '/deputies' || path === '/assistants') content = <LeadershipPage />;
  else if (/^\/leadership\/\d+$/.test(path)) content = <LeadershipPage leaderId={Number(path.replace('/leadership/', ''))} />;
  else if (path === '/org-structure') content = <OrgStructurePage />;
  else if (path === '/committees' || path === '/teams') content = <CommitteesPage />;
  else if (path.startsWith('/committees/')) content = <CommitteesPage slug={decodeURIComponent(path.replace('/committees/', ''))} />;
  else if (path === '/events') content = <EventsPage />;
  else if (/^\/events\/\d+$/.test(path)) content = <EventsPage eventId={Number(path.replace('/events/', ''))} />;
  else if (path === '/trainings') content = <TrainingsPage />;
  else if (/^\/trainings\/\d+$/.test(path)) content = <PublicCourseDetailPage courseId={Number(path.replace('/trainings/', ''))} />;
  else if (path === '/courses' || path === '/training' || path === '/academy') content = <PublicTrainingCatalogPage />;
  else if (/^\/courses\/\d+\/(register|apply)$/.test(path)) {
    const id = Number(path.split('/')[2]);
    content = <PublicCourseRegisterPage courseId={id} />;
  } else if (/^\/courses\/\d+$/.test(path)) {
    content = <PublicCourseDetailPage courseId={Number(path.replace('/courses/', ''))} />;
  } else if (path === '/registration-status') content = <RegistrationStatusPage />;
  else if (path === '/verify-certificate') content = <VerifyCertificatePage />;
  else if (path === '/certificates-2026') content = <BatchCertificates2026Page />;
  else if (path === '/achievements' || path === '/certificates') content = <AchievementsPage />;
  else if (path === '/safe-ai' || path === '/ai-safety') content = <SafeAIPage />;
  else if (path === '/privacy-policy') content = <PrivacyPolicyPage />;
  else if (path === '/terms') content = <TermsPage />;
  else if (path === '/news') content = <NewsPage />;
  else if (path === '/news-and-events' || path === '/media-center') content = <NewsAndEventsPage />;
  else if (path.startsWith('/news/')) content = <NewsPage slug={decodeURIComponent(path.replace('/news/', ''))} />;
  else if (path === '/projects') content = <ProjectsPage />;
  else if (/^\/projects\/\d+$/.test(path)) content = <ProjectsPage projectId={Number(path.replace('/projects/', ''))} />;
  else if (path === '/gallery') content = <GalleryPage />;
  else if (/^\/gallery\/\d+$/.test(path)) content = <GalleryPage itemId={Number(path.replace('/gallery/', ''))} />;
  else if (path === '/join') content = <JoinPage />;
  else if (path === '/trainers/join') content = <TrainerJoinPage />;
  else if (path === '/partners') content = <PartnersPage />;
  else if (/^\/partners\/\d+$/.test(path)) content = <PartnersPage partnerId={Number(path.replace('/partners/', ''))} />;
  else if (path === '/library') content = <LibraryPage />;
  else if (/^\/library\/\d+$/.test(path)) content = <LibraryPage itemId={Number(path.replace('/library/', ''))} />;
  else if (/^\/updates\/\d+$/.test(path)) content = <UpdateDetailPage updateId={Number(path.replace('/updates/', ''))} />;
  else if (path === '/contact') content = <ContactPage />;
  else if (path === '/verify') content = <VerifyPage />;
  else if (path === '/member') content = <MemberPortalPage initialTab="card" />;
  else if (path === '/member/academy') content = <MemberPortalPage initialTab="academy" />;
  else if (path === '/my-certificates') content = <MemberPortalPage initialTab="certificates" />;
  else if (path === '/login') content = <LoginPage />;
  else if (path === '/unsubscribe') content = <UnsubscribePage />;

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F4F6] text-[#111827]">
      <Navbar />
      <LiveSessionBanner />
      <main className="flex-1">{content}</main>
      <Footer />
      <FloatingSocialStack />
    </div>
  );
};

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <AppProvider>
      <FirebaseVaultProvider>
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <RouterView />
      </FirebaseVaultProvider>
    </AppProvider>
  );
}
