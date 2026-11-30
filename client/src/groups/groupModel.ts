export type GroupRole = 'owner' | 'admin' | 'member';

export interface RemoteGroup {
  id: string;
  name: string;
  description: string | null;
  historyPolicy: 'all' | 'from_joined';
  membershipRevision: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  role: GroupRole;
  unreadCount?: number;
}

export interface RemoteGroupMember {
  id: string;
  username: string;
  displayName: string | null;
  avatar: string | null;
  role: GroupRole;
  joinedAt: string;
  leftAt?: string;
}

export interface RemoteGroupInvitation {
  id: string;
  groupId: string;
  invitee: { id: string; username: string | null; displayName: string | null; avatar: string | null };
  inviterId: string;
  state: string;
  createdAt: string;
  expiresAt: string;
}

export interface RemoteOwnInvitation {
  id: string;
  groupId: string;
  groupName: string;
  inviterDisplayName: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface GroupSearchUser {
  id: string;
  username: string;
  displayName: string | null;
  avatar: string | null;
}

export interface Page<T> { items: T[]; nextCursor: string | null; }
export interface GroupFeatureStatus { groupApi: boolean; groupMessaging: boolean; attachmentApi: boolean; }
