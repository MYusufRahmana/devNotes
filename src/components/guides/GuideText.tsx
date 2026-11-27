import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const ALLOWED = ['p', 'strong', 'em', 'del', 'code', 'a', 'ul', 'ol', 'li', 'br', 'kbd']

/**
 * Short Markdown for guide text (step bodies, notes, descriptions).
 * No raw HTML, no images, no headings; links open safely in a new tab.
 */
export const GuideText = memo(function GuideText({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null
  return (
    <div className={className ? `guide-text ${className}` : 'guide-text'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={{
          a: ({ href, children }) =>
            href && /^https?:\/\//.test(href) ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
})
