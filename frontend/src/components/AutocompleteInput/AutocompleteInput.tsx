import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../../api/client';

interface AutocompleteInputProps {
  value: string;
  onChange: (val: string) => void;
  type: string; // 'PRODUCT_NAME' | 'CLIENT_NAME'
  placeholder?: string;
  required?: boolean;
  className?: string;
  /** Optional static list to show alongside API suggestions (e.g. KSA cities) */
  staticOptions?: string[];
}

export default function AutocompleteInput({
  value,
  onChange,
  type,
  placeholder,
  required,
  className = 'input',
  staticOptions,
}: AutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  const fetchSuggestions = useCallback(
    (q: string) => {
      if (!q || q.length < 1) {
        setSuggestions([]);
        return;
      }

      // Merge static options (filtered) + API results
      const matchedStatic = (staticOptions || []).filter((s) =>
        s.toLowerCase().startsWith(q.toLowerCase()),
      );

      api
        .get('/suggestions', { params: { type, q } })
        .then((res) => {
          const apiVals: string[] = res.data || [];
          // Combine, deduplicate, sort
          const merged = Array.from(new Set([...matchedStatic, ...apiVals]));
          merged.sort((a, b) => a.localeCompare(b));
          setSuggestions(merged);
          setOpen(merged.length > 0);
          setActiveIndex(-1);
        })
        .catch(() => {
          // Fallback to just static if API fails
          setSuggestions(matchedStatic);
          setOpen(matchedStatic.length > 0);
        });
    },
    [type, staticOptions],
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    onChange(v);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchSuggestions(v), 200);
  };

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    setSuggestions([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelect(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <input
        className={className}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (value.length >= 1) fetchSuggestions(value);
        }}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <ul
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 999,
            maxHeight: '200px',
            overflowY: 'auto',
            margin: 0,
            padding: 0,
            listStyle: 'none',
            background: 'var(--bg-secondary, #fff)',
            border: '1px solid var(--border-color, #ccc)',
            borderRadius: '0 0 8px 8px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        >
          {suggestions.map((s, i) => (
            <li
              key={s}
              onMouseDown={() => handleSelect(s)}
              style={{
                padding: '8px 14px',
                cursor: 'pointer',
                fontSize: '0.875rem',
                color: 'var(--text-primary, #000)',
                background:
                  i === activeIndex
                    ? 'var(--accent-primary, #6366f1)'
                    : 'transparent',
                ...(i === activeIndex
                  ? { color: '#fff' }
                  : {}),
              }}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
