import { useCallback, useEffect, useState } from 'react';

import type { useTaiwanLocation } from '@/hooks/useTaiwanLocation';
import type { WeatherData } from '@/types/environment';
import { writeStorageValue } from '@/utils/browserStorage';
import { isWeatherData, readEnvironmentCache } from '@/utils/environmentCache';
import type { EnvironmentCache } from '@/utils/environmentCache';
import type { EnvironmentLocation } from '@/utils/environmentLocation';

type CachedWeather = EnvironmentCache<WeatherData>;

const BASE_API_URL = '/api/weather';
const WEATHER_CACHE_KEY_PREFIX = 'weather_cache_cwa_v1';
const weatherRequests = new Map<string, Promise<WeatherData | undefined>>();

function getWeatherCacheKey(locationId: string): string {
    return `${WEATHER_CACHE_KEY_PREFIX}_${locationId}`;
}

const getCachedWeather = (
    locationId: string,
    options: { allowStale?: boolean } = {}
): CachedWeather | undefined =>
    readEnvironmentCache(
        getWeatherCacheKey(locationId),
        locationId,
        isWeatherData,
        options
    );

async function requestWeather(
    location: EnvironmentLocation
): Promise<WeatherData | undefined> {
    const pendingRequest = weatherRequests.get(location.id);

    if (pendingRequest !== undefined) {
        return await pendingRequest;
    }

    const request = (async () => {
        const params = new URLSearchParams({
            lat: String(location.lat),
            lon: String(location.lon),
        });
        const res = await fetch(`${BASE_API_URL}?${params.toString()}`);

        if (res.status === 204) {
            return undefined;
        }

        if (!res.ok) {
            throw new Error('Failed to fetch weather data');
        }

        const data: unknown = await res.json();
        if (!isWeatherData(data)) {
            throw new Error('Invalid weather data');
        }
        return data;
    })().finally(() => {
        weatherRequests.delete(location.id);
    });

    weatherRequests.set(location.id, request);
    return await request;
}

export const useWeather = (
    state: ReturnType<typeof useTaiwanLocation>
): {
    weather: WeatherData | undefined;
    isLoading: boolean;
} => {
    const { locationReady, selectedLocation } = state;
    const [cachedWeather, setCachedWeather] = useState<
        CachedWeather | undefined
    >();
    const weather = cachedWeather?.data;
    const [isLoading, setIsLoading] = useState(false);

    const updateCache = useCallback(
        (data: WeatherData, location: EnvironmentLocation) => {
            const cache: CachedWeather = {
                data,
                locationId: location.id,
                timestamp: Date.now(),
            };
            writeStorageValue(
                getWeatherCacheKey(location.id),
                JSON.stringify(cache)
            );
            setCachedWeather(cache);
        },
        []
    );

    useEffect(() => {
        if (!locationReady) {
            return undefined;
        }
        const cached = getCachedWeather(selectedLocation.id);

        if (cached !== undefined) {
            setCachedWeather(cached);
            setIsLoading(false);
            return undefined;
        }

        setCachedWeather(
            getCachedWeather(selectedLocation.id, { allowStale: true })
        );
        setIsLoading(true);
        let isCurrent = true;
        const load = async () => {
            try {
                const data = await requestWeather(selectedLocation);
                if (isCurrent && data !== undefined) {
                    updateCache(data, selectedLocation);
                }
            } catch (error) {
                if (isCurrent) {
                    console.error(error);
                }
            } finally {
                if (isCurrent) {
                    setIsLoading(false);
                }
            }
        };
        load().catch(console.error);
        return () => {
            isCurrent = false;
        };
    }, [locationReady, selectedLocation, updateCache]);

    return { weather, isLoading };
};
