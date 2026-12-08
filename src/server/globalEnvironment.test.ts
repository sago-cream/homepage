import { expect, test } from 'bun:test';

import {
    fetchGlobalAqi,
    fetchGlobalWeather,
    parseOpenMeteoAqi,
    parseOpenMeteoWeather,
    parseOpenWeather,
} from './globalEnvironment';

test('international provider payloads use Celsius and US AQI and reject invalid values', () => {
    expect(
        parseOpenWeather({
            main: { temp: 12 },
            weather: [{ main: 'Rain' }],
            name: 'Tokyo',
        })
    ).toEqual({
        temp: 12,
        weatherType: 'Rain',
        locationName: 'Tokyo',
        source: 'open-weather',
    });
    expect(
        parseOpenMeteoWeather({
            current: { temperature_2m: -2, weather_code: 73 },
        })
    ).toEqual({ temp: -2, weatherType: 'Snow', source: 'open-meteo' });
    expect(
        parseOpenMeteoAqi({
            current: {
                us_aqi: 76,
                time: '2026-12-08T04:00',
                pm2_5: 30.5,
                pm10: 31.4,
            },
        })
    ).toMatchObject({
        aqi: 76,
        pm25: 30.5,
        pm10: 31.4,
        siteName: 'Open-Meteo / CAMS',
        publishTime: '2026-12-08T04:00 UTC',
    });
    expect(
        parseOpenMeteoAqi({ current: { us_aqi: undefined } })
    ).toBeUndefined();
    expect(parseOpenWeather({ main: { temp: '12' } })).toBeUndefined();
});

test('OpenWeatherMap is preferred, with Open-Meteo weather fallback and AQI', async () => {
    const originalFetch = globalThis.fetch;
    const originalWeatherKey = process.env.OPENWEATHERMAP_API_KEY;
    const originalMeteoKey = process.env.OPEN_METEO_API_KEY;
    process.env.OPENWEATHERMAP_API_KEY = 'test-key';
    delete process.env.OPEN_METEO_API_KEY;
    let failWeather = false;
    const hosts: string[] = [];
    globalThis.fetch = (async (input: URL) => {
        await Promise.resolve();
        hosts.push(input.hostname);
        if (input.hostname === 'api.openweathermap.org') {
            expect(input.searchParams.get('units')).toBe('metric');
            return failWeather
                ? new Response(undefined, { status: 401 })
                : Response.json({
                      main: { temp: 20 },
                      weather: [{ main: 'Clear' }],
                  });
        }
        if (input.hostname === 'api.open-meteo.com') {
            return Response.json({
                current: { temperature_2m: 19, weather_code: 0 },
            });
        }
        return Response.json({
            current: { us_aqi: 42, time: '2026-12-08T04:00' },
        });
    }) as typeof fetch;
    try {
        const preferred = await fetchGlobalWeather(35.68, 139.69);
        expect(preferred?.source).toBe('open-weather');
        failWeather = true;
        const fallback = await fetchGlobalWeather(35.68, 139.69);
        expect(fallback?.source).toBe('open-meteo');
        const aqi = await fetchGlobalAqi(35.68, 139.69);
        expect(aqi?.aqi).toBe(42);
        expect(hosts).toEqual([
            'api.openweathermap.org',
            'api.openweathermap.org',
            'api.open-meteo.com',
            'air-quality-api.open-meteo.com',
        ]);
    } finally {
        globalThis.fetch = originalFetch;
        if (originalWeatherKey === undefined) {
            delete process.env.OPENWEATHERMAP_API_KEY;
        } else {
            process.env.OPENWEATHERMAP_API_KEY = originalWeatherKey;
        }
        if (originalMeteoKey === undefined) {
            delete process.env.OPEN_METEO_API_KEY;
        } else {
            process.env.OPEN_METEO_API_KEY = originalMeteoKey;
        }
    }
});
