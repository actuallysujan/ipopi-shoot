const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  HR: 'hr',
  TEAM_LEADER: 'team_leader',
  TEAM_MEMBER: 'team_member',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const DESIGNATIONS = Object.freeze({
  PHOTOGRAPHER: 'photographer',
  MODEL: 'model',
  VIDEOGRAPHER: 'videographer',
  EDITOR: 'editor',
  STYLIST: 'stylist',
  MAKEUP_ARTIST: 'makeup_artist',
  ASSISTANT: 'assistant',
  HR: 'hr',
  MANAGER: 'manager',
  OTHER: 'other',
});

const ALL_DESIGNATIONS = Object.freeze(Object.values(DESIGNATIONS));

module.exports = {
  ROLES,
  ALL_ROLES,
  DESIGNATIONS,
  ALL_DESIGNATIONS,
};
