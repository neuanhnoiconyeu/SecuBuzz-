// Canonical, versioned statement for the OD-19 group realtime device-possession proof.
// Shared by the browser client (signer) and DATA's group key service (verifier) so the text can
// never drift. The statement binds the claimed group device id to the session's CSRF challenge,
// which the realtime binder has already validated against the authenticated session.
export const GROUP_REALTIME_PROOF_LABEL = 'secubuzz-group-realtime-v1';

export function groupRealtimeProofStatement(groupDeviceKeyId: string, csrfToken: string): string {
  return [GROUP_REALTIME_PROOF_LABEL, groupDeviceKeyId, csrfToken].join('\n');
}
