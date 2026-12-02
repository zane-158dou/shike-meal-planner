// Server catalog: import from API/planning modules only; send selected rows to clients.
import records from '../nutrition-data/foods.json' with { type: 'json' };
import source from '../nutrition-data/source.json' with { type: 'json' };

if (typeof window !== 'undefined') throw new Error('The food database is server-only.');

export const databaseVersion = source.databaseVersion;
export const foods = records.map(record => ({
  ...record,
  sourceDatabase: source.sourceDatabase,
  sourceVersion: source.sourceVersion,
  retrievedAt: source.retrievedAt,
  ediblePortionBasis: source.ediblePortionBasis,
  matchQuality: source.matchQuality,
  dataNotes: source.dataNotes,
}));
