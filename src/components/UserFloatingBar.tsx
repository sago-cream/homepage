import React, { useEffect, useRef, useState } from 'react';
import {
    LogIn,
    LogOut,
    Mail,
    Settings as SettingsIcon,
    UserRound,
} from 'lucide-react';

import { useOptionalHomepageAuth } from '@/auth/AuthProvider';
import { useLocale } from '@/hooks/useLocale';
import { SettingsLink } from './SettingsLink';

interface UserFloatingBarProps {
    className?: string;
    closeMenusSignal?: number;
    showSettingsInMenu?: boolean;
}

const getDisplayName = (emailAddress?: string, name?: string | null) => {
    if (name !== undefined && name !== null && name.trim() !== '') {
        return name;
    }

    if (emailAddress !== undefined) {
        return emailAddress.split('@')[0];
    }

    return 'Guest';
};

export const UserFloatingBar: React.FC<UserFloatingBarProps> = ({
    className,
    closeMenusSignal,
    showSettingsInMenu = false,
}) => {
    const auth = useOptionalHomepageAuth();
    const user = auth?.user;
    const { t } = useLocale();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const emailAddress = user?.email;
    const displayName = getDisplayName(
        emailAddress,
        typeof user?.user_metadata.name === 'string'
            ? user.user_metadata.name
            : undefined
    );
    const profileLabel = auth?.isSignedIn ? displayName : 'Guest';

    useEffect(() => {
        if (!isMenuOpen) {
            return undefined;
        }

        const onClickOutside = (event: MouseEvent) => {
            if (menuRef.current?.contains(event.target as Node) === false) {
                setIsMenuOpen(false);
            }
        };

        globalThis.document.addEventListener('click', onClickOutside);
        return () => {
            globalThis.document.removeEventListener('click', onClickOutside);
        };
    }, [isMenuOpen]);

    useEffect(() => {
        if (closeMenusSignal === undefined) {
            return;
        }

        setIsMenuOpen(false);
    }, [closeMenusSignal]);

    return (
        <div
            className={['user-floating-bar', className]
                .filter(Boolean)
                .join(' ')}
        >
            <div className='user-menu-control' ref={menuRef}>
                <button
                    className='user-menu-trigger'
                    type='button'
                    aria-label='Open user menu'
                    aria-haspopup='menu'
                    aria-expanded={isMenuOpen}
                    onClick={(event) => {
                        event.stopPropagation();
                        setIsMenuOpen((current) => !current);
                    }}
                >
                    <span className='user-avatar' aria-hidden>
                        {typeof user?.user_metadata.avatar_url === 'string' &&
                        user.user_metadata.avatar_url !== '' ? (
                            <img src={user.user_metadata.avatar_url} alt='' />
                        ) : (
                            <UserRound className='icon' />
                        )}
                    </span>
                    <span className='user-card-name'>{profileLabel}</span>
                </button>
                {isMenuOpen ? (
                    <div className='user-menu' role='menu'>
                        {!auth || auth.isSignedIn ? (
                            <div className='user-menu-email'>
                                <Mail className='icon' />
                                <span>
                                    {auth
                                        ? (emailAddress ?? 'No email address')
                                        : 'Supabase is not configured'}
                                </span>
                            </div>
                        ) : undefined}
                        {showSettingsInMenu ? (
                            <SettingsLink
                                className='user-menu-action'
                                href='/settings'
                                role='menuitem'
                                onClick={() => {
                                    setIsMenuOpen(false);
                                }}
                            >
                                <SettingsIcon className='icon' />
                                <span>{t.settings}</span>
                            </SettingsLink>
                        ) : undefined}
                        {auth ? (
                            <button
                                className='user-menu-action'
                                type='button'
                                role='menuitem'
                                onClick={() => {
                                    setIsMenuOpen(false);
                                    if (auth.isSignedIn) {
                                        auth.signOut().catch(() => undefined);
                                    } else {
                                        menuRef.current
                                            ?.querySelector<HTMLButtonElement>(
                                                '.user-menu-trigger'
                                            )
                                            ?.focus();
                                        auth.openSignIn();
                                    }
                                }}
                            >
                                {auth.isSignedIn ? (
                                    <LogOut className='icon' />
                                ) : (
                                    <LogIn className='icon' />
                                )}
                                <span>
                                    {auth.isSignedIn ? 'Log out' : 'Sign in'}
                                </span>
                            </button>
                        ) : undefined}
                    </div>
                ) : undefined}
            </div>
            {showSettingsInMenu ? undefined : (
                <div className='settings-control above'>
                    <SettingsLink
                        className='settings-trigger'
                        href='/settings'
                        aria-label={t.settings}
                    >
                        <SettingsIcon className='icon' />
                    </SettingsLink>
                </div>
            )}
        </div>
    );
};
