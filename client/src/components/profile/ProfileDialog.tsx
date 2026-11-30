import { useEffect, useRef, useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import { AppearanceSelector } from '@/components/appearance/AppearanceSelector';
import { Badge, Button, Dialog, TextInput } from '@/components/ui';
import { ProfileAvatar } from './ProfileAvatar';
import {
  DISPLAY_NAME_MAX_LENGTH,
  PRESENCE_OPTIONS,
  PROFILE_AVATARS,
  STATUS_MESSAGE_MAX_LENGTH,
  validateProfileFields,
} from '@/profiles/profileModel';
import type {
  EditableProfileFields,
  ProfileAvatarId,
  ProfileFieldErrors,
  ProfileUpdates,
  PresencePreference,
  UserProfile,
} from '@/profiles/profileModel';

export interface ProfileDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  profile: UserProfile | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  fieldErrors?: ProfileFieldErrors;
  onRetry(): void;
  onSave(updates: ProfileUpdates): Promise<boolean>;
  onUploadAvatar?: (file: File) => Promise<boolean>;
  onRemoveAvatar?: () => Promise<boolean>;
  onLogout?: () => Promise<boolean>;
  isLoggingOut?: boolean;
  logoutError?: string | null;
  mode?: 'remote' | 'local-demo';
}

const emptyDraft: EditableProfileFields = {
  displayName: '', statusMessage: '', avatar: 'initials', presencePreference: 'available',
};

function profileFields(profile: UserProfile): EditableProfileFields {
  return {
    displayName: profile.displayName,
    statusMessage: profile.statusMessage,
    avatar: profile.avatar,
    presencePreference: profile.presencePreference,
  };
}

