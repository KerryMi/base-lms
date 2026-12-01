import { Fragment, ReactNode } from 'react';
import { sanitizeExternalUrl } from './articleBlocks';

/**
 * Safely renders lightweight markdown formatting (**bold**, *italic*, `code`,
 * [label](https://...), bullet lists, and numbered lists) as pure React elements
 * without raw HTML injection.
 */
function renderInlineTokens(text: string, keyPrefix: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const safeHref = sanitizeExternalUrl(linkMatch[2]);
      if (safeHref) {
        return (
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-blue-600 underline decoration-blue-400/60 underline-offset-4 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            {linkMatch[1]}
          </a>
        );
      }
      return <Fragment key={key}>{linkMatch[1]}</Fragment>;
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

interface RichTextProps {
  content: string;
  className?: string;
}

export function RichText({ content, className = '' }: RichTextProps) {
  const lines = content.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index++;
      continue;
    }

    // Bullet list group
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*•]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*•]\s+/, ''));
        index++;
      }
      nodes.push(
        <ul key={`ul-${index}`} className="list-disc pl-5 space-y-1.5">
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed">
              {renderInlineTokens(item, `ul-${index}-${itemIdx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list group
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+\.\s+/, ''));
        index++;
      }
      nodes.push(
        <ol key={`ol-${index}`} className="list-decimal pl-5 space-y-1.5">
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed">
              {renderInlineTokens(item, `ol-${index}-${itemIdx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive non-list, non-empty lines)
    const paraLines: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^[-*•]\s+/.test(lines[index].trim()) &&
      !/^\d+\.\s+/.test(lines[index].trim())
    ) {
      paraLines.push(lines[index].trim());
      index++;
    }

    nodes.push(
      <p key={`p-${index}`} className="leading-relaxed">
        {renderInlineTokens(paraLines.join(' '), `p-${index}`)}
      </p>
    );
  }

  return (
    <div className={`space-y-2.5 text-sm sm:text-[15px] text-slate-700 dark:text-slate-200 ${className}`}>
      {nodes}
    </div>
  );
}
