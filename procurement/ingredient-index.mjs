// Input: validated official item tuples plus optional distinct codes with a recent local observation.
import {findIngredient,ingredientsCatalogue,matchesProduct} from '../lib/ingredient-catalogue.ts';
import {RECIPES} from '../lib/meal-engine.ts';
import {bowls} from '../lib/fitness-planning.ts';
const allRecipes=[...RECIPES,...bowls];
let input='';process.stdin.setEncoding('utf8');for await(const s of process.stdin) input+=s;
const {items,localCodes=null}=JSON.parse(input),local=new Set(localCodes),official=new Set(),priced=new Set(),mapping=[];
for(const [code,name,,group] of items){
  for(const entry of ingredientsCatalogue){if(!matchesProduct(entry,name,group))continue;
    official.add(entry);if(local.has(code))priced.add(entry);
    for(const lang of ['zh','en','ms'])for(const alias of entry[lang])mapping.push([code,lang,alias]);
  }
}
const names=[...new Set(allRecipes.flatMap(r=>r.ingredients.map(i=>i.name)))],entries=names.map(findIngredient);
const missing=names.filter((_,i)=>!entries[i]);if(missing.length)throw Error('Missing recipe dictionary entries: '+missing.join(', '));
const coverage={recipes:allRecipes.length,fitnessRecipes:bowls.length,recipeIngredientNames:names.length,dictionary:entries.length,officialCandidates:entries.filter(e=>official.has(e)).length,localRecent:localCodes===null?null:entries.filter(e=>priced.has(e)).length};
console.log(JSON.stringify(process.argv.includes('--coverage')?coverage:{coverage,mapping}));
