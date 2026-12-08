import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Save, User } from 'lucide-react';
import { PortalLayout } from '../components/PortalLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import type { NotificationItem } from '../types/index.ts';

export const NotificationsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <PortalLayout
      title="Notifications"
      subtitle="Database-backed alerts for outage status changes, assignments, and AI clusters"
    >
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {items.filter((i) => !i.isRead).length} unread notifications
          </div>
          {items.some((i) => !i.isRead) && (
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All as Read</span>
            </button>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3 animate-pulse">
              <div className="h-14 bg-slate-100 rounded" />
              <div className="h-14 bg-slate-100 rounded" />
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500">No notifications yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {items.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    n.isRead ? 'bg-white' : 'bg-sky-50/50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900">{n.title}</span>
                      {!n.isRead && (
                        <span className="text-[11px] font-medium text-sky-700">Unread</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{n.message}</p>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.link && (
                      <Link
                        to={n.link}
                        onClick={() => !n.isRead && markRead(n.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Open
                      </Link>
                    )}
                    {!n.isRead && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalLayout>
  );
};

export const ProfilePage: React.FC = () => {
  const { user, apiFetch, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.residentProfile?.address || '');
  const [locality, setLocality] = useState(user?.residentProfile?.locality || '');
  const [meterNumber, setMeterNumber] = useState(user?.residentProfile?.meter_number || '');
  const [serviceLocality, setServiceLocality] = useState(
    user?.technicianProfile?.service_locality || ''
  );
  const [specialization, setSpecialization] = useState(
    user?.technicianProfile?.specialization || ''
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          phone,
          address,
          locality,
          meterNumber,
          serviceLocality,
          specialization,
        }),
      });
      await refreshProfile();
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalLayout title="My Profile" subtitle="Manage your account details and contact information">
      <form
        onSubmit={handleSave}
        className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-700">
            <User className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display font-bold text-base text-slate-900">{user?.email}</div>
            <div className="text-xs text-slate-500 capitalize">
              Role: {user?.role?.replace(/_/g, ' ')}
              {user?.technicianProfile ? ` · Badge ${user.technicianProfile.badge_code}` : ''}
              {user?.seniorAuthorityProfile
                ? ` · ${user.seniorAuthorityProfile.designation}`
                : ''}
            </div>
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        {user?.role === 'resident' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Locality</label>
                <input
                  type="text"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Meter Number</label>
                <input
                  type="text"
                  value={meterNumber}
                  onChange={(e) => setMeterNumber(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Street Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </>
        )}

        {user?.role === 'technician' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Service Zone</label>
              <input
                type="text"
                value={serviceLocality}
                onChange={(e) => setServiceLocality(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Specialization</label>
              <input
                type="text"
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        )}

        {user?.role === 'senior_authority' && user.seniorAuthorityProfile && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Designation</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {user.seniorAuthorityProfile.designation}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Jurisdiction</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {user.seniorAuthorityProfile.jurisdiction}
              </div>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </form>
    </PortalLayout>
  );
};
