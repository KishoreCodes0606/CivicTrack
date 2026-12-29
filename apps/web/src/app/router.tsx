import { BarChart3, Bell, Building2, ClipboardList, Gauge, History, Home, Map, PlusCircle, Settings, ShieldAlert, Star, Tags, User, UserCheck, Users } from 'lucide-react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import type { Role } from '@civictrack/shared';
import { AdminOverview, Manage, SettingsPage } from '../features/admin/Admin';
import { AccountPage } from '../features/account/AccountPage';
import { MyComplaint, MyComplaints, MyNotifications, MyOverview, PortalLayout } from '../features/portal/Portal';
import { ReportIssue } from '../features/portal/ReportIssue';
import { OfficeLayout, OfficeOverview, OfficeStaff, OfficialComplaint, OfficialQueue } from '../features/office/Office';
import { Analytics as LiveAnalytics } from '../features/analytics/Analytics';
import { Escalations as LiveEscalations } from '../features/analytics/Escalations';
import { MyFeedbackPage } from '../features/feedback/Feedback';
import { MapPage } from '../features/maps/MapPage';
import { TaskLayout, TaskList, TaskPage } from '../features/tasks/Tasks';
import { AuditLog, ManageLayout, ManageOverview, ManageSettings } from '../features/manage/Manage';
import { Records } from '../features/manage/Records';
import { Users as ManageUsers } from '../features/manage/Users';
import { AcceptInvite, ForgotPassword, Login, Register, ResetPassword, VerifyEmail } from '../features/auth/Auth';
import { CitizenOverview, FeedbackHistory, Report } from '../features/citizen/Citizen';
import { ComplaintDetail } from '../features/complaints/ComplaintDetail';
import { ComplaintList } from '../features/complaints/ComplaintList';
import { Assignments, DeptOverview, Employees } from '../features/dept/Dept';
import { Landing } from '../features/public/Landing';
import { About, Explore, HowItWorks, Track } from '../features/public/Pages';
import { Notifications, Profile } from '../features/shared/Account';
import { Analytics, Escalations } from '../features/shared/Reports';
import { StaffDashboard, WorkHistory } from '../features/staff/Staff';
import { AppShell, type NavItem } from '../layouts/AppShell';
import { PublicLayout } from '../layouts/PublicLayout';
import { activeAssignment, isOpen } from '../domain/rules';
import { ErrorPage, NotFoundPage } from '../pages/ErrorPage';

type Page = Omit<NavItem, 'to'> & { path: string; element: React.ReactNode };

const portal = (role: Role, base: string, pages: Page[], detail?: string): RouteObject => ({
  path: base,
  element: <AppShell role={role} nav={pages.map(({ path, label, icon, end }) => ({ label, icon, end, to: path ? `${base}/${path}` : base }))} />,
  children: [
    ...pages.map((p) => (p.path ? { path: p.path, element: p.element } : { index: true, element: p.element })),
    ...(detail ? [{ path: detail, element: <ComplaintDetail /> }] : []),
    { path: '*', element: <NotFoundPage /> },
  ],
});

const notifications: Page = { path: 'notifications', label: 'Notifications', icon: Bell, element: <Notifications /> };
const profile: Page = { path: 'profile', label: 'Profile', icon: User, element: <Profile /> };

