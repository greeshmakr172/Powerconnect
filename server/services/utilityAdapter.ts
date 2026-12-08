import crypto from 'crypto';
import net from 'net';
import { db } from '../db.ts';

export interface UtilityConfigurationStatus {
  configured: boolean;
  providerName: string;
  connectionStatus: 'Not Configured' | 'Connected' | 'Error';
  lastSuccessfulSync: string | null;
  recordsReceived: number;
  lastError: string | null;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  if (net.isIPv4(hostname)) {
    const parts = hostname.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  return false;
}

export interface UtilityOutageAdapter {
  getStatus(): UtilityConfigurationStatus;
  syncOutages(): Promise<{
    status: UtilityConfigurationStatus;
    recordsSynced: number;
  }>;
}

class ConfigurableHttpUtilityAdapter implements UtilityOutageAdapter {
  private getConfig() {
    const providerName = (process.env.UTILITY_PROVIDER_NAME || '').trim();
    const apiUrl = (process.env.UTILITY_API_URL || '').trim();
    const apiKey = (process.env.UTILITY_API_KEY || '').trim();
    return {
      configured: Boolean(providerName && apiUrl),
      providerName: providerName || 'Unconfigured Utility Provider',
      apiUrl,
      apiKey,
    };
  }

  getStatus(): UtilityConfigurationStatus {
    const cfg = this.getConfig();
    const lastSuccess = db
      .prepare(
        `SELECT synced_at, records_received
         FROM provider_sync_logs
         WHERE status = 'success'
         ORDER BY synced_at DESC
         LIMIT 1`
      )
      .get() as { synced_at: string; records_received: number } | undefined;

    const latestLog = db
      .prepare(
        `SELECT status, error_message
         FROM provider_sync_logs
         ORDER BY synced_at DESC
         LIMIT 1`
      )
      .get() as { status: string; error_message: string } | undefined;

    const totalStored = (
      db.prepare('SELECT COUNT(*) as cnt FROM provider_outages').get() as { cnt: number }
    ).cnt;

    if (!cfg.configured) {
      return {
        configured: false,
        providerName: 'Not Configured',
        connectionStatus: 'Not Configured',
        lastSuccessfulSync: null,
        recordsReceived: totalStored,
        lastError: null,
      };
    }

    return {
      configured: true,
      providerName: cfg.providerName,
      connectionStatus: latestLog?.status === 'error' ? 'Error' : 'Connected',
      lastSuccessfulSync: lastSuccess?.synced_at ?? null,
      recordsReceived: totalStored,
      lastError: latestLog?.status === 'error' ? latestLog.error_message : null,
    };
  }

  async syncOutages(): Promise<{
    status: UtilityConfigurationStatus;
    recordsSynced: number;
  }> {
    const cfg = this.getConfig();
    const now = new Date().toISOString();

    if (!cfg.configured) {
      return {
        status: this.getStatus(),
        recordsSynced: 0,
      };
    }

    try {
      const parsedUrl = new URL(cfg.apiUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error('Only HTTP/HTTPS endpoints are permitted for utility adapter.');
      }
      if (isPrivateOrLoopbackHost(parsedUrl.hostname)) {
        throw new Error('Private or loopback utility endpoints are blocked.');
      }

      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (cfg.apiKey) {
        headers.Authorization = `Bearer ${cfg.apiKey}`;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(parsedUrl.toString(), {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        throw new Error(`Provider API returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as {
        outages?: Array<{
          id?: string;
          area?: string;
          status?: string;
          latitude?: number;
          longitude?: number;
          customersAffected?: number;
        }>;
      };

      const rows = Array.isArray(payload.outages) ? payload.outages : [];
      let inserted = 0;

      const upsert = db.prepare(`
        INSERT INTO provider_outages (
          id, external_id, provider_name, affected_area, status,
          latitude, longitude, customers_affected, fetched_at, raw_source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(external_id) DO UPDATE SET
          affected_area = excluded.affected_area,
          status = excluded.status,
          latitude = excluded.latitude,
          longitude = excluded.longitude,
          customers_affected = excluded.customers_affected,
          fetched_at = excluded.fetched_at
      `);

      const tx = db.transaction(() => {
        for (const item of rows) {
          if (!item.id || !item.area) continue;
          upsert.run(
            crypto.randomUUID(),
            String(item.id).slice(0, 128),
            cfg.providerName,
            String(item.area).slice(0, 200),
            String(item.status || 'Reported').slice(0, 64),
            typeof item.latitude === 'number' ? item.latitude : null,
            typeof item.longitude === 'number' ? item.longitude : null,
            typeof item.customersAffected === 'number' ? item.customersAffected : null,
            now,
            cfg.apiUrl
          );
          inserted++;
        }
      });
      tx();

      db.prepare(
        `INSERT INTO provider_sync_logs (id, provider_name, status, records_received, error_message, synced_at)
         VALUES (?, ?, 'success', ?, '', ?)`
      ).run(crypto.randomUUID(), cfg.providerName, inserted, now);

      return {
        status: this.getStatus(),
        recordsSynced: inserted,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Synchronisation failed';
      db.prepare(
        `INSERT INTO provider_sync_logs (id, provider_name, status, records_received, error_message, synced_at)
         VALUES (?, ?, 'error', 0, ?, ?)`
      ).run(crypto.randomUUID(), cfg.providerName, msg, now);

      return {
        status: this.getStatus(),
        recordsSynced: 0,
      };
    }
  }
}

export const utilityAdapter: UtilityOutageAdapter = new ConfigurableHttpUtilityAdapter();
