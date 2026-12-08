import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AdminSetupPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { NotificationsPage, ProfilePage } from './pages/SharedPages.tsx';
import { AdminAiDetectionPage } from './pages/admin/AdminAiDetectionPage.tsx';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage.tsx';
import { AdminComplaintsPage } from './pages/admin/AdminComplaintsPage.tsx';
import { AdminDashboard } from './pages/admin/AdminDashboard.tsx';
import { AdminEscalationsPage } from './pages/admin/AdminEscalationsPage.tsx';
import { AdminHeatMapPage } from './pages/admin/AdminHeatMapPage.tsx';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage.tsx';
import { AdminTechniciansPage } from './pages/admin/AdminTechniciansPage.tsx';
import { AdminUtilityPage } from './pages/admin/AdminUtilityPage.tsx';
import { AdminWeatherPage } from './pages/admin/AdminWeatherPage.tsx';
import { ReportOutagePage } from './pages/resident/ReportOutagePage.tsx';
import { ResidentComplaintsPage } from './pages/resident/ResidentComplaintsPage.tsx';
import { ResidentDashboard } from './pages/resident/ResidentDashboard.tsx';
import { ResidentMapPage } from './pages/resident/ResidentMapPage.tsx';
import { ResidentWeatherPage } from './pages/resident/ResidentWeatherPage.tsx';
import { SeniorDashboard } from './pages/senior/SeniorDashboard.tsx';
import { SeniorEscalationsPage } from './pages/senior/SeniorEscalationsPage.tsx';
import { SeniorHistoryPage } from './pages/senior/SeniorHistoryPage.tsx';
import { TechnicianDashboard } from './pages/technician/TechnicianDashboard.tsx';
import { TechnicianMapPage } from './pages/technician/TechnicianMapPage.tsx';
import { TechnicianTasksPage } from './pages/technician/TechnicianTasksPage.tsx';
import type { UserRole } from './types/index.ts';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { isAuthenticated, user } = useAuth();
  const targetPortal = allowedRoles[0];
  if (!isAuthenticated || !user) {
    return <Navigate to={targetPortal ? `/${targetPortal}/login` : '/login'} replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={targetPortal ? `/${targetPortal}/login?mismatch=1` : '/login'} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/resident/login" element={<LoginPage portal="resident" />} />
          <Route path="/admin/login" element={<LoginPage portal="admin" />} />
          <Route path="/technician/login" element={<LoginPage portal="technician" />} />
          <Route path="/senior/login" element={<LoginPage portal="senior_authority" />} />
          <Route path="/senior_authority/login" element={<LoginPage portal="senior_authority" />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/admin-setup" element={<AdminSetupPage />} />

          {/* Resident Portal */}
          <Route path="/resident" element={<Navigate to="/resident/dashboard" replace />} />
          <Route
            path="/resident/dashboard"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ResidentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/report"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ReportOutagePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/complaints"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ResidentComplaintsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/map"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ResidentMapPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/weather"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ResidentWeatherPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/notifications"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/resident/profile"
            element={
              <ProtectedRoute allowedRoles={['resident']}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Admin Portal */}
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/complaints"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminComplaintsPage mode="all" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/escalations"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminEscalationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/outages"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminComplaintsPage mode="outages" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/assignments"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminComplaintsPage mode="assignments" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/technicians"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminTechniciansPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/heatmap"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminHeatMapPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/ai-detection"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminAiDetectionPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/weather"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminWeatherPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/utility"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminUtilityPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/notifications"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminSettingsPage />
              </ProtectedRoute>
            }
          />

          {/* Technician Portal */}
          <Route path="/technician" element={<Navigate to="/technician/dashboard" replace />} />
          <Route
            path="/technician/dashboard"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <TechnicianDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/tasks"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <TechnicianTasksPage scope="active" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/locations"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <TechnicianMapPage mode="locations" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/nearby"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <TechnicianMapPage mode="nearby" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/history"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <TechnicianTasksPage scope="history" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/notifications"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/technician/profile"
            element={
              <ProtectedRoute allowedRoles={['technician']}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Senior Authority Portal */}
          <Route path="/senior" element={<Navigate to="/senior/dashboard" replace />} />
          <Route
            path="/senior/dashboard"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <SeniorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/senior/escalations"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <SeniorEscalationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/senior/history"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <SeniorHistoryPage mode="history" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/senior/analytics"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <SeniorHistoryPage mode="analytics" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/senior/notifications"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/senior/profile"
            element={
              <ProtectedRoute allowedRoles={['senior_authority']}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
