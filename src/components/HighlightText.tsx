import { Fragment, ReactNode } from 'react';

interface HighlightTextProps {
  text: string;
  terms: string[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function HighlightText({ text, terms }: HighlightTextProps) {
  const cleanTerms = Array.from(
    new Set(
      terms
        .map((t) => t.trim().toLowerCase().replace(/ё/g, 'е'))
        .filter((t) => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (!text || cleanTerms.length === 0) {
    return <>{text}</>;
  }

  // Fold е/ё on a 1:1 length string so match indices map directly back onto original text
  const folded = text.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  const pattern = new RegExp(`(${cleanTerms.map(escapeRegExp).join('|')})`, 'gi');

  const ranges: Array<[number, number]> = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(folded)) !== null) {
    if (match[0].length === 0) break;
    ranges.push([match.index, match.index + match[0].length]);
  }

  if (ranges.length === 0) {
    return <>{text}</>;
  }

  // Merge overlapping ranges
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([...range]);
    }
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;

  merged.forEach(([start, end], idx) => {
    if (start > cursor) {
      nodes.push(<Fragment key={`t-${idx}`}>{text.slice(cursor, start)}</Fragment>);
    }
    nodes.push(
      <mark
        key={`m-${idx}`}
        className="rounded-xs bg-amber-200/80 px-0.5 font-medium text-slate-950 dark:bg-amber-400/25 dark:text-amber-200"
      >
        {text.slice(start, end)}
      </mark>
    );
    cursor = end;
  });

  if (cursor < text.length) {
    nodes.push(<Fragment key="t-tail">{text.slice(cursor)}</Fragment>);
  }

  return <>{nodes}</>;
}
