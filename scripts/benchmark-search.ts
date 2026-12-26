import { getSearchItems, getSearchOptions } from '../src/utils/search';

const titles = [
    'Project notes',
    'Design review',
    'Team dashboard',
    'Issue tracker',
];
for (const count of [100, 10_000, 50_000]) {
    const links = Array.from({ length: count }, (_, index) => ({
        id: String(index),
        type: 'link' as const,
        title: `${titles[index % titles.length]} ${(index * 7919) % count}`,
        url: `https://example.org/${index}`,
    }));
    const groupSize = process.argv.includes('--folders') ? 25 : count;
    const tree = Array.from({ length: count / groupSize }, (_, index) => {
        const children = links.slice(
            index * groupSize,
            (index + 1) * groupSize
        );
        return {
            category:
                groupSize === count
                    ? 'Work resources'
                    : `Work resources ${index}`,
            id: String(index),
            children,
            links: children,
        };
    });
    const items = getSearchItems(tree);
    for (const query of ['w', 'project', 'zzzz', 'pnt']) {
        const times: number[] = [];
        for (let sample = 0; sample < 13; sample++) {
            const before = performance.now();
            const results = getSearchOptions(items, query, query);
            const elapsed = performance.now() - before;
            if (sample >= 2) {
                times.push(elapsed);
            }
            if (sample === 0) {
                process.stdout.write(
                    `${count} ${query} ${results.map(({ id }) => id).join(',')} `
                );
            }
        }
        process.stdout.write(
            `median ${times.toSorted((a, b) => a - b)[5].toFixed(2)} ms\n`
        );
    }
}
