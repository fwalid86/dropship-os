import { Fragment } from 'react';
import {
  AiInlineToken,
  parseAiFormattedBlocks,
} from '../../utils/aiTextFormatter';

interface FormattedAiTextProps {
  text: string;
  mode?: 'markdown' | 'chat';
  inverted?: boolean;
  className?: string;
}

function renderInlineTokens(
  tokens: AiInlineToken[],
  inverted: boolean
) {
  return tokens.map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <strong
          key={idx}
          className={`font-semibold ${
            inverted ? 'text-white' : 'text-slate-950 dark:text-white'
          }`}
        >
          {tok.value}
        </strong>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className={`px-1 py-0.5 rounded font-mono text-[11px] break-all ${
            inverted
              ? 'bg-blue-700/70 text-blue-50'
              : 'bg-slate-200/80 dark:bg-slate-900/90 text-slate-900 dark:text-blue-300'
          }`}
        >
          {tok.value}
        </code>
      );
    }
    return <Fragment key={idx}>{tok.value}</Fragment>;
  });
}

export function FormattedAiText({
  text,
  mode = 'markdown',
  inverted = false,
  className = '',
}: FormattedAiTextProps) {
  const blocks = parseAiFormattedBlocks(text, mode);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div
      className={`min-w-0 max-w-full break-words [overflow-wrap:anywhere] ${
        mode === 'chat' ? 'space-y-1.5' : 'space-y-2'
      } ${className}`}
    >
      {blocks.map((block, bIdx) => {
        if (block.type === 'heading') {
          const headingSize =
            block.level === 1
              ? 'text-sm font-bold'
              : block.level === 2
                ? 'text-[13px] font-bold'
                : 'text-xs font-bold uppercase tracking-wide opacity-90';
          return (
            <div
              key={bIdx}
              className={`min-w-0 break-words ${headingSize} ${bIdx > 0 ? 'pt-1' : ''} ${
                inverted ? 'text-white' : 'text-slate-950 dark:text-white'
              }`}
            >
              {renderInlineTokens(block.tokens, inverted)}
            </div>
          );
        }

        if (block.type === 'bullet_list') {
          return (
            <ul key={bIdx} className="space-y-1 pl-1 min-w-0">
              {block.items.map((tokens, iIdx) => (
                <li key={iIdx} className="flex items-start gap-2 min-w-0">
                  <span
                    className={`mt-0.5 shrink-0 select-none ${
                      inverted ? 'text-blue-200' : 'text-blue-500 dark:text-blue-400'
                    }`}
                  >
                    •
                  </span>
                  <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                    {renderInlineTokens(tokens, inverted)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered_list') {
          return (
            <ol key={bIdx} className="space-y-1 pl-0.5 min-w-0">
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className="flex items-start gap-2 min-w-0">
                  <span
                    className={`font-mono font-semibold text-[11px] mt-0.5 shrink-0 tabular-nums ${
                      inverted ? 'text-blue-100' : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {item.num}.
                  </span>
                  <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                    {renderInlineTokens(item.tokens, inverted)}
                  </span>
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p
            key={bIdx}
            className="leading-relaxed min-w-0 break-words [overflow-wrap:anywhere]"
          >
            {block.lines.map((lineTokens, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineTokens(lineTokens, inverted)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
