import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, requireRole } from '../auth.ts';
import { db, getSetting } from '../db.ts';

export const evidenceRouter = Router();

const EVIDENCE_STORAGE_DIR = path.resolve(process.cwd(), 'data', 'repair_evidence');
if (!fs.existsSync(EVIDENCE_STORAGE_DIR)) {
  fs.mkdirSync(EVIDENCE_STORAGE_DIR, { recursive: true });
}

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const VIDEO_MIME_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.webm']);

function getEvidenceLimits() {
  const maxImageMb = Math.max(1, parseFloat(getSetting('evidence_max_image_mb', '5')) || 5);
  const maxImages = Math.max(1, parseInt(getSetting('evidence_max_images_per_complaint', '5'), 10) || 5);
  const maxVideoMb = Math.max(1, parseFloat(getSetting('evidence_max_video_mb', '25')) || 25);
  const maxVideos = Math.max(1, parseInt(getSetting('evidence_max_videos_per_complaint', '2'), 10) || 2);
  return {
    maxImageMb,
    maxImageBytes: Math.round(maxImageMb * 1024 * 1024),
    maxImages,
    maxVideoMb,
    maxVideoBytes: Math.round(maxVideoMb * 1024 * 1024),
    maxVideos,
  };
}

function resolveSafeEvidencePath(storagePath: string): string | null {
  const safeBase = path.basename(storagePath);
  const resolved = path.resolve(EVIDENCE_STORAGE_DIR, safeBase);
  if (!resolved.startsWith(EVIDENCE_STORAGE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function verifyFileMagicBytes(filePath: string, expectedMime: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 4) return false;

    if (expectedMime === 'image/png') {
      return (
        bytesRead >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      );
    }
    if (expectedMime === 'image/jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (expectedMime === 'image/webp') {
      return (
        bytesRead >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (expectedMime === 'video/mp4') {
      return bytesRead >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    if (expectedMime === 'video/webm') {
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
  }
}

function sanitizeDisplayFileName(raw: string): string {
  return path.basename(raw).replace(/[^a-zA-Z0-9._\-\s]/g, '_').slice(0, 120) || 'evidence';
}

evidenceRouter.get('/evidence/config', requireAuth, (_req, res) => {
  const limits = getEvidenceLimits();
  res.json({
    maxImageMb: limits.maxImageMb,
    maxImagesPerComplaint: limits.maxImages,
    maxVideoMb: limits.maxVideoMb,
    maxVideosPerComplaint: limits.maxVideos,
    acceptedImageFormats: ['JPG', 'JPEG', 'PNG', 'WEBP'],
    acceptedVideoFormats: ['MP4', 'WEBM'],
  });
});

evidenceRouter.post(
  '/complaints/:id/evidence',
  requireAuth,
  requireRole('technician', 'admin'),
  (req: AuthenticatedRequest, res) => {
    const complaintId = req.params.id;
    const user = req.user!;

    const complaint = db
      .prepare(
        `SELECT id, complaint_code, resident_id, status, assigned_technician_id, locality
         FROM complaints WHERE id = ?`
      )
      .get(complaintId) as
      | {
          id: string;
          complaint_code: string;
          resident_id: string;
          status: string;
          assigned_technician_id: string | null;
          locality: string;
        }
      | undefined;

    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    if (user.role === 'technician' && complaint.assigned_technician_id !== user.id) {
      res.status(403).json({
        error: 'Only the assigned technician or an administrator can upload repair evidence for this complaint.',
      });
      return;
    }

    if (complaint.status === 'resolved' || complaint.status === 'rejected') {
      res.status(400).json({
        error: `Cannot upload new evidence to a ${complaint.status} complaint.`,
      });
      return;
    }

    const limits = getEvidenceLimits();
    const maxAbsoluteBytes = Math.max(limits.maxImageBytes, limits.maxVideoBytes);

    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, EVIDENCE_STORAGE_DIR),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const safeExt =
          ALLOWED_IMAGE_EXTS.has(ext) || ALLOWED_VIDEO_EXTS.has(ext) ? ext : '.bin';
        cb(null, `${crypto.randomUUID()}${safeExt}`);
      },
    });

    const upload = multer({
      storage,
      limits: {
        fileSize: maxAbsoluteBytes,
        files: 1,
      },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const isImg = Boolean(IMAGE_MIME_EXT[file.mimetype]) && ALLOWED_IMAGE_EXTS.has(ext);
        const isVid = Boolean(VIDEO_MIME_EXT[file.mimetype]) && ALLOWED_VIDEO_EXTS.has(ext);
        if (!isImg && !isVid) {
          cb(
            new Error(
              'Unsupported file format. Accepted images: JPG, JPEG, PNG, WEBP. Accepted videos: MP4, WEBM.'
            )
          );
          return;
        }
        cb(null, true);
      },
    }).single('file');

    upload(req, res, (uploadErr) => {
      const cleanupUploadedFile = () => {
        if (req.file?.path && fs.existsSync(req.file.path)) {
          try {
            fs.unlinkSync(req.file.path);
          } catch {
            // ignore cleanup error
          }
        }
      };

      if (uploadErr) {
        cleanupUploadedFile();
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the maximum permitted upload limit (${limits.maxVideoMb} MB max for videos, ${limits.maxImageMb} MB max for images).`,
          });
          return;
        }
        res.status(400).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'File upload rejected.',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No evidence file provided.' });
        return;
      }

      const category =
        typeof req.body?.category === 'string' ? req.body.category.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
      const completionNotes =
        typeof req.body?.completionNotes === 'string'
          ? req.body.completionNotes.trim().slice(0, 1000)
          : '';

      if (!['before_repair', 'after_repair', 'completion_video'].includes(category)) {
        cleanupUploadedFile();
        res.status(400).json({
          error: 'Evidence category must be before_repair, after_repair, or completion_video.',
        });
        return;
      }

      const isImageCategory = category === 'before_repair' || category === 'after_repair';
      const isImageMime = Boolean(IMAGE_MIME_EXT[req.file.mimetype]);
      const isVideoMime = Boolean(VIDEO_MIME_EXT[req.file.mimetype]);

      if (isImageCategory && !isImageMime) {
        cleanupUploadedFile();
        res.status(400).json({
          error: 'Before Repair and After Repair categories require an image (JPG, JPEG, PNG, WEBP).',
        });
        return;
      }

      if (category === 'completion_video' && !isVideoMime) {
        cleanupUploadedFile();
        res.status(400).json({
          error: 'Repair Completion Video category requires a video (MP4 or WEBM).',
        });
        return;
      }

      if (isImageMime && req.file.size > limits.maxImageBytes) {
        cleanupUploadedFile();
        res.status(413).json({
          error: `Image exceeds the configured limit of ${limits.maxImageMb} MB per image.`,
        });
        return;
      }

      if (isVideoMime && req.file.size > limits.maxVideoBytes) {
        cleanupUploadedFile();
        res.status(413).json({
          error: `Video exceeds the configured limit of ${limits.maxVideoMb} MB per video.`,
        });
        return;
      }

      if (!verifyFileMagicBytes(req.file.path, req.file.mimetype)) {
        cleanupUploadedFile();
        res.status(400).json({
          error: 'Uploaded file signature does not match its declared media format.',
        });
        return;
      }

      const existingCounts = db
        .prepare(
          `SELECT
            SUM(CASE WHEN category IN ('before_repair', 'after_repair') THEN 1 ELSE 0 END) as imageCount,
            SUM(CASE WHEN category = 'completion_video' THEN 1 ELSE 0 END) as videoCount
           FROM repair_evidence
           WHERE complaint_id = ?`
        )
        .get(complaintId) as { imageCount: number | null; videoCount: number | null };

      if (isImageCategory && (existingCounts.imageCount || 0) >= limits.maxImages) {
        cleanupUploadedFile();
        res.status(400).json({
          error: `Maximum of ${limits.maxImages} repair images per complaint already reached.`,
        });
        return;
      }

      if (category === 'completion_video' && (existingCounts.videoCount || 0) >= limits.maxVideos) {
        cleanupUploadedFile();
        res.status(400).json({
          error: `Maximum of ${limits.maxVideos} repair videos per complaint already reached.`,
        });
        return;
      }

      const evidenceId = crypto.randomUUID();
      const now = new Date().toISOString();
      const displayName = sanitizeDisplayFileName(req.file.originalname);
      const storageFileName = path.basename(req.file.filename);

      try {
        db.prepare(
          `INSERT INTO repair_evidence (
            id, complaint_id, technician_id, category, file_name, storage_path,
            mime_type, file_size, description, completion_notes, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          evidenceId,
          complaintId,
          user.id,
          category,
          displayName,
          storageFileName,
          req.file.mimetype,
          req.file.size,
          description,
          completionNotes,
          now
        );
      } catch (dbErr) {
        cleanupUploadedFile();
        console.error('Failed to persist repair evidence metadata:', dbErr);
        res.status(500).json({ error: 'Failed to store evidence metadata.' });
        return;
      }

      // IMPORTANT: Uploading evidence never marks the complaint resolved automatically.
      const created = db
        .prepare(
          `SELECT re.id, re.complaint_id, re.technician_id, re.category, re.file_name,
                  re.mime_type, re.file_size, re.description, re.completion_notes, re.uploaded_at,
                  u.full_name as technician_name, t.badge_code as technician_badge
           FROM repair_evidence re
           JOIN users u ON u.id = re.technician_id
           LEFT JOIN technicians t ON t.user_id = re.technician_id
           WHERE re.id = ?`
        )
        .get(evidenceId);

      res.status(201).json({ evidence: created });
    });
  }
);

