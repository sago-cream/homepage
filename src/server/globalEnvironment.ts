import type { AqiData, WeatherData } from '@/types/environment';

const asRecord = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)
        : {};

const finiteNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function parseOpenWeather(value: unknown): WeatherData | undefined {
    const data = asRecord(value);
    const temp = finiteNumber(asRecord(data.main).temp);
    const conditions = Array.isArray(data.weather)
        ? asRecord(data.weather[0])
        : {};
    if (temp === undefined || typeof conditions.main !== 'string') {
        return undefined;
    }
    return {
        temp,
        weatherType: conditions.main,
        ...(typeof data.name === 'string' ? { locationName: data.name } : {}),
        source: 'open-weather',
    };
}

export function parseOpenMeteoWeather(value: unknown): WeatherData | undefined {
    const current = asRecord(asRecord(value).current);
    const temp = finiteNumber(current.temperature_2m);
    const code = finiteNumber(current.weather_code);
    if (temp === undefined || code === undefined) {
        return undefined;
    }
    let weatherType = 'Clouds';
    if (code === 0) {
        weatherType = 'Clear';
    } else if ([51, 53, 55, 56, 57].includes(code)) {
        weatherType = 'Drizzle';
    } else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
        weatherType = 'Rain';
    } else if ([71, 73, 75, 77, 85, 86].includes(code)) {
        weatherType = 'Snow';
    } else if ([95, 96, 99].includes(code)) {
        weatherType = 'Thunderstorm';
    }
    return { temp, weatherType, source: 'open-meteo' };
}

export function parseOpenMeteoAqi(value: unknown): AqiData | undefined {
    const current = asRecord(asRecord(value).current);
    const aqi = finiteNumber(current.us_aqi);
    if (aqi === undefined || aqi < 0 || typeof current.time !== 'string') {
        return undefined;
    }
    return {
        aqi: Math.round(aqi),
        county: '',
        siteName: 'Open-Meteo / CAMS',
        status: '',
        publishTime: `${current.time} UTC`,
        pollutant: undefined,
        pm25: finiteNumber(current.pm2_5),
        pm10: finiteNumber(current.pm10),
    };
}

const fetchJson = async (url: URL, provider: string): Promise<unknown> => {
    const response = await fetch(url, {
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(10_000),
    }).catch(() => {
        // Do not log the upstream URL, which may contain a provider API key.
        throw new Error(`${provider} request failed.`);
    });
    if (!response.ok) {
        throw new Error(`${provider} returned status ${response.status}.`);
    }
    return (await response.json()) as unknown;
};

const openMeteoUrl = (
    kind: 'weather' | 'aqi',
    lat: number,
    lon: number
): URL => {
    const key = process.env.OPEN_METEO_API_KEY?.trim();
    const host =
        kind === 'weather'
            ? 'api.open-meteo.com'
            : 'air-quality-api.open-meteo.com';
    const providerHost = key ? `customer-${host}` : host;
    const url = new URL(
        `https://${providerHost}/v1/${kind === 'weather' ? 'forecast' : 'air-quality'}`
    );
    url.searchParams.set('latitude', lat.toFixed(2));
    url.searchParams.set('longitude', lon.toFixed(2));
    url.searchParams.set(
        'current',
        kind === 'weather' ? 'temperature_2m,weather_code' : 'us_aqi,pm2_5,pm10'
    );
    url.searchParams.set('timezone', 'GMT');
    if (key) {
        url.searchParams.set('apikey', key);
    }
    return url;
};

export const fetchGlobalWeather = async (
    lat: number,
    lon: number
): Promise<WeatherData | undefined> => {
    const key = (
        process.env.OPENWEATHERMAP_API_KEY ?? process.env.OPENWEATHER_API_KEY
    )?.trim();
    if (key) {
        const url = new URL('https://api.openweathermap.org/data/2.5/weather');
        url.searchParams.set('lat', lat.toFixed(2));
        url.searchParams.set('lon', lon.toFixed(2));
        url.searchParams.set('units', 'metric');
        url.searchParams.set('appid', key);
        try {
            const weather = parseOpenWeather(
                await fetchJson(url, 'OpenWeatherMap')
            );
            if (weather) {
                return weather;
            }
        } catch {
            // The model-based provider is available if the preferred provider fails.
        }
    }
    return parseOpenMeteoWeather(
        await fetchJson(openMeteoUrl('weather', lat, lon), 'Open-Meteo')
    );
};

export const fetchGlobalAqi = async (
    lat: number,
    lon: number
): Promise<AqiData | undefined> =>
    parseOpenMeteoAqi(
        await fetchJson(openMeteoUrl('aqi', lat, lon), 'Open-Meteo AQI')
    );
