import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { ArrowDownloadRegular, MailRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { IssueRecord } from '../../api/types';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { downloadDocument, useEmailDocument } from './issue.api';
import { dialogSize } from './issueHelpers';

/** Download the issue document, or email it to the person, whose address is shown. */
export function DocumentActions({ drId, recordId, hasPerson, email, send, canEmail = true }: {
  drId: number; recordId: number; hasPerson: boolean; email: string; send: ReturnType<typeof useEmailDocument>; canEmail?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const reason = !hasPerson ? 'Not issued to a named person, so there is no one to email.' : !email ? 'No email address is on file for this person.' : '';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button icon={<ArrowDownloadRegular />} onClick={() => { setFailed(false); downloadDocument(drId, recordId).catch(() => setFailed(true)); }}>
          Download document
        </Button>
        {canEmail && (
          <Button icon={<MailRegular />} disabled={!!reason || send.isPending} onClick={() => send.mutate(recordId)} style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {reason ? 'Email document' : `Email to ${email}`}
          </Button>
        )}
      </div>
      {canEmail && reason && <span>{reason}</span>}
      {send.isPending && <span>Sending…</span>}
      {send.isSuccess && <MessageBar intent="success" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>Emailed to {send.data.sentTo}.</MessageBarBody></MessageBar>}
      {send.isError && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>{getErrorMessage(send.error)}</MessageBarBody></MessageBar>}
      {failed && <MessageBar intent="error" layout="multiline" style={{ flexShrink: 0 }}><MessageBarBody>The document could not be downloaded. Check the connection and try again.</MessageBarBody></MessageBar>}
    </div>
  );
}

/** The document for an earlier issue, opened from its row. */
export function IssueDocumentDialog({ drId, record, canEmail, onClose }: { drId: number; record: IssueRecord; canEmail: boolean; onClose: () => void }) {
  const send = useEmailDocument(drId);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface style={dialogSize}>
        <DialogBody>
          <ThemedDialogTitle>Issue document</ThemedDialogTitle>
          <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span>{record.staffName || 'No named person'} – issued {new Date(record.issuedAtUtc).toLocaleDateString()}. It lists everything issued at the same time.</span>
            <DocumentActions drId={drId} recordId={record.id} hasPerson={record.staffId !== null} email={record.staffEmail ?? ''} send={send} canEmail={canEmail} />
          </DialogContent>
          <DialogActions><Button appearance="primary" onClick={onClose}>Done</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
