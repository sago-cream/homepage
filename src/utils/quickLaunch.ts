import type {
    BookmarkCategoryData,
    BookmarkLinkData,
    BookmarkNodeData,
} from '@/types/bookmarks';

export const legacyQuickLaunchTitles = [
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
    return tree.map((category) => ({
        ...category,
        children: mapNodes(category.children),
        links: category.links.map(transform),
    }));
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

const updateQuickLaunchNodes = (
    nodes: readonly BookmarkNodeData[],
    quickLaunchOrderById: ReadonlyMap<string, number>
): BookmarkNodeData[] =>
    nodes.map((node) => {
        if (node.type === 'folder') {
            return {
                ...node,
                children: updateQuickLaunchNodes(
                    node.children,
                    quickLaunchOrderById
                ),
            };
        }

        const feedOrder = quickLaunchOrderById.get(node.id);
        return {
            ...node,
            dailyResetTime: node.dailyResetTime ?? '',
            feed: feedOrder !== undefined,
            ...(feedOrder === undefined
                ? { feedOrder: undefined }
                : { feedOrder }),
        };
    });

export const setQuickLaunchBookmarkIds = (
    bookmarkTree: readonly BookmarkCategoryData[],
    bookmarkIds: readonly string[]
): BookmarkCategoryData[] => {
    const quickLaunchOrderById = new Map(
        bookmarkIds.map((bookmarkId, index) => [bookmarkId, index])
    );

    return bookmarkTree.map((category) => ({
        ...category,
        children: updateQuickLaunchNodes(
            category.children,
            quickLaunchOrderById
        ),
    }));
};
