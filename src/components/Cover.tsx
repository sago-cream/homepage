import React, { lazy, Suspense, useState } from 'react';
import { Search, X } from 'lucide-react';

import { useHomepageAuth } from '@/auth/AuthProvider';
import { useBookmarks } from '@/hooks/useBookmarks';
import type { BookmarkControls } from '@/hooks/useBookmarks';
import { useBookmarkSearch } from '@/hooks/useBookmarkSearch';
import { useHideLinks } from '@/hooks/useHideLinks';
import { useLocale } from '@/hooks/useLocale';
import { useTime } from '@/hooks/useTime';
import { timeZoneStorageKey } from '@/hooks/useTimeZone';
import type { AqiData, WeatherData } from '@/types/environment';
import type { InitialAppPreferences } from '@/types/preferences';
import { AccountKeybindProvider } from './AccountKeybindProvider';
import { Mountains } from './Mountains';
import { SearchSuggestions } from './SearchSuggestions';

const LinkPanel = lazy(
    async () =>
        await import('./LinkPanel').then((module) => ({
            default: module.LinkPanel,
        }))
);

const RoutedSettings = lazy(
    async () =>
        await import('./RoutedSettings').then((module) => ({
            default: module.RoutedSettings,
        }))
);

const Weather = lazy(
    async () =>
        await import('./Weather').then((module) => ({
            default: module.Weather,
        }))
);

const timeBootstrapScript = `
(function () {
    try {
        var clock = document.currentScript.previousElementSibling;

        if (clock) {
            var timeZone;
            try {
                var saved = localStorage.getItem(${JSON.stringify(timeZoneStorageKey)});
                if (saved && saved !== 'local') {
                    new Intl.DateTimeFormat('en', { timeZone: saved });
                    timeZone = saved;
                }
            } catch {}
            clock.textContent = new Date().toLocaleTimeString('en-US', {
                hour: '2-digit',
                hourCycle: 'h23',
                minute: '2-digit',
                timeZone: timeZone,
            });
        }
    } catch {}
})();
`;

interface CoverProps {
    initialAqi: AqiData | undefined;
    initialPreferences: InitialAppPreferences;
    initialWeather: WeatherData | undefined;
    isSupabaseEnabled: boolean;
}

interface CoverContentProps extends CoverProps {
    bookmarkControls: BookmarkControls;
    accountId?: string;
}

