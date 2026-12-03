// Curated subset of Places API (New) Table A; never guess a type from arbitrary text.
// https://developers.google.com/maps/documentation/places/web-service/place-types#table-a
export const nearbyTypes = ['supermarket','grocery_store','food_store','butcher_shop','bakery','farmers_market','asian_grocery_store'] as const;
const categories = new Map<string, typeof nearbyTypes[number]>([
  ['超市','supermarket'],['超级市场','supermarket'],['杂货店','grocery_store'],['食品店','food_store'],
  ['肉店','butcher_shop'],['肉铺','butcher_shop'],['面包店','bakery'],['农夫市场','farmers_market'],
  ['亚洲食品店','asian_grocery_store'],['亚洲超市','asian_grocery_store'],
  ['pasar_raya','supermarket'],['pasaraya','supermarket'],['kedai_runcit','grocery_store'],['kedai_daging','butcher_shop'],
]);
const keywords = new Map([
  ['菜市场','Fresh market'],['蔬菜水果','Fresh market'],['海鲜市场','Seafood market'],['水产市场','Seafood market'],
  ['中式调味品','Chinese grocery store'],
  ['烘焙原料','Baking supply store'],['清真肉店','Halal butcher'],
]);
export function googleSearchIntent(value:string) {
  const query = value.trim() || 'Supermarket';
  const token = query.toLowerCase().replace(/\s+/g,'_');
  // Exact categories only: "Asian grocery store" is now Table A, "Chinese grocery store" is not.
  const type = categories.get(token) ?? nearbyTypes.find(t => t === token);
  return type ? {method:'nearby',type} as const : {method:'text',query:keywords.get(query) ?? query} as const;
}
