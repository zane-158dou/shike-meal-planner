import {shoppingSuggestions} from './amap.ts';
import {brandsForState,malaysiaDistricts,malaysiaStates,premiseSource} from './malaysia-brands.ts';
import {malaysiaIntents,malaysiaShoppingSuggestions,searchMalaysiaLocal} from './malaysia-search.ts';

type Item={name:string;category:string};
type RegionInput={selectedCountry?:string;addressCountry?:string;reverseGeocodedCountry?:string;selectedRegionCountry?:string};
const countries=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
/** Only structured country fields: never raw names, locale, timezone or coordinates. */
export function resolveProcurementCountry(input:RegionInput):string|null {
  for(const raw of [input.selectedCountry,input.addressCountry,input.reverseGeocodedCountry,input.selectedRegionCountry]) {
    const code=raw?.trim().toUpperCase();
    if(code && /^[A-Z]{2}$/.test(code) && code!=='ZZ' && countries.of(code)) return code;
  }
  return null;
}
const china={id:'china',defaultKeyword:'超市',suggestions:(items:Item[])=>shoppingSuggestions(items).map(s=>s.keyword)} as const;
const generic={id:'generic',defaultKeyword:'Supermarket',suggestions:(items:Item[])=>{
  const names=items.map(i=>i.name).join(' '), categories=items.map(i=>i.category).join(' ');
  return ['Supermarket',/蔬菜|水果/.test(categories)&&'Fresh Market',/肉|牛腩|排骨|鸡腿/.test(names)&&'Butcher Shop',/鱼|虾|蟹|贝|海鲜/.test(names)&&'Seafood Market',/调味/.test(categories)&&'Asian Grocery Store',/面粉|酵母|黄油|烘焙/.test(names)&&'Baking Supply Store',/清真|halal/i.test(names)&&'Halal Butcher'].filter((k):k is string=>!!k);
}} as const;
export const malaysiaAdapter={id:'malaysia',defaultKeyword:'Pasar Raya',suggestions:malaysiaShoppingSuggestions,
  brandsForState,states:malaysiaStates,districts:malaysiaDistricts,intents:malaysiaIntents,searchLocal:searchMalaysiaLocal,source:premiseSource,
  disclaimer:'PriceCatcher 记录可能含历史门店，不代表营业状态、价格、库存或清真认证。'} as const;
export function procurementAdapter(input:RegionInput, legacyMainlandFallback=false) {
  const code=resolveProcurementCountry(input);
  if(code==='MY') return malaysiaAdapter;
  if(code==='CN'||(!code&&legacyMainlandFallback)) return china;
  return generic;
}