export function ProfileDialog({
  error,
  fieldErrors,
  isLoading,
  isSaving,
  onOpenChange,
  onRetry,
  onSave,
  onUploadAvatar,
  onRemoveAvatar,
  open,
  profile,
  onLogout,
  isLoggingOut = false,
  logoutError = null,
  mode,
}: ProfileDialogProps) {
  const remote = mode === 'remote' || profile?.isDemo === false;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditableProfileFields>(emptyDraft);
  const [errors, setErrors] = useState<ProfileFieldErrors>({});
  const [saveError, setSaveError] = useState('');
  const [avatarNotice, setAvatarNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const submitLock = useRef(false);
  const saveAttempted = useRef(false);
  const focusUploadOnEdit = useRef(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarTriggerRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const statusInputRef = useRef<HTMLInputElement>(null);
  const firstAvatarRef = useRef<HTMLInputElement>(null);
  const presenceRef = useRef<HTMLSelectElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const busy = isSaving || submitting || isLoggingOut;

  useEffect(() => {
    if (!open) {
      setEditing(false);
      setErrors({});
      setSaveError('');
      setAvatarNotice('');
      saveAttempted.current = false;
      focusUploadOnEdit.current = false;
      setAvatarPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return null;
      });
    }
  }, [open]);

  useEffect(() => () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
  }, [avatarPreviewUrl]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      if (focusUploadOnEdit.current && avatarTriggerRef.current) {
        focusUploadOnEdit.current = false;
        avatarTriggerRef.current.focus();
      } else {
        nameInputRef.current?.focus();
      }
    } else if (wasEditing.current) {
      editButtonRef.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing, open]);

  useEffect(() => {
    if (editing && saveAttempted.current && fieldErrors && Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
    }
  }, [editing, fieldErrors]);

  const resetEditor = () => {
    if (profile) setDraft(profileFields(profile));
    setErrors({});
    setSaveError('');
    setAvatarNotice('');
    saveAttempted.current = false;
    setEditing(false);
  };

  const requestOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && busy) return;
    if (!nextOpen) resetEditor();
    onOpenChange(nextOpen);
  };

  const changeField = <Field extends keyof EditableProfileFields>(field: Field, value: EditableProfileFields[Field]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setSaveError('');
  };

  const focusError = (validationErrors: ProfileFieldErrors) => {
    if (validationErrors.displayName) nameInputRef.current?.focus();
    else if (validationErrors.statusMessage) statusInputRef.current?.focus();
    else if (validationErrors.avatar) firstAvatarRef.current?.focus();
    else if (validationErrors.presencePreference) presenceRef.current?.focus();
  };

  const saveProfile = async () => {
    if (busy || submitLock.current) return;
    const validation = validateProfileFields(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      focusError(validation.errors);
      return;
    }

    submitLock.current = true;
    saveAttempted.current = true;
    setSubmitting(true);
    setErrors({});
    setSaveError('');
    try {
      const accepted = await onSave(validation.value);
      if (accepted) resetEditor();
      else setSaveError('Your profile could not be updated. Your changes are still here.');
    } catch {
      setSaveError('Your profile could not be updated. Your changes are still here.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const handleAvatarFileSelected = async (file: File | undefined) => {
    if (!file || !onUploadAvatar || busy || submitLock.current) return;
    const normalizedType = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
    const supportedMime = normalizedType
      ? ['image/png', 'image/jpeg', 'image/webp'].includes(normalizedType)
      : /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!supportedMime) {
      setAvatarNotice('');
      setErrors((current) => ({ ...current, avatar: 'Choose a PNG, JPEG, or WebP image.' }));
      return;
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      setAvatarNotice('');
      setErrors((current) => ({ ...current, avatar: 'Avatar image must be 2 MB or smaller.' }));
      return;
    }
    const preview = URL.createObjectURL(file);
    setAvatarPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return preview; });
    setErrors((current) => { const next = { ...current }; delete next.avatar; return next; });
    setSaveError('');
    setAvatarNotice('');
    saveAttempted.current = true;
    submitLock.current = true;
    setSubmitting(true);
    try {
      const ok = await onUploadAvatar(file);
      if (ok) {
        setAvatarNotice('Profile photo updated.');
      } else {
        setSaveError('Your photo could not be uploaded. Your previous photo was kept.');
      }
    } catch {
      setSaveError('Your photo could not be uploaded. Your previous photo was kept.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
      setAvatarPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    }
  };

  const handleAvatarRemoved = async () => {
    if (!onRemoveAvatar || busy || submitLock.current) return;
    setErrors((current) => { const next = { ...current }; delete next.avatar; return next; });
    setSaveError('');
    setAvatarNotice('');
    saveAttempted.current = true;
    submitLock.current = true;
    setSubmitting(true);
    try {
      const ok = await onRemoveAvatar();
      if (ok) {
        setAvatarNotice('Profile photo removed.');
      } else {
        setSaveError('Your photo could not be removed. Try again.');
      }
    } catch {
      setSaveError('Your photo could not be removed. Try again.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const presenceLabel = PRESENCE_OPTIONS.find((option) => option.value === profile?.presencePreference)?.label ?? 'Available';

  const goToSettingsSection = (id: string) => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById(id);
    if (!target) return;
    try {
      target.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    } catch {
      /* jsdom and older engines may not implement scrollIntoView options. */
    }
    target.focus?.();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={requestOpenChange}
      title="Your profile"
      description={remote ? 'Your account profile and saved preferences.' : 'Your local demo identity and preferences.'}
      closeLabel="Close profile"
      dismissible={!busy}
      className="profile-dialog"
      footer={profile ? (
        <div className="profile-dialog-actions" key={editing ? 'edit-actions' : 'view-actions'}>
          {editing ? (
            <>
              <Button variant="outline" onClick={resetEditor} disabled={busy}>Cancel</Button>
              <Button type="submit" form="profile-settings-form" loading={busy}>Save changes</Button>
            </>
          ) : (
            <>
            {onLogout && <Button variant="outline" disabled={busy} loading={isLoggingOut}
              leadingIcon={<LogOut size={16} aria-hidden="true" />} onClick={() => void onLogout()}>Sign Out</Button>}
            <Button ref={editButtonRef} disabled={busy} onClick={() => {
              setDraft(profileFields(profile));
              setErrors({});
              setSaveError('');
              saveAttempted.current = false;
              setEditing(true);
            }}>Edit profile</Button>
            </>
          )}
        </div>
      ) : null}
    >
      {!profile ? (
        <div className="profile-loading-state">
          {isLoading ? <p role="status">{remote ? 'Loading your profile…' : 'Loading your local demo profile…'}</p> : (
            <>
              <p role="alert">{error ?? (remote ? 'Your profile could not be loaded.' : 'Your demo profile could not be loaded.')}</p>
              <Button onClick={onRetry}>Try again</Button>
            </>
          )}
        </div>
      ) : editing ? (
        <form id="profile-settings-form" className="profile-form" aria-label="Profile settings" aria-busy={busy} noValidate onSubmit={(event) => {
          event.preventDefault();
          void saveProfile();
        }}>
          <div className="profile-edit-heading">
            <ProfileAvatar displayName={draft.displayName || 'Your profile'} avatar={draft.avatar} avatarUrl={avatarPreviewUrl ?? profile.avatarUrl ?? null} />
            <div className="profile-edit-heading-copy">
              <h3 className="display-heading display-heading--section">Profile settings</h3>
              <p>{remote ? 'Your user ID and username stay the same.' : 'Your user ID and demo username stay the same.'}</p>
            </div>
          </div>
          {remote && onUploadAvatar && (
            <div className="profile-avatar-upload" role="group" aria-label="Profile photo">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label="Upload profile photo"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={async (event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  await handleAvatarFileSelected(file);
                }}
              />
              <Button ref={avatarTriggerRef} type="button" size="sm" variant="outline" disabled={busy} onClick={() => avatarInputRef.current?.click()}>
                {profile.avatarUrl ? 'Replace photo' : 'Upload photo'}
              </Button>
              {profile.avatarUrl && onRemoveAvatar && (
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void handleAvatarRemoved()}>
                  Remove photo
                </Button>
              )}
              <span className="ui-field-message">PNG, JPEG, or WebP up to 2 MB. Falls back to your chosen look or initials when removed.</span>
              {errors.avatar && <p className="profile-field-error" id="profile-avatar-error" role="alert">{errors.avatar}</p>}
              {avatarNotice && <p className="ui-field-message" role="status">{avatarNotice}</p>}
            </div>
          )}

          <section className="profile-edit-section" aria-labelledby="profile-edit-identity">
            <h4 id="profile-edit-identity">Identity</h4>
            <div className="profile-edit-grid">
              <TextInput
                ref={nameInputRef}
                id="profile-display-name"
                label="Display name"
                value={draft.displayName}
                onChange={(event) => changeField('displayName', event.target.value)}
                required
                disabled={busy}
                autoComplete="nickname"
                hint={`Required. Up to ${DISPLAY_NAME_MAX_LENGTH} characters.`}
                {...(errors.displayName ? { error: errors.displayName } : {})}
              />
              <TextInput
                ref={statusInputRef}
                id="profile-status-message"
                label="Status message"
                value={draft.statusMessage}
                onChange={(event) => changeField('statusMessage', event.target.value)}
                disabled={busy}
                hint={`Optional. Up to ${STATUS_MESSAGE_MAX_LENGTH} characters.`}
                {...(errors.statusMessage ? { error: errors.statusMessage } : {})}
              />
            </div>
          </section>

          <section className="profile-edit-section" aria-labelledby="profile-edit-avatar">
            <h4 id="profile-edit-avatar">Avatar</h4>
            <fieldset className="profile-avatar-field" disabled={busy} aria-describedby={errors.avatar ? 'profile-avatar-error' : 'profile-avatar-hint'}>
              <legend className="sr-only">Avatar</legend>
              <p className="ui-field-message" id="profile-avatar-hint">{remote ? 'Choose a built-in avatar for your account.' : 'Choose a look for your local profile.'}</p>
              <div className="profile-avatar-options">
                {PROFILE_AVATARS.map((preset, index) => (
                  <label className={`profile-avatar-option ${draft.avatar === preset.id ? 'is-selected' : ''}`} key={preset.id}>
                    <input
                      ref={index === 0 ? firstAvatarRef : undefined}
                      type="radio"
                      name="profile-avatar"
                      value={preset.id}
                      checked={draft.avatar === preset.id}
                      onChange={() => changeField('avatar', preset.id as ProfileAvatarId)}
                      aria-label={preset.label}
                      aria-describedby={errors.avatar ? 'profile-avatar-error' : 'profile-avatar-hint'}
                    />
                    {draft.avatar === preset.id && (
                      <span className="profile-avatar-selection-check" aria-hidden="true"><Check size={12} /></span>
                    )}
                    <ProfileAvatar displayName={draft.displayName || 'Your profile'} avatar={preset.id} />
                    <span className="profile-avatar-label">{preset.label}</span>
                  </label>
                ))}
              </div>
              {!(remote && onUploadAvatar) && errors.avatar && <p className="profile-field-error" id="profile-avatar-error">{errors.avatar}</p>}
            </fieldset>
          </section>

          <section className="profile-edit-section" aria-labelledby="profile-edit-presence">
            <h4 id="profile-edit-presence">Presence</h4>
            <div className="ui-field profile-presence-field">
              <label className="ui-field-label" htmlFor="profile-presence">Presence preference</label>
              <select
                ref={presenceRef}
                id="profile-presence"
                className="ui-input"
                value={draft.presencePreference}
                onChange={(event) => changeField('presencePreference', event.target.value as PresencePreference)}
                disabled={busy}
                aria-invalid={Boolean(errors.presencePreference)}
                aria-describedby={errors.presencePreference ? 'profile-presence-error' : 'profile-presence-hint'}
              >
                {PRESENCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {errors.presencePreference
                ? <p className="profile-field-error" id="profile-presence-error">{errors.presencePreference}</p>
                : <p className="ui-field-message" id="profile-presence-hint">{remote ? 'Saved preference only. Live presence is not available.' : 'Local preference only. It is not broadcast to other users.'}</p>}
            </div>
          </section>

          {saveError && <p className="profile-save-error" role="alert">{error ?? saveError}</p>}
          <p className="profile-local-note">{remote ? 'Changes are saved to your account after server confirmation.' : 'Changes stay in this page and reset on refresh.'}</p>
        </form>
      ) : (
        <div className="profile-view">
          {logoutError && <p className="profile-save-error" role="alert">{logoutError}</p>}
          <div className="profile-settings-layout">
            <nav className="profile-settings-nav" aria-label="Settings sections">
              <button type="button" onClick={() => goToSettingsSection('profile-section-identity')}>Profile</button>
              <button type="button" onClick={() => goToSettingsSection('profile-section-appearance')}>Appearance</button>
              <button type="button" onClick={() => goToSettingsSection('profile-section-accessibility')}>Accessibility</button>
              <button type="button" onClick={() => goToSettingsSection('profile-section-account')}>Account</button>
            </nav>
            <div className="profile-settings-content">
              <section id="profile-section-identity" className="profile-settings-section" tabIndex={-1} aria-labelledby="profile-section-identity-title">
                <h4 id="profile-section-identity-title" className="profile-settings-heading">Profile</h4>
                <div className="profile-summary">
                  <ProfileAvatar displayName={profile.displayName} avatar={profile.avatar} avatarUrl={profile.avatarUrl ?? null} size="lg" />
                  <div className="profile-summary-identity">
                    <h3 className="display-heading display-heading--section">{profile.displayName}</h3>
                    <p className="profile-username">@{profile.username}</p>
                    <Badge status="info">{remote ? 'Registered account' : 'Local demo identity'}</Badge>
                    {remote && onUploadAvatar && (
                      <div className="profile-summary-photo-action">
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
                          setDraft(profileFields(profile));
                          setErrors({});
                          setSaveError('');
                          setAvatarNotice('');
                          saveAttempted.current = false;
                          focusUploadOnEdit.current = true;
                          setEditing(true);
                        }}>
                          {profile.avatarUrl ? 'Change photo' : 'Add photo'}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="profile-status">
                  <p className="profile-section-label">Status message</p>
                  <p className="profile-status-message">{profile.statusMessage || 'No status message yet.'}</p>
                </div>
                <p className="profile-local-note">{remote ? 'Your status message and presence preference are private.' : 'This is a demo identity, not a registered account. Profile changes reset on refresh.'}</p>
              </section>

              <section id="profile-section-appearance" className="profile-settings-section" tabIndex={-1} aria-labelledby="profile-section-appearance-title">
                <h4 id="profile-section-appearance-title" className="profile-settings-heading">Appearance</h4>
                <AppearanceSelector />
              </section>

              <section id="profile-section-accessibility" className="profile-settings-section" tabIndex={-1} aria-labelledby="profile-section-accessibility-title">
                <h4 id="profile-section-accessibility-title" className="profile-settings-heading">Accessibility</h4>
                <div className="profile-accessibility">
                  <p>Follows your device&apos;s reduced-motion and theme settings. Keyboard focus stays visible in both themes.</p>
                </div>
              </section>

              <section id="profile-section-account" className="profile-settings-section" tabIndex={-1} aria-labelledby="profile-section-account-title">
                <h4 id="profile-section-account-title" className="profile-settings-heading">Account</h4>
                <dl className="profile-details">
                  <div><dt>{remote ? 'Username' : 'Demo username'}</dt><dd>@{profile.username}</dd></div>
                  <div><dt>User ID</dt><dd><code>{profile.id}</code></dd></div>
                  <div><dt>Presence preference</dt><dd className="profile-presence">
                    <span className="profile-presence-value" data-presence={profile.presencePreference}>
                      <span className="profile-presence-dot" aria-hidden="true" />{presenceLabel}
                    </span> <span>{remote ? '(saved preference; not live presence)' : '(local)'}</span>
                  </dd></div>
                </dl>
                <p className="profile-local-note">{remote ? 'Your profile is saved to your account. Live presence is not available.' : 'Your presence preference is not broadcast.'}</p>
              </section>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
