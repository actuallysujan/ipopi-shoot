const EXPENSE_CATEGORIES = Object.freeze({
  TRAVEL: 'travel',
  FOOD: 'food',
  ACCOMMODATION: 'accommodation',
  EQUIPMENT: 'equipment',
  PROPS: 'props',
  WARDROBE: 'wardrobe',
  MAKEUP: 'makeup',
  STUDIO: 'studio',
  OTHER: 'other',
});

const ALL_EXPENSE_CATEGORIES = Object.freeze(Object.values(EXPENSE_CATEGORIES));

const EXPENSE_STATUSES = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

const ALL_EXPENSE_STATUSES = Object.freeze(Object.values(EXPENSE_STATUSES));

module.exports = {
  EXPENSE_CATEGORIES,
  ALL_EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  ALL_EXPENSE_STATUSES,
};
