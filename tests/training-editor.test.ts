import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTraining, defaultTraining, energySummary, frequencies, frequencyDays, previousTraining } from '../lib/training-editor.ts';

test('frequency presets preserve matching settings, including Sunday; zero days is valid',()=>{
  const sun = {...defaultTraining(0),minutes:60};
  for (const [i, days] of frequencies.entries()) {
    const result=frequencyDays([sun],days);
    assert.deepEqual(result.map(s=>s.weekday),days);assert.equal(new Set(days).size,i+1);
    if(days.includes(0))assert.equal(result.at(-1),sun);
  }
  assert.deepEqual(frequencyDays([sun],[]),[]);
});

test('batch and copy replace only chosen days and never reuse derived kcal',()=>{
  const tue=defaultTraining(2),sun={...defaultTraining(0),activeKcal:1999};
  const old=[tue,sun];
  const result=applyTraining(old,sun,[1,2,2,4]);
  assert.deepEqual(result.map(s=>s.weekday),[1,2,4,0]);assert.equal(result.at(-1),sun);
  assert.equal(result[0].activeKcal,undefined);assert.notEqual(result[0],result[1]);assert.deepEqual(old,[tue,sun]);
  const manual=applyTraining(result,{...sun,mode:'manual',manualKcal:350},[0,4]);
  assert.equal(manual[2].manualKcal,350);assert.equal(manual[3].manualKcal,350);assert.equal(manual[1],result[1]);
  assert.equal(applyTraining([], {...sun,mode:undefined}, [1])[0].manualKcal,1999);
});

test('previous training day crosses rest days and wraps at Monday without returning itself',()=>{
  const mon=defaultTraining(1),wed=defaultTraining(3),sun=defaultTraining(0);
  assert.equal(previousTraining([wed,sun,mon],1),sun);assert.equal(previousTraining([sun,wed,mon],3),mon);
  assert.equal(previousTraining([mon],1),undefined);
});

test('final kcal is one source only; invalid session does not report a usable total',()=>{
  const auto={...defaultTraining(1),activeKcal:1500};
  assert.deepEqual(energySummary(auto,65),{estimate:85,manual:false,final:85,valid:true});
  assert.deepEqual(energySummary({...auto,mode:'manual',manualKcal:350},65),{estimate:85,manual:true,final:350,valid:true});
  assert.equal(energySummary({...auto,minutes:1.5},65).valid,false);assert.equal(energySummary({...auto,mode:'manual',manualKcal:2001},65).valid,false);
  assert.equal(energySummary({...defaultTraining(1),mode:'manual'},65).valid,false);
});
