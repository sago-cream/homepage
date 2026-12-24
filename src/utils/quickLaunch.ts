import type {
    BookmarkCategoryData,
    BookmarkLinkData,
    BookmarkNodeData,
} from '@/types/bookmarks';
import { getBookmarkLinks } from './bookmarks';

const legacyQuickLaunchTitles = [
    'Instagram',
    'Twitter',
    'Facebook',
    'GitHub',
    'YouTube',
    'Anigamer',
    'Crunchyroll',
    'Supercell Store',
] as const;

export const getQuickLaunchBookmarks = (
    bookmarkTree: readonly BookmarkCategoryData[]
): BookmarkLinkData[] =>
    bookmarkTree
        .flatMap((category) => category.links)
        .filter((bookmark) => bookmark.feed === true)
        .toSorted(
            (left, right) =>
                (left.feedOrder ?? Number.MAX_SAFE_INTEGER) -
                (right.feedOrder ?? Number.MAX_SAFE_INTEGER)
        );

const mapLinks = (
    tree: readonly BookmarkCategoryData[],
    transform: (bookmark: BookmarkLinkData) => BookmarkLinkData
): BookmarkCategoryData[] => {
    const mapNodes = (nodes: readonly BookmarkNodeData[]): BookmarkNodeData[] =>
        nodes.map((node) =>
            node.type === 'folder'
                ? { ...node, children: mapNodes(node.children) }
                : transform(node)
        );
    return tree.map((category) => {
        const children = mapNodes(category.children);
        return { ...category, children, links: getBookmarkLinks(children) };
    });
};

// Only persisted collections predating explicit selection receive the legacy lineup.
export const migrateQuickLaunchSelection = (
    tree: BookmarkCategoryData[] | undefined
): BookmarkCategoryData[] | undefined => {
    if (!tree) {
        return undefined;
    }
    const links = tree.flatMap((category) => category.links);
    const legacy = !links.some((bookmark) => bookmark.feed !== undefined);
    const selectedIds = legacy
        ? legacyQuickLaunchTitles.flatMap((title) => {
              const bookmark = links.find((item) => item.title === title);
              return bookmark ? [bookmark.id] : [];
          })
        : [];
    return mapLinks(tree, (bookmark) => {
        const order = selectedIds.indexOf(bookmark.id);
        const selected = legacy ? order !== -1 : bookmark.feed === true;
        return {
            ...bookmark,
            ...(legacy && order !== -1 ? { feed: true, feedOrder: order } : {}),
            ...(selected &&
            bookmark.dailyResetTime === undefined &&
            bookmark.title === 'Supercell Store'
                ? { dailyResetTime: '16:00' }
                : {}),
        };
    });
};

export const setQuickLaunchDailyReset = (
    tree: readonly BookmarkCategoryData[],
    id: string,
    time: string
): BookmarkCategoryData[] =>
    mapLinks(tree, (bookmark) =>
        bookmark.id === id ? { ...bookmark, dailyResetTime: time } : bookmark
    );

export const setQuickLaunchBookmarkIds = (
    bookmarkTree: readonly BookmarkCategoryData[],
    bookmarkIds: readonly string[]
): BookmarkCategoryData[] => {
    const quickLaunchOrderById = new Map(
        bookmarkIds.map((bookmarkId, index) => [bookmarkId, index])
    );
    return mapLinks(bookmarkTree, (bookmark) => {
        const feedOrder = quickLaunchOrderById.get(bookmark.id);
        return {
            ...bookmark,
            dailyResetTime: bookmark.dailyResetTime ?? '',
            feed: feedOrder !== undefined,
            feedOrder,
        };
    });
};