export const routes: RouteObject[] = [
  {
    errorElement: <ErrorPage />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { path: '/', element: <Landing /> }, { path: '/about', element: <About /> }, { path: '/how-it-works', element: <HowItWorks /> },
          { path: '/explore', element: <Explore /> }, { path: '/track', element: <Track /> }, { path: '/login', element: <Login /> },
          { path: '/register', element: <Register /> }, { path: '/forgot-password', element: <ForgotPassword /> },
          { path: '/reset-password', element: <ResetPassword /> }, { path: '/verify-email', element: <VerifyEmail /> },
          { path: '/account', element: <AccountPage /> }, { path: '/accept-invite', element: <AcceptInvite /> },
          { path: '/tasks', element: <TaskLayout />, children: [
            { index: true, element: <TaskList key="active" state="active" /> }, { path: 'map', element: <MapPage base="/tasks" /> }, { path: 'history', element: <TaskList key="past" state="past" /> },
            { path: 'notifications', element: <MyNotifications base="/tasks" /> }, { path: ':id', element: <TaskPage /> },
          ] },
          { path: '/office', element: <OfficeLayout />, children: [
            { index: true, element: <OfficeOverview /> }, { path: 'analytics', element: <LiveAnalytics /> }, { path: 'escalations', element: <LiveEscalations base="/office/complaints" /> }, { path: 'map', element: <MapPage base="/office/complaints" /> }, { path: 'complaints', element: <OfficialQueue base="/office/complaints" /> },
            { path: 'complaints/:id', element: <OfficialComplaint base="/office/complaints" /> },
            { path: 'staff', element: <OfficeStaff /> }, { path: 'notifications', element: <MyNotifications base="/office/complaints" /> },
          ] },
          { path: '/manage', element: <ManageLayout />, children: [
            { path: 'complaints', element: <OfficialQueue base="/manage/complaints" /> }, { path: 'complaints/:id', element: <OfficialComplaint base="/manage/complaints" /> },
            { index: true, element: <ManageOverview /> }, { path: 'analytics', element: <LiveAnalytics /> }, { path: 'escalations', element: <LiveEscalations base="/manage/complaints" /> }, { path: 'map', element: <MapPage base="/manage/complaints" /> }, { path: 'users', element: <ManageUsers /> },
            { path: 'departments', element: <Records key="departments" kind="departments" /> },
            { path: 'categories', element: <Records key="categories" kind="categories" /> },
            { path: 'areas', element: <Records key="areas" kind="areas" /> },
            { path: 'notifications', element: <MyNotifications base="/manage/complaints" /> },
            { path: 'settings', element: <ManageSettings /> }, { path: 'audit', element: <AuditLog /> },
          ] },
          { path: '/my', element: <PortalLayout />, children: [
            { index: true, element: <MyOverview /> }, { path: 'feedback', element: <MyFeedbackPage /> }, { path: 'map', element: <MapPage base="/my/complaints" /> }, { path: 'report', element: <ReportIssue /> },
            { path: 'complaints', element: <MyComplaints /> }, { path: 'complaints/:id', element: <MyComplaint /> },
            { path: 'notifications', element: <MyNotifications /> },
          ] },
        ],
      },
      portal('citizen', '/citizen', [
        { path: '', label: 'Overview', icon: Home, end: true, element: <CitizenOverview /> },
        { path: 'report', label: 'Report', icon: PlusCircle, element: <Report /> },
        { path: 'complaints', label: 'Complaints', icon: ClipboardList, element: <ComplaintList title="My complaints" detail="/citizen/complaints" /> },
        notifications, profile,
        { path: 'feedback', label: 'Feedback history', icon: Star, element: <FeedbackHistory /> },
      ], 'complaints/:id'),
      portal('field_staff', '/staff', [
        { path: '', label: 'Dashboard', icon: Home, end: true, element: <StaffDashboard /> },
        { path: 'tasks', label: 'Tasks', icon: ClipboardList, element: <ComplaintList title="My assigned tasks" detail="/staff/tasks"
          filter={(c, me) => isOpen(c) && activeAssignment(c)?.employeeId === me} /> },
        { path: 'history', label: 'History', icon: History, element: <WorkHistory /> },
        notifications, profile,
      ], 'tasks/:id'),
      portal('dept_admin', '/department', [
        { path: '', label: 'Overview', icon: Home, end: true, element: <DeptOverview /> },
        { path: 'queue', label: 'Complaint queue', icon: ClipboardList, element: <ComplaintList title="Complaint queue" detail="/department/complaints" /> },
        { path: 'assignments', label: 'Assignments', icon: UserCheck, element: <Assignments /> },
        { path: 'employees', label: 'Employees', icon: Users, element: <Employees /> },
        { path: 'escalations', label: 'Escalations', icon: ShieldAlert, element: <Escalations /> },
        { path: 'analytics', label: 'Analytics', icon: BarChart3, element: <Analytics /> },
        notifications,
      ], 'complaints/:id'),
      portal('super_admin', '/admin', [
        { path: '', label: 'Overview', icon: Gauge, end: true, element: <AdminOverview /> },
        { path: 'complaints', label: 'All complaints', icon: ClipboardList, element: <ComplaintList title="All complaints" detail="/admin/complaints" /> },
        { path: 'users', label: 'Users', icon: Users, element: <Manage key="users" kind="users" /> },
        { path: 'departments', label: 'Departments', icon: Building2, element: <Manage key="departments" kind="departments" /> },
        { path: 'categories', label: 'Categories', icon: Tags, element: <Manage key="categories" kind="categories" /> },
        { path: 'areas', label: 'Areas', icon: Map, element: <Manage key="areas" kind="areas" /> },
        { path: 'escalations', label: 'Escalations', icon: ShieldAlert, element: <Escalations /> },
        { path: 'analytics', label: 'Analytics', icon: BarChart3, element: <Analytics /> },
        { path: 'settings', label: 'Settings', icon: Settings, element: <SettingsPage /> },
        notifications,
      ], 'complaints/:id'),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
