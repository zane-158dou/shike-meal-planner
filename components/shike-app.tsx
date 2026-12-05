"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type ReactNode } from "react";
import type { ProfileData, DietaryProfile } from '@/lib/profile-types';
import { recipeAllowedByProfile } from '@/lib/profile-policy';
import Image from "next/image";
import { BookOpen, CalendarDays, ShoppingBasket, MapPin, Settings2, Sparkles, Plus, Minus, Check, ChevronDown, Clock3, Users, RefreshCw, Search, LocateFixed, ExternalLink, Download, Upload, X, Copy, CheckCheck, Navigation, SlidersHorizontal, Store, CircleHelp, ChevronRight, LoaderCircle, KeyRound, CookingPot, Car, Footprints, Bus, Trash2, SunMoon, History, Egg, Leaf, Timer } from "lucide-react";
import { RECIPES, generatePlan, swapRecipe, aggregateIngredients, reconcileShoppingChecks, formatQuantity, shoppingText, validatePreferences, containsAvoided, type Preferences, type Recipe, type MealSlot, type ShoppingItem } from "@/lib/meal-engine";
import { PRESET_LOCATIONS, validCoordinate } from "@/lib/amap";
import { procurementAdapter } from '@/lib/procurement-adapters';
import MalaysiaDirectory from './malaysia-directory';
import {PriceSnapshotPanel} from './price-snapshot';
import {listIntent} from '@/lib/malaysia-directory';
import { amapProvider, configuredGoogleProvider, type MapCandidate, type MapPlace } from '@/lib/map-provider';
import { mapMode, mapPreferenceKey, resolveMap, type CoordinateSystem, type MapMode, type PurchaseLocation } from '@/lib/map-location';
import { readShareArchive, restoreShareArchive } from "@/lib/recipe-archive";
import { RecipeShare } from "./recipe-share";
import { FoodArt } from "./food-art";
import { ShikeDialog } from "./shike-dialog";
import { AccountEntry, type AccountRetry } from "./account-entry";
import { FitnessPanel } from "./fitness-panel";
import { AppearanceSettings } from "./appearance-settings";
import { WeeklyResults,weeklyDataValid,type WeeklyResult,type WeeklyReport } from './weekly-results';
import { DietLogPanel } from './diet-log-panel';
import { InsightsPanel } from './insights-panel';
import { buildFitnessPlan, type FitnessProfile, type FitnessPlan } from "@/lib/fitness";
import { FitnessResults, ReportDetails, PortionEditor, type Reports } from './fitness-results';
import type { TokenUsage } from "@/lib/ai-usage";
import { GuestImportPrompt } from './guest-import-prompt';
import { signalReplacement } from '@/lib/memory-client';
import { HistoryLibrary } from './history-library';
import {MembershipPanel,refreshMembership} from './membership-panel';
import { Journal, newTrack, historyRequest, shoppingImport, reuseSnapshot, type ReuseOptions, type Saved, type Favorite, type Source, type Track, type SyncState } from './history-client';
import { groupShoppingRows } from '@/lib/meal-engine';

type View = "plan" | "shopping" | "map" | "recipes";
type Flight = {key:string; controller:AbortController};
type PlaceSearch = {scope:object; keyword:string; places:MapPlace[]; error:string};
type Config = {deepseek:boolean;qwen:boolean;amap:boolean;googleServer?:boolean;embedKey?:string};
const regions:Record<string,string>={CN:'中国大陆',HK:'中国香港',MO:'中国澳门',TW:'中国台湾',MY:'马来西亚',SG:'新加坡',GB:'英国',US:'美国',JP:'日本',AU:'澳大利亚'};
type Provider = "deepseek" | "qwen";
type SettingsTab = "appearance" | "ai" | "map" | "data";
const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [{id:"appearance",label:"外观"},{id:"ai",label:"AI 规划"},{id:"map",label:"高德地图"},{id:"data",label:"计划备份"}];
const DEFAULTS: Preferences = { people:2, days:3, meals:["晚餐"], diet:"balanced", avoid:[], maxMinutes:30, budget:120 };
const CATEGORIES = ["蔬菜水果","肉蛋水产","主食杂粮","豆奶制品","调味配料"];
const MEALS = ["早餐","午餐","晚餐"];
const DIETS = [{id:"balanced",name:"家常均衡",Icon:CookingPot},{id:"protein",name:"高蛋白",Icon:Egg},{id:"vegetarian",name:"素食",Icon:Leaf},{id:"quick",name:"快捷省时",Icon:Timer}];
const NAV = [{id:"plan" as View,label:"计划",Icon:CalendarDays},{id:"shopping" as View,label:"清单",Icon:ShoppingBasket},{id:"map" as View,label:"采购",Icon:MapPin},{id:"recipes" as View,label:"食谱",Icon:BookOpen}];
const STORAGE = "shike.workspace.v1";
const PERSONAL_RECIPES = "个人菜谱";
function offlineGuest(){try{return !navigator.onLine&&!sessionStorage.getItem('shike.session-known');}catch{return false;}}

function download(name:string,content:string,type="text/plain;charset=utf-8") { const u=URL.createObjectURL(new Blob([content],{type})); const a=document.createElement("a"); a.href=u; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(u),1000); }
class SharedLoginRequired extends Error {}
const errorText=(data:unknown,fallback:string)=>data&&typeof data==='object'&&'error' in data&&typeof data.error==='string'?data.error:fallback;
function isProfile(data:unknown):data is ProfileData{return !!data&&typeof data==='object'&&'nickname' in data&&typeof data.nickname==='string'&&'dietary' in data&&'fitness' in data&&'history' in data&&Array.isArray(data.history);}
function accountFetch(path:string,init:RequestInit,member?:string|null){
  if(!member)return fetch(path,init);
  const headers=new Headers(init.headers);headers.set('X-Shike-Expected-Account',member);
  return fetch(path,{...init,headers,mode:'same-origin',redirect:'error'});
}
async function post<T>(path:string,body:unknown,signal=AbortSignal.timeout(70000),credentials:RequestCredentials='same-origin',member?:string|null):Promise<T> {
  try{const r=await accountFetch(path,{method:'POST',credentials,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal},member);const d=await r.json().catch(()=>null);
    if(r.status===401&&d&&typeof d==='object'&&'code' in d&&d.code==='AUTH_REQUIRED')throw new SharedLoginRequired('登录状态无效，请重新登录。');
    if(!r.ok)throw new Error(errorText(d,'请求失败，请重试。'));return d as T;
  }finally{if(member&&(path==='/api/plan'||path==='/api/fitness'))refreshMembership(member);}
}
function dateLabel(start:string,day:number) { const d=new Date(`${start}T12:00:00`); d.setDate(d.getDate()+day); return Number.isNaN(d.valueOf()) ? `第 ${day+1} 天` : d.toLocaleDateString("zh-CN",{month:"numeric",day:"numeric",weekday:"short"}); }
function today() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
// Earlier workspaces and backups can contain recipes with up to 100 ingredients.
function safeRecipe(r:unknown):r is Recipe { if(!r||typeof r!=="object")return false;const v=r as Recipe;return typeof v.id==="string"&&typeof v.title==="string"&&typeof v.description==="string"&&Number.isFinite(v.servings)&&v.servings>0&&Number.isFinite(v.minutes)&&Array.isArray(v.tags)&&v.tags.every(t=>typeof t==="string")&&Array.isArray(v.steps)&&v.steps.every(t=>typeof t==="string")&&Array.isArray(v.ingredients)&&v.ingredients.length>0&&v.ingredients.length<=100&&v.ingredients.every(i=>typeof i.name==="string"&&typeof i.unit==="string"&&typeof i.category==="string"&&Number.isFinite(i.quantity)&&i.quantity>=0); }
function completeMenu(slots:MealSlot[],p:Preferences){return Array.isArray(slots)&&slots.length===p.days*p.meals.length&&slots.every(s=>s&&typeof s.id==='string'&&s.id&&Number.isInteger(s.day)&&s.day>=0&&s.day<p.days&&p.meals.includes(s.meal)&&safeRecipe(s.recipe))&&new Set(slots.map(s=>s.id)).size===slots.length&&new Set(slots.map(s=>`${s.day}:${s.meal}`)).size===slots.length}
function sameInputs(a:FitnessProfile,b:FitnessProfile){const ordered=(value:FitnessProfile)=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);return ordered(a)===ordered(b)}

// Keep the original recipe in storage and backups, including its provenance.
function recipePresentation(recipe: Recipe): Recipe {
  if (recipe.source !== "Mealie 导入") return recipe;
  return {
    ...recipe,
    source: PERSONAL_RECIPES,
    description: recipe.description === "从 Mealie 导入的个人菜谱。" ? "" : recipe.description,
    tags: recipe.tags.filter(tag => tag !== "已导入"),
    steps: recipe.steps.map(step => step === "这份菜谱没有导出烹饪步骤，请参考原始菜谱。" ? "这份菜谱未记录做法。" : step),
  };
}

function MapDisclosure({src,label,open,setOpen,children}:{src:string;label:string;open:boolean;setOpen:(open:boolean)=>void;children?:ReactNode}) {
  const [full,setFull]=useState(false);
  const frame=<div className="map-frame"><iframe title={`${label}附近门店`} src={src} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>;
  return <div className="map-disclosure"><button className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}><MapPin size={17}/>{open?'收起地图':'查看嵌入地图'}</button>
    {open&&<>{children}<button className="subtle" onClick={()=>setFull(true)}>全屏查看地图</button>{full?<ShikeDialog className="map-fullscreen" titleId="map-full-title" onDismiss={()=>setFull(false)}><div className="modal-heading"><h2 id="map-full-title">{label}</h2><button className="secondary" onClick={()=>setFull(false)}>退出全屏</button></div>{frame}</ShikeDialog>:frame}</>}
  </div>;
}

type Resume = {p:Preferences; note:string; fitness?:FitnessProfile};
function softPrompt(s:DietaryProfile['soft']) {
  return ([['喜欢',s.liked],['不喜欢',s.disliked],['已有食材',s.pantry],['菜系',s.cuisines],['设备',s.equipment],['做法',s.methods],['口味',s.flavors],['厨艺',[s.skill]]] as [string,string[]][]).filter(([,v])=>v.some(Boolean)).map(([k,v])=>`${k}：${v.join('、')}`).join('；');
}
type WorkspaceActions = {settings:()=>void; resume:(input:Resume)=>void};
export default function ShikeApp() {
  const [member,setMember]=useState<string|null|undefined>(undefined), identity=useRef<string|null|undefined>(undefined);
  const epoch=useRef(0),[version,setVersion]=useState(0);
  const current=useCallback(()=>identity.current===member&&epoch.current===version,[member,version]);
  const [profile,setProfile]=useState<ProfileData|null>(null), revision=useRef(0);
  const [profileError,setProfileError]=useState(''), [reload,setReload]=useState(0);
  const [accountRetry,setAccountRetry]=useState<AccountRetry|null>(null), [accountKey,setAccountKey]=useState(0);
  const [message,notify]=useState(''), actions=useRef<WorkspaceActions>(null);
  const [view,setView]=useState<View>('plan');
  const onMemberChange=useCallback((id:string|null)=>{
    if(identity.current===id)return;
    if(identity.current)setAccountRetry(null);
    try{if(id)sessionStorage.setItem('shike.session-known','1');else sessionStorage.removeItem('shike.session-known');}catch{}
    setVersion(++epoch.current);
    identity.current=id; revision.current++; setMember(id);setProfile(null);setProfileError('');notify('');
  },[]);
  const expire=useCallback(()=>{onMemberChange(null);setAccountKey(n=>n+1);notify('登录已过期，账户草稿已清除。');},[onMemberChange]);
  const onProfileChange=useCallback((data:ProfileData)=>{if(identity.current===member&&member){revision.current++;setVersion(++epoch.current);setProfile(data);setProfileError('');}},[member]);
  useEffect(()=>{
    if(!member)return;
    const request=new AbortController(), token=revision.current;
    const current=()=>!request.signal.aborted&&identity.current===member&&revision.current===token;
    void (async()=>{try{
      const r=await accountFetch('/api/profile',{cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])},member);
      if(!current())return;if(r.status===401){expire();return;}if(!r.ok)throw Error();
      const data:unknown=await r.json();if(!isProfile(data))throw Error();if(current())onProfileChange(data);
    }catch{if(current())setProfileError('无法读取账户偏好，暂不能规划。');}})();
    return ()=>request.abort();
  },[member,reload,expire,onProfileChange]);
  useEffect(()=>{if(message){const t=setTimeout(()=>notify(''),4500);return()=>clearTimeout(t);}},[message]);
  const requireLogin=(label:string,input:Resume)=>{if(member){expire();return;}setAccountRetry({label,run:()=>actions.current?.resume(input)});setAccountKey(n=>n+1);};
  function navigate(v:View){window.location.hash=v;setView(v);window.scrollTo({top:0});}
  function openDietLog(){navigate('plan');requestAnimationFrame(()=>{const entry=document.getElementById('diet-log-entry');if(entry?.getAttribute('aria-expanded')==='false')entry.click();entry?.focus();entry?.scrollIntoView({block:'start'});});}
  return <><header className="topbar"><div className="topbar-inner">
    <a className="skip-link" href="#workspace">跳到主要内容</a>
    <button className="brand" onClick={()=>navigate('plan')} aria-label="食刻首页"><Image src="/favicon.svg" width={34} height={34} alt="" unoptimized/><span className="wordmark">食刻 <small>SHIKE</small></span></button>
    <nav className="desktop-nav" aria-label="主要导航"><button onClick={()=>{navigate('plan');requestAnimationFrame(()=>{const b=document.getElementById('fit-entry');if(b?.getAttribute('aria-expanded')==='false')b.click();b?.focus();b?.scrollIntoView({block:'start'})})}}><Sparkles size={18}/>健身饮食</button>{NAV.map(({id,label,Icon})=><button key={id} onClick={()=>navigate(id)} aria-current={view===id?'page':undefined}><Icon size={18}/>{label}</button>)}</nav>
    <div style={{display:'flex',alignItems:'center',gap:8}}><AccountEntry key={accountKey} retry={accountRetry} clearRetry={()=>setAccountRetry(null)} notify={notify} onMemberChange={onMemberChange} profile={profile} onProfileChange={onProfileChange} onDietLog={openDietLog}/><button className="icon-button settings-trigger" onClick={()=>actions.current?.settings()} aria-label="设置"><Settings2 size={22}/></button></div>
  </div></header>{message&&<div className="toast" role="status">{message}</div>}{profileError&&<p role="alert">{profileError}<button onClick={()=>setReload(n=>n+1)}>重试</button></p>}
  <Workspace key={member?`account:${member}`:'guest'} member={member} profile={profile} current={current} actions={actions} requireLogin={requireLogin} expire={expire} onProfileChange={onProfileChange} view={view} setView={setView}/></>;
}

