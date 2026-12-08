import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  CloudLightning,
  Cpu,
  FileText,
  Flame,
  History,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  PlusCircle,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  User,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badgeCount?: number;
}

export const PortalLayout: React.FC<{
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => {
  const { user, logout, apiFetch, token } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    if (!token) return;
    apiFetch<{ unreadCount: number }>('/api/notifications')
      .then((res) => {
        if (active) setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, apiFetch, title]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  if (!user) return null;

  const isResident = user.role === 'resident';
  const isAdmin = user.role === 'admin';
  const isTech = user.role === 'technician';
  const isSenior = user.role === 'senior_authority';

  const navItems: NavItem[] = isResident
    ? [
        { to: '/resident/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
        { to: '/resident/report', label: 'Report Power Outage', icon: <PlusCircle className="w-4 h-4" /> },
        { to: '/resident/complaints', label: 'My Complaints', icon: <FileText className="w-4 h-4" /> },
        { to: '/resident/map', label: 'Outage Map', icon: <MapPin className="w-4 h-4" /> },
        { to: '/resident/weather', label: 'Weather Alerts', icon: <CloudLightning className="w-4 h-4" /> },
        { to: '/resident/notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badgeCount: unreadCount },
        { to: '/resident/profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
      ]
    : isAdmin
      ? [
          { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
          { to: '/admin/complaints', label: 'All Complaints', icon: <FileText className="w-4 h-4" /> },
          { to: '/admin/escalations', label: '48h Escalation SLA', icon: <ShieldAlert className="w-4 h-4" /> },
          { to: '/admin/outages', label: 'Outage Management', icon: <Shield className="w-4 h-4" /> },
          { to: '/admin/technicians', label: 'Staff & Technicians', icon: <Users className="w-4 h-4" /> },
          { to: '/admin/assignments', label: 'Assignments', icon: <Wrench className="w-4 h-4" /> },
          { to: '/admin/heatmap', label: 'Smart Outage Heat Map', icon: <Flame className="w-4 h-4" /> },
          { to: '/admin/ai-detection', label: 'AI Outage Detection', icon: <Cpu className="w-4 h-4" /> },
          { to: '/admin/weather', label: 'Weather Risk Monitoring', icon: <CloudLightning className="w-4 h-4" /> },
          { to: '/admin/utility', label: 'External Utility Data', icon: <Activity className="w-4 h-4" /> },
          { to: '/admin/analytics', label: 'Reports & Analytics', icon: <BarChart3 className="w-4 h-4" /> },
          { to: '/admin/notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badgeCount: unreadCount },
          { to: '/admin/settings', label: 'Settings', icon: <Sliders className="w-4 h-4" /> },
        ]
      : isSenior
        ? [
            { to: '/senior/dashboard', label: 'Authority Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
            { to: '/senior/escalations', label: 'Escalated Queue (48h+)', icon: <ShieldAlert className="w-4 h-4" /> },
            { to: '/senior/history', label: 'Escalation History', icon: <History className="w-4 h-4" /> },
            { to: '/senior/analytics', label: 'SLA Management & Charts', icon: <BarChart3 className="w-4 h-4" /> },
            { to: '/senior/notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badgeCount: unreadCount },
            { to: '/senior/profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
          ]
        : [
            { to: '/technician/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
            { to: '/technician/tasks', label: 'My Assigned Tasks', icon: <Wrench className="w-4 h-4" /> },
            { to: '/technician/locations', label: 'Outage Locations', icon: <Navigation className="w-4 h-4" /> },
            { to: '/technician/nearby', label: 'Nearby Outages', icon: <MapPin className="w-4 h-4" /> },
            { to: '/technician/history', label: 'Work History', icon: <History className="w-4 h-4" /> },
            { to: '/technician/notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badgeCount: unreadCount },
            { to: '/technician/profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
          ];

  const sidebarClass = isAdmin
    ? 'bg-slate-900 text-slate-100 border-r border-slate-800'
    : isSenior
      ? 'bg-[#0B1D3A] text-slate-100 border-r border-slate-800'
      : isTech
        ? 'bg-zinc-900 text-zinc-100 border-r border-zinc-800'
        : 'bg-white text-slate-800 border-r border-slate-200';

  const activeLinkClass = isAdmin
    ? 'bg-sky-600 text-white font-medium'
    : isSenior
      ? 'bg-sky-600 text-white font-semibold'
      : isTech
        ? 'bg-amber-500 text-zinc-950 font-semibold'
        : 'bg-sky-50 text-sky-800 font-semibold border border-sky-200';

  const inactiveLinkClass =
    isAdmin || isSenior
      ? 'text-slate-300 hover:bg-white/10 hover:text-white'
      : isTech
        ? 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';

  const portalLabel = isAdmin
    ? 'Operations Command'
    : isSenior
      ? 'Senior Authority Portal'
      : isTech
        ? 'Field Crew Portal'
        : 'Resident Portal';

  const homePath = isAdmin
    ? '/admin/dashboard'
    : isSenior
      ? '/senior/dashboard'
      : isTech
        ? '/technician/dashboard'
        : '/resident/dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 ${sidebarClass}`}>
        <div className="px-5 py-5 border-b border-current/10 flex items-center gap-2.5">
          <Link to={homePath} className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isTech ? 'bg-amber-500 text-zinc-950' : 'bg-sky-600 text-white'
              }`}
            >
              <Zap className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-display font-bold text-base tracking-tight truncate">
                PowerConnect
              </div>
              <div className="text-xs opacity-70 truncate">{portalLabel}</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive ? activeLinkClass : inactiveLinkClass
                }`
              }
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {item.badgeCount !== undefined && item.badgeCount > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded bg-red-600 text-white tabular-nums">
                  {item.badgeCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-current/10">
          <div className="px-3 py-2 mb-2">
            <div className="text-xs font-medium truncate">{user.fullName}</div>
            <div className="text-[11px] opacity-70 truncate">{user.email}</div>
          </div>
          <button
            onClick={handleLogout}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${inactiveLinkClass}`}
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className={`relative w-72 max-w-[85vw] flex flex-col z-10 ${sidebarClass}`}>
            <div className="px-5 py-4 border-b border-current/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-sky-500" />
                <span className="font-display font-bold text-base">PowerConnect</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg hover:bg-black/10"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                      isActive ? activeLinkClass : inactiveLinkClass
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded bg-red-600 text-white">
                      {item.badgeCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="p-3 border-t border-current/10">
              <button
                onClick={handleLogout}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm ${inactiveLinkClass}`}
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-lg sm:text-xl text-slate-900 truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-slate-500 truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isResident && (
              <Link
                to="/resident/report"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Report Outage</span>
              </Link>
            )}
            <Link
              to={isSenior ? '/senior/notifications' : `/${user.role}/notifications`}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-600" />
              )}
            </Link>
            {isAdmin && (
              <Link
                to="/admin/settings"
                className="hidden sm:inline-flex p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Settings"
              >
                <Settings className="w-5 h-5" />
              </Link>
            )}
          </div>
        </header>

        <main className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto ${isTech ? 'pb-24 lg:pb-8' : ''}`}>
          {children}
        </main>

        {/* Technician Mobile Field Bottom Action Bar */}
        {isTech && (
          <nav className="fixed bottom-0 inset-x-0 bg-zinc-900 text-zinc-100 border-t border-zinc-800 flex lg:hidden items-center justify-around py-1.5 z-40">
            <NavLink
              to="/technician/dashboard"
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1.5 text-[11px] ${
                  isActive ? 'text-amber-400 font-semibold' : 'text-zinc-400'
                }`
              }
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Overview</span>
            </NavLink>
            <NavLink
              to="/technician/tasks"
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1.5 text-[11px] ${
                  isActive ? 'text-amber-400 font-semibold' : 'text-zinc-400'
                }`
              }
            >
              <Wrench className="w-4 h-4" />
              <span>Tasks</span>
            </NavLink>
            <NavLink
              to="/technician/locations"
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1.5 text-[11px] ${
                  isActive ? 'text-amber-400 font-semibold' : 'text-zinc-400'
                }`
              }
            >
              <Navigation className="w-4 h-4" />
              <span>Map</span>
            </NavLink>
            <NavLink
              to="/technician/history"
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1.5 text-[11px] ${
                  isActive ? 'text-amber-400 font-semibold' : 'text-zinc-400'
                }`
              }
            >
              <History className="w-4 h-4" />
              <span>History</span>
            </NavLink>
          </nav>
        )}
      </div>
    </div>
  );
};