evidenceRouter.get('/complaints/:id/evidence', requireAuth, (req: AuthenticatedRequest, res) => {
  const complaintId = req.params.id;
  const user = req.user!;

  const complaint = db
    .prepare('SELECT id, resident_id, assigned_technician_id, status FROM complaints WHERE id = ?')
    .get(complaintId) as
    | {
        id: string;
        resident_id: string;
        assigned_technician_id: string | null;
        status: string;
      }
    | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  if (user.role === 'resident') {
    if (complaint.resident_id !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    // Residents may ONLY view completion photos & videos after complaint is resolved, without internal technician notes
    if (complaint.status !== 'resolved') {
      res.json({ evidence: [], accessNote: 'Repair completion evidence becomes available once the outage is verified resolved.' });
      return;
    }
    const items = db
      .prepare(
        `SELECT id, complaint_id, category, file_name, mime_type, file_size, uploaded_at
         FROM repair_evidence
         WHERE complaint_id = ? AND category IN ('after_repair', 'completion_video')
         ORDER BY uploaded_at ASC`
      )
      .all(complaintId);
    res.json({ evidence: items });
    return;
  }

  if (user.role === 'technician' && complaint.assigned_technician_id !== user.id) {
    res.status(403).json({ error: 'Access denied to unassigned complaint evidence.' });
    return;
  }

  const items = db
    .prepare(
      `SELECT re.id, re.complaint_id, re.technician_id, re.category, re.file_name,
              re.mime_type, re.file_size, re.description, re.completion_notes, re.uploaded_at,
              u.full_name as technician_name, t.badge_code as technician_badge
       FROM repair_evidence re
       JOIN users u ON u.id = re.technician_id
       LEFT JOIN technicians t ON t.user_id = re.technician_id
       WHERE re.complaint_id = ?
       ORDER BY re.uploaded_at ASC`
    )
    .all(complaintId);

  res.json({ evidence: items });
});

evidenceRouter.get('/evidence/:id/file', requireAuth, (req: AuthenticatedRequest, res) => {
  const evidenceId = req.params.id;
  const user = req.user!;
  const forceDownload = req.query.download === '1';

  const row = db
    .prepare(
      `SELECT re.*, c.resident_id, c.assigned_technician_id, c.status as complaint_status
       FROM repair_evidence re
       JOIN complaints c ON c.id = re.complaint_id
       WHERE re.id = ?`
    )
    .get(evidenceId) as
    | {
        id: string;
        complaint_id: string;
        technician_id: string;
        category: string;
        file_name: string;
        storage_path: string;
        mime_type: string;
        file_size: number;
        resident_id: string;
        assigned_technician_id: string | null;
        complaint_status: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Evidence file not found.' });
    return;
  }

  if (user.role === 'resident') {
    const allowedResident =
      row.resident_id === user.id &&
      row.complaint_status === 'resolved' &&
      (row.category === 'after_repair' || row.category === 'completion_video');
    if (!allowedResident) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
  } else if (user.role === 'technician') {
    if (row.assigned_technician_id !== user.id && row.technician_id !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
  }

  const filePath = resolveSafeEvidencePath(row.storage_path);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Stored evidence file missing.' });
    return;
  }

  const stat = fs.statSync(filePath);
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader(
    'Content-Disposition',
    `${forceDownload ? 'attachment' : 'inline'}; filename="${row.file_name.replace(/"/g, '')}"`
  );

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(filePath).pipe(res);
});

evidenceRouter.delete(
  '/evidence/:id',
  requireAuth,
  requireRole('technician', 'admin'),
  (req: AuthenticatedRequest, res) => {
    const evidenceId = req.params.id;
    const user = req.user!;

    const row = db
      .prepare(
        `SELECT re.id, re.storage_path, re.technician_id, c.assigned_technician_id, c.status as complaint_status
         FROM repair_evidence re
         JOIN complaints c ON c.id = re.complaint_id
         WHERE re.id = ?`
      )
      .get(evidenceId) as
      | {
          id: string;
          storage_path: string;
          technician_id: string;
          assigned_technician_id: string | null;
          complaint_status: string;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Evidence record not found.' });
      return;
    }

    if (user.role === 'technician' && row.assigned_technician_id !== user.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    if (row.complaint_status === 'resolved') {
      res.status(400).json({ error: 'Cannot delete evidence after complaint is resolved.' });
      return;
    }

    db.prepare('DELETE FROM repair_evidence WHERE id = ?').run(evidenceId);
    const filePath = resolveSafeEvidencePath(row.storage_path);
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore file unlink failure
      }
    }

    res.json({ ok: true });
  }
);
