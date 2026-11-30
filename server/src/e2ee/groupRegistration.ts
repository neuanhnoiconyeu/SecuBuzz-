/**
 * Group device-key registration. A group device is an X25519/Ed25519 key pair authenticated by
 * an already-enrolled direct P-256 device. Registration is idempotent, versioned and permanent:
 * a revoked or superseded group key can never be replayed into the active set.
 */
import { isCanonicalTimestamp, isFresh } from './codec.ts';
import {
  GROUP_LIMITS,
  type GroupDeviceKeyFields,
  type GroupRegistrationRefusal,
  type StoredGroupDevice,
  groupDeviceKeyIdFor,
  groupDeviceStatement,
  isEd25519PublicKey,
  isGroupDeviceId,
  isGroupKeyVersion,
  isX25519PublicKey,
} from './groupProtocol.ts';
import { isDeviceKeyId, type StoredDeviceKey } from './records.ts';
import { isAccountId } from './registration.ts';
import { verifyStatementSignature } from './signatures.ts';
import { hasOnlyKeys, isPlainObject } from '../realtime/validation.ts';

export type GroupDecision<Value, Reason extends string> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: Reason };

const REGISTRATION_KEYS = ['directDeviceKeyId', 'deviceId', 'keyVersion', 'createdAt', 'agreementPublicKey', 'signingPublicKey', 'certification'] as const;

function refuse<Reason extends string>(reason: Reason): { readonly ok: false; readonly reason: Reason } {
  return { ok: false, reason };
}

/** The validated body plus the account and direct-device binding; DATA never echoes it. */
export interface ValidatedGroupDeviceRegistration extends GroupDeviceKeyFields {
  readonly certification: string;
}

export interface GroupRegistrationContext {
  readonly userId: string;
  /** The direct device named by the body, read by DATA in the registration transaction. */
  readonly directDevice: StoredDeviceKey | null;
}

export function validateGroupDeviceRegistration(input: unknown, context: GroupRegistrationContext): GroupDecision<ValidatedGroupDeviceRegistration, GroupRegistrationRefusal> {
  if (!isAccountId(context?.userId)) return refuse('invalid_registration');
  if (!isPlainObject(input) || !hasOnlyKeys(input, REGISTRATION_KEYS) || !isDeviceKeyId(input.directDeviceKeyId) ||
    !isGroupDeviceId(input.deviceId) || !isGroupKeyVersion(input.keyVersion) || !isCanonicalTimestamp(input.createdAt) ||
    !isX25519PublicKey(input.agreementPublicKey) || !isEd25519PublicKey(input.signingPublicKey) ||
    typeof input.certification !== 'string') return refuse('invalid_registration');
  if (input.agreementPublicKey === input.signingPublicKey) return refuse('invalid_registration');
  const direct = context.directDevice;
  if (!direct || direct.deviceKeyId !== input.directDeviceKeyId || direct.deviceId !== input.deviceId) return refuse('device_unknown');
  if (direct.userId !== context.userId) return refuse('device_owned_by_another_user');
  if (direct.status !== 'active') return refuse('device_revoked');
  const fields: GroupDeviceKeyFields = {
    userId: context.userId,
    directDeviceKeyId: direct.deviceKeyId,
    deviceId: direct.deviceId,
    keyVersion: input.keyVersion,
    createdAt: input.createdAt,
    agreementPublicKey: input.agreementPublicKey,
    signingPublicKey: input.signingPublicKey,
  };
  if (!verifyStatementSignature(direct.signingPublicKey, groupDeviceStatement(fields), input.certification)) return refuse('certification_invalid');
  return { ok: true, value: Object.freeze({ ...fields, certification: input.certification }) };
}

export interface GroupRegistrationLookup {
  readonly userId: string;
  readonly directSigningPublicKey: string;
  /** The group device with the same content-addressed id, any status. */
  readonly existingKey: StoredGroupDevice | null;
  /** Every group key version of the same direct device, any status. */
  readonly deviceHistory: readonly StoredGroupDevice[];
  /** The user's active group devices. */
  readonly activeDevicesOfUser: readonly StoredGroupDevice[];
}

export type GroupRegistrationPlan =
  | { readonly action: 'duplicate'; readonly record: StoredGroupDevice }
  | { readonly action: 'create'; readonly record: StoredGroupDevice; readonly supersede: readonly string[] }
  | { readonly action: 'refuse'; readonly reason: GroupRegistrationRefusal };

export interface GroupRegistrationPolicy {
  readonly nowMs: number;
  readonly maxDevicesPerMember?: number;
  readonly maxClockSkewMs?: number;
}

function sameRegistration(record: ValidatedGroupDeviceRegistration, stored: StoredGroupDevice): boolean {
  return stored.userId === record.userId && stored.directDeviceKeyId === record.directDeviceKeyId &&
    stored.deviceId === record.deviceId && stored.keyVersion === record.keyVersion &&
    stored.agreementPublicKey === record.agreementPublicKey && stored.signingPublicKey === record.signingPublicKey;
}

export function planGroupDeviceRegistration(record: ValidatedGroupDeviceRegistration, lookup: GroupRegistrationLookup, policy: GroupRegistrationPolicy): GroupRegistrationPlan {
  if (!isAccountId(lookup.userId) || record.userId !== lookup.userId) throw new TypeError('Registration lookup must name the registered account.');
  const maxDevices = policy.maxDevicesPerMember ?? GROUP_LIMITS.maxDevicesPerMember;
  const { existingKey, deviceHistory, activeDevicesOfUser } = lookup;
  const groupDeviceKeyId = groupDeviceKeyIdFor(record);
  if (existingKey) {
    if (existingKey.groupDeviceKeyId !== groupDeviceKeyId) throw new TypeError('existingKey must have the same groupDeviceKeyId.');
    if (existingKey.status !== 'active') return { action: 'refuse', reason: 'key_revoked' };
    return sameRegistration(record, existingKey)
      ? { action: 'duplicate', record: existingKey }
      : { action: 'refuse', reason: 'key_in_use' };
  }
  if (!isFresh(record.createdAt, policy.nowMs, policy.maxClockSkewMs ?? GROUP_LIMITS.maxClockSkewMs)) {
    return { action: 'refuse', reason: 'stale_registration' };
  }
  let highestVersion = 0;
  for (const stored of deviceHistory) {
    if (stored.directDeviceKeyId !== record.directDeviceKeyId) throw new TypeError('deviceHistory must contain only the same direct device.');
    if (stored.status === 'revoked') return { action: 'refuse', reason: 'key_revoked' };
    highestVersion = Math.max(highestVersion, stored.keyVersion);
  }
  if (record.keyVersion <= highestVersion) return { action: 'refuse', reason: 'stale_key_version' };
  const otherActive = activeDevicesOfUser.filter((device) => {
    if (device.status !== 'active') throw new TypeError('activeDevicesOfUser must contain only active group devices.');
    return device.directDeviceKeyId !== record.directDeviceKeyId;
  });
  if (otherActive.length + 1 > maxDevices) return { action: 'refuse', reason: 'device_limit' };
  const created: StoredGroupDevice = Object.freeze({
    ...record,
    groupDeviceKeyId,
    status: 'active' as const,
    registeredAt: new Date(policy.nowMs).toISOString(),
    directSigningPublicKey: lookup.directSigningPublicKey,
  });
  const supersede = deviceHistory.filter((stored) => stored.status === 'active').map((stored) => stored.groupDeviceKeyId);
  return { action: 'create', record: created, supersede: Object.freeze(supersede) };
}
