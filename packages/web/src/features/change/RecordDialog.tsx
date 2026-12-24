import { Copy, Download } from 'lucide-react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { errorText } from '../../api/client.ts';
import { useRecord, useReview } from '../../api/queries.ts';
import { Button, IconButton } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { copyText, downloadText } from '../../design/share.ts';
import { Failed, Loading } from '../../design/States.tsx';
import { closeDialog } from './ui.ts';

/** The record as text, with buttons to take it along. */
export function RecordView({ reviewId }: { reviewId: string }) {
  const { data, error, refetch } = useRecord(reviewId);
  const { data: state } = useReview(reviewId);
  if (error) return <Failed error={errorText(error)} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Button icon={Copy} onClick={() => void copyText(data.markdown)}>
          Copy
        </Button>
        <Button
          icon={Download}
          onClick={() => downloadText(`review-${reviewId}.md`, data.markdown)}
        >
          Download
        </Button>
      </div>
      {state?.recordPath && <RecordPath path={state.recordPath} />}
      <Markdown text={data.markdown} />
    </div>
  );
}

export const RecordDialog = ({ reviewId }: { reviewId: string }) => (
  <Dialog wide title="Record" onClose={closeDialog}>
    <RecordView reviewId={reviewId} />
  </Dialog>
);

/** Where the readable copy of the review is on disk. */
function RecordPath({ path }: { path: string }) {
  return (
    <div className="flex items-center gap-1 text-xs text-faint">
      <span className="min-w-0 flex-1 truncate" title={path}>
        Saved as <span className="font-mono text-soft">{path}</span>
      </span>
      <IconButton icon={Copy} label="Copy path" onClick={() => void copyText(path)} />
    </div>
  );
}
