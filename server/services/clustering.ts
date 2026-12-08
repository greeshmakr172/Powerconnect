import crypto from 'crypto';
import { db, getSetting } from '../db.ts';

export interface ActiveComplaintPoint {
  id: string;
  complaint_code: string;
  resident_id: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  locality: string;
  status: string;
  reported_at: string;
  incident_id: string | null;
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function checkDuplicateSubmission(
  residentId: string,
  latitude: number,
  longitude: number
): { isDuplicate: boolean; existingCode?: string } {
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const recent = db
    .prepare(
      `SELECT id, complaint_code, latitude, longitude
       FROM complaints
       WHERE resident_id = ?
         AND status NOT IN ('resolved', 'rejected')
         AND reported_at >= ?`
    )
    .all(residentId, thirtyMinutesAgo) as Array<{
    id: string;
    complaint_code: string;
    latitude: number;
    longitude: number;
  }>;

  for (const row of recent) {
    const dist = haversineMeters(latitude, longitude, row.latitude, row.longitude);
    if (dist <= 75) {
      return { isDuplicate: true, existingCode: row.complaint_code };
    }
  }
  return { isDuplicate: false };
}

function determineEvidenceLevel(
  count: number
): 'low' | 'moderate' | 'high' | 'critical' {
  if (count >= 8) return 'critical';
  if (count >= 5) return 'high';
  if (count >= 3) return 'moderate';
  return 'low';
}

export interface ClusteringRunSummary {
  clustersDetected: number;
  incidentsCreated: number;
  incidentsUpdated: number;
  activePointsAnalyzed: number;
}

/**
 * Deterministic DBSCAN spatial-temporal clustering over active complaints.
 * Never confirms outages autonomously — marks clusters as 'potential' incidents
 * for Admin inspection and optional Gemini summarization.
 */
export function runOutageClustering(): ClusteringRunSummary {
  const radiusMeters = Math.max(
    100,
    parseFloat(getSetting('cluster_radius_meters', '1200')) || 1200
  );
  const windowHours = Math.max(
    1,
    parseFloat(getSetting('cluster_time_window_hours', '12')) || 12
  );
  const minPoints = Math.max(
    2,
    parseInt(getSetting('cluster_min_points', '2'), 10) || 2
  );

  const windowStart = new Date(Date.now() - windowHours * 3600 * 1000).toISOString();

  const points = db
    .prepare(
      `SELECT id, complaint_code, resident_id, title, description, latitude, longitude, locality, status, reported_at, incident_id
       FROM complaints
       WHERE status NOT IN ('resolved', 'rejected')
         AND reported_at >= ?
       ORDER BY reported_at ASC`
    )
    .all(windowStart) as ActiveComplaintPoint[];

  if (points.length < minPoints) {
    return {
      clustersDetected: 0,
      incidentsCreated: 0,
      incidentsUpdated: 0,
      activePointsAnalyzed: points.length,
    };
  }

  // Standard DBSCAN algorithm
  const visited = new Set<number>();
  const clustered = new Set<number>();
  const clusters: number[][] = [];

  const regionQuery = (idx: number): number[] => {
    const neighbors: number[] = [];
    const p = points[idx];
    for (let j = 0; j < points.length; j++) {
      const q = points[j];
      const dist = haversineMeters(p.latitude, p.longitude, q.latitude, q.longitude);
      if (dist <= radiusMeters) {
        neighbors.push(j);
      }
    }
    return neighbors;
  };

  for (let i = 0; i < points.length; i++) {
    if (visited.has(i)) continue;
    visited.add(i);
    const neighbors = regionQuery(i);
    if (neighbors.length < minPoints) continue;

    const cluster: number[] = [i];
    clustered.add(i);
    const queue = [...neighbors];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (!visited.has(curr)) {
        visited.add(curr);
        const currNeighbors = regionQuery(curr);
        if (currNeighbors.length >= minPoints) {
          for (const n of currNeighbors) {
            if (!queue.includes(n)) queue.push(n);
          }
        }
      }
      if (!clustered.has(curr)) {
        clustered.add(curr);
        cluster.push(curr);
      }
    }
    clusters.push(cluster);
  }

  let incidentsCreated = 0;
  let incidentsUpdated = 0;
  const now = new Date().toISOString();

  const activeIncidents = db
    .prepare(
      `SELECT id, incident_code, center_lat, center_lng, status
       FROM outage_incidents
       WHERE status IN ('potential', 'under_review', 'confirmed')`
    )
    .all() as Array<{
    id: string;
    incident_code: string;
    center_lat: number;
    center_lng: number;
    status: string;
  }>;

