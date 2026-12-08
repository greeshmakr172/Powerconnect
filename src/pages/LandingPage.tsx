import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CloudLightning, MapPin, ShieldAlert, ShieldCheck, Wrench, Zap } from 'lucide-react';

interface PublicSummary {
  totalReports: number;
  activeOutages: number;
  resolvedOutages: number;
  activeIncidents: number;
  availableTechnicians: number;
}

export const LandingPage: React.FC = () => {
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [adminExists, setAdminExists] = useState<boolean>(true);

  useEffect(() => {
    fetch('/api/auth/public-summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSummary(data);
      })
      .catch(() => {});

    fetch('/api/auth/bootstrap-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setAdminExists(Boolean(data.adminExists));
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Navigation Contract */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-12 py-4 flex items-center justify-between gap-8">
        <Link
          to="/"
          className="flex items-center gap-2 text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          <Zap className="w-5 h-5 text-sky-600" />
          <span>PowerConnect</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#portals" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Portals
          </a>
          <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <Link to="/register" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Register
          </Link>
          {!adminExists && (
            <Link to="/admin-setup" className="text-amber-700 hover:text-amber-900 transition-colors whitespace-nowrap shrink-0">
              Initial Admin Setup
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/login"
            className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* First-Run Admin Claim Banner when no admin exists */}
      {!adminExists && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 lg:px-12 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-amber-900">
            No administrator account has been provisioned yet. Claim the initial Administrator portal to manage dispatch and technicians.
          </p>
          <Link
            to="/admin-setup"
            className="px-3.5 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-md hover:bg-amber-700 transition-colors whitespace-nowrap"
          >
            Configure Initial Admin
          </Link>
        </div>
      )}

      {/* Split Hero Section */}
      <section className="max-w-[1280px] w-full mx-auto px-6 lg:px-12 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <div className="text-xs font-medium text-sky-700 tracking-wide">
            Smart Electricity Outage Management · Civic Grid Operations
          </div>
          <h1
            className="font-display font-bold text-slate-900 tracking-tight leading-[1.12]"
            style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.4rem)', textWrap: 'balance' }}
          >
            Report. Track. Resolve. Stay Connected.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            PowerConnect links residents, grid dispatch administrators, and field repair crews on a single real-time operations platform with live Open-Meteo weather risk context, deterministic cluster detection, and interactive outage heat maps.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap"
            >
              <span>Resident Registration</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-white text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <span>Portal Sign In</span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900 relative">
            <img
              src="/src/assets/images/hero_power_grid_1796047910118.jpg"
              alt="Electrical substation and high-voltage grid towers at twilight"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full"
            />
            <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent text-white">
              <div className="text-xs font-medium text-sky-300">PowerConnect Grid Telemetry</div>
              <div className="text-sm font-medium mt-0.5">
                Coordinated outage reporting, geospatial clustering, and restoration tracking.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Live KPI Strip */}
      <section className="max-w-[1280px] w-full mx-auto px-6 lg:px-12 pb-12">
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs text-slate-500">Total Outage Reports</div>
            <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
              {summary ? summary.totalReports : '—'}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Active Outage Tickets</div>
            <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-amber-700">
              {summary ? summary.activeOutages : '—'}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Resolved & Verified</div>
            <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-emerald-700">
              {summary ? summary.resolvedOutages : '—'}
            </div>
          </div>
          <div className="p-5">
            <div className="text-xs text-slate-500">Available Field Crews</div>
            <div className="mt-1 text-2xl font-display font-bold font-mono tabular-nums text-sky-700">
              {summary ? summary.availableTechnicians : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Role Portals Overview */}
      <section id="portals" className="max-w-[1280px] w-full mx-auto px-6 lg:px-12 py-10 border-t border-slate-200">
        <h2 className="font-display font-bold text-2xl text-slate-900 mb-6">
          Dedicated Escalation & Role Portals
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700">
                <MapPin className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-lg text-slate-900">Resident Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pin outage locations using GPS or interactive maps, inspect live local weather risk, and track 48-hour restoration status updates.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/resident/login" className="text-sm font-medium text-sky-700 hover:underline">
                Resident Sign In →
              </Link>
              <Link to="/register" className="text-sm font-medium text-slate-600 hover:underline">
                Create Account
              </Link>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-800">
                <Wrench className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-lg text-slate-900">Technician Field Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Mobile-ready Level 1 dispatch queue with live SLA countdowns, delay remark logging, photo/video repair evidence, and navigation.
              </p>
            </div>
            <Link to="/technician/login" className="text-sm font-medium text-amber-800 hover:underline">
              Technician Sign In →
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center text-white">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-lg text-slate-900">Admin Operations Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Level 2 dispatch command: verify complaints, assign crews, monitor 48-hour SLA timers, inspect AI clusters, and audit evidence.
              </p>
            </div>
            <Link
              to={!adminExists ? '/admin-setup' : '/admin/login'}
              className="text-sm font-medium text-slate-800 hover:underline"
            >
              {!adminExists ? 'Provision Initial Admin →' : 'Admin Sign In →'}
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-lg bg-[#0B1D3A] flex items-center justify-center text-amber-400">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <h3 className="font-display font-bold text-lg text-slate-900">Senior Authority Portal</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Level 3 executive escalation oversight for 48h+ overdue complaints, priority elevation, directives, and immutable SLA audit history.
              </p>
            </div>
            <Link to="/senior/login" className="text-sm font-semibold text-[#0B1D3A] hover:underline">
              Senior Authority Sign In →
            </Link>
          </div>
        </div>
      </section>

      {/* Capabilities Strip */}
      <section id="capabilities" className="max-w-[1280px] w-full mx-auto px-6 lg:px-12 py-10 border-t border-slate-200">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <CloudLightning className="w-4 h-4 text-amber-600" />
              <span>Evidence-Driven Outage Intelligence</span>
            </div>
            <h2 className="font-display font-bold text-2xl text-slate-900">
              Built for accountable municipal restoration workflows
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every complaint records exact Open-Meteo atmospheric snapshots at submission time, runs through deterministic Haversine DBSCAN clustering, and preserves an immutable audit trail across every status change.
            </p>
          </div>
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-white">
            <img
              src="/src/assets/images/field_utility_crew_1796047909949.jpg"
              alt="Utility electrical technician inspecting distribution equipment"
              referrerPolicy="no-referrer"
              className="w-full h-60 object-cover"
            />
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-200 bg-white px-6 lg:px-12 py-5 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-4">
        <span>PowerConnect · Smart Power Outage Reporting & Tracking Platform</span>
        <span>OpenStreetMap · Open-Meteo Telemetry</span>
      </footer>
    </div>
  );
};
