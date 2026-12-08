import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileVideo,
  ImagePlus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  EvidenceCategory,
  EvidenceUploadConfig,
  RepairEvidenceItem,
} from '../types/index.ts';

interface RepairEvidenceUploadProps {
  complaintId: string;
  existingEvidence: RepairEvidenceItem[];
  onUploaded: () => void;
}

interface StagedFile {
  localId: string;
  file: File;
  category: EvidenceCategory;
  previewUrl: string;
  isVideo: boolean;
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const VIDEO_EXTENSIONS = ['.mp4', '.webm'];
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RepairEvidenceUpload: React.FC<RepairEvidenceUploadProps> = ({
  complaintId,
  existingEvidence,
  onUploaded,
}) => {
  const { apiFetch, token } = useAuth();
  const [config, setConfig] = useState<EvidenceUploadConfig>({
    maxImageMb: 5,
    maxImagesPerComplaint: 5,
    maxVideoMb: 25,
    maxVideosPerComplaint: 2,
    acceptedImageFormats: ['JPG', 'JPEG', 'PNG', 'WEBP'],
    acceptedVideoFormats: ['MP4', 'WEBM'],
  });
  const [category, setCategory] = useState<EvidenceCategory>('before_repair');
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [description, setDescription] = useState('');
  const [completionNotes, setCompletionNotes] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [currentFileLabel, setCurrentFileLabel] = useState('');
  const [nowTimestamp, setNowTimestamp] = useState(() => new Date().toLocaleString());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const stagedRef = useRef<StagedFile[]>([]);
  stagedRef.current = staged;

  useEffect(() => {
    apiFetch<EvidenceUploadConfig>('/api/evidence/config')
      .then((res) => setConfig(res))
      .catch(() => {});
  }, [apiFetch]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTimestamp(new Date().toLocaleString());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const existingImageCount = existingEvidence.filter(
    (e) => e.category === 'before_repair' || e.category === 'after_repair'
  ).length;
  const existingVideoCount = existingEvidence.filter(
    (e) => e.category === 'completion_video'
  ).length;

  const stagedImageCount = staged.filter((s) => !s.isVideo).length;
  const stagedVideoCount = staged.filter((s) => s.isVideo).length;

  const validateAndStageFiles = (fileList: FileList | null, targetCategory: EvidenceCategory, replaceId?: string | null) => {
    if (!fileList || fileList.length === 0) return;
    setValidationError('');
    setSuccessMsg('');

    const files = Array.from(fileList);
    const expectsVideo = targetCategory === 'completion_video';
    const maxImageBytes = config.maxImageMb * 1024 * 1024;
    const maxVideoBytes = config.maxVideoMb * 1024 * 1024;

    let pendingImgCount = existingImageCount + stagedImageCount;
    let pendingVidCount = existingVideoCount + stagedVideoCount;
    if (replaceId) {
      const replacing = staged.find((s) => s.localId === replaceId);
      if (replacing) {
        if (replacing.isVideo) pendingVidCount = Math.max(0, pendingVidCount - 1);
        else pendingImgCount = Math.max(0, pendingImgCount - 1);
      }
    }

    const errors: string[] = [];
    const nextItems: StagedFile[] = [];

    for (const file of files) {
      const lowerName = file.name.toLowerCase();
      const dotIdx = lowerName.lastIndexOf('.');
      const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

      if (expectsVideo) {
        if (!VIDEO_EXTENSIONS.includes(ext) || !VIDEO_MIMES.has(file.type)) {
          errors.push(
            `"${file.name}" is not a supported completion video. Accepted formats: ${config.acceptedVideoFormats.join(', ')}.`
          );
          continue;
        }
        if (file.size > maxVideoBytes) {
          errors.push(
            `"${file.name}" (${formatBytes(file.size)}) exceeds the maximum permitted video size of ${config.maxVideoMb} MB. Please choose a file within the limit.`
          );
          continue;
        }
        if (pendingVidCount >= config.maxVideosPerComplaint) {
          errors.push(
            `Maximum limit of ${config.maxVideosPerComplaint} completion video(s) per complaint reached.`
          );
          continue;
        }
        pendingVidCount += 1;
        nextItems.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          category: targetCategory,
          previewUrl: URL.createObjectURL(file),
          isVideo: true,
        });
      } else {
        if (!IMAGE_EXTENSIONS.includes(ext) || !IMAGE_MIMES.has(file.type)) {
          errors.push(
            `"${file.name}" is not a supported image format. Accepted formats: ${config.acceptedImageFormats.join(', ')}.`
          );
          continue;
        }
        if (file.size > maxImageBytes) {
          errors.push(
            `"${file.name}" (${formatBytes(file.size)}) exceeds the maximum permitted image size of ${config.maxImageMb} MB. Files are not compressed automatically.`
          );
          continue;
        }
        if (pendingImgCount >= config.maxImagesPerComplaint) {
          errors.push(
            `Maximum limit of ${config.maxImagesPerComplaint} repair images per complaint reached.`
          );
          continue;
        }
        pendingImgCount += 1;
        nextItems.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          category: targetCategory,
          previewUrl: URL.createObjectURL(file),
          isVideo: false,
        });
      }
    }

    if (errors.length > 0) {
      setValidationError(errors.join(' '));
    }

    if (nextItems.length > 0) {
      if (replaceId) {
        const replacement = nextItems[0];
        setStaged((prev) =>
          prev.map((item) => {
            if (item.localId === replaceId) {
              URL.revokeObjectURL(item.previewUrl);
              return replacement;
            }
            return item;
          })
        );
      } else {
        setStaged((prev) => [...prev, ...nextItems]);
      }
    }
  };

  const removeStagedFile = (localId: string) => {
    setStaged((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.localId !== localId);
    });
    setValidationError('');
  };

  const uploadSingleWithProgress = (
    item: StagedFile,
    index: number,
    total: number
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('category', item.category);
      formData.append('description', description.trim());
      formData.append('completionNotes', completionNotes.trim());

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/complaints/${complaintId}/evidence`, true);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const itemFraction = ev.loaded / ev.total;
          const overall = Math.round(((index + itemFraction) / total) * 100);
          setProgressPct(overall);
        }
      };

      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error(parsed.error || `Upload failed with status ${xhr.status}.`));
          }
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}.`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading repair evidence.'));
      xhr.onabort = () => reject(new Error('Upload was aborted.'));

      xhr.send(formData);
    });
  };

  const handleSubmitEvidence = async () => {
    if (staged.length === 0) {
      setValidationError('Please select at least one before/after photo or completion video to upload.');
      return;
    }

    setUploading(true);
    setValidationError('');
    setSuccessMsg('');
    setProgressPct(0);

    const queue = [...staged];
    let uploadedCount = 0;

    try {
      for (let i = 0; i < queue.length; i += 1) {
        const item = queue[i];
        setCurrentFileLabel(`Uploading ${i + 1} of ${queue.length}: ${item.file.name}`);
        await uploadSingleWithProgress(item, i, queue.length);
        uploadedCount += 1;
        setStaged((prev) => {
          const done = prev.find((s) => s.localId === item.localId);
          if (done) URL.revokeObjectURL(done.previewUrl);
          return prev.filter((s) => s.localId !== item.localId);
        });
      }

      setProgressPct(100);
      setDescription('');
      setCompletionNotes('');
      setNowTimestamp(new Date().toLocaleString());
      setSuccessMsg(
        `Successfully uploaded ${uploadedCount} repair evidence file${uploadedCount > 1 ? 's' : ''}. An administrator will review this evidence before marking the complaint resolved.`
      );
      onUploaded();
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Failed to upload repair evidence.'
      );
      if (uploadedCount > 0) {
        onUploaded();
      }
    } finally {
      setUploading(false);
      setCurrentFileLabel('');
    }
  };

  const categoryLabel = (cat: EvidenceCategory) => {
    if (cat === 'before_repair') return 'Before Repair Image';
    if (cat === 'after_repair') return 'After Repair Image';
    return 'Repair Completion Video';
  };

  const acceptAttr =
    category === 'completion_video' ? '.mp4,.webm,video/mp4,video/webm' : '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

  return (
    <section className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-base text-slate-900">
            Repair Evidence Upload
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Attach unmodified field photographs and completion video as proof of repair work.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>{nowTimestamp}</span>
        </div>
      </div>

      {/* Configured limits & remaining quota */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
          <span className="text-slate-600">
            Images ({config.acceptedImageFormats.join(', ')} · max {config.maxImageMb} MB each)
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {existingImageCount + stagedImageCount} / {config.maxImagesPerComplaint}
          </span>
        </div>
        <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between">
          <span className="text-slate-600">
            Videos ({config.acceptedVideoFormats.join(', ')} · max {config.maxVideoMb} MB each)
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {existingVideoCount + stagedVideoCount} / {config.maxVideosPerComplaint}
          </span>
        </div>
      </div>

      {/* Evidence Category Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {(
          [
            { id: 'before_repair', label: 'Before Repair Images', hint: 'Pre-repair fault photo' },
            { id: 'after_repair', label: 'After Repair Images', hint: 'Restored equipment photo' },
            { id: 'completion_video', label: 'Repair Completion Video', hint: 'MP4 or WEBM walkthrough' },
          ] as const
        ).map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={uploading}
              onClick={() => {
                setCategory(tab.id);
                setValidationError('');
              }}
              className={`text-left p-2.5 rounded-lg border transition-colors ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                {tab.id === 'completion_video' ? (
                  <FileVideo className="w-3.5 h-3.5" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                <span>{tab.label}</span>
              </div>
              <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                {tab.hint}
              </div>
            </button>
          );
        })}
      </div>

      {/* Drag and Drop + Browse Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (uploading) return;
          validateAndStageFiles(e.dataTransfer.files, category, null);
        }}
        className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
          dragActive
            ? 'border-sky-500 bg-sky-50'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={acceptAttr}
          multiple={!replaceTargetIdRef.current}
          className="hidden"
          onChange={(e) => {
            const replaceId = replaceTargetIdRef.current;
            const targetCat = replaceId
              ? staged.find((s) => s.localId === replaceId)?.category || category
              : category;
            validateAndStageFiles(e.target.files, targetCat, replaceId);
            replaceTargetIdRef.current = null;
            e.target.value = '';
          }}
        />
        <UploadCloud className="w-7 h-7 text-slate-400 mx-auto mb-2" />
        <div className="text-sm font-medium text-slate-800">
          Drag and drop {categoryLabel(category).toLowerCase()}s here
        </div>
        <div className="text-xs text-slate-500 mt-0.5">
          {category === 'completion_video'
            ? `Accepted: ${config.acceptedVideoFormats.join(', ')} up to ${config.maxVideoMb} MB per video`
            : `Accepted: ${config.acceptedImageFormats.join(', ')} up to ${config.maxImageMb} MB per image`}
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={() => {
            replaceTargetIdRef.current = null;
            fileInputRef.current?.click();
          }}
          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50"
        >
          Browse Files
        </button>
      </div>

      {/* Staged File Previews */}
      {staged.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            Ready to Upload ({staged.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {staged.map((item) => (
              <div
                key={item.localId}
                className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2"
              >
                <div className="aspect-video w-full bg-slate-100 rounded overflow-hidden flex items-center justify-center">
                  {item.isVideo ? (
                    <video
                      src={item.previewUrl}
                      controls
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate" title={item.file.name}>
                      {item.file.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {categoryLabel(item.category)} · {formatBytes(item.file.size)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        replaceTargetIdRef.current = item.localId;
                        setCategory(item.category);
                        fileInputRef.current?.click();
                      }}
                      title="Replace file"
                      className="p-1.5 text-slate-600 hover:bg-slate-100 rounded border border-slate-200 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => removeStagedFile(item.localId)}
                      title="Remove file"
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded border border-slate-200 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Description and Completion Notes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Repair Description
          </label>
          <textarea
            rows={2}
            disabled={uploading}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe fault observed & hardware replaced (e.g., replaced blown 11kV fuse link)..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Completion Notes
          </label>
          <textarea
            rows={2}
            disabled={uploading}
            value={completionNotes}
            onChange={(e) => setCompletionNotes(e.target.value)}
            placeholder="Voltage check, safety clearance, and feeder test readings..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>
      </div>

      {/* Upload Progress */}
      {uploading && (
        <div className="space-y-1.5 p-3 rounded-lg bg-white border border-slate-200">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-800 truncate">{currentFileLabel}</span>
            <span className="font-mono font-semibold text-sky-700 tabular-nums">
              {progressPct}%
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-600 transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Alerts */}
      {validationError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{validationError}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-[11px] text-slate-500">
          Files are preserved in original format without compression.
        </span>
        <button
          type="button"
          disabled={uploading || staged.length === 0}
          onClick={handleSubmitEvidence}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
        >
          <UploadCloud className="w-4 h-4" />
          <span>{uploading ? `Uploading (${progressPct}%)...` : 'Submit Repair Evidence'}</span>
        </button>
      </div>
    </section>
  );
};
