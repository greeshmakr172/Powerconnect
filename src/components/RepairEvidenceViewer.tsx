import React, { useEffect, useState } from 'react';
import { Download, FileVideo, Image as ImageIcon, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { EvidenceCategory, RepairEvidenceItem, UserRole } from '../types/index.ts';

interface RepairEvidenceViewerProps {
  complaintId: string;
  complaintStatus: string;
  role: UserRole;
  refreshKey?: number;
  onLoaded?: (items: RepairEvidenceItem[]) => void;
  onDeleted?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RepairEvidenceViewer: React.FC<RepairEvidenceViewerProps> = ({
  complaintId,
  complaintStatus,
  role,
  refreshKey = 0,
  onLoaded,
  onDeleted,
}) => {
  const { apiFetch, token } = useAuth();
  const [items, setItems] = useState<RepairEvidenceItem[]>([]);
  const [accessNote, setAccessNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    apiFetch<{ evidence: RepairEvidenceItem[]; accessNote?: string }>(
      `/api/complaints/${complaintId}/evidence`
    )
      .then((res) => {
        if (!active) return;
        setItems(res.evidence || []);
        setAccessNote(res.accessNote || '');
        onLoaded?.(res.evidence || []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load repair evidence.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [complaintId, complaintStatus, refreshKey, apiFetch]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const created: string[] = [];

    const imageItems = items.filter((item) => item.category !== 'completion_video');
    Promise.all(
      imageItems.map(async (item) => {
        try {
          const res = await fetch(`/api/evidence/${item.id}/file`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) return null;
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          created.push(url);
          return [item.id, url] as const;
        } catch {
          return null;
        }
      })
    ).then((pairs) => {
      if (!active) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      const next: Record<string, string> = {};
      for (const pair of pairs) {
        if (pair) next[pair[0]] = pair[1];
      }
      setBlobUrls((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [items, token]);

  useEffect(() => {
    return () => {
      setBlobUrls((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return {};
      });
    };
  }, []);

  const handleDownload = async (item: RepairEvidenceItem) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/evidence/${item.id}/file?download=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Download not authorized.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = item.file_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDelete = async (evidenceId: string) => {
    setBusyDeleteId(evidenceId);
    setError('');
    try {
      await apiFetch(`/api/evidence/${evidenceId}`, { method: 'DELETE' });
      onDeleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete evidence.');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const sectionHeading =
    role === 'admin'
      ? 'Repair Evidence'
      : role === 'resident'
        ? 'Repair Completion Evidence'
        : 'Uploaded Repair Evidence';

  const canDelete =
    (role === 'technician' || role === 'admin') &&
    complaintStatus !== 'resolved' &&
    complaintStatus !== 'rejected';

  const groupOrder: Array<{ cat: EvidenceCategory; title: string }> =
    role === 'resident'
      ? [
          { cat: 'after_repair', title: 'After Repair Photographs' },
          { cat: 'completion_video', title: 'Repair Completion Video' },
        ]
      : [
          { cat: 'before_repair', title: 'Before Repair Photographs' },
          { cat: 'after_repair', title: 'After Repair Photographs' },
          { cat: 'completion_video', title: 'Repair Completion Video' },
        ];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>{sectionHeading}</span>
        </h3>
        {items.length > 0 && (
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {items.length} file{items.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
      ) : role === 'resident' && complaintStatus !== 'resolved' ? (
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
          {accessNote ||
            'Repair completion photographs and videos will become available once restoration is verified and this complaint is marked resolved.'}
        </div>
      ) : items.length === 0 ? (
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
          {role === 'resident'
            ? 'No completion photographs or videos were attached to this resolved complaint.'
            : 'No repair evidence has been uploaded for this complaint yet.'}
        </div>
      ) : (
        <div className="space-y-4">
          {groupOrder.map(({ cat, title }) => {
            const groupItems = items.filter((item) => item.category === cat);
            if (groupItems.length === 0) return null;

            return (
              <div key={cat} className="space-y-2">
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  {cat === 'completion_video' ? (
                    <FileVideo className="w-3.5 h-3.5 text-indigo-600" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                  )}
                  <span>
                    {title} ({groupItems.length})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {groupItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                    >
                      <div className="aspect-video bg-slate-100 flex items-center justify-center overflow-hidden">
                        {cat === 'completion_video' ? (
                          token ? (
                            <video
                              controls
                              preload="metadata"
                              src={`/api/evidence/${item.id}/file?token=${encodeURIComponent(token)}`}
                              className="w-full h-full object-contain bg-black"
                            />
                          ) : (
                            <span className="text-xs text-slate-500">Auth required</span>
                          )
                        ) : blobUrls[item.id] ? (
                          <img
                            src={blobUrls[item.id]}
                            alt={item.file_name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">Loading preview...</span>
                        )}
                      </div>

                      <div className="p-3 space-y-2 text-xs flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-slate-900 break-all">
                              {item.file_name}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDownload(item)}
                                title="Download evidence"
                                className="p-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-50"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={busyDeleteId === item.id}
                                  onClick={() => handleDelete(item.id)}
                                  title="Delete evidence"
                                  className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {formatBytes(item.file_size)} · {new Date(item.uploaded_at).toLocaleString()}
                          </div>

                          {role !== 'resident' && item.technician_name && (
                            <div className="text-[11px] text-slate-600">
                              Uploaded by <strong>{item.technician_name}</strong>
                              {item.technician_badge ? (
                                <span className="font-mono text-slate-500">
                                  {' '}
                                  ({item.technician_badge})
                                </span>
                              ) : null}
                            </div>
                          )}

                          {role !== 'resident' && item.description && (
                            <div className="text-slate-700 bg-slate-50 border border-slate-200 p-2 rounded">
                              <span className="font-semibold">Repair Description:</span>{' '}
                              {item.description}
                            </div>
                          )}

                          {role !== 'resident' && item.completion_notes && (
                            <div className="text-emerald-900 bg-emerald-50 border border-emerald-200 p-2 rounded">
                              <span className="font-semibold">Completion Notes:</span>{' '}
                              {item.completion_notes}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
