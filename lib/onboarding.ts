import { z } from 'zod';

export const onboardingVersion = 1;
export const welcomeCount = 4;
export const guestOnboardingKey = 'shike.onboarding.v1';
export const goals = ['fitness', 'healthy', 'budget', 'daily', 'explore'] as const;
export const tasks = ['profile_completed', 'first_plan_generated', 'nutrition_viewed', 'first_shopping_list', 'first_store_search', 'first_meal_logged'] as const;
export const tourIds = ['fitness', 'targets', 'preferences', 'budget', 'planner', 'recipes', 'nutrition', 'shopping', 'stores', 'logging', 'insights'] as const;
export type Goal = typeof goals[number];
export type Task = typeof tasks[number];
export type TourId = typeof tourIds[number];
export type TourStatus = 'completed' | 'skipped';
export type OnboardingView = 'plan' | 'fit' | 'planner' | 'shopping' | 'map' | 'records' | 'insights' | 'mine';

export const tours = {
  fitness: { view: 'fit', target: 'fitness-profile', steps: ['fitness', 'training', 'fitnessSave'] },
  targets: { view: 'fit', target: 'nutrition-targets', steps: ['targets'] },
  preferences: { view: 'planner', target: 'meal-preferences', steps: ['preferences'] },
  budget: { view: 'planner', target: 'planning-budget', steps: ['budget'] },
  planner: { view: 'planner', target: 'meal-planner', steps: ['planner', 'plannerAction'] },
  recipes: { view: 'plan', target: 'planned-recipes', steps: ['recipes'] },
  nutrition: { view: 'plan', target: 'nutrition-analysis', steps: ['nutrition'] },
  shopping: { view: 'shopping', target: 'shopping-list', steps: ['shopping', 'shoppingExport'] },
  stores: { view: 'map', target: 'nearby-stores', steps: ['stores', 'storeSearch'] },
  logging: { view: 'records', target: 'meal-logging', steps: ['logging', 'loggingSave'] },
  insights: { view: 'insights', target: 'diet-insights', steps: ['insights'] },
} as const satisfies Record<TourId, { view: OnboardingView; target: string; steps: readonly string[] }>;

export const journeys: Record<Goal, readonly TourId[]> = {
  fitness: ['fitness', 'targets', 'planner', 'nutrition', 'logging'],
  healthy: ['preferences', 'planner', 'nutrition', 'logging'],
  budget: ['budget', 'planner', 'shopping', 'stores'],
  daily: ['planner', 'recipes', 'shopping', 'stores'],
  explore: [],
};
export const taskTour: Record<Task, TourId> = {
  profile_completed: 'fitness', first_plan_generated: 'planner', nutrition_viewed: 'nutrition',
  first_shopping_list: 'shopping', first_store_search: 'stores', first_meal_logged: 'logging',
};
const goalChoice = z.object({ primary: z.enum(goals), selected: z.array(z.enum(goals)).min(1).max(goals.length) }).strict()
  .refine(({ primary, selected }) => selected.includes(primary) && new Set(selected).size === selected.length);
const welcome = z.enum(['new', 'active', 'completed', 'skipped']);
const cursor = z.object({ id: z.enum(tourIds), step: z.number().int().min(0).max(8) }).strict()
  .refine(({ id, step }) => step < tours[id].steps.length);
