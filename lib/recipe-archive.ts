import {recipeExportText, type RecipeExportModel, type RecipeExportStyle} from './recipe-export.ts';
import type {DisplayLocale} from '../locales/grocery/messages.ts';

export const favoritesKey = 'shike.share.favorites.v1';
export const checksPrefix = 'shike.share.checks.v1.';
export type ShareFavorite = {id:string; model:RecipeExportModel; style:RecipeExportStyle; locale?:DisplayLocale; offlineText?:string};
export type ShareArchive = { favorites:ShareFavorite[]; checks:Record<string,string[]> };
const isObject = (x:unknown):x is Record<string,unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
function validateArchive(value:unknown):ShareArchive {
  if (!isObject(value) || !Array.isArray(value.favorites) || !isObject(value.checks)) throw Error('收藏备份格式无效。');
  const favorites = value.favorites.map((v:ShareFavorite):ShareFavorite => {
    if (!v || typeof v.id!=='string' || !['classic','minimal','warm'].includes(v.style) || typeof v.model?.title!=='string' || !v.model.meals?.length) throw Error('收藏记录无效。');
    const locale=v.locale==='en'?'en':undefined;
    const rendered=recipeExportText(v.model,'classic',locale);
    const offlineText=typeof v.offlineText==='string'?v.offlineText:rendered;
    return {id:v.id,style:v.style,model:v.model,offlineText,...(locale?{locale}:{})};
  });
  const checks:Record<string,string[]>={};
  for (const [id,items] of Object.entries(value.checks)) {
    if (!/^[a-z0-9]+-[a-z0-9]+$/.test(id) || !Array.isArray(items) || !items.every(i=>typeof i==='string')) throw Error('收藏采购进度无效。');
    checks[id]=items;
  }
  return {favorites,checks};
}
export function readShareArchive(storage:Storage):ShareArchive {
  const checks:Record<string,string[]>={};
  for(let i=0;i<storage.length;i++) {
    const key=storage.key(i);
    if(key?.startsWith(checksPrefix)) checks[key.slice(checksPrefix.length)]=JSON.parse(storage.getItem(key)??'[]');
  }
  return validateArchive({favorites:JSON.parse(storage.getItem(favoritesKey)??'[]'),checks});
}
export function restoreShareArchive(storage:Storage,input:unknown) {
  const archive=validateArchive(input);
  const keys=[favoritesKey,...Array.from({length:storage.length},(_,i)=>storage.key(i)).filter((k):k is string=>!!k?.startsWith(checksPrefix))];
  const original=new Map(keys.map(k=>[k,storage.getItem(k)]));
  const next=new Map([[favoritesKey,JSON.stringify(archive.favorites)],...Object.entries(archive.checks).map(([id,v]):[string,string]=>[checksPrefix+id,JSON.stringify(v)])]);
  try {for(const k of keys) storage.removeItem(k); for(const [k,v] of next) storage.setItem(k,v);}
  catch(e){for(const k of next.keys())storage.removeItem(k);for(const [k,v] of original)if(v!==null)storage.setItem(k,v);throw e;}
}
