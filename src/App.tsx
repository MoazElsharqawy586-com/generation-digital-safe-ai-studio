import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { FloatingSocialStack } from './components/FloatingSocialStack';
import { HomePage } from './pages/HomePage';
import { AboutPage, GoalsPage } from './pages/AboutGoalsPages';
import { CommitteesPage, LeadershipPage, OrgStructurePage } from './pages/LeadershipCommitteesPages';
import { EventsPage, ProjectsPage, TrainingsPage } from './pages/ProgramsPages';
import { GalleryPage, LibraryPage, NewsAndEventsPage, NewsPage } from './pages/MediaPages';
import { ContactPage, JoinPage, PartnersPage } from './pages/JoinPartnersContactPages';
import { LoginPage, MemberPortalPage, VerifyPage } from './pages/VerifyMemberLoginPages';
import { AdminDashboard } from './pages/AdminDashboard';
import {
  PublicCourseDetailPage,
  PublicCourseRegisterPage,
  PublicTrainingCatalogPage,
  RegistrationStatusPage,
  VerifyCertificatePage
} from './pages/lms/PublicCoursesPages';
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

const RouterView: React.FC = () => {
  const { currentPath } = useApp();
  const path = currentPath.replace(/\/+$/, '') || '/';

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

  let content: React.ReactNode = <HomePage />;

  if (path === '/') content = <HomePage />;
  else if (path === '/about') content = <AboutPage />;
  else if (path === '/goals') content = <GoalsPage />;
  else if (path === '/leadership' || path === '/deputies' || path === '/assistants') content = <LeadershipPage />;
  else if (path === '/org-structure') content = <OrgStructurePage />;
  else if (path === '/committees') content = <CommitteesPage />;
  else if (path.startsWith('/committees/')) content = <CommitteesPage slug={decodeURIComponent(path.replace('/committees/', ''))} />;
  else if (path === '/events') content = <EventsPage />;
  else if (/^\/events\/\d+$/.test(path)) content = <EventsPage eventId={Number(path.replace('/events/', ''))} />;
  else if (path === '/trainings') content = <TrainingsPage />;
  else if (path === '/courses' || path === '/training') content = <PublicTrainingCatalogPage />;
  else if (/^\/courses\/\d+\/(register|apply)$/.test(path)) {
    const id = Number(path.split('/')[2]);
    content = <PublicCourseRegisterPage courseId={id} />;
  } else if (/^\/courses\/\d+$/.test(path)) {
    content = <PublicCourseDetailPage courseId={Number(path.replace('/courses/', ''))} />;
  } else if (path === '/registration-status') content = <RegistrationStatusPage />;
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
  else if (path === '/member') content = <MemberPortalPage initialTab="card" />;
  else if (path === '/my-certificates') content = <MemberPortalPage initialTab="certificates" />;
  else if (path === '/login') content = <LoginPage />;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="flex-1">{content}</main>
      <Footer />
      <FloatingSocialStack />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <RouterView />
    </AppProvider>
  );
}
