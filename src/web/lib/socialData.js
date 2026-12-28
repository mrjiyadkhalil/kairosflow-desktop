/**
 * Dependency-free helpers for the local social view of a Firestore user
 * document. The application stores focus data in `stats` as either a number
 * or an object such as `{ minutes, sessions }`; these helpers keep that shape
 * while projecting away unrelated, private application data.
 */

export const SOCIAL_VISIBILITY = Object.freeze({
  PRIVATE: 'private',
  FRIENDS: 'friends',
  TEAM: 'team',
  PUBLIC: 'public',
  GLOBAL: 'global',
});

const REQUEST_STATUSES = new Set([
  'pending',
  'accepted',
  'declined',
  'cancelled',
]);

const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_CODE_LENGTH = 6;
const INVITE_CODE_PATTERN = /^[A-Z0-9]+-[A-Z0-9]{6}$/;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

function normalizeId(value) {
  if (typeof value === 'string') {
    const id = value.trim();
    return id || null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function normalizeText(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text || null;
}

function toNonNegativeNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  return null;
}

function normalizeRequestStatus(value) {
  const status = normalizeText(value)?.toLowerCase();
  if (!status) return 'pending';

  const aliases = {
    approved: 'accepted',
    confirmed: 'accepted',
    rejected: 'declined',
    canceled: 'cancelled',
  };

  const normalized = aliases[status] || status;
  return REQUEST_STATUSES.has(normalized) ? normalized : 'pending';
}

function normalizeVisibility(value, fallback = SOCIAL_VISIBILITY.PRIVATE) {
  const visibility = normalizeText(value)?.toLowerCase();
  if (!visibility) return fallback;

  const aliases = {
    all: SOCIAL_VISIBILITY.GLOBAL,
    everyone: SOCIAL_VISIBILITY.GLOBAL,
    worldwide: SOCIAL_VISIBILITY.GLOBAL,
  };

  const normalized = aliases[visibility] || visibility;
  return Object.values(SOCIAL_VISIBILITY).includes(normalized)
    ? normalized
    : fallback;
}

function getIdentifierFromRecord(value) {
  if (!isRecord(value)) return null;

  return normalizeId(firstDefined(
    value.userId,
    value.uid,
    value.memberId,
    value.friendId,
    value.profileId,
    value.id,
  ));
}

function toDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  if (isRecord(value) && typeof value.toDate === 'function') {
    try {
      return toDate(value.toDate());
    } catch (error) {
      return null;
    }
  }

  if (isRecord(value) && Number.isFinite(value.seconds)) {
    const milliseconds = value.seconds * 1000 + (Number(value.nanoseconds) || 0) / 1e6;
    const date = new Date(milliseconds);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value.trim());
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function normalizeTimestamp(value) {
  const date = toDate(value);
  return date ? date.toISOString() : null;
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function normalizeWeekDate(value) {
  if (typeof value === 'string') {
    const dateKey = value.trim();
    const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    if (dateKeyMatch) {
      const year = Number(dateKeyMatch[1]);
      const month = Number(dateKeyMatch[2]);
      const day = Number(dateKeyMatch[3]);
      const parsedDate = new Date(year, month - 1, day);
      if (
        parsedDate.getFullYear() === year
        && parsedDate.getMonth() === month - 1
        && parsedDate.getDate() === day
      ) {
        return dateKey;
      }
      return null;
    }
  }

  const date = toDate(value);
  return date ? getLocalDateKey(date) : null;
}

function normalizeInviteCode(value) {
  const code = normalizeText(value)?.toUpperCase();
  return code && isValidInviteCode(code) ? code : null;
}

function getDailyMinutes(dayData) {
  if (isRecord(dayData)) {
    return toNonNegativeNumber(dayData.minutes) || 0;
  }

  return toNonNegativeNumber(dayData) || 0;
}

function normalizeStats(stats) {
  if (!isRecord(stats)) return {};

  const normalized = {};
  for (const [rawDateKey, dayData] of Object.entries(stats)) {
    const dateKey = normalizeText(rawDateKey);
    if (!dateKey) continue;

    if (isRecord(dayData)) {
      const day = { minutes: getDailyMinutes(dayData) };
      const sessions = toNonNegativeNumber(dayData.sessions);
      if (sessions !== null) day.sessions = sessions;
      normalized[dateKey] = day;
      continue;
    }

    const minutes = toNonNegativeNumber(dayData);
    if (minutes !== null) normalized[dateKey] = minutes;
  }

  return normalized;
}

function collectionToCandidates(value) {
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return Array.from(value);
  if (value === null || value === undefined) return [];

  if (isRecord(value)) {
    if (
      getIdentifierFromRecord(value)
      || Object.prototype.hasOwnProperty.call(value, 'fromUserId')
      || Object.prototype.hasOwnProperty.call(value, 'toUserId')
      || Object.prototype.hasOwnProperty.call(value, 'senderId')
      || Object.prototype.hasOwnProperty.call(value, 'recipientId')
    ) return [value];

    return Object.entries(value).map(([key, item]) => {
      if (isRecord(item)) {
        return {
          ...item,
          id: getIdentifierFromRecord(item) || key,
        };
      }

      return {
        id: key,
        status: item === true ? 'accepted' : item === false ? 'removed' : undefined,
      };
    });
  }

  return [value];
}

function isAcceptedRelationship(value, { allowActive = false } = {}) {
  if (!isRecord(value)) return true;
  if (value.accepted === false || value.removed === true) return false;

  const rawStatus = firstDefined(value.status, value.state);
  if (rawStatus === undefined || rawStatus === null || rawStatus === '') return true;

  const status = normalizeText(rawStatus)?.toLowerCase();
  if (status === 'accepted' || status === 'approved' || status === 'confirmed') return true;
  if (allowActive && ['active', 'member', 'joined'].includes(status)) return true;
  return false;
}

function normalizeIdCollection(value, options = {}) {
  const ids = [];
  for (const candidate of collectionToCandidates(value)) {
    if (options.acceptedOnly && !isAcceptedRelationship(candidate, options)) continue;

    const id = isRecord(candidate) ? getIdentifierFromRecord(candidate) : normalizeId(candidate);
    if (id) ids.push(id);
  }

  return mergeUniqueIds(ids);
}

function getSourceValue(source, nestedSource, keys) {
  const rootValue = firstDefined(...keys.map((key) => source[key]));
  if (rootValue !== undefined && rootValue !== null) return rootValue;
  return firstDefined(...keys.map((key) => nestedSource[key]));
}

function normalizeRelationshipId(value) {
  return normalizeId(value) || getIdentifierFromRecord(value);
}

/**
 * Merge IDs from an array, nested arrays, a Set, or simple `{ id: ... }`
 * records. The first occurrence wins and the input is never mutated.
 */
export function mergeUniqueIds(values) {
  const result = [];
  const seen = new Set();

  const add = (value) => {
    if (Array.isArray(value) || value instanceof Set) {
      for (const item of value) add(item);
      return;
    }

    if (isRecord(value)) {
      const directId = getIdentifierFromRecord(value);
      if (directId) {
        add(directId);
        return;
      }

      for (const [key, item] of Object.entries(value)) {
        if (item === true || item === null || item === undefined) add(key);
        else if (isRecord(item) || Array.isArray(item)) add(item);
      }
      return;
    }

    const id = normalizeId(value);
    if (!id || seen.has(id)) return;
    seen.add(id);
    result.push(id);
  };

  add(values);
  return result;
}

/**
 * Project an existing Firestore user document to fields that are useful to a
 * social view. App-private fields such as settings, tasks, sessions, and
 * achievements are intentionally not copied into the returned model.
 */
export function normalizeSocialProfile(raw) {
  const source = isRecord(raw) ? raw : {};
  const nestedSource = isRecord(source.social)
    ? source.social
    : (isRecord(source.socialProfile) ? source.socialProfile : {});
  const settings = isRecord(source.settings) ? source.settings : {};

  const userId = normalizeId(getSourceValue(source, nestedSource, ['userId', 'uid', 'id']));
  const displayName = normalizeText(getSourceValue(source, nestedSource, ['displayName', 'name'])) || 'Anonymous User';
  const photoURL = normalizeText(getSourceValue(source, nestedSource, ['photoURL', 'photoUrl', 'avatarUrl'])) || '';
  const visibility = normalizeVisibility(firstDefined(
    getSourceValue(source, nestedSource, ['visibility', 'socialVisibility', 'profileVisibility']),
    settings.visibility,
    settings.socialVisibility,
    source.privacy,
    nestedSource.privacy,
  ));

  const rawFriendIds = getSourceValue(
    source,
    nestedSource,
    ['friends', 'friendIds', 'acceptedFriendIds'],
  );
  const rawFriendRequests = getSourceValue(source, nestedSource, ['friendRequests', 'friend_requests']);
  const friendRequests = collectionToCandidates(rawFriendRequests)
    .map((request) => normalizeFriendRequest(request))
    .filter((request) => request.id || request.fromUserId || request.toUserId);

  const acceptedRequestFriendIds = [];
  for (const request of friendRequests) {
    if (request.status !== 'accepted' || !userId) continue;
    if (request.fromUserId === userId && request.toUserId) acceptedRequestFriendIds.push(request.toUserId);
    if (request.toUserId === userId && request.fromUserId) acceptedRequestFriendIds.push(request.fromUserId);
  }

  const friends = mergeUniqueIds([
    normalizeIdCollection(rawFriendIds),
    acceptedRequestFriendIds,
  ]);

  const rawTeamIds = getSourceValue(source, nestedSource, ['teamIds', 'teams']);
  const rawTeamId = getSourceValue(source, nestedSource, ['teamId']);
  const teamIds = mergeUniqueIds([
    normalizeIdCollection(rawTeamIds),
    normalizeIdCollection(rawTeamId),
  ]);

  return {
    userId,
    displayName,
    photoURL,
    visibility,
    stats: normalizeStats(getSourceValue(source, nestedSource, ['stats']) || {}),
    friends,
    friendRequests,
    teamIds,
    teamId: teamIds[0] || null,
    inviteCode: normalizeInviteCode(getSourceValue(source, nestedSource, ['inviteCode'])),
    createdAt: normalizeTimestamp(getSourceValue(source, nestedSource, ['createdAt'])),
    updatedAt: normalizeTimestamp(getSourceValue(source, nestedSource, ['updatedAt'])),
  };
}

/**
 * Normalize a friend request to a small, serializable relationship record.
 */
export function normalizeFriendRequest(raw) {
  const source = isRecord(raw) ? raw : {};

  return {
    id: normalizeId(firstDefined(source.id, source.requestId)),
    fromUserId: normalizeRelationshipId(firstDefined(
      source.fromUserId,
      source.senderId,
      source.requesterId,
      source.requester,
      source.from,
    )),
    toUserId: normalizeRelationshipId(firstDefined(
      source.toUserId,
      source.recipientId,
      source.receiverId,
      source.targetUserId,
      source.recipient,
      source.to,
    )),
    status: normalizeRequestStatus(firstDefined(source.status, source.state)),
    createdAt: normalizeTimestamp(source.createdAt),
    updatedAt: normalizeTimestamp(source.updatedAt),
  };
}

/**
 * Normalize a team record. Team membership is represented by `memberIds` so
 * callers can apply the same privacy filter to raw IDs or member objects.
 */
export function normalizeTeam(raw) {
  const source = isRecord(raw) ? raw : {};
  const nestedSource = isRecord(source.team) ? source.team : {};
  const rawMembers = getSourceValue(
    source,
    nestedSource,
    ['memberIds', 'members', 'teamMembers', 'userIds'],
  );

  return {
    id: normalizeId(getSourceValue(source, nestedSource, ['id', 'teamId'])),
    name: normalizeText(getSourceValue(source, nestedSource, ['name', 'teamName'])) || 'Unnamed Team',
    description: normalizeText(getSourceValue(source, nestedSource, ['description'])) || '',
    memberIds: normalizeIdCollection(rawMembers, { acceptedOnly: true, allowActive: true }),
    createdBy: normalizeId(getSourceValue(source, nestedSource, ['createdBy', 'ownerId', 'createdByUserId'])),
    inviteCode: normalizeInviteCode(getSourceValue(source, nestedSource, ['inviteCode'])),
    visibility: normalizeVisibility(getSourceValue(source, nestedSource, ['visibility'])),
    createdAt: normalizeTimestamp(getSourceValue(source, nestedSource, ['createdAt'])),
    updatedAt: normalizeTimestamp(getSourceValue(source, nestedSource, ['updatedAt'])),
  };
}

/**
 * Sum the existing daily stats shape over the supplied week date keys.
 * Duplicate dates are counted once and malformed/negative values contribute
 * zero.
 */
export function calculateWeeklyMinutes(stats, weekDates) {
  if (!isRecord(stats) || !Array.isArray(weekDates)) return 0;

  const dateKeys = new Set();
  for (const value of weekDates) {
    const dateKey = normalizeWeekDate(value);
    if (dateKey) dateKeys.add(dateKey);
  }

  let total = 0;
  for (const dateKey of dateKeys) {
    if (!Object.prototype.hasOwnProperty.call(stats, dateKey)) continue;
    total += getDailyMinutes(stats[dateKey]);
  }

  return total;
}

function getLeaderboardEntryProfile(entry) {
  if (!isRecord(entry)) return null;
  return isRecord(entry.profile) ? entry.profile : entry;
}

function getLeaderboardEntryId(entry) {
  const profile = getLeaderboardEntryProfile(entry);
  if (!profile) return null;

  return normalizeId(firstDefined(
    entry.userId,
    entry.uid,
    entry.id,
    profile.userId,
    profile.uid,
    profile.id,
  ));
}

function getLeaderboardEntryVisibility(entry) {
  const profile = getLeaderboardEntryProfile(entry);
  if (!profile) return null;

  if (entry.isPublic === true || profile.isPublic === true) return SOCIAL_VISIBILITY.PUBLIC;
  return normalizeVisibility(firstDefined(
    entry.visibility,
    entry.socialVisibility,
    profile.visibility,
    profile.socialVisibility,
  ), null);
}

/**
 * Sort entries by weekly focus minutes without mutating the caller's array.
 * Ties retain input order, making rendering deterministic without inventing
 * a ranking rule for equal scores.
 */
export function sortLeaderboardEntries(entries) {
  if (!Array.isArray(entries)) return [];

  return entries
    .filter((entry) => isRecord(entry))
    .map((entry, index) => ({
      entry,
      index,
      minutes: toNonNegativeNumber(firstDefined(
        entry.weeklyMinutes,
        entry.minutes,
        entry.totalMinutes,
      )) || 0,
    }))
    .sort((left, right) => right.minutes - left.minutes || left.index - right.index)
    .map(({ entry }) => entry);
}

function normalizeScope(scope) {
  const value = normalizeText(scope)?.toLowerCase();
  if (value === 'friend' || value === 'friends') return 'friends';
  if (value === 'team' || value === 'teams') return 'teams';
  if (value === 'me' || value === 'self' || value === 'private') return 'self';
  return 'global';
}

function getAcceptedFriendIds(friends, currentUserId) {
  const currentId = normalizeId(currentUserId);
  const ids = [];

  if (isRecord(friends) && (Array.isArray(friends.friends) || Array.isArray(friends.friendIds))) {
    return getAcceptedFriendIds(firstDefined(friends.friends, friends.friendIds), currentId);
  }

  for (const candidate of collectionToCandidates(friends)) {
    if (isRecord(candidate)) {
      if (!isAcceptedRelationship(candidate)) continue;

      const fromUserId = normalizeId(firstDefined(candidate.fromUserId, candidate.senderId, candidate.requesterId));
      const toUserId = normalizeId(firstDefined(candidate.toUserId, candidate.recipientId, candidate.targetUserId));
      if (fromUserId && toUserId) {
        if (currentId && fromUserId === currentId) ids.push(toUserId);
        else if (currentId && toUserId === currentId) ids.push(fromUserId);
        continue;
      }

      const id = getIdentifierFromRecord(candidate);
      if (id) ids.push(id);
      continue;
    }

    const id = normalizeId(candidate);
    if (id) ids.push(id);
  }

  return mergeUniqueIds(ids);
}

function getTeamMemberIds(teamMembers) {
  const ids = [];

  if (isRecord(teamMembers)) {
    const nestedMembers = firstDefined(teamMembers.memberIds, teamMembers.members, teamMembers.teamMembers);
    if (nestedMembers !== undefined && nestedMembers !== null) return getTeamMemberIds(nestedMembers);
  }

  for (const candidate of collectionToCandidates(teamMembers)) {
    if (isRecord(candidate) && !isAcceptedRelationship(candidate, { allowActive: true })) continue;
    const id = isRecord(candidate) ? getIdentifierFromRecord(candidate) : normalizeId(candidate);
    if (id) ids.push(id);
  }
  return mergeUniqueIds(ids);
}

/**
 * Apply the social visibility policy to leaderboard entries while preserving
 * their input order. Global entries must be public/global (or the viewer's
 * own entry); friend entries must be the viewer or accepted friends; team
 * entries must be explicit team members.
 */
export function filterVisibleLeaderboard(
  entries,
  scope = 'global',
  currentUserId = null,
  friends = [],
  teamMembers = [],
) {
  if (!Array.isArray(entries)) return [];

  const normalizedScope = normalizeScope(scope);
  const currentId = normalizeId(currentUserId);
  const acceptedFriendIds = new Set(getAcceptedFriendIds(friends, currentId));
  const memberIds = new Set(getTeamMemberIds(teamMembers));

  return entries.filter((entry) => {
    if (!isRecord(entry)) return false;

    const userId = getLeaderboardEntryId(entry);
    if (!userId) return false;

    if (normalizedScope === 'self') return userId === currentId;
    if (normalizedScope === 'friends') {
      return userId === currentId || acceptedFriendIds.has(userId);
    }
    if (normalizedScope === 'teams') return memberIds.has(userId);

    return userId === currentId || [SOCIAL_VISIBILITY.PUBLIC, SOCIAL_VISIBILITY.GLOBAL].includes(
      getLeaderboardEntryVisibility(entry),
    );
  });
}

function getRandomIndex(maximum) {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const randomValues = new Uint32Array(1);
      globalThis.crypto.getRandomValues(randomValues);
      return randomValues[0] % maximum;
    }
  } catch (error) {
    // Fall back to Math.random below when Web Crypto is unavailable.
  }

  return Math.floor(Math.random() * maximum) % maximum;
}

/**
 * Create a short, URL-safe invite code in the form `PREFIX-XXXXXX`.
 */
export function createInviteCode(prefix = 'KF') {
  const normalizedPrefix = normalizeText(prefix)
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12) || 'KF';

  let suffix = '';
  for (let index = 0; index < INVITE_CODE_LENGTH; index += 1) {
    suffix += INVITE_CODE_ALPHABET[getRandomIndex(INVITE_CODE_ALPHABET.length)];
  }

  return `${normalizedPrefix}-${suffix}`;
}

/**
 * Return whether a value is a canonical invite code generated by this module.
 */
export function isValidInviteCode(code) {
  return typeof code === 'string' && INVITE_CODE_PATTERN.test(code.trim().toUpperCase());
}
