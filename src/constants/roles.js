const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  HR: 'hr',
  TEAM_LEADER: 'team_leader',
  TEAM_MEMBER: 'team_member',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const DESIGNATIONS = Object.freeze({
  PHOTOGRAPHER_VIDEOGRAPHER: 'photographer_videographer',
  MODELS: 'models',
  EDITOR: 'editor',
  ASSISTANT: 'assistant',
  CREW: 'crew',
});

const ALL_DESIGNATIONS = Object.freeze(Object.values(DESIGNATIONS));

const DESIGNATION_LABELS = Object.freeze({
  [DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER]: 'Photographer/Videographer',
  [DESIGNATIONS.MODELS]: 'Models',
  [DESIGNATIONS.EDITOR]: 'Editor',
  [DESIGNATIONS.ASSISTANT]: 'Assistant',
  [DESIGNATIONS.CREW]: 'Crew',
});

const DESIGNATION_ALIASES = Object.freeze({
  photographer_videographer: DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER,
  'photographer/videographer': DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER,
  'photographer / videographer': DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER,
  photographer: DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER,
  videographer: DESIGNATIONS.PHOTOGRAPHER_VIDEOGRAPHER,
  models: DESIGNATIONS.MODELS,
  model: DESIGNATIONS.MODELS,
  editor: DESIGNATIONS.EDITOR,
  assistant: DESIGNATIONS.ASSISTANT,
  crew: DESIGNATIONS.CREW,
});

const normalizeDesignation = (val) => {
  if (typeof val !== 'string') return val;
  const key = val.trim().toLowerCase();
  return DESIGNATION_ALIASES[key] || val.trim();
};

module.exports = {
  ROLES,
  ALL_ROLES,
  DESIGNATIONS,
  ALL_DESIGNATIONS,
  DESIGNATION_LABELS,
  normalizeDesignation,
};
