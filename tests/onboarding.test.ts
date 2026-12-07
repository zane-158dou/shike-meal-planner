import assert from 'node:assert/strict';
import test from 'node:test';
import en from '../locales/en.json' with { type: 'json' };
import zh from '../locales/zh-CN.json' with { type: 'json' };
import { anonymousPresentation, commandSchema, completeTask, goals, initialOnboarding, journeys, orderedTasks,
  progress, readOnboarding, reduceOnboarding, taskStatus, tasks, tours, tourIds, welcomeFinished } from '../lib/onboarding.ts';

test('welcome resumes a valid step and does not restart on refresh or version-compatible reads', () => {
  const fresh = initialOnboarding();
  const page = reduceOnboarding(fresh, { op: 'welcome-step', step: 2 });
  assert.deepEqual(readOnboarding(JSON.parse(JSON.stringify(page))), page);
  const skipped = reduceOnboarding(page, { op: 'welcome-end', status: 'skipped' });
  assert.equal(welcomeFinished(skipped), true);
  assert.equal(reduceOnboarding(skipped, { op: 'welcome-step', step: 0 }), skipped);
  assert.equal(readOnboarding({ ...page, version: 999 }).welcome, 'new');
  assert.equal(commandSchema.safeParse({ op: 'welcome-step', step: 4 }).success, false);
});

test('journeys are unique and goal ordering never hides other tasks', () => {
  for (const goal of goals) {
    const path = journeys[goal];
    assert.equal(new Set(path).size, path.length);
    assert.deepEqual(new Set(orderedTasks(goal)), new Set(tasks));
    for (const id of path) assert.ok(tourIds.includes(id));
  }
  assert.equal(orderedTasks('daily')[0], 'first_plan_generated');
  assert.equal(orderedTasks('fitness')[0], 'profile_completed');
  assert.deepEqual(journeys.explore, []);
  assert.equal(commandSchema.safeParse({ op: 'goal', value: { primary: 'fitness', selected: ['daily'] } }).success, false);
});

test('task presentation distinguishes skipped, unavailable and completed', () => {
  const started = reduceOnboarding(initialOnboarding(), { op: 'task', id: 'first_plan_generated', status: 'in_progress' });
  assert.equal(taskStatus(started, 'first_plan_generated'), 'in_progress');
  const skipped = reduceOnboarding(started, { op: 'task', id: 'first_plan_generated', status: 'skipped' });
  assert.equal(taskStatus(skipped, 'first_plan_generated'), 'skipped');
  assert.equal(taskStatus(skipped, 'first_plan_generated', true), 'not_applicable');
  const done = completeTask(skipped, 'first_plan_generated');
  assert.equal(taskStatus(done, 'first_plan_generated', true), 'completed');
  assert.equal(completeTask(done, 'first_plan_generated'), done);
  assert.deepEqual(progress(['completed', 'skipped', 'not_applicable']), { done: 1, total: 2, percent: 50, finished: true });
  assert.deepEqual(progress(['not_applicable']), { done: 0, total: 0, percent: 0, finished: false });
  assert.deepEqual(reduceOnboarding(done, { op: 'restart' }).completedTasks, ['first_plan_generated']);
});

test('guest merge preserves the authenticated account’s preference and verified milestones', () => {
  const account = completeTask(reduceOnboarding(initialOnboarding(), { op: 'goal', value: { primary: 'healthy', selected: ['healthy'] } }), 'first_meal_logged');
  const guest = completeTask(reduceOnboarding(initialOnboarding(), { op: 'goal', value: { primary: 'daily', selected: ['daily'] } }), 'first_store_search');
  const command = { op: 'merge', state: anonymousPresentation(guest) } as const;
  assert.equal(commandSchema.safeParse(command).success, true);
  const merged = reduceOnboarding(account, command);
  assert.equal(merged.goal?.primary, 'healthy');
  assert.deepEqual(merged.completedTasks, ['first_meal_logged']);
  assert.deepEqual(reduceOnboarding(merged, command), merged);
  assert.equal(commandSchema.safeParse({ op: 'merge', state: guest }).success, false);
  assert.equal(commandSchema.safeParse({ op: 'task', id: 'first_store_search', status: 'completed' }).success, false);
  assert.equal(commandSchema.safeParse({ ...command, accountId: 'other' }).success, false);
});

test('every configured tour and task has matching localized keys and placeholders', () => {
  function collect(node: object, parent = ''): [string, string[]][] {
    return Object.entries(node).flatMap(([key, value]) => {
      const path = parent ? `${parent}.${key}` : key;
      return typeof value === 'string' ? [[path, value.match(/\{\w+\}/g)?.sort() ?? []]] : collect(value, path);
    });
  }
  assert.deepEqual(collect(zh.onboarding), collect(en.onboarding));
  assert.doesNotMatch(JSON.stringify(en.onboarding), /\p{Script=Han}/u);
  assert.equal(new Set(Object.values(tours).map(tour => tour.target)).size, tourIds.length);
  for (const [id, tour] of Object.entries(tours)) {
    assert.ok(id in en.onboarding.missing);
    for (const step of tour.steps) assert.ok(step in en.onboarding.tours);
  }
  for (const task of tasks) assert.ok(task in en.onboarding.tasks);
});

test('Plus hints use the validated entitlement and honor cooldowns without granting benefits', async () => {
  const { canSuggestPlus } = await import('../lib/onboarding.ts');
  const free = { tier: 'free', status: 'free', role: 'user', isDeveloper: false, plusFeaturesEnabled: false, purchaseAvailable: true };
  assert.equal(canSuggestPlus(free, null, 0), true);
  for (const variation of [{ tier: 'plus' }, { status: 'trialing' }, { role: 'admin' }, { isDeveloper: true },
    { plusFeaturesEnabled: true }, { purchaseAvailable: false }]) assert.equal(canSuggestPlus({ ...free, ...variation }, null, 0), false);
  assert.equal(canSuggestPlus(free, { status: 'seen', at: 0 }, 86_399_999), false);
  assert.equal(canSuggestPlus(free, { status: 'seen', at: 0 }, 86_400_000), true);
  assert.equal(canSuggestPlus(free, { status: 'dismissed', at: 0 }, 86_400_000), false);
  assert.equal(canSuggestPlus(free, { status: 'opened', at: 0 }, 30 * 86_400_000), true);
});
