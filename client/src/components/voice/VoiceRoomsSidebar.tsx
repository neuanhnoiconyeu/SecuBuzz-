import { useState } from 'react';
import { ChevronDown, ChevronRight, Headphones, LogOut, Volume2 } from 'lucide-react';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import type { ProfileAvatarId } from '@/profiles/profileModel';
import { VOICE_ROOMS, type VoiceRoom } from '@/voice/voiceRooms';
import type { LiveVoiceRoomController } from '@/voice/useLiveVoiceRoom';
import type { VoiceRoomPresenceSnapshot } from '@/voice/voiceChatTypes';
import type { VoiceRoomUserVisualProfile } from './VoiceRoomChatPanel';

interface VoiceRoomsSidebarProps {
  selectedRoomId: string | null;
  joinedRoomId: string | null;
  onSelect(roomId: string): void;
  onLeave(): void;
  live?: LiveVoiceRoomController;
  rooms?: readonly VoiceRoom[];
  presence?: VoiceRoomPresenceSnapshot | undefined;
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined;
  onCreate?: (() => void) | undefined;
}

interface SidebarParticipantPreview {
  readonly id: string;
  readonly userId?: string | undefined;
  readonly displayName: string;
  readonly avatar: ProfileAvatarId;
  readonly avatarUrl: string | null;
}

export function VoiceRoomsSidebar({
  selectedRoomId,
  joinedRoomId,
  onSelect,
  onLeave,
  live,
  rooms = VOICE_ROOMS,
  presence,
  profileDirectory,
  onCreate,
}: VoiceRoomsSidebarProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const joined = rooms.find((room) => room.id === (live?.targetRoomId ?? joinedRoomId));
  return <section className="voice-sidebar" aria-labelledby="voice-rooms-title">
    <div className="voice-sidebar-heading">
      <h2 id="voice-rooms-title"><Headphones size={15} aria-hidden="true" />Voice Rooms</h2>
      <span>{live ? 'Drop in anytime' : 'Local preview'}</span>
    </div>
    {onCreate && <button type="button" className="voice-room-create" onClick={onCreate}>Create room</button>}
    <ul className="voice-room-list" aria-label="Available voice rooms">
      {rooms.map((room) => {
        const isLiveJoined = Boolean(live && live.joinedRoomId === room.id && live.status === 'connected');
        let count: number | null;
        let participants: readonly SidebarParticipantPreview[] = [];
        if (!live) {
          count = joinedRoomId === room.id ? 1 : 0;
        } else if (isLiveJoined) {
          count = live.participants.length;
          participants = live.participants.map((person) => ({
            id: person.userId ?? person.id,
            userId: person.userId,
            displayName: person.name,
            avatar: person.avatar ?? 'initials',
            avatarUrl: person.avatarUrl ?? null,
          }));
        } else if (presence?.status === 'available') {
          const entry = presence.rooms[room.id];
          count = entry ? entry.count : null;
          participants = entry ? entry.participants : [];
        } else {
          count = null;
        }
        const hasPreview = participants.length > 0;
        const expanded = hasPreview && !collapsed[room.id];

        return <li key={room.id} className="voice-room-item">
          <div className="voice-room-row-wrap">
            <button
              type="button"
              className={`voice-room-row ${selectedRoomId === room.id ? 'is-selected' : ''}`}
              aria-current={selectedRoomId === room.id ? 'page' : undefined}
              aria-label={count === null
                ? `${room.name}, participant count unavailable`
                : `${room.name}, ${count} ${live ? '' : 'local '}${count === 1 ? 'participant' : 'participants'}`}
              onClick={() => onSelect(room.id)}
            >
              <Volume2 size={17} aria-hidden="true" />
              <span>{room.name}{joinedRoomId === room.id && <small>{live ? live.status === 'reconnecting' ? 'Reconnecting' : 'Joined' : 'Joined locally'}</small>}</span>
              <span className={`voice-room-count ${count === null ? 'is-unavailable' : ''}`.trim()} aria-hidden="true">
                {count === null ? 'Unavailable' : count}
              </span>
            </button>
            {hasPreview && (
              <button
                type="button"
                className="voice-room-expand"
                aria-expanded={expanded}
                aria-controls={`voice-room-presence-${room.id}`}
                aria-label={expanded ? `Hide participants in ${room.name}` : `Show participants in ${room.name}`}
                onClick={() => setCollapsed((prev) => ({ ...prev, [room.id]: !prev[room.id] }))}
              >
                {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              </button>
            )}
          </div>
          {expanded && (
            <ul id={`voice-room-presence-${room.id}`} className="voice-room-presence-list" aria-label={`${room.name} participants`}>
              {participants.map((person) => {
                const visual = person.userId ? profileDirectory?.[person.userId] : undefined;
                const displayName = (person.userId ? profileDirectory?.[person.userId]?.displayName?.trim() : undefined) || person.displayName;
                return (
                <li key={person.id} className="voice-room-presence-item">
                  <ProfileAvatar
                    displayName={displayName}
                    avatar={visual?.avatar ?? person.avatar}
                    avatarUrl={visual?.avatarUrl !== undefined ? visual.avatarUrl : person.avatarUrl}
                    size="sm"
                    className="voice-room-presence-avatar"
                  />
                  <span className="voice-room-presence-name">{displayName}</span>
                </li>
                );
              })}
            </ul>
          )}
        </li>;
      })}
    </ul>
    <p className="voice-sidebar-note">
      {!live
        ? 'Counts are local. Live voice is unavailable.'
        : presence?.status === 'available'
          ? 'Live room counts update before you join.'
          : 'Participant presence is unavailable right now.'}
    </p>
    {joined && <div className="voice-sidebar-session">
      <button type="button" className="voice-session-open" onClick={() => onSelect(joined.id)}>
        <Headphones size={17} aria-hidden="true" /><span>{live ? live.status === 'connected' ? live.participants.length === 1 ? 'Waiting alone' : 'Voice connected' : live.status === 'reconnecting' ? 'Reconnecting' : live.status === 'leaving' ? 'Leaving' : 'Connecting' : 'Waiting alone'}
          <small>{joined.name}{!live && ' · Local preview'}</small></span>
      </button>
      <button type="button" className="voice-session-leave" aria-label={`Leave ${joined.name}`} title="Leave room" onClick={onLeave}>
        <LogOut size={17} aria-hidden="true" />
      </button>
    </div>}
  </section>;
}