  const runTx = db.transaction(() => {
    for (const clusterIndices of clusters) {
      const clusterPoints = clusterIndices.map((idx) => points[idx]);
      const centerLat =
        clusterPoints.reduce((s, p) => s + p.latitude, 0) / clusterPoints.length;
      const centerLng =
        clusterPoints.reduce((s, p) => s + p.longitude, 0) / clusterPoints.length;

      // Pick dominant locality
      const localityCounts = new Map<string, number>();
      for (const p of clusterPoints) {
        const loc = p.locality.trim() || 'Unspecified Area';
        localityCounts.set(loc, (localityCounts.get(loc) ?? 0) + 1);
      }
      let dominantLocality = 'Unspecified Area';
      let maxCount = 0;
      for (const [loc, count] of localityCounts.entries()) {
        if (count > maxCount) {
          maxCount = count;
          dominantLocality = loc;
        }
      }

      const sortedTimes = clusterPoints
        .map((p) => p.reported_at)
        .sort((a, b) => a.localeCompare(b));
      const firstReportAt = sortedTimes[0];
      const latestReportAt = sortedTimes[sortedTimes.length - 1];
      const evidenceLevel = determineEvidenceLevel(clusterPoints.length);

      // Find if an existing active incident overlaps this cluster centroid
      let matchedIncident = activeIncidents.find(
        (inc) =>
          haversineMeters(centerLat, centerLng, inc.center_lat, inc.center_lng) <=
          radiusMeters
      );

      let incidentId: string;
      if (matchedIncident) {
        incidentId = matchedIncident.id;
        db.prepare(
          `UPDATE outage_incidents
           SET locality = ?, center_lat = ?, center_lng = ?, radius_meters = ?,
               complaint_count = ?, evidence_level = ?, first_report_at = ?,
               latest_report_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          dominantLocality,
          centerLat,
          centerLng,
          radiusMeters,
          clusterPoints.length,
          evidenceLevel,
          firstReportAt,
          latestReportAt,
          now,
          incidentId
        );
        incidentsUpdated++;
      } else {
        incidentId = crypto.randomUUID();
        const codeSuffix = Math.floor(100000 + Math.random() * 900000);
        const incidentCode = `INC-${codeSuffix}`;
        db.prepare(
          `INSERT INTO outage_incidents (
            id, incident_code, locality, center_lat, center_lng, radius_meters,
            complaint_count, evidence_level, status, first_report_at,
            latest_report_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'potential', ?, ?, ?, ?)`
        ).run(
          incidentId,
          incidentCode,
          dominantLocality,
          centerLat,
          centerLng,
          radiusMeters,
          clusterPoints.length,
          evidenceLevel,
          firstReportAt,
          latestReportAt,
          now,
          now
        );
        activeIncidents.push({
          id: incidentId,
          incident_code: incidentCode,
          center_lat: centerLat,
          center_lng: centerLng,
          status: 'potential',
        });
        incidentsCreated++;

        // Notify all admins of newly detected potential incident
        const admins = db
          .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
          .all() as Array<{ id: string }>;
        for (const admin of admins) {
          db.prepare(
            `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, created_at)
             VALUES (?, ?, ?, ?, 'ai_incident', '/admin/ai-detection', 0, ?)`
          ).run(
            crypto.randomUUID(),
            admin.id,
            `Potential Cluster Detected: ${incidentCode}`,
            `${clusterPoints.length} complaints clustered near ${dominantLocality} (${evidenceLevel} evidence). Review required.`,
            now
          );
        }
      }

      // Sync incident_reports and complaint.incident_id links
      for (const pt of clusterPoints) {
        const dist = haversineMeters(centerLat, centerLng, pt.latitude, pt.longitude);
        db.prepare(
          `INSERT INTO incident_reports (incident_id, complaint_id, distance_meters)
           VALUES (?, ?, ?)
           ON CONFLICT(incident_id, complaint_id) DO UPDATE SET distance_meters = excluded.distance_meters`
        ).run(incidentId, pt.id, Math.round(dist));

        db.prepare('UPDATE complaints SET incident_id = ? WHERE id = ?').run(
          incidentId,
          pt.id
        );
      }
    }
  });

  runTx();

  return {
    clustersDetected: clusters.length,
    incidentsCreated,
    incidentsUpdated,
    activePointsAnalyzed: points.length,
  };
}
