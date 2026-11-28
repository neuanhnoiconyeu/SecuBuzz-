'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FolderOpen, LogOut, MessageCircle, MoreHorizontal, ShieldCheck, Sparkles, UserRound, Users, UsersRound } from 'lucide-react';
import { AfterlifeTooltip } from '@/components/afterlife/AfterlifeTooltip';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { PRESENCE_OPTIONS } from '@/profiles/profileModel';
import type { UserProfile } from '@/profiles/profileModel';

export type MessengerSection = 'chats' | 'friends' | 'groups' | 'files' | 'security' | 'ai';

export interface MainNavigationProps {
  activeSection: MessengerSection;
  onSelect(section: MessengerSection): void;
  profile?: UserProfile | null;
  profileLoading?: boolean;
  onOpenProfile?: () => void;
  pendingRequestCount?: number;
  mode?: 'remote' | 'local-demo';
  onSignOut?: () => void;
  isSigningOut?: boolean;
  profileActions?: ReactNode;
}

const destinations = [
  { id: 'chats', label: 'Chats', Icon: MessageCircle, secondary: false },
  { id: 'friends', label: 'Friends', Icon: UsersRound, secondary: false },
  { id: 'groups', label: 'Groups', Icon: Users, secondary: true },
  { id: 'files', label: 'Files', Icon: FolderOpen, secondary: false },
  { id: 'ai', label: 'AI Hub', Icon: Sparkles, secondary: true },
  { id: 'security', label: 'Security', Icon: ShieldCheck, secondary: true },
] as const;

const secondaryDestinations = destinations.filter((destination) => destination.secondary);

function useMobileNavigation() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width: 680px)');
    const update = () => setMobile(query.matches);
    update();
    if (typeof query.addEventListener === 'function') query.addEventListener('change', update);
    else query.addListener(update);
    return () => {
      if (typeof query.removeEventListener === 'function') query.removeEventListener('change', update);
      else query.removeListener(update);
    };
  }, []);
  return mobile;
}

