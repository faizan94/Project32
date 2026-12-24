import { Copy, Download } from 'lucide-react';
import { Markdown } from '../../adapters/Markdown.tsx';
import { errorText } from '../../api/client.ts';
import { useRecord, useReview } from '../../api/queries.ts';
import { Button } from '../../design/Button.tsx';
import { Dialog } from '../../design/Dialog.tsx';
import { copyText, downloadText } from '../../design/share.ts';
import { Failed, Loading } from '../../design/States.tsx';
import { RecordPath } from './RecordPath.tsx';
import { closeDialog } from './ui.ts';

export function RecordDialog({ reviewId }: { reviewId: string }) {
  const { data, error, refetch } = useRecord(reviewId);
  const { data: state } = useReview(reviewId);
  return (
    <Dialog wide title="Review record" onClose={closeDialog}>
      {error && <Failed error={errorText(error)} onRetry={() => void refetch()} />}
      {!data && !error && <Loading />}
      {data && (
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
      )}
    </Dialog>
  );
}
