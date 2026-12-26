import { expect, test } from 'bun:test';

import type { LinkItem, SlashCommandItem } from './search';
import {
    getSearchResults,
    getSlashCommandResults,
    isSlashCommandSearch,
} from './search';

const bookmark = (title: string, pathLabel = 'Bookmarks'): LinkItem => ({
    category: 1,
    categoryTitle: pathLabel,
    folderPath: [],
    folderTitles: [],
    id: title,
    pathLabel,
    title,
    url: `https://example.com/${encodeURIComponent(title)}`,
});

test('recorded English keys keep the same results when Zhuyin shows only a residual', () => {
    const items = [
        'Google Maps',
        'Google Drive',
        'Excel',
        'Etsy',
        'eBay',
        'Evernote',
    ].map((title) => bookmark(title));
    const englishResults = getSearchResults(items, 'google', 'google');

    expect(englishResults.map(({ title }) => title)).toEqual([
        'Google Maps',
        'Google Drive',
    ]);
    expect(getSearchResults(items, 'ㄍ', 'google')).toEqual(englishResults);
});

test('a residual alias cannot introduce matches through a folder path', () => {
    const items = [bookmark('Documents', 'Google'), bookmark('Shopping', 'e')];

    expect(getSearchResults(items, 'ㄍ', 'google')).toEqual([
        bookmark('Documents', 'Google'),
    ]);
});

test('Zhuyin still maps to English keys when no key sequence was recorded', () => {
    const items = [bookmark('Google Maps'), bookmark('Excel')];

    expect(getSearchResults(items, 'ㄕㄟㄟㄕㄠㄍ')).toEqual(
        getSearchResults(items, 'google')
    );
});

test('literal Chinese text remains searchable alongside recorded keys', () => {
    const items = [bookmark('中文'), bookmark('Google Maps')];

    expect(getSearchResults(items, '中文', 'google')).toEqual(items);
});

test('slash commands accept Latin, Zhuyin, mixed text, and the Zhuyin slash key', () => {
    const launch: SlashCommandItem[] = [
        { command: 'quick-launch', label: '/launch' },
    ];
    for (const query of [
        '/',
        '/LAUNCH',
        '/ㄠ',
        '/ㄠㄇㄧㄙㄏㄘ',
        '/lㄇuㄙcㄘ',
        'ㄥㄠㄇㄧㄙㄏㄘ',
        '  ㄥㄠa  ',
    ]) {
        expect(isSlashCommandSearch(query)).toBe(true);
        expect(getSlashCommandResults(query)).toEqual(launch);
    }
    for (const query of [
        '',
        'launch',
        'ㄠㄇㄧㄙㄏㄘ',
        '/unknown',
        '/ㄠㄇㄧㄙㄏㄘx',
    ]) {
        expect(getSlashCommandResults(query)).toEqual([]);
    }
});

test('slash commands use recorded keys when the IME leaves residual text', () => {
    const launch = getSlashCommandResults('/launch');
    expect(getSlashCommandResults('/ㄘ', '/launch')).toEqual(launch);
    expect(getSlashCommandResults('ㄥㄘ', 'launch')).toEqual(launch);
    expect(getSlashCommandResults('/ㄠ', '/unknown')).toEqual([]);
    expect(getSlashCommandResults('launch', '/launch')).toEqual([]);
    expect(getSlashCommandResults('/launch!', '/launch')).toEqual([]);
    expect(getSlashCommandResults('/ㄠㄇㄧㄙㄏㄘx', '/')).toEqual([]);
});

test('top suggestions preserve ties and admit better late matches', () => {
    const items = [
        ...Array.from({ length: 7 }, (_, index) => ({
            ...bookmark('Notes', 'Work'),
            id: String(index),
        })),
        bookmark('Work project'),
        bookmark('Work'),
    ];
    expect(getSearchResults(items, 'work', 'WORK').map(({ id }) => id)).toEqual(
        ['Work', 'Work project', '0', '1']
    );
    expect(getSearchResults(items, 'work', '', items.length)).toEqual([
        items[8],
        items[7],
        ...items.slice(0, 7),
    ]);
});

test('path changes, word boundaries and fuzzy matches retain their ranks', () => {
    const items = [
        bookmark('B o x'),
        bookmark('Inbox'),
        bookmark('A box'),
        bookmark('Notes', 'Box'),
        bookmark('Unrelated'),
        bookmark('Box'),
    ];
    expect(getSearchResults(items, 'box')).toEqual([
        items[5],
        items[3],
        items[2],
        items[1],
    ]);
    expect(getSearchResults(items, 'box', '', 10)).toEqual([
        items[5],
        items[3],
        items[2],
        items[1],
        items[0],
    ]);
});