function Workspace({member,profile,current,actions,requireLogin,expire,onProfileChange,view,setView}:{member:string|null|undefined; profile:ProfileData|null;current:()=>boolean;actions:Ref<WorkspaceActions>;requireLogin:(label:string,input:Resume)=>void;expire:()=>void;onProfileChange:(data:ProfileData)=>void;view:View;setView:(v:View)=>void}) {
  const [sharing,setSharing]=useState<"plan"|"favorites"|Recipe|null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/recipe-offline-sw.js").catch(() => {});
  }, []);
  const accountReady=!member||!!profile;
  const [saving,setSaving]=useState(false);
  const initialNote=profile?.dietary?softPrompt(profile.dietary.soft):'';
  const fitKey=JSON.stringify([profile?.dietary,profile?.fitness,profile?.fitnessDefaults]);
  const [fitSeed,setFitSeed]=useState({key:fitKey,version:0});
  const nextCycleRef=useRef<((days:number,end:string)=>void)|null>(null);
  if(fitKey!==fitSeed.key)setFitSeed({key:fitKey,version:fitSeed.version+1});
  const defaultsKey=JSON.stringify(profile?.dietary?.defaults??null);
  const [lastDefaults,setLastDefaults]=useState(defaultsKey);
  const [preferences,setPreferences]=useState<Preferences>(DEFAULTS);
  const [draft,setDraft]=useState<Preferences>(DEFAULTS);
  const [avoidText,setAvoidText]=useState("");
  if(defaultsKey!==lastDefaults){setLastDefaults(defaultsKey);const prefs=profile?.dietary?.defaults??DEFAULTS;setDraft(prefs);setAvoidText(prefs.avoid.join('、'));}
  const [slots,writeSlots]=useState<MealSlot[]>(()=>member?[]:generatePlan(DEFAULTS));
  const [weeklyReport,setWeeklyReport]=useState<WeeklyReport|null>(null),[menuRevision,bumpMenu]=useState(0);
  function setSlots(next:MealSlot[]){writeSlots(next);setWeeklyReport(null);bumpMenu(n=>n+1)}
  const [startDate,setStartDate]=useState("");
  const [checked,setChecked]=useState<string[]>([]);
  const [extras,setExtras]=useState<ShoppingItem[]>([]);
  const [customRecipes,setCustomRecipes]=useState<Recipe[]>([]);
  const [planSource,setPlanSource]=useState("本地菜谱规划");
  const [explanation,setExplanation]=useState("");
  const [ready,setReady]=useState(false);
  const [saveFailed,setSaveFailed]=useState(false);
  const [toast,setToast]=useState("");
  const [error,setError]=useState("");
  const [aiError,setAiError]=useState("");
  const [planning,setPlanning]=useState<'local'|'daily'|'fitness'|null>(null);
  const [fitnessError,setFitnessError]=useState("");
  const [fitnessApplied,setFitnessApplied]=useState<FitnessPlan|null>(null);
  const [reports,setReports]=useState<Reports>({});
  const profileRef=useRef<FitnessProfile|null>(null), fitAbort=useRef<AbortController|null>(null);
  const [historyOpen,setHistoryOpen]=useState(false),[sync,setSync]=useState<SyncState>('idle');
  const [active,setActive]=useState<{track:Track;source:Source}|null>(null);
  const latestCurrent=useRef(current),journal=useRef<Journal|null>(null);
  useEffect(()=>{latestCurrent.current=current;},[current]);
  useEffect(()=>{if(!member)return;let live=true;journal.current=new Journal(member,()=>live&&latestCurrent.current(),setSync);return()=>{live=false;journal.current=null}},[member]);
  const knownNutrition=profile?.current;
  function beginHistory(title:string,source:Source,id?:string){if(member&&current())setActive({track:newTrack(title,id),source})}
  useEffect(()=>{if(!active||!journal||!current()||!slots.length||!startDate)return;
    journal.current?.append(active.track,{...active.source,preferences,slots,startDate,checked,extras,explanation,mode:fitnessApplied?'fitness':'ordinary',...(fitnessApplied?{fitnessPlan:fitnessApplied,reports:Object.fromEntries(slots.map(s=>[s.recipe.id,reports[s.recipe.id]])),...(weeklyReport?{weeklyReport}:{})}:{})});
  },[active,journal,current,preferences,slots,startDate,checked,extras,explanation,fitnessApplied,reports,weeklyReport]);
  function swapped(before:Recipe|undefined,after:Recipe|undefined){if(!member||!current()||!before||!after)return;const kept=new Set(after.ingredients.map(i=>i.name.trim()));const removed=before.ingredients.find(i=>i.name.trim()&&!kept.has(i.name.trim()));if(removed)void signalReplacement(member,removed.name).catch(()=>{});}
  function manualOrdinary(){setActive(a=>a?{track:a.track,source:{method:'manual'}}:null)}
  const [locating,setLocating]=useState(false);
  const [geocoding,setGeocoding]=useState(false);
  const [settings,setSettings]=useState(false);
  const [settingsTab,setSettingsTab]=useState<SettingsTab>("ai");
  const [preferencesOpen,setPreferencesOpen]=useState(false);
  const [config,setConfig]=useState<Config>({deepseek:false,qwen:false,amap:false});
  const [provider,setProvider]=useState<Provider>("deepseek");
  const [configReady,setConfigReady]=useState(false);
  const [aiUsage,setAiUsage]=useState<TokenUsage|null>(null);
  const [apiKey,setApiKey]=useState("");
  const [amapKey,setAmapKey]=useState("");
  const [amapKeyDraft,setAmapKeyDraft]=useState("");
  const [prompt,setPrompt]=useState(initialNote);
  const [lastNote,setLastNote]=useState(initialNote);
  if(lastNote!==initialNote){setLastNote(initialNote);setPrompt(initialNote);}
  const [detail,setDetail]=useState<Recipe|null>(null);
  const [targetSlot,setTargetSlot]=useState("");
  const [location,setLocation]=useState<PurchaseLocation|null>(null);
  const [mapDraft,setMapDraft]=useState<MapMode|null>(null);
  const [mapSaving,setMapSaving]=useState(false);
  // Workspace is keyed by account identity. A fresh account never inherits the guest draft.
  const mode=mapDraft??(member?mapMode(profile?.mapMode):'auto');
  const [country,setCountry]=useState('');
  const procurementHeading=useRef<HTMLHeadingElement>(null);
  const [directoryIntent,setDirectoryIntent]=useState('');
  const [manualSystem,setManualSystem]=useState<CoordinateSystem>('WGS84');
  const [locationOpen,setLocationOpen]=useState(false);
  const [manualName,setManualName]=useState("");
  const [manualLng,setManualLng]=useState("");
  const [manualLat,setManualLat]=useState("");
  const [draftKeyword,setKeywordInput]=useState<string|null>(null);
  const [submitted,setKeyword]=useState<string|null>(null);
  const [requestedRadius,setRadius]=useState(3000);
  const [placeResult,setPlaceResult]=useState<PlaceSearch|null>(null);
  const searchFlight=useRef<Flight|null>(null), geoFlight=useRef<Flight|null>(null), gpsEpoch=useRef(0);
  const [searching,setSearching]=useState(false);
  const [selectedPlace,setSelectedPlace]=useState<MapPlace>();
  const [embedRadius,setEmbedRadius]=useState(3000);
  const [embedOpen,setEmbedOpen]=useState(false);
  const [routeMode,setRouteMode]=useState<'walk'|'car'|'bus'|'ride'>('walk');
  const [address,setAddress]=useState("");
  const [geoCandidates,setGeoCandidates]=useState<MapCandidate[]>([]);
  const [recipeSearch,setRecipeSearch]=useState("");
  const [recipeFilter,setRecipeFilter]=useState("全部");
  const [showPurchased,setShowPurchased]=useState(true);
  const [purchaseNotice,setPurchaseNotice]=useState("");
  const [resetSnapshot,setResetSnapshot]=useState<string[] | null>(null);
  const [addItemOpen,setAddItemOpen]=useState(false);
  const [itemName,setItemName]=useState("");
  const [itemQty,setItemQty]=useState("1");
  const [itemUnit,setItemUnit]=useState("份");
  const backupInput=useRef<HTMLInputElement>(null);
  const seed=useRef(0);
  const isAiPlan = planSource.startsWith("AI 规划") || planSource.startsWith("AI 健身规划");
  const menuHeading=useRef<HTMLHeadingElement>(null);
  const externalSearch=useRef<HTMLAnchorElement>(null);
  const checkedRef=useRef(checked);
  const hasAmap=!!amapKey.trim()||config.amap;
  const mapId=useMemo(()=>resolveMap(mode,country,location),[mode,country,location]);
  const mapPost=useCallback(<T,>(path:string,body:Record<string,unknown>,signal?:AbortSignal)=>post<T>(path,body,signal,'same-origin',member),[member]);
  const service=useMemo(()=>mapId==='amap'?amapProvider(mapPost,amapKey,hasAmap):mapId==='google'?configuredGoogleProvider(mapPost,!!config.googleServer,config.embedKey||''):null,[mapId,mapPost,amapKey,hasAmap,config.googleServer,config.embedKey]);
  const procurement=procurementAdapter({selectedCountry:country,addressCountry:location?.country},mapId==='amap');
  const defaultKeyword=procurement.defaultKeyword;
  const radii=procurement.id==='malaysia'&&mapId==='google'?[3000,5000,10000,20000]:[1000,2000,3000,5000,10000];
  const radius=radii.includes(requestedRadius)?requestedRadius:3000;
  const keywordInput=draftKeyword??defaultKeyword, keyword=submitted??defaultKeyword;
  const compatible=!!location&&validCoordinate(location.lng,location.lat)&&((mapId==='amap'&&location.source!=='Google Geocoding')||(mapId==='google'&&location.coordinateSystem==='WGS84'));
  const mapLabel=mapId==='amap'?'高德地图':'Google Maps';
  const scope=useMemo(()=>({service,location,mode,country,current}),[service,location,mode,country,current]);
  const placeSearch=placeResult?.scope===scope?placeResult:null;
  const externalUrl=location&&compatible&&service?service.externalSearch(location,keywordInput.trim()||defaultKeyword):mapId==='google'?'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:[keywordInput.trim()||defaultKeyword,regions[country]].filter(Boolean).join(' ')}):'';
  const managedModel = config[provider];
  const hasAI = managedModel || !!apiKey.trim();
  const recipes=useMemo(()=>[...RECIPES,...customRecipes],[customRecipes]);
  const plannedIngredients=useMemo(()=>aggregateIngredients(slots,preferences.people),[slots,preferences.people]);
  const sourceRows=useMemo(()=>[...plannedIngredients,...extras],[plannedIngredients,extras]);
  const extraIds=useMemo(()=>new Set(extras.map(i=>i.id)),[extras]);
  const menuDays = Array.from(new Set(slots.map(slot => slot.day))).sort((a,b) => a-b);
  const orderedSlots = [...slots].sort((a,b) => a.day-b.day || MEALS.indexOf(a.meal)-MEALS.indexOf(b.meal));
  const checkedSet=useMemo(()=>new Set(checked),[checked]);
  const ingredients=useMemo(()=>groupShoppingRows(sourceRows,checkedSet),[sourceRows,checkedSet]);
  const completed=ingredients.filter(i=>checkedSet.has(i.id)).length;
  const remaining=ingredients.length-completed;
  const suggestions=useMemo(()=>{
    const items=ingredients.filter(i=>!checkedSet.has(i.id));
    return procurement.suggestions(items,draftKeyword??'');
  },[ingredients,checkedSet,procurement,draftKeyword]);
  const recipeFilters = ["全部", "中式", "早餐", "家常", "高蛋白", "素食", "快手", ...(customRecipes.length ? [PERSONAL_RECIPES] : [])];
  const activeRecipeFilter = recipeFilters.includes(recipeFilter) ? recipeFilter : "全部";
  const matchingRecipes = recipes.filter(recipe => {
    const matchesFilter = activeRecipeFilter === "全部" || (activeRecipeFilter === PERSONAL_RECIPES
      ? customRecipes.includes(recipe)
      : recipe.tags.includes(activeRecipeFilter));
    return matchesFilter && (!recipeSearch || [recipe.title, recipePresentation(recipe).description, ...recipe.ingredients.map(item => item.name)].join(" ").includes(recipeSearch));
  });
  const detailPresentation = detail && recipePresentation(detail);

  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      setStartDate(today());
      if(!member)try { setMapDraft(mapMode(localStorage.getItem(mapPreferenceKey))); } catch { /* Session-only preference. */ }
      if(!member){
      try { const raw=localStorage.getItem(STORAGE); if(raw){ const s=JSON.parse(raw);if(s.version===1&&s.preferences&&Array.isArray(s.slots)&&s.slots.length>0&&s.slots.length<=21&&s.slots.every((slot:MealSlot)=>safeRecipe(slot.recipe)&&Number.isInteger(slot.day)&&slot.day>=0&&slot.day<7&&["早餐","午餐","晚餐"].includes(slot.meal))){validatePreferences(s.preferences);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setChecked(Array.isArray(s.checked)?s.checked.filter((x:unknown)=>typeof x==="string"):[]);if(Array.isArray(s.extras))setExtras(s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&Number.isFinite(i.quantity)&&i.quantity>0&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)).slice(0,100));if(Array.isArray(s.customRecipes))setCustomRecipes(s.customRecipes.filter(safeRecipe).slice(0,120));if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);if(typeof s.planSource==="string")setPlanSource(s.planSource);if(typeof s.explanation==="string")setExplanation(s.explanation);}} } catch { setToast("未能恢复上次计划，已打开新的用餐计划。"); }
      }
      setReady(true);
    },0);
    const request=new AbortController();
    fetch("/api/config",{signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)])}).then(r=>r.ok?r.json():null).then(d=>{
      if (!d||typeof d!=="object") return;
      const c=d as Record<string,unknown>;
      const google=c.googleMaps as {serverConfigured?:unknown;embedConfigured?:unknown;publicEmbedKey?:unknown}|undefined;
      const next={deepseek:c.deepseek===true,qwen:c.qwen===true,amap:c.amap===true,googleServer:google?.serverConfigured===true,embedKey:google?.embedConfigured===true&&typeof google.publicEmbedKey==='string'?google.publicEmbedKey:''};
      setConfig(next);
      if(!next.deepseek&&next.qwen)setProvider("qwen");
    }).catch(()=>{}).finally(()=>{if(!request.signal.aborted)setConfigReady(true);});
    return()=>{window.clearTimeout(timer);request.abort();};
  },[member]);
  useEffect(()=>{checkedRef.current=checked;},[checked]);
  useEffect(()=>{
    if (!ready||member||(member===undefined&&!offlineGuest())||!current()) return;
    let failed = false;
    try { localStorage.setItem(STORAGE,JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation})); }
    catch { failed = true; }
    const timer = window.setTimeout(() => setSaveFailed(failed), 0);
    return () => window.clearTimeout(timer);
  },[ready,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation,member,current]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),4200);return()=>clearTimeout(t);},[toast]);
  useEffect(() => {
    const updateView = () => {
      const hash = window.location.hash.slice(1);
      setView(NAV.find(item => item.id === hash)?.id ?? "plan");
      setError("");
    };
    updateView();
    window.addEventListener("hashchange", updateView);
    return () => window.removeEventListener("hashchange", updateView);
  }, [setView]);

  function clearSearch(){searchFlight.current?.controller.abort();searchFlight.current=null;setSearching(false);setPlaceResult(null);setSelectedPlace(undefined);setEmbedOpen(false);}
  function clearGeo(){geoFlight.current?.controller.abort();geoFlight.current=null;setGeocoding(false);setGeoCandidates([]);}
  useEffect(()=>()=>{
    searchFlight.current?.controller.abort();searchFlight.current=null;
    geoFlight.current?.controller.abort();geoFlight.current=null;
    gpsEpoch.current++;
  },[scope,view]);
  const [mapSession,setMapSession]=useState({scope,view,mapId});
  if(mapSession.scope!==scope||mapSession.view!==view){
    setMapSession({scope,view,mapId});setSearching(false);setGeocoding(false);setLocating(false);setGeoCandidates([]);setSelectedPlace(undefined);setEmbedOpen(false);
    if(mapSession.mapId!==mapId){setKeywordInput(null);setKeyword(null);setRouteMode('walk');setAddress('');}
  }
  function navigate(next: View) {
    if(next!=='map')setDirectoryIntent('');
    if (view !== next) window.history.pushState(null, "", `#${next}`);
    setView(next);
    setError("");
    window.scrollTo({ top: 0 });
  }

  async function searchFor(value:string){
    const query=value.trim()||defaultKeyword, key=JSON.stringify([query,radius]);
    if(searchFlight.current?.key===key)return;
    clearSearch();setKeywordInput(query);setKeyword(query);
    if(!service?.nearby||!location||!compatible||!current())return;
    const controller=new AbortController(); searchFlight.current={key,controller};setSearching(true);
    const live=()=>current()&&searchFlight.current?.controller===controller;
    try{const places=await service.nearby(location,query,radius,AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));
      if(live())setPlaceResult({scope,keyword:query,places:places.filter(p=>p?.provider===mapId&&p.id&&p.name&&validCoordinate(p.longitude,p.latitude)),error:''});
    }catch(e){if(live())setPlaceResult({scope,keyword:query,places:[],error:e instanceof TypeError||e instanceof DOMException?'暂时无法查询门店，可在外部地图继续搜索。':(e as Error).message});}
    finally{if(live()){searchFlight.current=null;setSearching(false);}}
  }
  function openSettings(tab: SettingsTab = "data"){setAmapKeyDraft(amapKey);setSettingsTab(tab);setSettings(true);setError("");}
  function getPrefs(){return {...draft,avoid:avoidText.split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean).slice(0,20)};}
  function updatePurchases(next: MealSlot[], people: number, message: string) {
    const nextIngredients=[...aggregateIngredients(next,people),...extras];
    const { increased, removed } = reconcileShoppingChecks(sourceRows, nextIngredients, checkedRef.current);
    setChecked(current => reconcileShoppingChecks(sourceRows, nextIngredients, current).retained);
    setResetSnapshot(null);
    const changes = [increased ? "有 " + increased + " 项已购食材用量增加，请重新确认。" : "", removed ? "已从清单移出 " + removed + " 项不再需要的已购食材。" : ""].join("");
    setPurchaseNotice(changes);
    setToast(message + changes);
  }
  function showMenu() {
    menuHeading.current?.focus({preventScroll:true});
    menuHeading.current?.scrollIntoView({block:"start"});
  }
  function chooseMapMode(value:string){
    const selected=mapMode(value);
    setMapDraft(selected);
    if(!member)try{localStorage.setItem(mapPreferenceKey,selected);}catch{setToast('地图偏好仅在本次会话生效。');}
  }
  async function saveMapMode(){
    if(!member||!profile||mapSaving||!current())return;
    setMapSaving(true);
    try{
      const response=await accountFetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-Shike-Profile-Version':profile.updatedAt??'empty'},body:JSON.stringify({mapMode:mode}),signal:AbortSignal.timeout(12000)},member);
      if(!current())return;
      if(response.status===401){expire();return;}
      if(response.status===409){setError('账户档案已更改。请刷新页面，确认地图服务后再保存。');return;}
      const data:unknown=await response.json();
      if(!response.ok||!isProfile(data))throw new Error('未能保存地图偏好，请重试。');
      if(current()){setMapDraft(null);onProfileChange(data);setToast('已保存地图服务偏好到当前账户。');}
    }catch{if(current())setError('未能保存地图偏好，请重试。');}finally{setMapSaving(false);}
  }
  async function saveDefaults(p:Preferences,softPatch?:Partial<DietaryProfile['soft']>) {
    if(!member||!profile||saving||!current())return;
    setSaving(true);
    try {
      validatePreferences(p);
      const response=await accountFetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({defaults:p,softPatch}),signal:AbortSignal.timeout(12000)},member);
      if(!current())return;if(response.status===401){expire();return;}
      const data:unknown=await response.json();if(!current())return;if(!response.ok||!isProfile(data))throw Error(errorText(data,'未能保存默认偏好。'));
      if(softPatch&&JSON.stringify([profile.fitness,profile.fitnessDefaults])===JSON.stringify([data.fitness,data.fitnessDefaults]))setFitSeed(old=>({...old,key:JSON.stringify([data.dietary,data.fitness,data.fitnessDefaults])}));
      onProfileChange(data);setToast('默认偏好已保存，硬性限制未更改。');
    }catch(e){if(current())setToast((e as Error).message||'未能保存默认偏好。');}finally{setSaving(false);}
  }
  function chooseLocal(p:Preferences,build:(pool:Recipe[],seed:number)=>MealSlot[]){
    const pool=member?recipes.filter(r=>recipeAllowedByProfile(r,p,profile?.dietary??null)):recipes;
    const first=build(pool,++seed.current), soft=profile?.dietary?.soft;
    if(!soft)return first;
    const likes=[...soft.liked,...soft.pantry,...soft.cuisines,...soft.flavors,...soft.methods,...soft.equipment];
    const score=(menu:MealSlot[])=>menu.reduce((total,{recipe:r})=>{const text=[r.title,...r.tags,...r.steps,...r.ingredients.map(i=>i.name)].join(' ');return total+likes.filter(v=>text.includes(v)).length-soft.disliked.filter(v=>text.includes(v)).length;},0);
    let best=first,rank=score(best);for(let i=0;i<5;i++){const alt=build(pool,++seed.current),n=score(alt);if(n>rank){best=alt;rank=n;}}return best;
  }
  async function checkLocal(p:Preferences,next:MealSlot[]){
    if(!current())return false;
    if(member===null)return true;
    if(member===undefined){if(offlineGuest())return true;throw Error('暂不能确认登录状态，请稍后重试。');}
    const r=await accountFetch('/api/profile/check-recipes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preferences:p,recipes:next.map(s=>s.recipe)}),signal:AbortSignal.timeout(12000)},member);
    if(!current())return false;if(r.status===401&&member){expire();return false;}
    const d:unknown=await r.json().catch(()=>null);if(!r.ok||!d||typeof d!=='object'||!('ok' in d)||d.ok!==true)throw Error(errorText(d,'未能核验账户饮食限制，原菜单未更改。'));return current();
  }
  async function generate(input?:Preferences){if(!accountReady||planning)return;try{setPlanning('local');const p=input??getPrefs();const result=chooseLocal(p,(pool,s)=>generatePlan(p,pool,s));if(!await checkLocal(p,result))return;beginHistory(`${startDate} 日常菜单`,{method:'local'});updatePurchases(result,p.people,'用餐计划已更新，食材清单已同步。');setSlots(result);setFitnessApplied(null);setPreferences(p);setPlanSource('本地菜谱规划');setExplanation('');setAiUsage(null);setError('');setAiError('');showMenu();}catch(e){setError((e as Error).message);}finally{setPlanning(null);}}
  async function generateAI(input?:Resume) {
    if (planning||!current()||member===undefined) return;
    setAiError("");
    if (!hasAI) {
      openSettings("ai");
      setToast("先连接你的模型，就能按自然语言定制计划。");
      return;
    }
    setPlanning("daily");
    setError("");
    try {
      const p = input?.p??getPrefs();
      const planId=member?crypto.randomUUID():undefined;
      const connection = { provider, ...(apiKey.trim() ? { apiKey:apiKey.trim() } : {}) };
      const result = await post<{ slots: MealSlot[]; model: string; explanation: string; usage: TokenUsage | null; usageId?:string }>("/api/plan", {
        planId,requestId:globalThis.crypto?.randomUUID?.(),preferences: p, prompt:input?.note??prompt, ...connection,
      },undefined,member?'same-origin':'omit',member);
      if(!current())return;
      if (!completeMenu(result.slots,p)) {
        throw new Error("收到的方案不完整，请重试。");
      }
      beginHistory(`${startDate} AI 菜单`,{method:'ai',model:result.model,usageId:result.usageId},planId);
      setSlots(result.slots);
      setFitnessApplied(null);
      setPreferences(p);
      updatePurchases(result.slots,p.people,"AI 计划已生成，采购清单已同步。");
      setPlanSource(`AI 规划 · ${result.model}`);
      setExplanation(result.explanation);
      setAiUsage(result.usage ?? null);
      showMenu();
    } catch (error) {
      if(!current())return;
      if(error instanceof SharedLoginRequired){requireLogin('用餐计划',input??{p:getPrefs(),note:prompt});return;}
      if (error instanceof Error && error.name === "TimeoutError") {
        setAiError("模型请求超时，请减少天数后重试。");
      } else if (error instanceof Error && !(error instanceof TypeError)) {
        setAiError(error.message);
      } else {
        setAiError("暂时无法连接用餐规划服务，请稍后重试。");
      }
    } finally {
      setPlanning(null);
    }
  }
  async function confirmWeeklySave(track:Track,snapshot:Saved['snapshot'],signal?:AbortSignal){
    if(!member||!current()||signal?.aborted)return false;
    const saved=await historyRequest<{id:string;version:number}>(member,'',{action:'save',id:track.id,title:track.title,expectedVersion:0,snapshot});
    if(signal?.aborted||!current())return false;
    if(saved.id!==track.id||saved.version!==1)throw Error('未收到保存确认，原餐单未更改。');
    track.version=1;track.last=JSON.stringify(snapshot);return true;
  }
  async function applyWeekly(r:WeeklyResult,p:Preferences,f:FitnessProfile,id:string,signal:AbortSignal){
    if(!member||!current()||planning||p.people!==1||p.days!==7)throw Error('当前无法应用，请重试。');
    const source:Source={method:'fitness',nutritionSnapshotId:knownNutrition&&sameInputs(f,knownNutrition.input)?knownNutrition.id:undefined};
    const track=newTrack(`${f.startDate} 七天优化菜单`,id);
    const snapshot:Saved['snapshot']={...source,preferences:p,slots:r.slots,startDate:f.startDate,checked:reconcileShoppingChecks(plannedIngredients,aggregateIngredients(r.slots,1),checkedRef.current).retained,extras,explanation:'',mode:'fitness',fitnessPlan:r.fitnessPlan,reports:r.nutritionReports,weeklyReport:r.weeklyReport};
    // The conditional history transaction is confirmation. Do not replace meals or shopping on a rejected/failed save.
    if(!await confirmWeeklySave(track,snapshot,signal)||signal.aborted||!current())return;
    setActive({source,track});setSync('synced');
    updatePurchases(r.slots,1,'已应用七天优化餐单，采购清单已同步。');setSlots(r.slots);setWeeklyReport(r.weeklyReport);
    setPreferences(p);setDraft(p);setAvoidText(p.avoid.join('、'));setStartDate(f.startDate);profileRef.current=f;setReports(r.nutritionReports);setFitnessApplied(r.fitnessPlan);
    setPlanSource('健身规划 · 七天联合优化');setError('');setExplanation('');setAiUsage(null);showMenu();
  }
  async function generateFitnessAI(p: Preferences, profile: FitnessProfile, note:string,localOnly=false) {
    if (planning||!current()||member===undefined) return;
    setFitnessError("");
    setError("");
    const abort=new AbortController(); fitAbort.current=abort;
    const timer=setTimeout(()=>abort.abort(new DOMException('Timeout','TimeoutError')),70000);
    setPlanning("fitness");
    try {
      const planId=member?crypto.randomUUID():undefined;
      const connection = { provider, ...(apiKey.trim() ? { apiKey:apiKey.trim() } : {}) };
      const result = await post<{slots:MealSlot[];model:string;source:string;explanation:string;usage:TokenUsage|null;usageId?:string;fitnessPlan:FitnessPlan;nutritionReports:Reports}>(
        "/api/plan", {planId,requestId:globalThis.crypto?.randomUUID?.(),preferences:p,fitness:profile,prompt:note,localOnly:localOnly||!hasAI,...connection},abort.signal,member?'same-origin':'omit',member,
      );
      if(!current())return;
      if (abort.signal.aborted)throw abort.signal.reason;
      if (!completeMenu(result.slots,p) ||
          !result.slots.every(slot=>safeRecipe(slot.recipe)&&result.nutritionReports?.[slot.recipe.id]) || !Array.isArray(result.fitnessPlan?.days)) {
        throw new Error("健身方案不完整，请重试。");
      }
      beginHistory(`${profile.startDate} 健身菜单`,{method:result.source==='ai'?'ai':'fitness',model:result.source==='ai'?result.model:undefined,usageId:result.usageId,nutritionSnapshotId:knownNutrition&&sameInputs(profile,knownNutrition.input)?knownNutrition.id:undefined},planId);
      updatePurchases(result.slots,p.people,"健身餐已生成，采购清单已同步。");
      setSlots(result.slots);
      setPreferences(p);
      setStartDate(profile.startDate);
      profileRef.current=profile;setReports(result.nutritionReports);
      setFitnessApplied(result.fitnessPlan);
      setPlanSource(result.source==='ai'?`AI 健身规划 · ${result.model}`:'本地健身规划');
      setExplanation(member?result.explanation??'':'');
      setAiUsage(result.usage??null);
      showMenu();
    } catch (error) {
      if(!current())return;
      if(error instanceof SharedLoginRequired){requireLogin('健身饮食计划',{p,fitness:profile,note});return;}
      if(abort.signal.aborted&&abort.signal.reason?.name!=='TimeoutError'){setFitnessError('已取消，原菜单未更改。');}
      else if (error instanceof Error && error.name==="TimeoutError") {
        setFitnessError("模型请求超时，请减少天数后重试。");
      } else {
        setFitnessError(error instanceof Error && !(error instanceof TypeError)
          ? error.message : "暂时无法连接 AI 规划服务，请稍后重试。");
      }
    } finally {
      clearTimeout(timer);fitAbort.current=null;
      setPlanning(null);
    }
  }
  async function updateFitMeal(slot:MealSlot,action:'replace'|'recalculate',recipe=slot.recipe){
    if(!fitnessApplied||planning)return;if(!profileRef.current){setError('此历史计划未关联原始健身输入。请重新确认健身目标再复算。');return;}
    setPlanning('fitness');setError('');
    try{const r=await post<{recipe:Recipe;report:Reports[string]}>('/api/fitness',{action,day:slot.day,meal:slot.meal,fitness:{...profileRef.current,startDate},preferences,recipe},undefined,member?'same-origin':'omit',member);
      if(!safeRecipe(r.recipe)||!r.report)throw Error('复算结果不完整，原餐次未更改。');
      if(!current())return;
      if(action==='replace')swapped(slot.recipe,r.recipe);
      const next=slots.map(s=>s.id===slot.id?{...s,recipe:r.recipe}:s);updatePurchases(next,preferences.people,'餐次已复算，采购数量已同步。');setSlots(next);if(weeklyReport)setPlanSource('健身规划 · 餐次已改，原七天评分失效');setReports(prev=>({...prev,[r.recipe.id]:r.report}));if(detail)setDetail(r.recipe);
    }catch(e){if(current()){if(member&&e instanceof SharedLoginRequired)expire();else setError((e as Error).message);}}finally{setPlanning(null)}
  }
  function redate(date:string){
    if(!date||planning)return;
    if(fitnessApplied&&!profileRef.current){setError('请先重新确认健身目标再修改日期。');return;}
    if(fitnessApplied&&profileRef.current){try{const plan=buildFitnessPlan({...profileRef.current,startDate:date},preferences.days,preferences.meals);const next={...reports};
      for(const s of slots){const r=reports[s.recipe.id],target=plan.days[s.day].meals.find(m=>m.meal===s.meal)!.target;
        const delta={kcal:r.after.kcal-target.kcal,protein:r.after.protein-target.protein,carbs:r.after.carbs-target.carbs,fat:r.after.fat-target.fat};
        const ok=(Object.keys(delta) as (keyof typeof delta)[]).every(k=>Math.abs(delta[k])<=target[k]*(['kcal','protein'].includes(k)?.10:.15));
        next[s.recipe.id]={...r,target,deviation:delta,status:r.coverage<1?r.status:ok?'已核算':'未达到规划目标',warnings:[...r.warnings.filter(w=>!w.includes('容差')&&!w.startsWith('日期已变更')),'日期已变更；保留食材用量，按新餐次目标复核。']};}
      setReports(next);setFitnessApplied(plan);if(weeklyReport&&date!==startDate)setPlanSource('健身规划 · 已改日期，原七天评分失效');
      if(date!==startDate)setActive(a=>a?{...a,source:{...a.source,nutritionSnapshotId:undefined}}:null);
    }catch(e){setError((e as Error).message);return}}
    if(date!==startDate){setWeeklyReport(null);bumpMenu(n=>n+1)}
    setStartDate(date);
  }
  async function replace(slotId:string){if(planning||!accountReady)return;try{setPlanning('local');const changed=chooseLocal(preferences,(pool,s)=>swapRecipe(slots,slotId,preferences,pool,s));if(!await checkLocal(preferences,changed))return;swapped(slots.find(s=>s.id===slotId)?.recipe,changed.find(s=>s.id===slotId)?.recipe);manualOrdinary();updatePurchases(changed,preferences.people,'已换一道，采购清单已更新。');setSlots(changed);setFitnessApplied(null);setPlanSource('菜谱组合规划');setExplanation('');setAiUsage(null);setError('');}catch(e){setError((e as Error).message);}finally{if(member&&current())refreshMembership(member);setPlanning(null);}}
  function toggleItem(ids:string[]){setChecked(s=>s.includes(ids[0])?s.filter(x=>!ids.includes(x)):[...new Set([...s,...ids])]);}
  async function copyList(){try{await navigator.clipboard.writeText(shoppingText(ingredients,checkedSet));setToast('采购清单已复制。');}catch{if(!current())return;download('食刻-采购清单.txt',shoppingText(ingredients,checkedSet));setToast('已改为下载清单文件。');}}
  function exportBackup(){try {const share=member?null:readShareArchive(localStorage);download('shike-meal-plan.json',JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation,...(share&&(share.favorites.length||Object.keys(share.checks).length)?{share}:{})},null,2),'application/json');setToast('计划已导出。');} catch {setError('无法生成备份。');}}
  async function restoreBackup(file?:File){if(!file)return;try{if(file.size>16*1024*1024)throw new Error("文件过大，请使用食刻导出的计划。");const s=JSON.parse(await file.text());if(member||!current())return;if(s.version!==1||!Array.isArray(s.slots)||!s.slots.length||s.slots.length>21||!s.slots.every((v:MealSlot)=>safeRecipe(v.recipe)&&Number.isInteger(v.day)&&v.day>=0&&v.day<7&&["早餐","午餐","晚餐"].includes(v.meal)))throw new Error("不是有效的食刻计划备份。");validatePreferences(s.preferences);if(s.share!==undefined)restoreShareArchive(localStorage,s.share);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setChecked(Array.isArray(s.checked)?s.checked.filter((v:unknown)=>typeof v==="string"):[]);setExtras(Array.isArray(s.extras)?s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)&&Number.isFinite(i.quantity)&&i.quantity>0).slice(0,100):[]);setCustomRecipes(Array.isArray(s.customRecipes)?s.customRecipes.filter(safeRecipe).slice(0,120):[]);if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);setPlanSource(typeof s.planSource==="string"?s.planSource:"已恢复计划");setExplanation(typeof s.explanation==="string"?s.explanation:"");setAiUsage(null);setFitnessApplied(null);setPurchaseNotice("");setResetSnapshot(null);setSettings(false);navigate("plan");setToast("计划和采购进度已恢复。");}catch(e){setError((e as Error).message);}if(backupInput.current)backupInput.current.value="";}
  function locate() {
    if (locating) return;
    const epoch=++gpsEpoch.current;
    setError("");
    if (!navigator.geolocation) {
      setError("浏览器不支持定位。可以选择示例城区或填写坐标。");
      setLocationOpen(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if(!current()||epoch!==gpsEpoch.current)return;
      const {longitude:lng,latitude:lat}=position.coords;
      if(!validCoordinate(lng,lat)){setLocating(false);setLocationOpen(true);setError('定位坐标无效，请重新定位。');return;}
      setLocation({name:'我的当前位置',city:'',lng,lat,source:'GPS',coordinateSystem:'WGS84',accuracyMeters:position.coords.accuracy});
      setLocationOpen(false);
      setLocating(false);
      setToast("已更新采购位置。");
    }, failure => {
      if(!current()||epoch!==gpsEpoch.current)return;
      setLocating(false);
      setError(failure.code===1 ? "定位未授权。可以选择示例城区或填写坐标。" : "暂时无法定位。可以稍后重试或手动设置位置。");
      setLocationOpen(true);
    }, {enableHighAccuracy:true,timeout:12000,maximumAge:60000});
  }
  function closeLocation(){++gpsEpoch.current;setLocating(false);clearGeo();setLocationOpen(false);setError('');}
  async function geocode(){
    const key=address.trim();if(!key||!service?.geocode||geoFlight.current?.key===key||!current())return;
    clearGeo();setError('');const controller=new AbortController();geoFlight.current={key,controller};setGeocoding(true);
    const live=()=>current()&&geoFlight.current?.controller===controller;
    try{const rows=await service.geocode(key,mapId==='amap'&&compatible?location?.city||'':'',AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));if(live()){setGeoCandidates(rows);if(!rows.length)setError('没有找到该地址，请补充城市和街道。');}}
    catch(e){if(live())setError(e instanceof DOMException||e instanceof TypeError?'暂时无法查找地址，请重试或手动填写坐标。':(e as Error).message);}
    finally{if(live()){geoFlight.current=null;setGeocoding(false);}}
  }
  function addItem(){const q=Number(itemQty);if(!itemName.trim()||!Number.isFinite(q)||q<=0||q>50000){setToast("请填写食材名称和有效数量。");return;}if(extras.length>=100){setToast("自定义食材最多 100 项。");return;}
    const next=[...extras,{id:`custom-${Date.now()}`,name:itemName.trim().slice(0,50),quantity:q,unit:itemUnit.trim().slice(0,10)||"份",category:"蔬菜水果",recipes:["手动添加"]}];
    setExtras(next);setResetSnapshot(null);setItemName("");setItemQty("1");setAddItemOpen(false);setToast("食材已加入清单。");}
  function openRecipe(r:Recipe){setDetail(r);setTargetSlot("");setError("");}
  async function applyRecipe(){if(!detail||!targetSlot||planning||!accountReady)return;if(containsAvoided(detail,preferences.avoid)||(member&&!recipeAllowedByProfile(detail,preferences,profile?.dietary??null))){setError('这道菜不符合饮食限制，请选择其他菜谱。');return;}try{setPlanning('local');const next=slots.map(s=>s.id===targetSlot?{...s,recipe:detail}:s);if(JSON.stringify(slots.find(s=>s.id===targetSlot)?.recipe)===JSON.stringify(detail)){setDetail(null);setToast('该餐次已使用这道菜。');return}if(!await checkLocal(preferences,next))return;swapped(slots.find(s=>s.id===targetSlot)?.recipe,detail);manualOrdinary();updatePurchases(next,preferences.people,'已替换计划中的菜谱。');setSlots(next);setFitnessApplied(null);setPlanSource('自选菜谱组合');setExplanation('');setAiUsage(null);setDetail(null);}catch(e){setError((e as Error).message);}finally{setPlanning(null);}}
  const pendingResume=useRef<Resume|null>(null);
  useImperativeHandle(actions,()=>({settings:()=>openSettings(),resume:(input:Resume)=>{
    if(!member||!current())return;pendingResume.current=input;setToast('正在准备重新生成…');
  }}));
  useEffect(()=>{
    const input=pendingResume.current;if(!input||!configReady||!accountReady||planning||!current())return;
    const timer=setTimeout(()=>{if(!current()||pendingResume.current!==input)return;pendingResume.current=null;if(input.fitness)void generateFitnessAI(input.p,input.fitness,input.note);else void generateAI(input);},0);
    return ()=>clearTimeout(timer);
  });

  const sharedRecipe = sharing && typeof sharing !== "string" ? sharing : null;
  const sharedSlot = sharedRecipe ? slots.find(s=>s.recipe===sharedRecipe) ?? {id:`library-${sharedRecipe.id}`,day:0,meal:"食谱",recipe:sharedRecipe} : null;
  const [favoriting,setFavoriting]=useState(false);
  async function addFavorite(recipe?:Recipe){if(!member||!current()||favoriting)return;setFavoriting(true);try{await historyRequest(member,'',{action:'favorite',id:crypto.randomUUID(),kind:recipe?'recipe':'combo',title:recipe?.title??`${startDate} 菜谱组合`,payload:recipe?{recipe}:{slots}});if(current())setToast('已加入账户收藏。')}catch(e){if(current())setError((e as Error).message)}finally{if(current())setFavoriting(false)}}
  function fitnessInput(s:Saved['snapshot']){return s.nutritionSnapshotId?[profile?.current,...(profile?.history??[])].find(n=>n?.id===s.nutritionSnapshotId)?.input:null}
  function checkReuse(record:Saved){
    if(!member||!current()||!accountReady||planning)throw Error('账户或菜单正在更新，请稍后重试。');
    const s=record.snapshot,p=getPrefs();return historyRequest<{menu:string[];extras:string[]}>(member,'',{action:'checkReuse',id:record.id,preferences:{...p,diet:p.diet==='vegetarian'?'vegetarian':s.preferences.diet,maxMinutes:s.preferences.maxMinutes,avoid:[...new Set([...p.avoid,...s.preferences.avoid])]},slots:s.slots,extras:s.extras});
  }
  async function restoreHistory(record:Saved,options:ReuseOptions){
    if(!member||!current()||!accountReady||planning)throw Error('暂不能复用菜单，请重试。');
    const s=reuseSnapshot(record.snapshot,options),source={method:s.method,model:s.model,nutritionSnapshotId:s.nutritionSnapshotId};
    const track=newTrack(record.title+'（恢复）'),snapshot={...source,preferences:s.preferences,slots:s.slots,startDate:s.startDate,checked:s.checked,extras:s.extras,explanation:s.explanation??'',mode:s.mode,fitnessPlan:s.fitnessPlan,reports:s.reports,weeklyReport:s.weeklyReport};
    if(!await confirmWeeklySave(track,snapshot)||!current())return;setActive({source,track});setSync('synced');
    setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join('、'));setSlots(s.slots);setWeeklyReport(s.weeklyReport??null);setStartDate(s.startDate);setExtras(s.extras);setChecked(s.checked);setReports(s.reports??{});setFitnessApplied(s.fitnessPlan??null);profileRef.current=fitnessInput(s)??null;setExplanation(s.explanation??'');setPlanSource(s.mode==='fitness'?'历史健身规划':'历史菜单');setAiUsage(null);setPurchaseNotice('');setResetSnapshot(null);setHistoryOpen(false);navigate('plan');setToast('已恢复菜单与采购进度。');}
  async function regenerateHistory({snapshot:s}:Saved){if(!member||!current()||planning||!accountReady)return;const p=s.preferences;setHistoryOpen(false);navigate('plan');setDraft(p);setAvoidText(p.avoid.join('、'));if(s.mode==='fitness'){const input=fitnessInput(s);if(!input){setToast('已载入用餐偏好，请重新确认健身目标后生成。');requestAnimationFrame(()=>{if(!current())return;const b=document.getElementById('fit-entry');if(b?.getAttribute('aria-expanded')==='false')b.click();b?.focus()});return}await generateFitnessAI(p,{...input,startDate:s.startDate},'')}else if(s.method==='ai')await generateAI({p,note:''});else await generate(p)}
  function favoriteRecord(item:Favorite):Saved{
    const meal=preferences.meals[0],next=item.kind==='combo'?item.payload.slots:[{id:`0-${meal}`,day:0,meal,recipe:item.payload.recipe}];
    const p=validatePreferences({...preferences,days:1+Math.max(...next.map(s=>s.day)),meals:MEALS.filter(m=>next.some(s=>s.meal===m))});
    return {id:item.id,title:item.title,version:0,snapshot:{method:'manual',mode:'ordinary',preferences:p,slots:next,startDate,checked:[],extras:[]}};
  }
  async function importHistoryList(record:Saved){
    const r=shoppingImport(record,plannedIngredients,extras);if(r.error)throw Error(r.error);if(!r.additions.length)throw Error('此版本已导入。');
    const reasons=await checkReuse(record);if(!current())return;if(reasons.menu.length||reasons.extras.length)throw Error([...reasons.menu,...reasons.extras].join('；'));
    const retained=checked.filter(id=>sourceRows.some(i=>i.id===id));
    if(active&&member){
      if(sync!=='synced')throw Error('请先完成当前菜单的同步，再导入采购清单。');
      const fork=active.track.id===record.id,track=fork?newTrack(active.track.title+'（采购副本）'):{...active.track};
      const source=fork?{...active.source,usageId:undefined}:active.source;
      const snapshot:Saved['snapshot']={...source,preferences,slots,startDate,checked:retained,extras:r.next,explanation,mode:fitnessApplied?'fitness':'ordinary',...(fitnessApplied?{fitnessPlan:fitnessApplied,reports:Object.fromEntries(slots.map(s=>[s.recipe.id,reports[s.recipe.id]])),...(weeklyReport?{weeklyReport}:{})}:{})};
      const saved=await historyRequest<{id:string;version:number}>(member,'',{action:'save',id:track.id,title:track.title,expectedVersion:track.version,snapshot});
      if(!current())return;if(saved.id!==track.id||saved.version!==track.version+1)throw Error('未收到采购导入确认，请刷新历史后重试。');
      setActive({source,track:{...track,version:saved.version,last:JSON.stringify(snapshot)}});
    }
    setExtras(r.next);setChecked(retained);setResetSnapshot(null);setPurchaseNotice('已导入历史采购清单；新增用量待买，原有勾选已保留。');setHistoryOpen(false);navigate('shopping');setToast('已导入采购清单，当前菜单未更改。');
  }
  const historyTools = member && (
    <div className="plan-toolbar history-tools">
      <button className="secondary" disabled={!accountReady||!!planning} aria-haspopup="dialog" onClick={()=>setHistoryOpen(true)}><History size={17} aria-hidden="true"/>计划历史与收藏</button>
      <span className="fine-print" role="status">{{idle:'',invalid:'未保存：请核对饮食限制、餐次和自定义食材后修改。',syncing:'正在同步…',synced:'已同步',pending:'待同步：未保存的修改暂存在本页',conflict:'版本冲突：未覆盖云端修改'}[sync]}</span>
      {sync==='pending'&&<button className="secondary" onClick={()=>void journal.current?.run()}>重试同步</button>}
      {sync==='conflict'&&<button className="secondary" onClick={()=>journal.current?.fork()}>另存本地修改为副本</button>}
    </div>
  );
  const isMalaysia=procurement.id==='malaysia';
  function shopDirectory(){setDirectoryIntent(listIntent(ingredients.filter(i=>!checkedSet.has(i.id))));navigate('map');}
  function chooseProcurementCountry(value:string) {
    clearSearch();
    clearGeo();
    setKeywordInput(null);
    setKeyword(null);
    if(isMalaysia)setDirectoryIntent('');
    setCountry(value);
    setLocation(null);
    if(isMalaysia||value==='MY')requestAnimationFrame(()=>procurementHeading.current?.focus());
  }
  const mapOptions=<><div className="map-selectors"><label>采购地区<select aria-label="采购地区" value={country} onChange={e=>chooseProcurementCountry(e.target.value)}><option value="">从采购位置判断</option>{Object.entries(regions).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>地图服务<select aria-label="地图服务" value={mode} disabled={mapSaving} onChange={e=>chooseMapMode(e.target.value)}><option value="auto">自动选择</option><option value="amap">高德地图</option><option value="google">Google Maps</option></select></label></div>
    {!country&&!isMalaysia&&<div className="map-region-shortcut"><button type="button" className="secondary" onClick={()=>chooseProcurementCountry('MY')}><Store size={17} aria-hidden="true"/>在马来西亚采购</button></div>}
    {member&&<><button type="button" className="secondary" disabled={!profile||mapSaving} onClick={()=>void saveMapMode()}>保存地图偏好到当前账户</button><p className="fine-print">只保存地图服务选项，不保存采购地区、地址或定位。</p></>}
    <p className="map-location-note" id="map-location-note">{!service?'请选择采购地区或定位。':`已为你选择${mapLabel}。${!compatible?'请定位或选择兼容的采购地址。':!service.nearby?'实时门店查询不可用，可在外部地图继续搜索。':''}`} 定位需授权；查找地址、实时门店或查看地图时，采购位置可能发送给所选地图服务商。<a href="/map-privacy.html" target="_blank" rel="noopener noreferrer">地图隐私与条款</a></p></>;
  return <div className={`app-shell view-${view}`}>
    <div className="workspace">
      <main id="workspace" tabIndex={-1}>
        {member&&<GuestImportPrompt accountId={member}/>}
        {view!=="plan"&&historyTools}
        {member&&historyOpen&&<HistoryLibrary account={member} current={current} close={()=>setHistoryOpen(false)} restore={restoreHistory} regenerate={regenerateHistory} favoriteRecord={favoriteRecord} check={checkReuse} importList={importHistoryList} planned={plannedIngredients} extras={extras} updated={(id,expected,v,title,deleted)=>{if(active?.track.id!==id||active.track.version!==expected)return;if(deleted){setActive(null);setSync('idle')}else setActive({...active,track:{...active.track,version:v,title:title??active.track.title}})}}/>}
        {error&&!settings&&!detail&&!locationOpen&&<div className="error-banner" role="alert"><CircleHelp size={19}/><span>{error}</span><button onClick={()=>setError("")} aria-label="关闭错误提示"><X size={17}/></button></div>}
        {saveFailed&&<div className="error-banner" role="alert"><CircleHelp size={19}/><span>此设备无法保存当前计划。</span><button className="subtle" onClick={exportBackup}>导出备份</button></div>}
        {view==="plan"&&<>
          <section className="plan-intro" aria-labelledby="plan-title">
            <div className="plan-intro-copy">
              <h1 id="plan-title">今天想吃什么？</h1>
              <p>告诉食刻你的口味和安排，把接下来几餐和采购清单一起排好。</p>
            </div>
            <div className="plan-intro-image"><Image src="/editorial-kitchen.webp" alt="" width={1050} height={788} fetchPriority="high" unoptimized/></div>
          </section>
          <FitnessPanel
            nextCycleRef={nextCycleRef}
            sync={{initial:profile?.fitnessDefaults,version:profile?.updatedAt??'empty',current,write:async(value,version,signal)=>{
              if(!member||!profile||!current())throw Error('PROFILE_VERSION_CONFLICT');
              const r=await accountFetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-Shike-Profile-Version':version},body:JSON.stringify({fitnessDefaults:value}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])},member);
              if(!current()||signal.aborted)throw Error('PROFILE_VERSION_CONFLICT');
              if(r.status===401){expire();throw Error('AUTH_REQUIRED');}if(r.status===409)throw Error('PROFILE_VERSION_CONFLICT');
              const data:unknown=await r.json();if(!r.ok||!isProfile(data))throw Error('PROFILE_UNAVAILABLE');
              if(!current()||signal.aborted)throw Error('PROFILE_VERSION_CONFLICT');
              setFitSeed(old=>({...old,key:JSON.stringify([data.dietary,data.fitness,data.fitnessDefaults])}));onProfileChange(data);
            }}}
            weekly={{account:member,current,revision:menuRevision,apply:applyWeekly,validate:(r,p)=>completeMenu(r.slots,p)&&weeklyDataValid(r,p)}}
            key={JSON.stringify([fitSeed.version,member===undefined?'loading':member===null?'guest':'account:'+member])} dietary={profile?.dietary??null} initialFitness={profile?.fitness??null} onSaveDefaults={member&&profile?saveDefaults:undefined} saving={saving}
            startDate={startDate} busy={!!planning} generating={planning==="fitness"} ready={configReady&&ready&&accountReady&&member!==undefined}
            available={hasAI} error={fitnessError} onCancel={()=>fitAbort.current?.abort()} onSettings={()=>openSettings('ai')} onGenerate={generateFitnessAI}
          />
          <section className="planner" aria-labelledby="ai-planner-title">
            <div className="planner-heading">
              <span className="planner-icon"><Sparkles size={22} aria-hidden="true"/></span>
              <h2 id="ai-planner-title">AI 定制</h2>
            </div>
            <div className="planner-copy">
              <div className="planner-input">
                <label htmlFor="planner-input">AI 用餐需求</label>
                <textarea id="planner-input" value={prompt} onChange={e=>setPrompt(e.target.value)} maxLength={2000} placeholder="例如：这周做三顿清淡晚餐，少洗锅，食材尽量复用。" rows={2}/>
              </div>
              <div className="planner-controls">
                <button className="preference-link" onClick={() => setPreferencesOpen(true)} aria-haspopup="dialog" disabled={!!planning}>
                  <span className="preference-icon"><SlidersHorizontal size={19} aria-hidden="true"/></span>
                  <span className="preference-copy"><b>用餐偏好</b><small>{draft.people} 人 · {draft.days} 天 · {draft.meals.join("、")}</small></span>
                  <ChevronRight size={17} aria-hidden="true"/>
                </button>
                <div className="planner-actions">
                  <button className="primary ai-action" onClick={()=>void generateAI()} disabled={!!planning||!configReady||!ready||!accountReady||member===undefined}>
                    {planning==="daily"?<LoaderCircle size={18} className="spin" aria-hidden="true"/>:<Sparkles size={18} aria-hidden="true"/>} {planning==="daily"?"正在规划…":"AI 定制计划"}
                  </button>
                  <button className="secondary" onClick={()=>void generate()} disabled={!!planning||!ready||!accountReady}><CookingPot size={18} aria-hidden="true"/>本地菜谱规划</button>
                </div>
              </div>
            </div>
            {member&&<MembershipPanel key={member} compact accountId={member} isCurrent={current} onExpired={expire}/>}
            <p className="planner-note">{planning?"正在生成新菜单，当前计划仍可查看。":"使用 AI 时会将用餐需求与偏好发送给所选模型。"}</p>
            {aiError&&<p className="inline-error" role="alert">{aiError}</p>}
          </section>
          <DietLogPanel account={member} startDate={startDate} slots={orderedSlots} history={sync==='synced'&&active?.track.version?{id:active.track.id,version:active.track.version}:undefined}/>
          <InsightsPanel key={member??'guest'} account={member} onNextCycle={(days,end)=>nextCycleRef.current?.(days,end)}/>
          <section className="menu-section" aria-labelledby="menu-heading">
            <div className="section-heading">
              <div><h2 id="menu-heading" ref={menuHeading} tabIndex={-1}>我的菜单</h2><p>{preferences.people} 人 · {preferences.days} 天 · {slots.length} 餐</p></div>
              <button className="secondary section-action" onClick={()=>navigate("shopping")}><ShoppingBasket size={17} aria-hidden="true"/>查看清单</button>
            </div>
            {historyTools}
            <div className="plan-toolbar">
              <span className="source-label">{planSource}</span>
              <button className="secondary" disabled={!slots.length} onClick={()=>setSharing("plan")} aria-haspopup="dialog"><Download size={17}/>保存与分享</button>
              {member&&active&&<><button className="secondary" disabled={favoriting} onClick={()=>void addFavorite()}>收藏菜谱组合</button><label>当前菜单人数 <select aria-label="当前菜单人数" disabled={!!planning||!!fitnessApplied} value={preferences.people} onChange={e=>{const people=Number(e.target.value);updatePurchases(slots,people,'已按人数更新采购数量。');setPreferences(p=>({...p,people}));setDraft(p=>({...p,people}));}}>{Array.from({length:8},(_,i)=><option key={i} value={i+1}>{i+1} 人</option>)}</select></label></>}
              <label className="date-field">开始日期<input aria-label="计划开始日期" type="date" disabled={!!planning} value={startDate} onChange={e=>redate(e.target.value)}/></label>
            </div>
            {purchaseNotice&&<p className="purchase-notice">{purchaseNotice}</p>}
            {weeklyReport&&fitnessApplied&&<WeeklyResults result={{slots,weeklyReport,fitnessPlan:fitnessApplied,nutritionReports:reports}} title="已应用的七天优化报告"/>}
            {fitnessApplied?<FitnessResults plan={fitnessApplied} slots={orderedSlots} reports={reports} busy={!!planning} open={openRecipe} replace={s=>void updateFitMeal(s,'replace')}/>:<div className="menu-days">
              {!slots.length&&<p className="fine-print">尚未生成账户菜单。确认用餐偏好后，选择本地或 AI 规划。</p>}
              {menuDays.map(day => <section className="menu-day" key={day} aria-label={dateLabel(startDate, day)}>
                <div className="day-heading"><CalendarDays size={17}/><h3>{dateLabel(startDate,day)}</h3></div>
                <div className="day-meals">{orderedSlots.filter(slot => slot.day===day).map(slot => {
                  const { description } = recipePresentation(slot.recipe);
                  return <article className="recipe-card menu-recipe" key={slot.id}>
                    <div className="menu-recipe-copy">
                      <div className="meal-meta"><span>{slot.meal}</span><span><Clock3 size={14}/>{slot.recipe.minutes} 分钟</span></div>
                      <button className="recipe-title" onClick={()=>openRecipe(slot.recipe)}>{slot.recipe.title}</button>
                      {description&&<p>{description}</p>}
                    </div>
                    <button className="subtle swap-action" onClick={()=>planSource.includes('健身')?setError('为保护隐私，健身档案未保存。请重新建立档案后换餐。'):replace(slot.id)} disabled={!!planning} aria-label={'替换'+slot.recipe.title}><RefreshCw size={16}/>换一道</button>
                  </article>;
                })}</div>
              </section>)}
            </div>}
            {(explanation||isAiPlan)&&<div className="plan-notes">
              {explanation&&<div><h3>搭配思路</h3><p>{explanation}</p></div>}
              {isAiPlan&&<details className="token-usage">
                <summary>本次 Token 用量</summary>
                {aiUsage ? <dl>
                  <div><dt>输入</dt><dd>{aiUsage.inputTokens?.toLocaleString('zh-CN')??'未返回'}</dd></div>
                  <div><dt>输出</dt><dd>{aiUsage.outputTokens?.toLocaleString('zh-CN')??'未返回'}</dd></div>
                  <div><dt>合计</dt><dd>{aiUsage.totalTokens?.toLocaleString('zh-CN')??'未返回'}</dd></div>
                  {aiUsage.cacheHitTokens!==null&&<div><dt>缓存命中</dt><dd>{aiUsage.cacheHitTokens.toLocaleString("zh-CN")}</dd></div>}
                  {aiUsage.cacheMissTokens!==null&&<div><dt>缓存未命中</dt><dd>{aiUsage.cacheMissTokens.toLocaleString("zh-CN")}</dd></div>}
                  {aiUsage.reasoningTokens!==null&&<div><dt>推理</dt><dd>{aiUsage.reasoningTokens.toLocaleString("zh-CN")}</dd></div>}
                </dl> : <p>当前页面暂无这份计划的 Token 记录。</p>}
              </details>}
            </div>}
          </section>
        </>}

        {view==="shopping"&&<>
          <section className="page-heading shopping-heading">
            <div><h1>采购清单</h1><p>{planSource.includes('健身')?'健身餐单 · 最终食材用量 · ':''}{preferences.people} 人 · {slots.length} 餐的备料量</p></div>
            <div className="button-row">
              <button className="secondary" onClick={copyList}><Copy size={17}/>复制清单</button>
              <button className="secondary" onClick={()=>download("食刻-采购清单.txt",shoppingText(ingredients,checkedSet))}><Download size={17}/>下载</button>
            </div>
          </section>
          <PriceSnapshotPanel key={JSON.stringify([member,ingredients.map(i=>[i.id,i.name,i.unit,i.quantity]),checked,preferences.avoid,slots.map(s=>s.recipe.id)])} account={member} menu={{minutes:slots.reduce((n,s)=>n+s.recipe.minutes,0),repeats:slots.length-new Set(slots.map(s=>s.recipe.title)).size,restricted:!!preferences.avoid.length||!!fitnessApplied}} lines={ingredients.filter(i=>!checkedSet.has(i.id)).map(({name,unit,quantity})=>({name,unit,quantity}))}/>
          <div className="shopping-layout">
            <section className="shopping-progress" aria-label="采购进度">
              <div className="progress-info"><strong>{remaining} 项待买</strong><span>已买 {completed} / {ingredients.length} 项</span></div>
              <progress value={completed} max={ingredients.length || 1} aria-label="已采购食材"/>
              <button className="primary shop-map-link" onClick={shopDirectory}><MapPin size={18}/>{isMalaysia?'查找适合的采购门店':'找附近超市'}</button>
              {!!completed&&<button className="subtle" onClick={()=>{setResetSnapshot(checked);setChecked([]);setToast("采购勾选已重置。");}}>重置勾选</button>}
              {resetSnapshot&&<button className="subtle" onClick={()=>{setChecked(current=>Array.from(new Set([...current,...resetSnapshot])));setResetSnapshot(null);setToast("采购勾选已恢复。");}}>撤销重置</button>}
            </section>
            <div className="shopping-list">
              {purchaseNotice&&<p className="purchase-notice">{purchaseNotice}</p>}
              <div className="shopping-toolbar">
                <button className="subtle" aria-expanded={addItemOpen} onClick={()=>setAddItemOpen(!addItemOpen)}><Plus size={18}/>添加食材</button>
                <label className="check-label"><input type="checkbox" checked={showPurchased} onChange={e=>setShowPurchased(e.target.checked)}/>显示已买到</label>
              </div>
              {addItemOpen&&<form className="add-item-form" onSubmit={e=>{e.preventDefault();addItem();}}>
                <label>食材<input value={itemName} onChange={e=>setItemName(e.target.value)} placeholder="例如：苹果" required maxLength={50}/></label>
                <label>数量<input type="number" min="0.01" step="any" value={itemQty} onChange={e=>setItemQty(e.target.value)} required/></label>
                <label>单位<input value={itemUnit} onChange={e=>setItemUnit(e.target.value)} maxLength={10}/></label>
                <button className="primary" type="submit">添加</button>
              </form>}
              {CATEGORIES.map(category=>{
                const items=ingredients.filter(i=>i.category===category&&(showPurchased||!checkedSet.has(i.id)))
                  .sort((a,b)=>Number(checkedSet.has(a.id))-Number(checkedSet.has(b.id)));
                if(!items.length)return null;
                return <section className="ingredient-group" key={category}>
                  <h2>{category}<small>{items.filter(i=>!checkedSet.has(i.id)).length} 项待买</small></h2>
                  {items.map(item=><div className={checkedSet.has(item.id)?"ingredient-row done":"ingredient-row"} key={item.id}>
                    <label><input type="checkbox" checked={checkedSet.has(item.id)} onChange={()=>toggleItem(item.sourceIds)} aria-label={"已买到"+item.name}/>
                      <span className="ingredient-copy"><b>{item.name}</b><small>{item.recipes.join(" · ")}</small></span>
                      <strong>{formatQuantity(item.quantity,item.unit)}</strong>
                    </label>
                    {item.sourceIds.some(id=>extraIds.has(id))&&<button className="icon-button" aria-label={"删除自定义食材"+item.name} title="仅移除此行的额外采购量，不更改菜谱用量" onClick={()=>{const remove=new Set(item.sourceIds.filter(id=>extraIds.has(id)));setExtras(s=>s.filter(i=>!remove.has(i.id)));setChecked(c=>c.filter(id=>!remove.has(id)));setResetSnapshot(null);}}><Trash2 size={17}/></button>}
                  </div>)}
                </section>;
              })}
              {!remaining&&<div className="all-done"><CheckCheck size={24}/><h3>{ingredients.length?"食材买齐了，回家开饭吧。":"这份计划暂时没有待采购的食材。"}</h3><button className="subtle" onClick={()=>navigate("plan")}>回到用餐计划</button></div>}
            </div>
          </div>
        </>}

        {view==="map"&&<>
          <section className="page-heading nearby-heading">
            <div><h1 ref={procurementHeading} tabIndex={-1}>{isMalaysia?'马来西亚采购':'附近采购'}</h1><p>{isMalaysia?'按地区查门店，按地址导航':'按采购位置选择地图服务'}</p></div>
            <button className="secondary" onClick={()=>navigate("shopping")}><ShoppingBasket size={17}/>{remaining} 项待买</button>
          </section>
          {isMalaysia&&<MalaysiaDirectory initialIntent={directoryIntent} onAddIngredient={name=>{setItemName(name.slice(0,50));setItemQty('1');setItemUnit('份');setAddItemOpen(true);navigate('shopping');}}>{mapOptions}</MalaysiaDirectory>}
          <div className="map-layout">
            <div className="map-main">
              <section className="map-panel" aria-label="采购搜索">
                {isMalaysia&&<h2 id="my-live-search" tabIndex={-1}>地图实时搜索</h2>}
                <div className="map-toolbar">
                  <button className="map-location" aria-haspopup="dialog" onClick={()=>{setLocationOpen(true);setError("");}}>
                    <span className="pin-box"><MapPin size={20}/></span>
                    <span><b>{location?.name||'选择采购位置'}</b><small>{location?.source==='Preset'?'示例位置 · 点此更换':'定位或手动选择'}</small></span>
                    <ChevronDown size={16}/>
                  </button>
                  <button className="secondary locate-button" onClick={locate} disabled={locating} aria-label="用当前位置" aria-describedby="map-location-note">
                    {locating?<LoaderCircle size={18} className="spin"/>:<LocateFixed size={18}/>}
                    {locating?"定位中…":"当前位置"}
                  </button>
                </div>
                {!isMalaysia&&mapOptions}
                {service&&(compatible||mapId==='google')&&<><form className="map-filters" onSubmit={e=>{e.preventDefault();if(compatible&&service.nearby)void searchFor(keywordInput);else externalSearch.current?.click();}}>
                  <div className="keyword-field">
                    <Search size={18}/><input type="search" aria-label="门店关键词" value={keywordInput} onChange={e=>{clearSearch();setKeywordInput(e.target.value);}} maxLength={80} placeholder="超市、市场或门店名"/>
                  </div>
                  {service.nearby&&compatible ? <>
                    <label className="radius-field">搜索范围<select aria-label="搜索半径" value={radius} onChange={e=>{clearSearch();setRadius(Number(e.target.value));}}>
                      {radii.map(n=><option key={n} value={n}>{n/1000} 公里内</option>)}
                    </select></label>
                    <button className="primary" type="submit" disabled={!keywordInput.trim()||searching}><Search size={17}/>搜索</button>
                  </> : <a ref={externalSearch} className="primary" href={externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>在{mapLabel}搜索</a>}
                </form>
                <div className="store-filters" role="group" aria-label="门店类型">
                  {suggestions.map(k=><button key={k} type="button" aria-pressed={keywordInput===k} onClick={()=>void searchFor(k)}>{k}</button>)}
                </div></>}
                <p className="fine-print">门店信息来自地图服务，具体商品库存与价格以实际门店为准。分类建议不代表食品认证。</p>
              </section>

              {location&&compatible&&service?.nearby&&<section className="places-panel" aria-label="附近门店" aria-busy={searching}>
                <div className="panel-heading"><h2>附近门店</h2>{!!placeSearch?.places.length&&<span>{placeSearch.places.length} 家</span>}</div>
                {!placeSearch&&<p className="places-status" role="status">{searching?<><LoaderCircle size={18} className="spin"/>正在查找门店…</>:'点击搜索或选择门店类型，查看附近门店。'}</p>}
                {placeSearch?.error&&<div className="places-status places-error"><p role="alert">{placeSearch.error}</p><button className="secondary" onClick={()=>searchFor(keyword)}>重试</button></div>}
                {placeSearch&&!placeSearch.error&&placeSearch.places.length===0&&<p className="places-status">没有找到「{keyword}」门店。试试扩大范围或换个关键词。</p>}
                {!!placeSearch?.places.length&&<>
                  <div className="route-modes" role="group" aria-label="出行方式">
                    {[{id:"walk" as const,label:"步行",Icon:Footprints},{id:"car" as const,label:"驾车",Icon:Car},{id:"bus" as const,label:"公交",Icon:Bus}].map(({id,label,Icon})=><button type="button" key={id} aria-pressed={routeMode===id} onClick={()=>setRouteMode(id)}><Icon size={16}/>{label}</button>)}
                    {mapId==='google'&&<button type="button" aria-pressed={routeMode==='ride'} onClick={()=>setRouteMode('ride')}>骑行</button>}
                  </div>
                  {placeSearch.places.map(place=><article className="place-row" key={place.id}>
                    <span className="place-icon"><Store size={20}/></span>
                    <div><h3>{place.name}</h3>{place.address&&<p>{place.address}</p>}{place.category&&<p>{place.category}</p>}{Number.isFinite(place.distanceMeters)&&place.distanceMeters!==null&&<small>{place.distanceKind==='straight-line'?'直线距离约':'距搜索中心 '}{place.distanceMeters>=1000?(place.distanceMeters/1000).toFixed(1)+' 公里':Math.round(place.distanceMeters)+' 米'}</small>}
                    <p className="map-credit">{mapId==='google'?<Image unoptimized className="google-attribution" src="/google-maps-attribution.svg" width={98} height={18} alt="Google Maps"/>:<span>{mapLabel}</span>}{place.attributions?.map((a,i)=><span key={i}> · {a.url&&/^https?:\/\//i.test(a.url)?<a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a>:a.name}</span>)}</p>
                    {mapId==='google'&&service.embed&&<button className="subtle" onClick={()=>{setSelectedPlace(place);setEmbedOpen(true);requestAnimationFrame(()=>document.getElementById('map-preview')?.focus());}}>在地图查看</button>}</div>
                    <a className="secondary place-navigation" href={service.directions(location,place,routeMode)} target="_blank" rel="noopener noreferrer" aria-label={'导航到'+place.name}><Navigation size={17}/>导航</a>
                  </article>)}
                </>}
              </section>}
            </div>
            {location&&compatible&&service&&<section id="map-preview" tabIndex={-1} className="map-access" aria-label={`${mapLabel}地图预览`}>
              <h2>{mapLabel}</h2>
              {service.nearby&&<a className="secondary" href={externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>在{mapId==='amap'?'高德':mapLabel}搜索「{keywordInput.trim()||defaultKeyword}」</a>}
              {service.embed&&<MapDisclosure key={mapId} src={service.embed(location,keyword,embedRadius,selectedPlace?.provider===mapId?selectedPlace:undefined)} label={mapLabel} open={embedOpen} setOpen={next=>{setKeyword(keywordInput.trim()||defaultKeyword);setEmbedRadius(radius);setEmbedOpen(next);}}>
                {!service.nearby&&<div className="map-embed-controls"><label className="radius-field">地图搜索范围<select aria-label="搜索半径" value={radius} onChange={e=>setRadius(Number(e.target.value))}>{radii.map(n=><option key={n} value={n}>{n/1000} 公里内</option>)}</select></label><button className="secondary" onClick={()=>setEmbedRadius(radius)}>更新嵌入地图</button></div>}
              </MapDisclosure>}
              {!service.embed&&<p className="fine-print">可通过外部地图查看位置。</p>}
            </section>}
          </div>
        </>}

        {view==="recipes"&&<>
          <section className="page-heading recipe-library-heading">
            {(member===null||(member===undefined&&ready&&offlineGuest()))&&<button className="secondary" onClick={()=>setSharing("favorites")} aria-haspopup="dialog"><BookOpen size={17}/>我的收藏</button>}
            <div><h1>我的食谱</h1><p>{RECIPES.length} 道家常菜{customRecipes.length > 0 && " · " + customRecipes.length + " 份个人菜谱"}</p></div>
          </section>
          <div className="library-toolbar">
            <div className="keyword-field"><Search size={18}/><input type="search" aria-label="搜索菜谱或食材" placeholder="搜索菜谱或食材" value={recipeSearch} onChange={e=>setRecipeSearch(e.target.value)}/></div>
            <div className="library-filters" role="group" aria-label="菜谱分类">
              {recipeFilters.map(filter => <button key={filter} aria-pressed={activeRecipeFilter === filter} onClick={() => setRecipeFilter(filter)}>{filter}</button>)}
            </div>
          </div>
          {matchingRecipes.length ? <div className="recipe-grid library-grid">
            {matchingRecipes.map(recipe => {
              const { description, source } = recipePresentation(recipe);
              return <article className="recipe-card library-recipe" key={recipe.id}>
                {RECIPES.includes(recipe) && <button type="button" className="recipe-cover" onClick={() => openRecipe(recipe)} aria-label={`打开${recipe.title}食谱`} aria-haspopup="dialog"><FoodArt recipe={recipe}/></button>}
                <div className="recipe-body">
                  {source&&source!=="食刻内置菜谱"&&<span className="recipe-date">{source}</span>}
                  <h2><button className="recipe-title" onClick={() => openRecipe(recipe)}>{recipe.title}</button></h2>
                  {description && <p>{description}</p>}
                  <div className="recipe-footer"><span><Clock3 size={16}/>{recipe.minutes} 分钟</span><span>{recipe.servings} 人份</span></div>
                </div>
              </article>;
            })}
          </div> : <div className="empty-state"><BookOpen size={30}/><h2>没有找到食谱</h2><p>试试其他菜名、食材或分类。</p><button className="secondary" onClick={()=>{setRecipeSearch("");setRecipeFilter("全部");}}>清除筛选</button></div>}
        </>}
        <footer className="page-footer">{view === 'recipes' && <a href="/recipe-images/credits.html">食谱图片来源</a>}<span className="save-status">{member?'账户计划仅在本次会话使用':ready?(saveFailed?'计划保存失败':'计划保存在此设备'):'正在准备'}</span><span>食刻 SHIKE</span></footer>
      </main>
    </div>
    {view==="shopping"&&<div className="shopping-mobile-action"><button className="primary full" onClick={shopDirectory}><MapPin size={19}/>{isMalaysia?'查找适合的采购门店':'找附近超市'}</button></div>}
    <nav className="mobile-nav" aria-label="手机导航">
      {NAV.map(({id,label,Icon})=><button key={id} onClick={()=>navigate(id)} aria-current={view===id?"page":undefined}><Icon size={21}/><span>{label}</span></button>)}
    </nav>
    {toast&&<div className="toast" role="status"><Check size={19}/>{toast}</div>}

    {sharing&&<RecipeShare exportOnly={member!==null&&!(member===undefined&&ready&&offlineGuest())} plan={{slots:sharedSlot?[sharedSlot]:slots,startDate,people:preferences.people,reports:fitnessApplied?reports:undefined}}
      initialScope={sharedSlot?{kind:"recipe",slotId:sharedSlot.id}:{kind:"plan"}} initialTab={sharing==="favorites"?"favorites":"recipe"} onClose={()=>setSharing(null)}/>}
    {preferencesOpen&&<ShikeDialog titleId="preferences-title" className="preferences-sheet" onDismiss={()=>setPreferencesOpen(false)}>
      <div className="modal-heading"><h2 id="preferences-title">用餐偏好</h2><button className="icon-button" aria-label="关闭用餐偏好" onClick={()=>setPreferencesOpen(false)}><X size={22}/></button></div>
      <div className="settings-content">
        <div className="preference-grid">
          <div className="field"><label htmlFor="people">用餐人数</label><div className="stepper"><button aria-label="减少人数" onClick={()=>setDraft(p=>({...p,people:Math.max(1,p.people-1)}))} disabled={draft.people<=1}><Minus size={18}/></button><output id="people">{draft.people} 人</output><button aria-label="增加人数" onClick={()=>setDraft(p=>({...p,people:Math.min(8,p.people+1)}))} disabled={draft.people>=8}><Plus size={18}/></button></div></div>
          <div className="field"><label htmlFor="days">安排天数</label><select id="days" value={draft.days} onChange={e=>setDraft(p=>({...p,days:Number(e.target.value)}))}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} 天</option>)}</select></div>
          <fieldset className="field span-two"><legend>餐次</legend><div className="meal-toggles">{MEALS.map(m=><button key={m} aria-pressed={draft.meals.includes(m)} onClick={()=>setDraft(p=>({...p,meals:p.meals.includes(m)?p.meals.length>1?p.meals.filter(x=>x!==m):p.meals:[...p.meals,m]}))}>{m}</button>)}</div></fieldset>
          <fieldset className="field span-two"><legend>饮食偏好</legend><div className="diet-options">{DIETS.map(({id,name,Icon})=><button key={id} onClick={()=>setDraft(p=>({...p,diet:id}))} aria-pressed={draft.diet===id}><Icon size={16} aria-hidden="true"/>{name}</button>)}</div></fieldset>
          <div className="field"><label htmlFor="minutes">每餐备餐时间</label><select id="minutes" value={draft.maxMinutes} onChange={e=>setDraft(p=>({...p,maxMinutes:Number(e.target.value)}))}>{Array.from(new Set([15,30,45,60,draft.maxMinutes])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} 分钟以内</option>)}</select></div>
          <div className="field"><label htmlFor="budget">预算参考（元）</label><input id="budget" type="number" min="0" max="100000" inputMode="numeric" value={draft.budget} onChange={e=>setDraft(p=>({...p,budget:Math.max(0,Math.min(100000,Number(e.target.value)||0))}))}/></div>
          <div className="field span-two"><label htmlFor="avoid">排除食材（选填）</label><input id="avoid" value={avoidText} onChange={e=>setAvoidText(e.target.value)} placeholder="例如：花生、香菜" maxLength={300}/></div>
        </div>
        <p className="fine-print">预算仅用于选材。偏好会在生成下一份计划时生效。</p>
        {profile?.dietary&&<p className="fine-print">账户硬性限制仍会另外核验。修改本次用餐偏好或点击「完成」不会修改账户设置。</p>}
        {member&&<button className="secondary full" disabled={!profile||saving} onClick={()=>void saveDefaults(getPrefs())}>保存为默认偏好</button>}
        <button className="primary full" onClick={()=>setPreferencesOpen(false)}>完成</button>
      </div>
    </ShikeDialog>}

    {settings&&<ShikeDialog titleId="settings-title" className="settings-modal" onDismiss={()=>setSettings(false)}>
      <div className="modal-heading"><h2 id="settings-title">高级设置</h2><button className="icon-button" onClick={()=>setSettings(false)} aria-label="关闭设置"><X size={22}/></button></div>
      <div className="settings-tabs" role="group" aria-label="设置分类">{SETTINGS_TABS.map(t=><button key={t.id} aria-pressed={settingsTab===t.id} onClick={()=>{setSettingsTab(t.id);setError("");}}>{t.id==="appearance"&&<SunMoon size={16} aria-hidden="true"/>}{t.label}</button>)}</div>
      {settingsTab==="appearance"?<AppearanceSettings/>:!configReady?<p className="settings-content" role="status">正在加载设置…</p>:<>
        {error&&<p className="inline-error" role="alert">{error}</p>}
        {settingsTab==="ai"&&<div className="settings-content">
          <div className="field"><label htmlFor="provider">模型服务</label><select id="provider" value={provider} onChange={e=>{setProvider(e.target.value==="qwen"?"qwen":"deepseek");setApiKey("");}}><option value="deepseek">DeepSeek</option><option value="qwen">通义千问 · 阿里云百炼</option></select></div>
          {managedModel&&<p className="connection-status"><Check size={18}/>共享模型需登录；使用自己的密钥无需登录。</p>}
          <div className="field"><label htmlFor="model-key">模型 API Key{managedModel?'（可选）':''}</label><input id="model-key" type="password" autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></div>
          <p className="key-note"><KeyRound size={16}/>此密钥只在当前页面会话使用。</p>
          <button className="primary full" onClick={()=>{setSettings(false);setToast(hasAI?"已选择 AI 规划服务。":"可以直接使用本地菜谱规划。");}}>完成设置</button>
        </div>}
        {settingsTab==="map"&&<div className="settings-content">
          {config.amap ? <p className="connection-status"><Check size={18}/>高德门店查询已由服务端配置。</p> : <>
            <div className="field"><label htmlFor="amap-key">高德 Web 服务 API Key</label><input id="amap-key" type="password" autoComplete="off" value={amapKeyDraft} onChange={e=>setAmapKeyDraft(e.target.value)}/></div>
            <a className="text-link" href="https://console.amap.com/dev/key/app" target="_blank" rel="noopener noreferrer">高德开放平台<ExternalLink size={16}/></a>
            <p className="key-note"><KeyRound size={16}/>此密钥只在当前页面会话使用。</p>
          </>}
          <button className="primary full" onClick={()=>{if(!config.amap)setAmapKey(amapKeyDraft.trim());setSettings(false);navigate("map");}}>{config.amap?"返回采购":"应用并返回采购"}</button>
        </div>}
        {settingsTab==="data"&&<div className="settings-content backup-settings">
          <p className="fine-print">将计划、个人菜谱、收藏和采购进度保存在一份食刻 JSON 备份中。</p>
          <button className="primary full" onClick={exportBackup}><Download size={18}/>导出完整计划备份</button>
          <button className="secondary full" onClick={()=>backupInput.current?.click()} disabled={!!planning||!!member}><Upload size={18}/>恢复计划备份（访客）</button>
          <input className="visually-hidden" type="file" accept=".json,application/json" ref={backupInput} onChange={e=>restoreBackup(e.target.files?.[0])} tabIndex={-1} aria-label="恢复食刻计划备份"/>
          <p className="fine-print">恢复会替换当前计划和采购进度；含收藏的备份也会替换本机收藏。</p>
        </div>}
      </>}
    </ShikeDialog>}

    {detailPresentation&&<ShikeDialog titleId="recipe-detail-title" className="recipe-modal" onDismiss={()=>setDetail(null)}>
      <div className="modal-heading"><h2 id="recipe-detail-title">{detailPresentation.title}</h2><button className="icon-button" onClick={()=>setDetail(null)} aria-label="关闭食谱详情"><X size={22}/></button></div>
      <div className="detail-content">
        <div className="detail-meta"><span><Clock3 size={16}/>{detailPresentation.minutes} 分钟</span><span><Users size={16}/>{preferences.people} 人份</span>{detailPresentation.tags.slice(0,3).map(t=><span key={t}>{t}</span>)}</div>
        {detailPresentation.description&&<p className="fine-print">{detailPresentation.description}</p>}
        <h3>食材</h3><div className="detail-ingredients">{detailPresentation.ingredients.map((i,k)=><div key={k}><span>{i.name}</span><b>{formatQuantity(i.quantity*preferences.people/detailPresentation.servings,i.unit)}</b></div>)}</div>
        {fitnessApplied&&detail&&reports[detail.id]&&<><ReportDetails r={reports[detail.id]}/><PortionEditor key={JSON.stringify(detail.ingredients)} recipe={detail} busy={!!planning} save={r=>{const s=slots.find(v=>v.recipe.id===detail.id);if(s)void updateFitMeal(s,'recalculate',r)}}/></>}
        {member&&detail&&<button className="secondary" disabled={favoriting} onClick={()=>void addFavorite(detail)}>收藏到我的账户</button>}
        <button className="secondary" onClick={()=>{if(detail){setSharing(detail);setDetail(null);}}} aria-haspopup="dialog"><Download size={17}/>保存这道食谱</button>
        <h3>做法</h3><ol className="cooking-steps">{detailPresentation.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>
        {planSource.includes('健身')?<div>{error&&<p role="alert" className="inline-error">{error}</p>}<p className="fine-print">请在健身餐单使用「换一道」，以保留饮食限制并重新核算。</p></div>:<div className="detail-apply">
          {error&&<p className="inline-error" role="alert">{error}</p>}
          <label htmlFor="target-meal">要替换哪一餐？</label>
          <select id="target-meal" aria-label="选择要替换的餐次" value={targetSlot} onChange={e=>setTargetSlot(e.target.value)}>
            <option value="" disabled>请选择餐次</option>
            {orderedSlots.map(s=><option key={s.id} value={s.id}>{dateLabel(startDate,s.day)} {s.meal} · {s.recipe.title}</option>)}
          </select>
          <button className="primary" onClick={applyRecipe} disabled={!targetSlot||!!planning}><RefreshCw size={17}/>替换为这道菜</button>
        </div>}
      </div>
    </ShikeDialog>}

    {locationOpen&&<ShikeDialog titleId="location-title" className="location-modal" onDismiss={closeLocation}>
      <div className="modal-heading"><h2 id="location-title">设置采购位置</h2><button className="icon-button" onClick={closeLocation} aria-label="关闭位置设置"><X size={22}/></button></div>
      <div className="settings-content location-fields">
        {error&&<p className="inline-error" role="alert">{error}</p>}
        <button className="primary full" onClick={locate} disabled={locating}>{locating?<LoaderCircle size={18} className="spin"/>:<LocateFixed size={18}/>}使用我的当前位置</button>
        <p className="fine-print">点击后申请定位。查找地址或门店时，位置可能发送给所选地图服务商；采购位置不会写入计划备份。</p>
        <div className="field"><label htmlFor="city-preset">示例城区</label><select id="city-preset" value={location?.source==='Preset'?location.name:''} onChange={e=>{const l=PRESET_LOCATIONS.find(p=>p.name===e.target.value);if(l){setCountry('');setLocation({...l,source:'Preset',country:'CN',coordinateSystem:'GCJ02'});setLocationOpen(false);}}}><option value="" disabled>选择城市与城区</option>{PRESET_LOCATIONS.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}</select></div>
        {service?.geocode&&<div className="field"><label htmlFor="address">查找具体地址</label><div className="inline-field">
          <input id="address" value={address} onChange={e=>{clearGeo();setError('');setAddress(e.target.value);}} maxLength={200} placeholder="城市、街道与门牌号"/>
          <button className="secondary" onClick={geocode} aria-label="查找地址" disabled={geocoding||!address.trim()}>{geocoding?<LoaderCircle size={17} className="spin"/>:<Search size={17}/>}</button>
        </div>{geoCandidates.length>0&&<p className="map-credit">{mapLabel} · 请选择地址</p>}{geoCandidates.map((c,i)=><button className="geo-candidate" key={i} onClick={()=>{setLocation(c);closeLocation();}}><MapPin size={17}/><span>{c.name}{c.level&&<small>地址精度：{c.level}</small>}</span></button>)}</div>}
        <details className="coordinate-details"><summary>手动填写坐标</summary>
          <label>坐标系统<select aria-label="坐标系统" value={manualSystem} onChange={e=>setManualSystem(e.target.value==='GCJ02'?'GCJ02':'WGS84')}><option>WGS84</option><option>GCJ02</option></select></label>
          <div className="field"><label htmlFor="loc-name">位置名称</label><input id="loc-name" value={manualName} onChange={e=>setManualName(e.target.value)} placeholder="例如：公司楼下"/></div>
          <div className="coordinate-grid"><label>经度<input inputMode="decimal" value={manualLng} onChange={e=>setManualLng(e.target.value)}/></label><label>纬度<input inputMode="decimal" value={manualLat} onChange={e=>setManualLat(e.target.value)}/></label></div>
          <button className="secondary full" onClick={()=>{const lng=Number(manualLng),lat=Number(manualLat);if(!manualLng.trim()||!manualLat.trim()||!validCoordinate(lng,lat)){setError('请输入有效的经纬度。');return;}setLocation({name:manualName.trim()||'指定位置',city:'',lng,lat,source:'Manual',coordinateSystem:manualSystem});setLocationOpen(false);setError('');}}>使用这个位置</button>
          <a className="text-link" href="https://lbs.amap.com/tools/picker" target="_blank" rel="noopener noreferrer">打开高德坐标拾取器<ExternalLink size={16}/></a>
        </details>
      </div>
    </ShikeDialog>}
  </div>;
}
