'use strict';

const { DEFAULT_PROFILE_ID, validProfileId } = require('./local-profile-model');

const NORMAL_PARTITION_PREFIX = 'persist:gupta-profile-';
const LEGACY_NORMAL_PARTITION_PREFIX = 'persist:blanc-profile-';
const PRIVATE_PARTITION_PREFIX = 'private-browsing-';
const DEFAULT_PRIVATE_PARTITION = 'private-browsing';

const normalizedProfileId = (value) =>
  validProfileId(value) ? value : DEFAULT_PROFILE_ID;

function normalPartitionFor(profileId) {
  const id = normalizedProfileId(profileId);
  return id === DEFAULT_PROFILE_ID ? null : `${NORMAL_PARTITION_PREFIX}${id}`;
}

function privatePartitionFor(profileId) {
  const id = normalizedProfileId(profileId);
  return id === DEFAULT_PROFILE_ID
    ? DEFAULT_PRIVATE_PARTITION
    : `${PRIVATE_PARTITION_PREFIX}${id}`;
}

function createProfileSessionRegistry({ defaultSession, fromPartition, migrateLegacyPartition }) {
  if (!defaultSession || typeof fromPartition !== 'function') {
    throw new Error('A default session and partition factory are required');
  }
  const normalByProfile = new Map([[DEFAULT_PROFILE_ID, defaultSession]]);
  const privateByProfile = new Map();

  const migrationAttempted = new Set();
  function normal(profileId = DEFAULT_PROFILE_ID) {
    const id = normalizedProfileId(profileId);
    if (!normalByProfile.has(id)) {
      // One best-effort chance to move a legacy blanc-profile partition
      // directory onto the gupta-profile name before Electron creates (and
      // would otherwise start empty) the new one. Failure leaves the legacy
      // directory untouched; the profile simply starts with fresh storage.
      if (typeof migrateLegacyPartition === 'function'
        && id !== DEFAULT_PROFILE_ID
        && !migrationAttempted.has(id)) {
        migrationAttempted.add(id);
        try { migrateLegacyPartition(id); } catch {}
      }
      normalByProfile.set(id, fromPartition(normalPartitionFor(id)));
    }
    return normalByProfile.get(id);
  }

  function privateSession(profileId = DEFAULT_PROFILE_ID) {
    const id = normalizedProfileId(profileId);
    if (!privateByProfile.has(id)) {
      privateByProfile.set(id, fromPartition(privatePartitionFor(id)));
    }
    return privateByProfile.get(id);
  }

  function forProfile(profileId = DEFAULT_PROFILE_ID) {
    const id = normalizedProfileId(profileId);
    return { profileId: id, normal: normal(id), private: privateSession(id) };
  }

  function all() {
    return [...new Set([...normalByProfile.values(), ...privateByProfile.values()])];
  }

  function remove(profileId) {
    const id = normalizedProfileId(profileId);
    if (id === DEFAULT_PROFILE_ID) return false;
    const hadNormal = normalByProfile.delete(id);
    const hadPrivate = privateByProfile.delete(id);
    return hadNormal || hadPrivate;
  }

  return { normal, private: privateSession, forProfile, all, remove };
}

module.exports = {
  NORMAL_PARTITION_PREFIX,
  LEGACY_NORMAL_PARTITION_PREFIX,
  PRIVATE_PARTITION_PREFIX,
  DEFAULT_PRIVATE_PARTITION,
  normalPartitionFor,
  privatePartitionFor,
  createProfileSessionRegistry,
};
