import {normalizeProcurementText} from './procurement-normalization.ts';

export type ProcurementCategory = 'supermarket'|'hypermarket'|'mini-market'|'wet-market'|'fresh-food'|'wholesale-market'|'grocery'|'premium-grocery'|'fruit-vegetable'|'butcher'|'seafood'|'organic'|'convenience'|'other';
function brand(id:string, displayName:string, category:ProcurementCategory, priority:number, aliases:string[]=[], searchOnly:string[]=[]) {
  return {id:id+'-my', displayName, category, priority, aliases, searchOnly};
}
export const brandCandidates = [
  brand('lotuss','Lotus’s','hypermarket',100,['Lotus'],['Tesco','Tesco Malaysia']),
  brand('aeon-big','AEON BiG','hypermarket',100), brand('aeon','AEON','supermarket',100),
  brand('giant','Giant','supermarket',100), brand('mydin','MYDIN','hypermarket',100),
  brand('econsave','Econsave','supermarket',100), brand('nsk-trade-city','NSK Trade City','wholesale-market',100,[],['NSK']),
  brand('tf-value-mart','TF Value-Mart','supermarket',70,['TF Valuemart'],['TF']),
  brand('billion','Billion','supermarket',70), brand('the-store','The Store','supermarket',70),
  brand('jaya-grocer','Jaya Grocer','premium-grocery',100), brand('village-grocer','Village Grocer','premium-grocery',100),
  brand('bens-independent-grocer','Ben’s Independent Grocer','premium-grocery',70), brand('mercato','Mercato','premium-grocery',70),
  brand('qra','Qra','premium-grocery',70), brand('the-food-merchant','The Food Merchant','premium-grocery',70), brand('cold-storage','Cold Storage','premium-grocery',70),
  brand('99-speedmart','99 Speedmart','mini-market',100,['99 Speed Mart']), brand('heromarket','HeroMarket','supermarket',100,['Hero Market']),
  brand('segi-fresh','SEGI Fresh','fresh-food',100), brand('kk-super-mart','KK Super Mart','mini-market',70,['KK Supermart']),
  brand('pasaraya-matahari','Pasaraya Matahari','supermarket',70), brand('super-seven','Super Seven','supermarket',70),
  brand('bataras','Bataras','supermarket',60), brand('servay','Servay','supermarket',60), brand('everrise','Everrise','supermarket',60),
  brand('emart','Emart','supermarket',60), brand('everwin','Everwin','supermarket',60), brand('sunshine','Sunshine','supermarket',60),
  brand('gama','GAMA','supermarket',60), brand('c-mart','C-Mart','supermarket',60,['CMart']), brand('tunas-manja','Tunas Manja','supermarket',60),
  brand('pantai-timur','Pantai Timur','supermarket',60), brand('sabasun','Sabasun','supermarket',60), brand('maslee','Maslee','supermarket',60),
];
const identifiers=brandCandidates.flatMap(b=>[b.displayName,...b.aliases].map(alias=>({alias:normalizeProcurementText(alias),id:b.id}))).sort((a,b)=>b.alias.length-a.alias.length);

/** Conservative attribution: operator at start, optionally after known retail descriptors. */
export function candidateBrandId(name:string):string|null {
  const text=normalizeProcurementText(name);
  if(/\b(?:food ?court|medan selera|restoran|cafe)\b/.test(text)) return null;
  const operator=text.replace(/^(?:(?:kumpulan pasaraya|pasaraya|pasar mini|hypermarket|supermarket) )+/, '');
  return identifiers.find(({alias})=>[text,operator].some(s=>s===alias||s.startsWith(alias+' ')))?.id??null;
}
