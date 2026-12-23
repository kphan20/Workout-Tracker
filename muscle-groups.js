'use strict';

const MuscleGroups = (() => {
  // IDs are permanent exercise references. Labels and display order can change.
  const regions = {
    Chest: {
      chest: 'Chest',
      serratus: 'Serratus anterior'
    },
    Back: {
      lats: 'Lats',
      traps: 'Traps',
      rhomboids: 'Rhomboids',
      'lower-back': 'Lower back'
    },
    Shoulders: {
      'front-delts': 'Front delts',
      'side-delts': 'Side delts',
      'rear-delts': 'Rear delts',
      'rotator-cuff': 'Rotator cuff'
    },
    Arms: {
      biceps: 'Biceps',
      triceps: 'Triceps',
      forearms: 'Forearms'
    },
    Core: {
      abs: 'Abs',
      obliques: 'Obliques'
    },
    'Hips and legs': {
      glutes: 'Glutes',
      quads: 'Quadriceps',
      hamstrings: 'Hamstrings',
      calves: 'Calves',
      'hip-flexors': 'Hip flexors',
      'hip-abductors': 'Hip abductors',
      'hip-adductors': 'Hip adductors',
      'tibialis-anterior': 'Tibialis anterior'
    }
  };
  const all = Object.freeze(Object.entries(regions).flatMap(([region, groups]) =>
    Object.entries(groups).map(([id, name]) => Object.freeze({id, name, region}))
  ));
  const byId = new Map(all.map(group => [group.id, group]));
  return Object.freeze({all, find: id => byId.get(id), has: id => byId.has(id)});
})();
if (typeof module !== 'undefined') module.exports = MuscleGroups;
