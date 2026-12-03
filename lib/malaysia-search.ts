import {brandsForState} from './malaysia-brands.ts';
import type {ProcurementCategory} from './malaysia-candidates.ts';
import {localMatchScore, normalizeProcurementText} from './procurement-normalization.ts';

function intent(id:string, category:ProcurementCategory|null, zh:string, en:string, ms:string, ...aliases:string[]) {
  return {id,category,labels:{zh,en,ms},aliases,mapSearchQueries:[ms,en]};
}
export const malaysiaIntents=[
  intent('supermarket','supermarket','综合超市','Supermarket','Pasar Raya','超市','super market','pasaraya'),
  intent('hypermarket','hypermarket','大型商超','Hypermarket','Pasar Raya Besar','大型超市','pasaraya besar'),
  intent('mini-market','mini-market','社区超市','Mini Market','Pasar Mini','minimarket'),
  intent('grocery','supermarket','杂货店','Grocery Store','Kedai Runcit'),
  intent('wet-market','wet-market','生鲜市场','Wet Market','Pasar Basah','菜市场'),
  intent('morning-market','wet-market','传统早市','Morning Market','Pasar Pagi','早市'),
  intent('night-market','other','夜市','Night Market','Pasar Malam'),
  intent('produce','fruit-vegetable','水果蔬菜','Fruit and Vegetable Shop','Kedai Buah dan Sayur','果蔬店'),
  intent('butcher','butcher','肉类专卖','Butcher Shop','Kedai Daging','肉店'),
  intent('seafood','seafood','海鲜市场','Seafood Market','Pasar Ikan'),
  intent('wholesale','wholesale-market','批发市场','Wholesale Market','Pasar Borong'),
  intent('organic','organic','有机食品','Organic Grocery','Kedai Makanan Organik'),
  intent('halal',null,'清真食品','Halal Grocery','Kedai Runcit Halal','清真','halal'),
  intent('budget','supermarket','平价超市','Budget Supermarket','Pasar Raya Murah'),
  intent('premium','premium-grocery','精品超市','Premium Grocery','Pasar Raya Premium'),
  intent('fresh-food','fresh-food','生鲜超市','Fresh Food Market','Pasar Makanan Segar'),
];
export function searchMalaysiaLocal(query:string,state?:string) {
  const intents=malaysiaIntents.map(i=>({id:i.id,kind:'intent' as const, label:i.labels.ms, score:localMatchScore(query,[...Object.values(i.labels),...i.aliases]), priority:110}));
  const brands=brandsForState(state).map(b=>({id:b.id,kind:'brand' as const,label:b.displayName,score:localMatchScore(query,[...b.searchTerms,...b.regionCoverage]),priority:b.priority}));
  return [...intents,...brands].filter(r=>r.score>0).sort((a,b)=>b.score-a.score||b.priority-a.priority||a.id.localeCompare(b.id,'en')).slice(0,12);
}

// Channel suggestions only. Match names before broad category fallbacks (e.g. eggs vs poultry).
const ingredientRules: [RegExp,string[]][]=[
  [/橄榄油|希腊酸奶|燕麦|\b(olive oil|greek yog(?:h)?urt|oats?|minyak zaitun|yogurt greek)\b/,['supermarket','premium']],
  [/鸡蛋|鸭蛋|鸟蛋|^蛋$|\b(eggs?|telur)\b/,['supermarket','mini-market']],
  [/鸡胸|鸡肉|鸡腿|\b(chicken|ayam)\b/,['supermarket','fresh-food']],
  [/鱼|虾|蟹|海鲜|水产|\b(fish|seafood|salmon|prawns?|ikan|udang)\b/,['wet-market','seafood']],
  [/蔬菜|青菜|菠菜|白菜|西兰花|番茄|水果|\b(vegetables?|spinach|broccoli|carrots?|tomatoes|sayur|buah)\b/,['wet-market','supermarket']],
  [/大米|糙米|白米|稻米|^米$|\b(rice|beras)\b/,['hypermarket','grocery']],
];
export function malaysiaIngredientChannels(name:string, category=''):string[] {
  for(const raw of [name,category]) {
    const text=normalizeProcurementText(raw), rule=ingredientRules.find(([pattern])=>pattern.test(text));
    if(rule) return [...rule[1]];
  }
  return ['supermarket'];
}
export function malaysiaShoppingSuggestions(items:{name:string;category:string}[], query='',state?:string):string[] {
  const ids=new Set(['supermarket',...items.flatMap(i=>malaysiaIngredientChannels(i.name,i.category))]);
  const defaults=malaysiaIntents.filter(i=>ids.has(i.id)).map(i=>i.labels.ms);
  return [...new Set([...searchMalaysiaLocal(query,state).slice(0,5).map(r=>r.label),...defaults])];
}
