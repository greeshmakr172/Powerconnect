export type UserRole = 'resident' | 'admin' | 'technician' | 'senior_authority';

export type EscalationStatus = 'within_sla' | 'approaching_deadline' | 'escalated' | 'resolved';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  createdAt: string;
  residentProfile?: {
    address: string;
    locality: string;
    meter_number: string;
    default_lat: number | null;
    default_lng: number | null;
  } | null;
  technicianProfile?: {
    badge_code: string;
    specialization: string;
    service_locality: string;
    availability: 'available' | 'busy' | 'off_duty';
    current_lat: number | null;
    current_lng: number | null;
    completed_count: number;
  } | null;
  seniorAuthorityProfile?: {
    designation: string;
    jurisdiction: string;
    created_at: string;
  } | null;
}

export type ComplaintStatus =
  | 'pending'
  | 'verified'
  | 'assigned'
  | 'in_progress'
  | 'restoration_reported'
  | 'resolved'
  | 'rejected';

export type ComplaintPriority = 'low' | 'medium' | 'high' | 'critical';

export interface ComplaintRecord {
  id: string;
  complaint_code: string;
  resident_id: string;
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  locality: string;
  address: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  attachment_id: string | null;
  weather_record_id: string | null;
  admin_notes?: string | null;
  authority_remarks?: string | null;
  restoration_notes?: string | null;
  assigned_technician_id: string | null;
  incident_id: string | null;
  reported_at: string;
  updated_at: string;
  resolved_at: string | null;
  escalation_deadline?: string | null;
  escalation_status?: EscalationStatus | string | null;
  escalated_at?: string | null;
  escalation_reason?: string | null;
  assigned_authority?: string | null;
  resolution_timestamp?: string | null;
  sla_cycle?: number;
  weather_risk_level?: string | null;
  weather_summary?: string | null;
  temperature_c?: number | null;
  precipitation_mm?: number | null;
  wind_speed_kmh?: number | null;
  technician_name?: string | null;
  technician_badge?: string | null;
  resident_name?: string | null;
  resident_email?: string | null;
  resident_phone?: string | null;
}

export interface WeatherContext {
  id: string;
  latitude: number;
  longitude: number;
  locality: string;
  temperatureC: number | null;
  precipitationMm: number | null;
  rainForecastMm: number | null;
  windSpeedKmh: number | null;
  windGustsKmh: number | null;
  weatherCode: number | null;
  thunderstormIndicator: boolean;
  weatherSummary: string;
  riskLevel: 'Low Risk' | 'Moderate Risk' | 'High Risk' | 'Unavailable';
  riskExplanation: string;
  source: string;
  fetchedAt: string;
  disclaimer: string;
}

export interface MapComplaintPoint {
  id: string;
  complaintCode: string;
  title: string;
  latitude: number;
  longitude: number;
  locality: string;
  address: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  reportedAt: string;
  incidentId: string | null;
  weatherRiskLevel: string | null;
  weatherSummary: string | null;
  temperatureC: number | null;
  precipitationMm: number | null;
  windSpeedKmh: number | null;
  riskExplanation: string | null;
  isMine: boolean;
}

export interface OutageIncident {
  id: string;
  incident_code: string;
  locality: string;
  center_lat: number;
  center_lng: number;
  radius_meters: number;
  complaint_count: number;
  evidence_level: 'low' | 'moderate' | 'high' | 'critical';
  status: 'potential' | 'under_review' | 'confirmed' | 'resolved' | 'dismissed';
  ai_summary: string;
  ai_recommendations: string;
  ai_disclaimer: string;
  first_report_at: string;
  latest_report_at: string;
  verified_by_name?: string | null;
  linkedComplaints?: Array<{
    id: string;
    complaint_code: string;
    title: string;
    locality: string;
    status: string;
    priority: string;
    reported_at: string;
    distance_meters: number;
  }>;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export interface TechnicianItem {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  is_active: number;
  created_at: string;
  badge_code: string;
  specialization: string;
  service_locality: string;
  availability: 'available' | 'busy' | 'off_duty';
  current_lat: number | null;
  current_lng: number | null;
  completed_count: number;
  active_tasks: number;
}

export type EvidenceCategory = 'before_repair' | 'after_repair' | 'completion_video';

export interface RepairEvidenceItem {
  id: string;
  complaint_id: string;
  technician_id?: string;
  category: EvidenceCategory;
  file_name: string;
  mime_type: string;
  file_size: number;
  description?: string;
  completion_notes?: string;
  uploaded_at: string;
  technician_name?: string;
  technician_badge?: string;
}

export interface EvidenceUploadConfig {
  maxImageMb: number;
  maxImagesPerComplaint: number;
  maxVideoMb: number;
  maxVideosPerComplaint: number;
  acceptedImageFormats: string[];
  acceptedVideoFormats: string[];
}

export interface EscalationActionItem {
  id: string;
  escalation_history_id?: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action_type: string;
  details: string;
  created_at: string;
}

export interface EscalationHistoryRecord {
  id: string;
  complaint_id: string;
  complaint_code: string;
  cycle_number: number;
  resident_id: string;
  resident_name: string;
  resident_email: string;
  resident_phone: string;
  locality: string;
  reported_at: string;
  assigned_technician_id: string | null;
  assigned_technician_name: string;
  escalation_deadline: string;
  escalated_at: string;
  escalation_reason: string;
  previous_priority: string;
  escalated_priority: string;
  assigned_authority_id: string | null;
  assigned_authority_name: string;
  authority_remarks: string;
  resolution_timestamp: string | null;
  current_status: string;
  live_complaint_status?: string;
  live_priority?: string;
  live_technician_name?: string | null;
  complaint_title?: string;
  actions: EscalationActionItem[];
}

export interface EscalationManagementData {
  stats: {
    totalComplaints: number;
    withinSla: number;
    approachingDeadline: number;
    totalEscalated: number;
    pendingEscalated: number;
    resolvedAfterEscalation: number;
    avgResolutionHours: number | null;
    avgEscalatedResolutionHours: number | null;
  };
  charts: {
    escalationsByLocality: Array<{
      locality: string;
      totalEscalated: number;
      pendingEscalated: number;
      resolvedEscalated: number;
    }>;
    escalationsOverTime: Array<{
      date: string;
      escalated: number;
      resolved: number;
    }>;
    technicianUnresolved: Array<{
      technicianName: string;
      badgeCode: string;
      unresolvedCount: number;
      escalatedUnresolved: number;
      approachingCount: number;
    }>;
    resolutionTimeByDay: Array<{
      date: string;
      avgHours: number;
      resolvedCount: number;
    }>;
  };
  history: EscalationHistoryRecord[];
}

export interface SeniorAuthorityItem {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  is_active: number;
  created_at: string;
  designation: string;
  jurisdiction: string;
}

