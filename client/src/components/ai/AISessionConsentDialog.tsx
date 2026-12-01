import { Button } from '@/components/ui';
import { Dialog } from '@/components/ui';
import { AI_REMOTE_DISCLOSURE } from '@/ai/remoteAIProvider';

interface AISessionConsentDialogProps {
  open: boolean;
  /** Exact disclosure text from the active provider, when available. */
  disclosure?: string | undefined;
  onAllow(): void;
  /** Explicit "Not now" decline. */
  onDecline(): void;
  /** Esc, backdrop or close button: close without recording a decline. */
  onDismiss(): void;
}

/**
 * First-use (and manage/revoke) consent dialog for the remote @Secu assistant. It grants only a
 * session-scoped UX permission; the backend still issues a fresh request-bound consent token for
 * every AI request. Closing/dismissing the dialog is treated as a decline (never an implicit grant).
 */
export function AISessionConsentDialog({ open, disclosure, onAllow, onDecline, onDismiss }: AISessionConsentDialogProps) {
  const text = disclosure ?? AI_REMOTE_DISCLOSURE.text;
  return <Dialog
    open={open}
    onOpenChange={next => { if (!next) onDismiss(); }}
    title="Allow @Secu to use Google Gemini?"
    description="Nothing is sent until you allow it. Your choice lasts for this browser session and account."
    className="ai-consent-dialog"
    footer={<>
      <Button variant="ghost" onClick={onDecline}>Not now</Button>
      <Button onClick={onAllow}>Allow for this session</Button>
    </>}
  >
    <div className="ai-consent-dialog-body">
      <p><strong>What happens</strong> — the text you send in @Secu is processed by Google Gemini (free tier) to produce a reply or result. Only the text you submit here is sent; Messenger chats, attachments and end-to-end encrypted content are never added automatically.</p>
      <p><strong>Free-tier data handling</strong> — Google may use free-tier prompts and responses to improve its products, and human reviewers may read them. Don’t submit private messages, passwords or confidential information.</p>
      <p><strong>Scope</strong> — this permission covers @Secu in this browser session for this account, provider and policy version. It ends when you reset the chat, sign out, switch accounts, the session expires, or you revoke it. You can revoke it any time from the composer.</p>
      <p className="ai-consent-dialog-disclosure">{text}</p>
    </div>
  </Dialog>;
}
