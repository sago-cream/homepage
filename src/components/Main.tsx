import React from 'react';

import { footerCredit, footerLink } from '@/constants/footer';
import { Cover } from './Cover';

interface MainProps {
    isSupabaseEnabled: boolean;
}

export const Main: React.FC<MainProps> = ({ isSupabaseEnabled }) => (
    <>
        <main>
            <Cover isSupabaseEnabled={isSupabaseEnabled} />
        </main>
        <footer>
            <div className='homepage-credits'>
                <a href={footerLink}>{footerCredit}</a>
                <span>
                    <a href='https://openweathermap.org/'>OpenWeatherMap</a>
                    {' · '}
                    <a href='https://open-meteo.com/'>Open-Meteo</a>
                    {' · '}
                    <a href='https://atmosphere.copernicus.eu/'>CAMS</a>
                </span>
            </div>
        </footer>
    </>
);
