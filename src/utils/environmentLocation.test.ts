import { expect, test } from 'bun:test';

import { taiwanLocations } from '@/constants/taiwanLocations';
import {
    getEnvironmentLocation,
    getLocationForCoordinates,
    isGlobalLocation,
    isTaiwanCoordinates,
} from './environmentLocation';

test('Taiwan presets retain local providers while other countries keep global coordinates', () => {
    for (const location of taiwanLocations) {
        expect(isTaiwanCoordinates(location.lat, location.lon)).toBe(true);
        expect(
            isGlobalLocation(
                getLocationForCoordinates(location.lat, location.lon)
            )
        ).toBe(false);
    }
    for (const [lat, lon] of [
        [35.6762, 139.6503],
        [37.7749, -122.4194],
        [24.4798, 118.0894],
        [22.3193, 114.1694],
    ]) {
        expect(isTaiwanCoordinates(lat, lon)).toBe(false);
        const location = getLocationForCoordinates(lat, lon);
        expect(isGlobalLocation(location)).toBe(true);
        expect(getEnvironmentLocation(location.id)).toEqual(location);
        expect(location.lat).toBeCloseTo(lat, 2);
        expect(location.lon).toBeCloseTo(lon, 2);
    }
    expect(isGlobalLocation(getEnvironmentLocation('global:91,180'))).toBe(
        false
    );
    expect(isGlobalLocation(getEnvironmentLocation('global:NaN,120'))).toBe(
        false
    );
});
