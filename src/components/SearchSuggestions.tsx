import { Bookmark, Layers, Search } from 'lucide-react';
import { createPortal } from 'react-dom';

import type { SearchOption, SearchSuggestionsPosition } from '@/utils/search';

interface SearchSuggestionsProps {
    id: string;
    options: SearchOption[];
    activeIndex: number;
    onHighlight: (id: string) => void;
    onSelect: (option: SearchOption) => void;
    position: SearchSuggestionsPosition;
}

const icons = { bookmark: Bookmark, command: Layers, google: Search };

const getLabel = (option: SearchOption): string => {
    if (option.kind === 'google') {
        return option.query;
    }
    if (option.kind === 'command') {
        return option.command.label;
    }
    const { title, pathLabel } = option.link;
    return pathLabel ? `${title} · ${pathLabel}` : title;
};

export const SearchSuggestions: React.FC<SearchSuggestionsProps> = ({
    id,
    options,
    activeIndex,
    onHighlight,
    onSelect,
    position,
}) =>
    createPortal(
        <div
            className='search-suggestions'
            id={id}
            role='listbox'
            aria-label='Search suggestions'
            style={
                {
                    '--suggestion-left': `${position.left}px`,
                    '--suggestion-top': `${position.top}px`,
                    '--suggestion-width': `${position.width}px`,
                } as React.CSSProperties
            }
        >
            {options.map((option, index) => {
                const Icon = icons[option.kind];
                const selected = index === activeIndex;
                return (
                    <button
                        key={option.id}
                        id={`${id}-${index}`}
                        className={[
                            'search-suggestion',
                            option.kind === 'google' &&
                                'google-search-suggestion',
                            option.kind === 'command' && 'command-suggestion',
                            selected && 'selected',
                        ]
                            .filter(Boolean)
                            .join(' ')}
                        type='button'
                        role='option'
                        tabIndex={-1}
                        aria-selected={selected}
                        onPointerDown={(event) => {
                            event.preventDefault();
                        }}
                        onPointerMove={() => {
                            onHighlight(option.id);
                        }}
                        onClick={() => {
                            onSelect(option);
                        }}
                    >
                        <span className='search-suggestion-icon'>
                            <Icon className='icon' />
                        </span>
                        <span className='search-suggestion-text'>
                            {getLabel(option)}
                        </span>
                    </button>
                );
            })}
        </div>,
        globalThis.document.body
    );
