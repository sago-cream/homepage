import 'server-only';

import { selectCwaWeather } from '@/server/cwaWeather';
import { fetchGlobalWeather } from '@/server/globalEnvironment';
import type { AqiData, WeatherData } from '@/types/environment';
import { isTaiwanCoordinates } from '@/utils/environmentLocation';

type AqiRecord = Readonly<Record<string, unknown>>;

interface CachedData<T> {
    updatedAt: number;
    value: T;
}

const moenvAqiUrl = 'https://data.moenv.gov.tw/api/v2/aqx_p_432';
const cwaWeatherUrl =
    'https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0003-001';
const sharedDataRevalidateSeconds = 300;
const staleCacheMaxAgeMs = 30 * 60 * 1000;
const maxCachedLocations = 512;
function createLocationCache<T>() {
    const entries = new Map<string, CachedData<T>>();
    return {
        read(key: string) {
            const entry = entries.get(key);
            if (!entry) {
                return undefined;
            }
            if (Date.now() - entry.updatedAt > staleCacheMaxAgeMs) {
                entries.delete(key);
                return undefined;
            }
            return entry.value;
        },
        write(key: string, value: T | undefined) {
            if (value === undefined) {
                return;
            }
            entries.delete(key);
            if (entries.size >= maxCachedLocations) {
                const [oldest] = entries.keys();
                entries.delete(oldest);
            }
            entries.set(key, { updatedAt: Date.now(), value });
        },
    };
}
const weatherCache = createLocationCache<WeatherData>();
const aqiCache = createLocationCache<AqiData>();

const getMoenvApiKey = (): string | undefined => process.env.MOENV_API_KEY;

const getWeatherCacheKey = (lat: number, lon: number): string =>
    `${lat.toFixed(4)},${lon.toFixed(4)}`;

const readString = (record: AqiRecord, key: string): string => {
    const value = record[key];

    return typeof value === 'string' ? value : '';
};

const readOptionalString = (
    record: AqiRecord,
    key: string
): string | undefined => {
    const value = readString(record, key).trim();

    return value === '' ? undefined : value;
};

const readNumber = (record: AqiRecord, key: string): number | undefined => {
    const value = Number.parseFloat(readString(record, key));

    return Number.isNaN(value) ? undefined : value;
};

const isRecordArray = (value: unknown): value is readonly AqiRecord[] =>
    Array.isArray(value) &&
    value.every((record) => typeof record === 'object' && record !== null);

const buildMoenvUrl = (apiKey: string): URL => {
    const url = new URL(moenvAqiUrl);
    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('format', 'json');

    return url;
};

const fetchMoenvRecords = async (url: URL): Promise<readonly AqiRecord[]> => {
    const response = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
        next: { revalidate: sharedDataRevalidateSeconds },
    });

    if (!response.ok) {
        throw new Error(`MOENV API responded with status ${response.status}`);
    }

    const payload = (await response.json()) as unknown;

    if (!isRecordArray(payload)) {
        throw new TypeError('MOENV API returned an unexpected payload.');
    }

    return payload;
};

const mapAqiRecord = (record: AqiRecord): AqiData => ({
    aqi: readNumber(record, 'aqi'),
    county: readString(record, 'county'),
    pm10: readNumber(record, 'pm10'),
    pm25: readNumber(record, 'pm2.5'),
    pollutant: readOptionalString(record, 'pollutant'),
    publishTime: readString(record, 'publishtime'),
    siteName: readString(record, 'sitename'),
    status: readString(record, 'status'),
});

export const fetchWeatherByCoordinates = async (
    lat: number,
    lon: number
): Promise<WeatherData | undefined> => {
    const cacheKey = getWeatherCacheKey(lat, lon);
    if (!isTaiwanCoordinates(lat, lon)) {
        return await fetchGlobalWeather(lat, lon);
    }
    const apiKey = process.env.CWA_API_KEY?.trim();

    if (!apiKey) {
        return undefined;
    }

    try {
        const response = await fetch(cwaWeatherUrl, {
            headers: { Authorization: apiKey },
            next: { revalidate: sharedDataRevalidateSeconds },
            signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
            throw new Error(`CWA API responded with status ${response.status}`);
        }

        const payload: unknown = await response.json();
        const weather = selectCwaWeather(payload, lat, lon);

        weatherCache.write(cacheKey, weather);

        return weather;
    } catch (error) {
        const cachedWeather = weatherCache.read(cacheKey);

        if (cachedWeather !== undefined) {
            console.error('Weather fetch failed; using stale cache:', error);
            return cachedWeather;
        }

        throw error;
    }
};

export const fetchAqiData = async (
    siteName: string
): Promise<AqiData | undefined> => {
    const apiKey = getMoenvApiKey();

    if (apiKey === undefined || apiKey.trim() === '') {
        return undefined;
    }

    try {
        const url = buildMoenvUrl(apiKey);
        url.searchParams.set('filters', `sitename,EQ,${siteName}`);
        url.searchParams.set('limit', '1');

        const records = await fetchMoenvRecords(url);
        const record = records.at(0);
        const aqi = record === undefined ? undefined : mapAqiRecord(record);

        aqiCache.write(siteName, aqi);

        return aqi;
    } catch (error) {
        const cachedAqi = aqiCache.read(siteName);

        if (cachedAqi !== undefined) {
            console.error('AQI fetch failed; using stale cache:', error);
            return cachedAqi;
        }

        throw error;
    }
};
