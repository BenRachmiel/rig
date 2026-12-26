import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

const STYLE = cn(
  "flex min-w-0 flex-col gap-2 break-words [&_p]:whitespace-pre-line",
  "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_li]:my-0.5",
  "[&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-medium",
  "[&_code]:rounded [&_code]:bg-background/60 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-background/60 [&_pre]:p-2 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3",
);

/** What the model writes. Pictures stay out, so that its words cannot make the browser fetch anything. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn(STYLE, className)}>
      <ReactMarkdown
        disallowedElements={["img"]}
        components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a> }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
