import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

export const AdminSettingsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [settings, setSettings] = useState({
    cluster_radius_meters: '1200',
    cluster_time_window_hours: '12',
    cluster_min_points: '2',
    weather_high_rain_mm: '10',
    weather_moderate_rain_mm: '2.5',
    weather_high_wind_kmh: '45',
    weather_moderate_wind_kmh: '25',
    evidence_max_image_mb: '5',
    evidence_max_images_per_complaint: '5',
    evidence_max_video_mb: '25',
    evidence_max_videos_per_complaint: '2',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ settings: typeof settings }>('/api/admin/settings')
      .then((res) => setSettings((prev) => ({ ...prev, ...res.settings })))
      .catch(() => {});
  }, [apiFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setSavedMsg('Detection, weather risk, and evidence upload settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalLayout
      title="System Settings"
      subtitle="Configure spatial clustering, weather risk thresholds, and technician repair evidence upload limits"
    >
      <form
        onSubmit={handleSave}
        className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        {savedMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {savedMsg}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <h2 className="font-display font-bold text-base text-slate-900">
            DBSCAN Spatial Clustering Thresholds
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Radius (meters)
              </label>
              <input
                type="number"
                min={100}
                max={20000}
                value={settings.cluster_radius_meters}
                onChange={(e) =>
                  setSettings({ ...settings, cluster_radius_meters: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Time Window (hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={settings.cluster_time_window_hours}
                onChange={(e) =>
                  setSettings({ ...settings, cluster_time_window_hours: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Min Complaints per Cluster
              </label>
              <input
                type="number"
                min={2}
                max={50}
                value={settings.cluster_min_points}
                onChange={(e) =>
                  setSettings({ ...settings, cluster_min_points: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="font-display font-bold text-base text-slate-900">
            Weather Risk Model Thresholds
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                High Rain Threshold (mm)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.weather_high_rain_mm}
                onChange={(e) =>
                  setSettings({ ...settings, weather_high_rain_mm: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Moderate Rain Threshold (mm)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.weather_moderate_rain_mm}
                onChange={(e) =>
                  setSettings({ ...settings, weather_moderate_rain_mm: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                High Wind Threshold (km/h)
              </label>
              <input
                type="number"
                step="1"
                value={settings.weather_high_wind_kmh}
                onChange={(e) =>
                  setSettings({ ...settings, weather_high_wind_kmh: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Moderate Wind Threshold (km/h)
              </label>
              <input
                type="number"
                step="1"
                value={settings.weather_moderate_wind_kmh}
                onChange={(e) =>
                  setSettings({ ...settings, weather_moderate_wind_kmh: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="font-display font-bold text-base text-slate-900">
            Repair Evidence Upload Limits
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Image Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                step="0.5"
                value={settings.evidence_max_image_mb}
                onChange={(e) =>
                  setSettings({ ...settings, evidence_max_image_mb: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Images per Complaint
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={settings.evidence_max_images_per_complaint}
                onChange={(e) =>
                  setSettings({ ...settings, evidence_max_images_per_complaint: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Video Size (MB)
              </label>
              <input
                type="number"
                min={1}
                max={250}
                step="1"
                value={settings.evidence_max_video_mb}
                onChange={(e) =>
                  setSettings({ ...settings, evidence_max_video_mb: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Videos per Complaint
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={settings.evidence_max_videos_per_complaint}
                onChange={(e) =>
                  setSettings({ ...settings, evidence_max_videos_per_complaint: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
        </button>
      </form>
    </PortalLayout>
  );
};
