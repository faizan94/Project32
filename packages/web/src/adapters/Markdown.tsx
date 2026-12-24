import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fileLinks } from './fileLinks.ts';

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  // An image address can carry private code to another server.
  img: ({ alt }) => <span>[image{alt ? `: ${alt}` : ''}]</span>,
};

interface MarkdownProps {
  text: string;
  /** Names of these files in the text open them. */
  files?: string[];
  onFile?: (path: string) => void;
}

/** Our interface to the markdown renderer. Raw HTML and images in the text are not rendered. */
export function Markdown({ text, files = [], onFile }: MarkdownProps) {
  return (
    <div
      className="prose-answer"
      onClick={({ target }) => {
        const link = target instanceof Element ? target.closest('[data-file]') : null;
        const path = link?.getAttribute('data-file');
        if (path) onFile?.(path);
      }}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm, fileLinks(files)]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
