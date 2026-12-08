import crypto from 'crypto';
import { db, getSetting } from '../db.ts';

export interface WeatherContextResult {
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

export const WEATHER_DISCLAIMER =
  'Weather conditions indicate possible outage risk and do not confirm that a power outage will occur.';

function describeWeatherCode(code: number | null): string {
  if (code === null) return 'Unavailable';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy to overcast';
  if (code === 45 || code === 48) return 'Fog or mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snowfall';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm activity';
  return 'Mixed atmospheric conditions';
}

export function evaluateWeatherRisk(params: {
  temperatureC: number | null;
  precipitationMm: number | null;
  rainForecastMm: number | null;
  windSpeedKmh: number | null;
  windGustsKmh: number | null;
  weatherCode: number | null;
}): {
  riskLevel: 'Low Risk' | 'Moderate Risk' | 'High Risk';
  riskExplanation: string;
  thunderstormIndicator: boolean;
} {
  const highRainThreshold = parseFloat(getSetting('weather_high_rain_mm', '10')) || 10;
  const modRainThreshold = parseFloat(getSetting('weather_moderate_rain_mm', '2.5')) || 2.5;
  const highWindThreshold = parseFloat(getSetting('weather_high_wind_kmh', '45')) || 45;
  const modWindThreshold = parseFloat(getSetting('weather_moderate_wind_kmh', '25')) || 25;

  const temp = params.temperatureC ?? 25;
  const precip = params.precipitationMm ?? 0;
  const forecastRain = params.rainForecastMm ?? 0;
  const wind = params.windSpeedKmh ?? 0;
  const gusts = params.windGustsKmh ?? 0;
  const code = params.weatherCode ?? 0;

  const thunderstorm = code >= 95 && code <= 99;
  const peakRain = Math.max(precip, forecastRain);
  const peakWind = Math.max(wind, gusts);

  const reasons: string[] = [];
  let score = 0;

  if (thunderstorm) {
    score += 3;
    reasons.push('active or forecasted thunderstorm conditions (WMO thunderstorm code)');
  }

  if (peakRain >= highRainThreshold) {
    score += 2;
    reasons.push(`heavy rainfall (${peakRain.toFixed(1)} mm current/6h forecast)`);
  } else if (peakRain >= modRainThreshold) {
    score += 1;
    reasons.push(`moderate rainfall (${peakRain.toFixed(1)} mm current/6h forecast)`);
  }

  if (peakWind >= highWindThreshold) {
    score += 2;
    reasons.push(`high wind gusts (${peakWind.toFixed(1)} km/h)`);
  } else if (peakWind >= modWindThreshold) {
    score += 1;
    reasons.push(`elevated wind speed (${peakWind.toFixed(1)} km/h)`);
  }

  if (temp >= 40) {
    score += 1;
    reasons.push(`extreme ambient heat (${temp.toFixed(1)} °C) increasing grid demand`);
  }

  if (score >= 3) {
    return {
      riskLevel: 'High Risk',
      riskExplanation: `High Risk assigned due to ${reasons.join(' combined with ')}.`,
      thunderstormIndicator: thunderstorm,
    };
  }

  if (score >= 1) {
    return {
      riskLevel: 'Moderate Risk',
      riskExplanation: `Moderate Risk assigned due to ${reasons.join(' and ')}.`,
      thunderstormIndicator: thunderstorm,
    };
  }

  return {
    riskLevel: 'Low Risk',
    riskExplanation: `Low Risk: Calm conditions (${temp.toFixed(1)} °C, wind ${wind.toFixed(1)} km/h, rainfall ${peakRain.toFixed(1)} mm) pose minimal weather-related grid stress.`,
    thunderstormIndicator: false,
  };
}

export async function fetchAndStoreWeather(
  latitude: number,
  longitude: number,
  locality = ''
): Promise<WeatherContextResult> {
  const id = crypto.randomUUID();
  const fetchedAt = new Date().toISOString();

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', latitude.toFixed(4));
  url.searchParams.set('longitude', longitude.toFixed(4));
  url.searchParams.set(
    'current',
    'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m'
  );
  url.searchParams.set('hourly', 'precipitation,weather_code,wind_speed_10m');
  url.searchParams.set('forecast_days', '1');
  url.searchParams.set('timezone', 'auto');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
      };
      hourly?: {
        precipitation?: number[];
        weather_code?: number[];
      };
    };

    const current = data.current ?? {};
    const hourlyPrecip = Array.isArray(data.hourly?.precipitation)
      ? data.hourly!.precipitation.slice(0, 6)
      : [];
    const rainForecastMm = hourlyPrecip.reduce((sum, val) => sum + (Number(val) || 0), 0);

    const hourlyCodes = Array.isArray(data.hourly?.weather_code)
      ? data.hourly!.weather_code.slice(0, 6)
      : [];
    const hasHourlyStorm = hourlyCodes.some((c) => c >= 95 && c <= 99);

    const temperatureC =
      typeof current.temperature_2m === 'number' ? current.temperature_2m : null;
    const precipitationMm =
      typeof current.precipitation === 'number' ? current.precipitation : null;
    const windSpeedKmh =
      typeof current.wind_speed_10m === 'number' ? current.wind_speed_10m : null;
    const windGustsKmh =
      typeof current.wind_gusts_10m === 'number' ? current.wind_gusts_10m : null;
    const weatherCode =
      typeof current.weather_code === 'number' ? current.weather_code : null;

    const effectiveCode =
      hasHourlyStorm && (weatherCode === null || weatherCode < 95) ? 95 : weatherCode;

    const evaluation = evaluateWeatherRisk({
      temperatureC,
      precipitationMm,
      rainForecastMm,
      windSpeedKmh,
      windGustsKmh,
      weatherCode: effectiveCode,
    });

    const weatherSummary = describeWeatherCode(weatherCode);
    const source = 'Open-Meteo Forecast API';

    db.prepare(
      `INSERT INTO weather_records (
        id, latitude, longitude, locality, temperature_c, precipitation_mm,
        rain_forecast_mm, wind_speed_kmh, wind_gusts_kmh, weather_code,
        thunderstorm_indicator, weather_summary, risk_level, risk_explanation,
        source, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      latitude,
      longitude,
      locality,
      temperatureC,
      precipitationMm,
      Number(rainForecastMm.toFixed(2)),
      windSpeedKmh,
      windGustsKmh,
      weatherCode,
      evaluation.thunderstormIndicator ? 1 : 0,
      weatherSummary,
      evaluation.riskLevel,
      evaluation.riskExplanation,
      source,
      fetchedAt
    );

    return {
      id,
      latitude,
      longitude,
      locality,
      temperatureC,
      precipitationMm,
      rainForecastMm: Number(rainForecastMm.toFixed(2)),
      windSpeedKmh,
      windGustsKmh,
      weatherCode,
      thunderstormIndicator: evaluation.thunderstormIndicator,
      weatherSummary,
      riskLevel: evaluation.riskLevel,
      riskExplanation: evaluation.riskExplanation,
      source,
      fetchedAt,
      disclaimer: WEATHER_DISCLAIMER,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Weather service unreachable';
    const explanation = `Weather data currently unavailable (${errMsg}). Outage complaints can still be submitted without weather telemetry.`;
    db.prepare(
      `INSERT INTO weather_records (
        id, latitude, longitude, locality, risk_level, risk_explanation, source, fetched_at
      ) VALUES (?, ?, ?, ?, 'Unavailable', ?, 'Open-Meteo (Unavailable)', ?)`
    ).run(id, latitude, longitude, locality, explanation, fetchedAt);

    return {
      id,
      latitude,
      longitude,
      locality,
      temperatureC: null,
      precipitationMm: null,
      rainForecastMm: null,
      windSpeedKmh: null,
      windGustsKmh: null,
      weatherCode: null,
      thunderstormIndicator: false,
      weatherSummary: 'Weather telemetry unavailable',
      riskLevel: 'Unavailable',
      riskExplanation: explanation,
      source: 'Open-Meteo (Unavailable)',
      fetchedAt,
      disclaimer: WEATHER_DISCLAIMER,
    };
  }
}
