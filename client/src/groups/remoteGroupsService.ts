import type { SessionApi } from '@/api/sessionApi';
import type {
  GroupFeatureStatus, GroupSearchUser, Page, RemoteGroup, RemoteGroupInvitation, RemoteGroupMember, RemoteOwnInvitation,
  GroupRole,
} from './groupModel';

const id = (value: string) => encodeURIComponent(value);

/** Same-origin DATA group-management API. Group messaging remains gated separately. */
export class RemoteGroupsService {
  constructor(private readonly api: SessionApi) {}

  featureStatus(): Promise<GroupFeatureStatus> {
    return this.api.request('/api/groups/feature-status') as Promise<GroupFeatureStatus>;
  }

  list(): Promise<Page<RemoteGroup>> {
    return this.api.request('/api/groups?limit=50') as Promise<Page<RemoteGroup>>;
  }

  get(groupId: string): Promise<{ group: RemoteGroup }> {
    return this.api.request(`/api/groups/${id(groupId)}`) as Promise<{ group: RemoteGroup }>;
  }

  create(input: { name: string; description?: string }): Promise<{ group: RemoteGroup }> {
    return this.api.request('/api/groups', {
      method: 'POST', status: [200, 201],
      body: { name: input.name, ...(input.description ? { description: input.description } : {}) },
    }) as Promise<{ group: RemoteGroup }>;
  }

  update(groupId: string, input: { name?: string; description?: string }): Promise<{ group: RemoteGroup }> {
    return this.api.request(`/api/groups/${id(groupId)}`, {
      method: 'PATCH',
      body: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
    }) as Promise<{ group: RemoteGroup }>;
  }

  archive(groupId: string): Promise<{ group: RemoteGroup }> {
    return this.api.request(`/api/groups/${id(groupId)}/archive`, { method: 'POST' }) as Promise<{ group: RemoteGroup }>;
  }

  members(groupId: string): Promise<Page<RemoteGroupMember>> {
    return this.api.request(`/api/groups/${id(groupId)}/members?limit=50`) as Promise<Page<RemoteGroupMember>>;
  }

  invite(groupId: string, userId: string): Promise<{ invitation: RemoteGroupInvitation }> {
    return this.api.request(`/api/groups/${id(groupId)}/invitations`, { method: 'POST', status: [200, 201], body: { userId } }) as Promise<{ invitation: RemoteGroupInvitation }>;
  }

  groupInvitations(groupId: string): Promise<Page<RemoteGroupInvitation>> {
    return this.api.request(`/api/groups/${id(groupId)}/invitations?limit=50`) as Promise<Page<RemoteGroupInvitation>>;
  }

  cancelInvitation(groupId: string, invitationId: string): Promise<void> {
    return this.api.request(`/api/groups/${id(groupId)}/invitations/${id(invitationId)}`, { method: 'DELETE', status: 204 }) as Promise<void>;
  }

  ownInvitations(): Promise<Page<RemoteOwnInvitation>> {
    return this.api.request('/api/groups/invitations?limit=50') as Promise<Page<RemoteOwnInvitation>>;
  }

  acceptInvitation(invitationId: string): Promise<{ group: RemoteGroup }> {
    return this.api.request(`/api/groups/invitations/${id(invitationId)}/accept`, { method: 'POST' }) as Promise<{ group: RemoteGroup }>;
  }

  declineInvitation(invitationId: string): Promise<void> {
    return this.api.request(`/api/groups/invitations/${id(invitationId)}/decline`, { method: 'POST', status: 204 }) as Promise<void>;
  }

  removeMember(groupId: string, userId: string): Promise<void> {
    return this.api.request(`/api/groups/${id(groupId)}/members/${id(userId)}`, { method: 'DELETE', status: 204 }) as Promise<void>;
  }

  changeRole(groupId: string, userId: string, role: Exclude<GroupRole, 'owner'>, membershipRevision: number): Promise<{ member: RemoteGroupMember }> {
    return this.api.request(`/api/groups/${id(groupId)}/members/${id(userId)}`, {
      method: 'PATCH', body: { role, membershipRevision },
    }) as Promise<{ member: RemoteGroupMember }>;
  }

  leave(groupId: string): Promise<void> {
    return this.api.request(`/api/groups/${id(groupId)}/leave`, { method: 'POST', status: 204 }) as Promise<void>;
  }

  searchUsers(query: string): Promise<Page<GroupSearchUser>> {
    return this.api.request(`/api/users/search?q=${encodeURIComponent(query)}&limit=8`) as Promise<Page<GroupSearchUser>>;
  }
}
