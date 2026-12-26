import type { BookmarkCategoryData } from '@/types/bookmarks';
import { getBookmarkLinkLocations } from '@/utils/bookmarks';
import { getLatinKeySequenceAlias } from '@/utils/keyboard';

export interface LinkItem {
    category: number;
    categoryTitle: string;
    folderPath: string[];
    folderTitles: string[];
    id: string;
    pathLabel: string;
    title: string;
    url: string;
}

export interface SearchSuggestionsPosition {
    left: number;
    top: number;
    width: number;
}

export interface SlashCommandItem {
    command: 'quick-launch';
    label: string;
}

const maxSearchResults = 4;

const slashCommands = [
    {
        command: 'quick-launch',
        label: '/launch',
    },
] as const satisfies readonly SlashCommandItem[];

const pathSeparator = ' / ';

export const getSearchItems = (
    bookmarkTree: readonly BookmarkCategoryData[]
): LinkItem[] =>
    getBookmarkLinkLocations(bookmarkTree).map((location) => {
        const pathLabel = [
            location.categoryTitle,
            ...location.folderTitles,
        ].join(pathSeparator);

        return {
            category: location.categoryIndex + 1,
            categoryTitle: location.categoryTitle,
            folderPath: location.folderPath,
            folderTitles: location.folderTitles,
            id: location.bookmark.id,
            pathLabel,
            title: location.bookmark.title,
            url: location.bookmark.url,
        };
    });

export const isSlashCommandSearch = (value: string): boolean =>
    (getLatinKeySequenceAlias(value.trim()) ?? value.trim()).startsWith('/');

export const getSlashCommandResults = (
    value: string,
    keySequence = ''
): SlashCommandItem[] => {
    const query = value.trim().toLowerCase();
    if (!isSlashCommandSearch(query)) {
        return [];
    }

    const queryAlias = getLatinKeySequenceAlias(query);
    const recordedKeys = keySequence.trim().toLowerCase().replace(/^\//, '');
    const alias =
        queryAlias !== undefined && recordedKeys !== ''
            ? `/${recordedKeys}`
            : queryAlias;

    return slashCommands.filter((command) =>
        [query, alias].some(
            (candidate) =>
                candidate !== undefined &&
                command.label.toLowerCase().startsWith(candidate)
        )
    );
};

const getTextSearchScore = (
    source: string,
    query: string
): number | undefined => {
    const includesIndex = source.indexOf(query);

    if (source === query) {
        return 0;
    }

    if (source.startsWith(query)) {
        return 1 + source.length / 100;
    }

    if (includesIndex !== -1) {
        const wordStartIndex = source
            .split(/\s+/)
            .findIndex((word) => word.startsWith(query));
        return wordStartIndex === -1
            ? 3 + includesIndex / 100
            : 2 + wordStartIndex / 100;
    }

    if (!source.includes(query[0])) {
        return undefined;
    }
    let queryIndex = 0;
    for (const char of source) {
        if (char === query[queryIndex]) {
            queryIndex++;
        }
    }

    if (queryIndex === query.length) {
        return 4 + source.length / 100;
    }

    return undefined;
};

const getBestTextSearchScore = (
    source: string,
    queries: readonly string[]
): number | undefined => {
    let bestScore: number | undefined;

    for (const query of queries) {
        if (query === '') {
            continue;
        }

        const score = getTextSearchScore(source, query);
        if (score === undefined) {
            continue;
        }

        bestScore =
            bestScore === undefined ? score : Math.min(bestScore, score);
    }

    return bestScore;
};

interface ScoredLink {
    item: LinkItem;
    score: number;
}

const compareLinks = (a: ScoredLink, b: ScoredLink): number =>
    a.score - b.score || a.item.title.localeCompare(b.item.title);

export const getSearchResults = (
    items: readonly LinkItem[],
    query: string,
    keySequence = '',
    maxResults = maxSearchResults
): LinkItem[] => {
    const trimmedQuery = query.trim();
    if (trimmedQuery === '') {
        return [];
    }

    const normalized = trimmedQuery.toLowerCase();
    const alias =
        keySequence.trim().toLowerCase() ||
        getLatinKeySequenceAlias(normalized);
    const queries =
        alias && alias !== normalized ? [normalized, alias] : [normalized];
    const matches: ScoredLink[] = [];
    let previousPath: string | undefined;
    let pathScore: number | undefined;
    for (const item of items) {
        // Adjacent bookmarks in the same folder share a label.
        if (item.pathLabel !== previousPath) {
            previousPath = item.pathLabel;
            pathScore = getBestTextSearchScore(
                previousPath.toLowerCase(),
                queries
            );
        }
        const titleScore = getBestTextSearchScore(
            item.title.toLowerCase(),
            queries
        );
        if (titleScore === undefined && pathScore === undefined) {
            continue;
        }
        const score = Math.min(
            titleScore ?? Infinity,
            (pathScore ?? Infinity) + 2
        );
        const match = { item, score };
        // Settings needs all matches. Only bound the homepage's four suggestions.
        if (maxResults !== maxSearchResults) {
            matches.push(match);
            continue;
        }
        let index = matches.length;
        while (index > 0 && compareLinks(match, matches[index - 1]) < 0) {
            index--;
        }
        if (index < maxSearchResults) {
            matches.splice(index, 0, match);
            if (matches.length > maxSearchResults) {
                matches.pop();
            }
        }
    }
    if (maxResults !== maxSearchResults) {
        return matches
            .toSorted(compareLinks)
            .slice(0, maxResults)
            .map(({ item }) => item);
    }
    return matches.map(({ item }) => item);
};

export const getGoogleSearchUrl = (value: string): string =>
    `https://www.google.com/search?q=${encodeURIComponent(value.trim())}`;

export const isSameSearchSuggestionsPosition = (
    a: SearchSuggestionsPosition | undefined,
    b: SearchSuggestionsPosition
): boolean =>
    a !== undefined &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5;

export type SearchOption =
    | { kind: 'bookmark'; id: string; link: LinkItem }
    | { kind: 'command'; id: string; command: SlashCommandItem }
    | { kind: 'google'; id: 'google'; query: string };

// Rendering, keyboard navigation and submission all operate on this ordered list.
export const getSearchOptions = (
    items: readonly LinkItem[],
    value: string,
    sequence: string
): SearchOption[] => {
    const query = value.trim();
    if (!query) {
        return [];
    }
    if (isSlashCommandSearch(query)) {
        return getSlashCommandResults(query, sequence).map((command) => ({
            kind: 'command',
            id: `command:${command.command}`,
            command,
        }));
    }
    return [
        ...getSearchResults(items, query, sequence).map((link) => ({
            kind: 'bookmark' as const,
            id: `bookmark:${link.id}`,
            link,
        })),
        { kind: 'google', id: 'google', query },
    ];
};
