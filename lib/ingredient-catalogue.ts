import rows from '../procurement/ingredient-aliases.json' with {type:'json'};
import {normalizeProcurementText} from './procurement-normalization.ts';

// Scoped to the food dictionary (do not transliterate official store names).
const variants = new Map('鹽盐 雞鸡 鷄鸡 綠绿 蘭兰 紅红 蔥葱 頭头 醬酱 麵面 麪面 條条 鮮鲜 蘿萝 蔔卜 蝦虾 蘆芦 薑姜 鷹鹰 豬猪 麥麦 麩麸 捲卷 麗丽 魚鱼 鮭鲑 檸柠 馬马 鈴铃 純纯 餅饼 黃黄 蕎荞 飯饭 無无 漿浆 聖圣 臘腊 蘋苹 藥药 棗枣 饅馒 腸肠 乾干 餛馄 飩饨 蓮莲 澱淀 鱸鲈 絲丝 蘇苏 鯽鲫 餃饺 烏乌 凍冻 魷鱿 鴨鸭 莧苋 貝贝 鳳凤 欖榄 線线 養养'.split(' ').map(pair=>[pair[0],pair[1]]));
export function ingredientKey(term:string){return normalizeProcurementText(term).replace(/\p{Script=Han}/gu,c=>variants.get(c)??c).replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu,'');}
const split=(s:string)=>s.split('|').filter(Boolean);
export const ingredientsCatalogue=rows.map(([zh,en,ms,patterns])=>({zh:split(zh),en:split(en),ms:split(ms),patterns:split(patterns)}));
export type CatalogueIngredient=typeof ingredientsCatalogue[number];
const byAlias=new Map<string,CatalogueIngredient>();
for(const entry of ingredientsCatalogue)for(const alias of [...entry.zh,...entry.en,...entry.ms])byAlias.set(ingredientKey(alias),entry);
export function findIngredient(term:string){return byAlias.get(ingredientKey(term));}
export function suggestIngredients(term:string){const q=ingredientKey(term);return q?ingredientsCatalogue.filter(entry=>[...entry.zh,...entry.en,...entry.ms].some(alias=>ingredientKey(alias).includes(q))).slice(0,8):[];}
// Match the item itself, not mentions inside a brand, flavour or prepared meal.
export function matchesProduct(entry:CatalogueIngredient,name:string,group:string){
  const n=normalizeProcurementText(name);if(group==='MAKANAN SIAP MASAK'&&n!=='nasi putih kosong')return false;
  return entry.patterns.some(prefix=>n===prefix||n.startsWith(prefix+' '));
}
