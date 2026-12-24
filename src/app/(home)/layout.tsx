import type { ReactNode } from 'react';

import { isSupabaseConfigured } from '@/lib/supabase/config';
import { HomePageClient } from '../HomePageClient';

export const dynamic = 'force-static';

export default function HomeLayout({
    children,
}: {
    children: ReactNode;
}): ReactNode {
    return (
        <>
            <HomePageClient isSupabaseEnabled={isSupabaseConfigured()} />
            {children}
        </>
    );
}