const plusStatus = z.enum(['seen', 'dismissed', 'opened']);
const presentationShape = {
  version: z.literal(onboardingVersion), welcome, welcomeStep: z.number().int().min(0).max(welcomeCount - 1),
  goalStatus: z.enum(['new', 'selected', 'skipped']), goal: goalChoice.nullable(),
  tourStatus: z.record(z.enum(tourIds), z.enum(['completed', 'skipped'])),
  cursor: cursor.nullable(), journeyIndex: z.number().int().min(0).max(tourIds.length),
  checklistDismissed: z.boolean(), startedTasks: z.array(z.enum(tasks)).max(tasks.length), skippedTasks: z.array(z.enum(tasks)).max(tasks.length),
};
export const presentationSchema = z.object(presentationShape).strict();
export const stateSchema = z.object({ ...presentationShape, completedTasks: z.array(z.enum(tasks)).max(tasks.length),
  plusHint: z.object({ status: plusStatus, at: z.number().int().nonnegative() }).strict().nullable(),
}).strict();
export type State = z.infer<typeof stateSchema>;
export type GoalChoice = z.infer<typeof goalChoice>;
export function initialOnboarding(): State {
  return { version: onboardingVersion, welcome: 'new', welcomeStep: 0, goalStatus: 'new', goal: null, tourStatus: {}, cursor: null,
    journeyIndex: 0, checklistDismissed: false, startedTasks: [], skippedTasks: [], completedTasks: [], plusHint: null };
}
export function readOnboarding(raw: unknown): State {
  const parsed = stateSchema.safeParse(raw);
  return parsed.success ? parsed.data : initialOnboarding();
}
export function anonymousPresentation(state: State) {
  const { completedTasks, plusHint, ...rest } = state;
  void completedTasks; void plusHint;
  return rest;
}
export const commandSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('welcome-step'), step: z.number().int().min(0).max(welcomeCount - 1) }).strict(),
  z.object({ op: z.literal('welcome-end'), status: z.enum(['completed', 'skipped']) }).strict(),
  z.object({ op: z.literal('goal'), value: goalChoice.nullable() }).strict(),
  z.object({ op: z.literal('cursor'), cursor: cursor.nullable() }).strict(),
  z.object({ op: z.literal('tour-end'), id: z.enum(tourIds), status: z.enum(['completed', 'skipped']) }).strict(),
  z.object({ op: z.literal('advance'), index: z.number().int().min(0).max(tourIds.length) }).strict(),
  z.object({ op: z.literal('restart') }).strict(),
  z.object({ op: z.literal('checklist'), dismissed: z.boolean() }).strict(),
  z.object({ op: z.literal('task'), id: z.enum(tasks), status: z.enum(['in_progress', 'skipped']) }).strict(),
  z.object({ op: z.literal('plus-hint'), status: plusStatus }).strict(),
  z.object({ op: z.literal('merge'), state: presentationSchema }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
const union = <T,>(a: readonly T[], b: readonly T[]): T[] => [...new Set([...a, ...b])];
export const welcomeFinished = (state: State) => state.welcome === 'completed' || state.welcome === 'skipped';

export function completeTask(state: State, id: Task): State {
  if (state.completedTasks.includes(id)) return state;
  return { ...state, completedTasks: union(state.completedTasks, [id]), skippedTasks: state.skippedTasks.filter(task => task !== id) };
}

export function reduceOnboarding(state: State, command: Command, now = Date.now()): State {
  switch (command.op) {
    case 'merge': {
      const guest = command.state;
      const takesGoal = state.goalStatus === 'new' && guest.goalStatus !== 'new';
      const status = { ...guest.tourStatus, ...state.tourStatus };
      for (const id of tourIds) if (guest.tourStatus[id] === 'completed') status[id] = 'completed';
      return { ...state, ...(state.welcome === 'new' ? { welcome: guest.welcome, welcomeStep: guest.welcomeStep,
        checklistDismissed: state.checklistDismissed || guest.checklistDismissed } : {}),
      ...(takesGoal ? { goal: guest.goal, goalStatus: guest.goalStatus, journeyIndex: guest.journeyIndex } : {}),
      tourStatus: status, cursor: state.cursor ?? (guest.cursor && !status[guest.cursor.id] ? guest.cursor : null),
      startedTasks: union(state.startedTasks, guest.startedTasks), skippedTasks: union(state.skippedTasks, guest.skippedTasks).filter(id => !state.completedTasks.includes(id)) };
    }
    case 'welcome-step': return welcomeFinished(state) ? state : { ...state, welcome: 'active', welcomeStep: command.step };
    case 'welcome-end': return welcomeFinished(state) ? state : { ...state, welcome: command.status };
    case 'goal': return { ...state, goal: command.value, goalStatus: command.value ? 'selected' : 'skipped', journeyIndex: 0 };
    case 'cursor': return { ...state, cursor: command.cursor };
    case 'tour-end': return { ...state, cursor: state.cursor?.id === command.id ? null : state.cursor,
      tourStatus: { ...state.tourStatus, [command.id]: state.tourStatus[command.id] === 'completed' ? 'completed' : command.status } };
    case 'advance': return { ...state, journeyIndex: Math.max(state.journeyIndex, command.index) };
    case 'restart': return { ...state, welcome: 'active', welcomeStep: 0, goalStatus: state.goal ? 'selected' : 'new',
      tourStatus: {}, cursor: null, journeyIndex: 0, checklistDismissed: false };
    case 'checklist': return { ...state, checklistDismissed: command.dismissed };
    case 'task': return state.completedTasks.includes(command.id) ? state : { ...state,
      startedTasks: union(state.startedTasks, [command.id]), skippedTasks: command.status === 'skipped' ? union(state.skippedTasks, [command.id]) : state.skippedTasks.filter(id => id !== command.id) };
    case 'plus-hint': return state.plusHint?.status === command.status && (command.status !== 'seen' || now - state.plusHint.at < 86_400_000)
      ? state : { ...state, plusHint: { status: command.status, at: now } };
  }
}

export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped' | 'not_applicable';
export function taskStatus(state: State, task: Task, unavailable = false): TaskStatus {
  if (state.completedTasks.includes(task)) return 'completed';
  if (unavailable) return 'not_applicable';
  if (state.skippedTasks.includes(task)) return 'skipped';
  return state.startedTasks.includes(task) ? 'in_progress' : 'not_started';
}
export function progress(statuses: readonly TaskStatus[]) {
  const available = statuses.filter(status => status !== 'not_applicable');
  const done = available.filter(status => status === 'completed').length;
  return { done, total: available.length, percent: available.length ? Math.round(100 * done / available.length) : 0,
    finished: available.length > 0 && done > 0 && available.every(status => status === 'completed' || status === 'skipped') };
}
export function orderedTasks(goal: Goal | undefined): Task[] {
  const priority = goal ? journeys[goal] : [];
  const rank = (task: Task) => { const index = priority.indexOf(taskTour[task]); return index < 0 ? priority.length : index; };
  return [...tasks].sort((a, b) => rank(a) - rank(b));
}

export const onboardingFlags = {
  welcome: process.env.NEXT_PUBLIC_SHIKE_ONBOARDING_WELCOME !== '0',
  tours: process.env.NEXT_PUBLIC_SHIKE_ONBOARDING_TOURS !== '0',
  checklist: process.env.NEXT_PUBLIC_SHIKE_ONBOARDING_CHECKLIST !== '0',
  help: process.env.NEXT_PUBLIC_SHIKE_ONBOARDING_HELP !== '0',
  plus: process.env.NEXT_PUBLIC_SHIKE_ONBOARDING_PLUS !== '0',
};

export function canSuggestPlus(data: { tier: string; status: string; role: string; isDeveloper: boolean;
  plusFeaturesEnabled: boolean; purchaseAvailable: boolean }, hint: State['plusHint'], now: number) {
  if (data.tier !== 'free' || data.status === 'trialing' || data.role !== 'user' || data.isDeveloper ||
      data.plusFeaturesEnabled || !data.purchaseAvailable) return false;
  const days = hint?.status === 'seen' ? 1 : 30;
  return !hint || now >= hint.at + days * 86_400_000;
}
