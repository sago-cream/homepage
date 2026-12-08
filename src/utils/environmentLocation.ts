import type { AppLocale } from '@/constants/i18n';
import boundary from '@/constants/taiwanBoundary.json';
import type { TaiwanLocation } from '@/constants/taiwanLocations';
import {
    findNearestTaiwanLocation,
    findTaiwanLocation,
    taiwanLocations,
} from '@/constants/taiwanLocations';

export interface GlobalLocation {
    id: string;
    lat: number;
    lon: number;
    labels: Record<AppLocale, string>;
    aqiSiteName?: undefined;
}

export type EnvironmentLocation = TaiwanLocation | GlobalLocation;

// Natural Earth 1:10m admin-0 countries v5.1.2, public domain. The near-station check also covers
// small offshore islands omitted at this scale.
export function isTaiwanCoordinates(lat: number, lon: number): boolean {
    if (
        taiwanLocations.some(
            (location) =>
                Math.abs(location.lat - lat) < 0.025 &&
                Math.abs(location.lon - lon) < 0.025
        )
    ) {
        return true;
    }
    return boundary.some((ring: ReadonlyArray<readonly number[]>) => {
        let inside = false;
        for (let i = 0; i < ring.length; i++) {
            const j = (i + ring.length - 1) % ring.length;
            const [xi, yi] = ring[i];
            const [xj, yj] = ring[j];
            if (
                yi > lat !== yj > lat &&
                lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
            ) {
                inside = !inside;
            }
        }
        return inside;
    });
}

export function isValidCoordinates(lat: number, lon: number): boolean {
    return (
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lon) <= 180
    );
}

export function isGlobalLocation(
    location: EnvironmentLocation
): location is GlobalLocation {
    return location.aqiSiteName === undefined;
}

function globalLocation(lat: number, lon: number): GlobalLocation {
    const roundedLat = Number(lat.toFixed(2));
    const roundedLon = Number(lon.toFixed(2));
    return {
        id: `global:${roundedLat},${roundedLon}`,
        lat: roundedLat,
        lon: roundedLon,
        labels: { 'en': 'Current location', 'zh-TW': '目前位置' },
    };
}

export function getEnvironmentLocation(
    id: string | undefined
): EnvironmentLocation {
    const match = id?.match(/^global:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
    if (match) {
        const lat = Number(match[1]);
        const lon = Number(match[2]);
        if (isValidCoordinates(lat, lon)) {
            return globalLocation(lat, lon);
        }
    }
    return findTaiwanLocation(id);
}

export function getLocationForCoordinates(
    lat: number,
    lon: number
): EnvironmentLocation {
    return isTaiwanCoordinates(lat, lon)
        ? findNearestTaiwanLocation(lat, lon)
        : globalLocation(lat, lon);
}