export function MainNavigation({
  activeSection,
  onSelect,
  profile,
  profileLoading = false,
  onOpenProfile,
  pendingRequestCount = 0,
  mode,
  onSignOut,
  isSigningOut = false,
  profileActions,
}: MainNavigationProps) {
  const presenceLabel = PRESENCE_OPTIONS.find((option) => option.value === profile?.presencePreference)?.label;
  const remote = mode === 'remote' || profile?.isDemo === false;
  const mobile = useMobileNavigation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const secondaryActive = secondaryDestinations.some((destination) => destination.id === activeSection);

  useEffect(() => {
    if (!mobile) setMoreOpen(false);
  }, [mobile]);

  useEffect(() => {
    setMoreOpen(false);
  }, [activeSection]);

  useEffect(() => {
    if (!moreOpen || !mobile) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || moreButtonRef.current?.contains(target)) return;
      setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    const frame = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.cancelAnimationFrame(frame);
    };
  }, [moreOpen, mobile]);

  const closeMenuAndFocus = () => {
    setMoreOpen(false);
    window.requestAnimationFrame(() => moreButtonRef.current?.focus());
  };

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenuAndFocus();
      return;
    }
    if (event.key === 'Tab') {
      setMoreOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (index + 1 + items.length) % items.length
          : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const selectDestination = (id: MessengerSection) => {
    onSelect(id);
    setMoreOpen(false);
  };

  return (
    <nav className="messenger-navigation messenger-navigation--rail" aria-label="Main navigation">
      <AfterlifeTooltip label="SecuBuzz Afterlife home" placement="right">
        <a className="messenger-navigation-brand" href="#chats" aria-label="Yahoo Security Messenger home" onClick={() => onSelect('chats')}>
          <span className="al3-rail-brand" aria-hidden="true" />
        </a>
      </AfterlifeTooltip>

      <div className="messenger-navigation-tabs">
        {destinations.map(({ id, label, Icon, secondary }) => {
          const active = activeSection === id;
          const friendlyLabel = id === 'friends' && pendingRequestCount > 0
            ? `Friends, ${pendingRequestCount} incoming request${pendingRequestCount === 1 ? '' : 's'}`
            : id === 'ai' ? 'AI Hub' : label;
          return (
            <button
              key={id}
              type="button"
              className={`messenger-navigation-item ${active ? 'is-active' : ''} ${secondary ? 'rail-secondary' : ''}`.trim()}
              aria-current={active ? 'page' : undefined}
              aria-label={id === 'friends' || id === 'ai' ? friendlyLabel : undefined}
              onClick={() => onSelect(id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{id === 'ai' ? 'AI Hub' : label}</span>
              {id === 'friends' && pendingRequestCount > 0 && (
                <sup className="friends-navigation-count" aria-hidden="true">{pendingRequestCount}</sup>
              )}
            </button>
          );
        })}
        {mobile && <button
          ref={moreButtonRef}
          type="button"
          className={`messenger-navigation-item messenger-navigation-more ${secondaryActive ? 'is-active' : ''}`.trim()}
          aria-label="More"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-current={secondaryActive ? 'page' : undefined}
          onClick={() => setMoreOpen((value) => !value)}
        >
          <MoreHorizontal size={19} aria-hidden="true" />
          <span>More</span>
        </button>}
      </div>

      {moreOpen && mobile ? (
        <div
          ref={menuRef}
          id="afterlife-more-menu"
          className="messenger-navigation-more-menu"
          role="menu"
          aria-label="More destinations"
          onKeyDown={onMenuKeyDown}
        >
          {secondaryDestinations.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              className={`messenger-navigation-more-item ${activeSection === id ? 'is-active' : ''}`.trim()}
              aria-current={activeSection === id ? 'page' : undefined}
              onClick={() => selectDestination(id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
          {profileActions ? <div className="messenger-navigation-more-actions">{profileActions}</div> : null}
          {onOpenProfile ? (
            <>
              <span className="messenger-navigation-more-separator" aria-hidden="true" />
              <button type="button" role="menuitem" className="messenger-navigation-more-item" onClick={() => { setMoreOpen(false); onOpenProfile(); }}>
                <UserRound size={18} aria-hidden="true" />
                <span>Account &amp; settings</span>
              </button>
            </>
          ) : null}
          {remote && onSignOut ? (
            <button type="button" role="menuitem" className="messenger-navigation-more-item messenger-navigation-more-item--danger" disabled={isSigningOut} onClick={() => { setMoreOpen(false); onSignOut(); }}>
              <LogOut size={18} aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="messenger-navigation__footer">
        {onOpenProfile ? (
          <div className="messenger-navigation-profile">
            <AfterlifeTooltip label={profile ? `${profile.displayName} - ${presenceLabel} ${remote ? 'saved' : 'local'} preference` : 'Your profile'} placement="right">
              <button
                type="button"
                className="navigation-profile-button"
                aria-label={profile ? `Open profile for ${profile.displayName}; ${presenceLabel} ${remote ? 'saved' : 'local'} preference` : 'Open your profile'}
                aria-haspopup="dialog"
                aria-busy={profileLoading}
                onClick={onOpenProfile}
              >
                <span className="navigation-profile-avatar">
                  {profile ? <ProfileAvatar displayName={profile.displayName} avatar={profile.avatar} /> : <UserRound size={24} aria-hidden="true" />}
                  {profile && !remote && <span className={`navigation-profile-dot navigation-profile-dot--${profile.presencePreference}`} aria-hidden="true" />}
                </span>
                <span className="navigation-profile-copy">
                  <span className="navigation-profile-name">{profile?.displayName ?? 'Profile'}</span>
                  <span className="navigation-profile-presence">
                    {profileLoading ? 'Loading' : remote ? 'Account profile' : presenceLabel ?? 'Open profile'}
                    {!remote && <span className="navigation-profile-local-inline"> - local</span>}
                  </span>
                  <span className="navigation-profile-local">{remote ? 'Presence unavailable' : 'Local preference'}</span>
                </span>
              </button>
            </AfterlifeTooltip>
          </div>
        ) : <span className="messenger-navigation-caption">Local demo</span>}

        {remote && onSignOut ? (
          <AfterlifeTooltip label="Sign Out" placement="right">
            <button
              type="button"
              className="messenger-navigation-signout"
              aria-label="Sign Out"
              aria-busy={isSigningOut}
              disabled={isSigningOut}
              onClick={onSignOut}
            >
              <LogOut size={17} aria-hidden="true" />
            </button>
          </AfterlifeTooltip>
        ) : null}
        {!mobile && profileActions ? <div className="messenger-navigation-profile-actions">{profileActions}</div> : null}
      </div>
    </nav>
  );
}
