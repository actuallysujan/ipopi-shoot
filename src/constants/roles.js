const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  TEAM_LEADER: 'team_leader',
  TEAM_MEMBER: 'team_member',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

module.exports = {
  ROLES,
  ALL_ROLES,
};