const CoverContent: React.FC<CoverContentProps> = ({
    bookmarkControls,
    accountId,
    initialAqi,
    initialPreferences,
    initialWeather,
    isSupabaseEnabled,
}) => {
    const { time, date, timeZone } = useTime();
    const { t } = useLocale();
    const { hideLinks } = useHideLinks();
    const [isLinkPanelLocked, setIsLinkPanelLocked] = useState(false);
    const {
        blockedTabLaunch,
        recordBlockedTabOpened,
        clearSearch,
        clearBlockedTabLaunch,
        executeSlashCommand,
        focusSearchInput,
        googleSearchResultIndex,
        handleSearchBlur,
        handleSearchChange,
        handleSearchFocus,
        handleSearchKeyDown,
        handleSubmit,
        hasGoogleSearchResult,
        hasSearchSuggestions,
        highlightGoogleSearch,
        highlightSearchResult,
        highlightedSearchResultIndex,
        inputFocused,
        inputRef,
        navigateToSearchResult,
        searchFormRef,
        searchGoogleCurrentValue,
        searchInputValue,
        searchResultIndexOffset,
        searchRef,
        searchResults,
        searchSuggestionsId,
        searchSuggestionsPosition,
        selectedSearchResult,
        slashCommandResults,
        trimmedSearchValue,
    } = useBookmarkSearch(
        bookmarkControls.bookmarkTree,
        bookmarkControls.isLoading,
        accountId ?? 'guest',
        timeZone
    );

    return (
        <section className='cover'>
            <Mountains />
            <div className={`cover-content ${inputFocused ? 'focused' : ''}`}>
                <div className='title-container'>
                    <div className='weather-slot'>
                        <Suspense fallback={undefined}>
                            <Weather
                                initialAqi={initialAqi}
                                initialPreferences={initialPreferences}
                                initialWeather={initialWeather}
                                date={date}
                                timeZone={timeZone}
                            />
                        </Suspense>
                    </div>
                    <span className='title' suppressHydrationWarning>
                        {time}
                    </span>
                    <script
                        dangerouslySetInnerHTML={{
                            __html: timeBootstrapScript,
                        }}
                    />
                </div>
                <div
                    className={[
                        'search',
                        inputFocused && 'focused',
                        hasSearchSuggestions && 'with-suggestions',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    ref={searchRef}
                >
                    <form
                        className='search-form'
                        ref={searchFormRef}
                        onSubmit={handleSubmit}
                        onClick={focusSearchInput}
                    >
                        <div className='search-icon'>
                            <Search className='icon' />
                        </div>
                        <input
                            className='search-input'
                            type='text'
                            placeholder='Search...'
                            autoComplete='off'
                            value={searchInputValue}
                            ref={inputRef}
                            aria-controls={
                                hasSearchSuggestions
                                    ? searchSuggestionsId
                                    : undefined
                            }
                            aria-expanded={hasSearchSuggestions}
                            aria-autocomplete='list'
                            onKeyDown={handleSearchKeyDown}
                            onChange={handleSearchChange}
                            onFocus={handleSearchFocus}
                            onBlur={handleSearchBlur}
                        />
                    </form>
                </div>
            </div>
            {hasSearchSuggestions && searchSuggestionsPosition && (
                <SearchSuggestions
                    googleSearchResultIndex={googleSearchResultIndex}
                    hasGoogleSearchResult={hasGoogleSearchResult}
                    highlightedSearchResultIndex={highlightedSearchResultIndex}
                    id={searchSuggestionsId}
                    onHighlightGoogleSearch={highlightGoogleSearch}
                    onHighlightSearchResult={highlightSearchResult}
                    onSearchGoogle={searchGoogleCurrentValue}
                    onSelectSearchResult={navigateToSearchResult}
                    onSelectSlashCommand={executeSlashCommand}
                    position={searchSuggestionsPosition}
                    searchResults={searchResults}
                    searchResultIndexOffset={searchResultIndexOffset}
                    slashCommandResults={slashCommandResults}
                    trimmedSearchValue={trimmedSearchValue}
                />
            )}

            {blockedTabLaunch && (
                <div className='quick-launch-fallback' role='status'>
                    <div className='quick-launch-fallback-header'>
                        <span>
                            {blockedTabLaunch.source === 'folder'
                                ? t.folderRemainingTabs
                                : t.quickLaunchRemainingTabs}
                        </span>
                        <button
                            className='quick-launch-fallback-close'
                            type='button'
                            aria-label='Dismiss'
                            onClick={clearBlockedTabLaunch}
                        >
                            <X className='icon' />
                        </button>
                    </div>
                    <div className='quick-launch-fallback-links'>
                        {blockedTabLaunch.bookmarks.map((bookmark) => (
                            <a
                                key={bookmark.id}
                                href={bookmark.url}
                                onClick={() => {
                                    recordBlockedTabOpened(bookmark);
                                }}
                                target='_blank'
                                rel='noopener noreferrer'
                            >
                                {bookmark.title}
                            </a>
                        ))}
                    </div>
                </div>
            )}

            <Suspense key={accountId ?? 'guest'} fallback={undefined}>
                <RoutedSettings
                    bookmarkControls={bookmarkControls}
                    initialPreferences={initialPreferences}
                    isSupabaseEnabled={isSupabaseEnabled}
                />
                <LinkPanel
                    bookmarkControls={bookmarkControls}
                    hidden={hideLinks}
                    initialPreferences={initialPreferences}
                    isSupabaseEnabled={isSupabaseEnabled}
                    isLockedOpen={isLinkPanelLocked}
                    isSearchNav={inputFocused}
                    highlightedLink={selectedSearchResult?.id}
                    highlightedFolderPath={selectedSearchResult?.folderPath}
                    highlightedCategory={selectedSearchResult?.category}
                    onClearSearch={clearSearch}
                    onToggleLockedOpen={() => {
                        setIsLinkPanelLocked((current) => !current);
                    }}
                />
            </Suspense>
        </section>
    );
};

const CoverWithRemoteBookmarks: React.FC<CoverProps> = (props) => {
    const { getToken, isLoaded, isSignedIn, userId } = useHomepageAuth();
    const bookmarkControls = useBookmarks({
        auth: {
            getToken,
            isLoaded,
            isSignedIn,
            userId,
        },
    });

    return (
        <AccountKeybindProvider accountId={userId} isLoaded={isLoaded}>
            <CoverContent
                {...props}
                bookmarkControls={bookmarkControls}
                accountId={userId}
            />
        </AccountKeybindProvider>
    );
};

const CoverWithLocalBookmarks: React.FC<CoverProps> = (props) => {
    const bookmarkControls = useBookmarks();

    return <CoverContent {...props} bookmarkControls={bookmarkControls} />;
};

export const Cover: React.FC<CoverProps> = (props) => {
    if (props.isSupabaseEnabled) {
        return <CoverWithRemoteBookmarks {...props} />;
    }

    return <CoverWithLocalBookmarks {...props} />;
};
