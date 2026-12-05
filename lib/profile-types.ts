import type { Preferences } from './meal-engine';
import type { Constraints } from './fitness-planning-schema';
import type { FitnessProfile, FitnessPlan } from './fitness';
import type { MapMode } from './map-location';

export type DietaryProfile = {
  defaults: Preferences;
  hard: Constraints;
  soft: { liked: string[]; disliked: string[]; pantry: string[]; cuisines: string[]; equipment: string[]; methods: string[]; flavors: string[]; skill: string };
};
export type NutritionSnapshot = { id: string; createdAt: string; formulaVersion: string; input: FitnessProfile; result: FitnessPlan };
export type FitnessDefaults = {input: Omit<FitnessProfile,'startDate'|'periodSupport'> & {periodSupport?:boolean}; sensitiveConsent:boolean};
export type ProfileData = { fitnessDefaults?:FitnessDefaults; nickname: string; mapMode: MapMode | null; dietary: DietaryProfile | null; fitness: FitnessProfile | null; updatedAt: string | null; current: NutritionSnapshot | null; history: NutritionSnapshot[] };
