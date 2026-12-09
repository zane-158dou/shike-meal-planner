"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type ReactNode } from "react";
import type { ProfileData, DietaryProfile } from '@/lib/profile-types';
import { recipeAllowedByProfile } from '@/lib/profile-policy';
import Image from "next/image";
import { BookOpen, CalendarDays, ShoppingBasket, MapPin, Settings2, Sparkles, Plus, Minus, Check, ChevronDown, Clock3, Search, LocateFixed, ExternalLink, Download, Upload, X, Navigation, SlidersHorizontal, Store, CircleHelp, ChevronRight, LoaderCircle, KeyRound, CookingPot, Car, Footprints, Bus, SunMoon, History, Egg, Leaf, Timer, ClipboardList, CircleUserRound } from "lucide-react";
import { RECIPES, generatePlan, swapRecipe, aggregateIngredients, reconcileShoppingChecks, shoppingText, validatePreferences, containsAvoided, type Preferences, type Recipe, type MealSlot, type ShoppingItem } from "@/lib/meal-engine";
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
import { AccountEntry, type AccountRetry, type AccountActions } from "./account-entry";
import type { ProfileTab } from "./personal-center";
import { MineOverview } from "./mine-overview";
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
import { MenuCalendar } from "./menu-calendar";
import { HomeOverview, HomeQuickLinks, useBetaHomeClock } from "./home-dashboard";
import { useDietDay } from "./use-diet-day";
import { homeNutrition } from "@/lib/home-nutrition";
import homeStyles from "./home-dashboard.module.css";
import { MealDetail, type FirstMeal } from "./meal-detail";
import { ShoppingList } from "./shopping-list";
import { defaultMenuDay, localDay, menuDayOffset } from "@/lib/menu-calendar";
import { groupShoppingRows } from '@/lib/meal-engine';
import { LocaleSyncNotice, useI18n } from '@/components/i18n-provider';
import { LanguageSwitcher } from '@/components/language-switcher';
import { mapKeywords, type Locale } from '@/lib/i18n';
import { assetPath, fullSiteUrl, isWeaveFox } from '@/lib/site-runtime';
import { workspaceDetails, workspaceMessages, workspaceText } from '@/locales/workspace-messages';
import { recipeDisplay } from '@/lib/recipe-catalog-i18n';
import { ingredientSearchAliases } from '@/lib/ingredient-i18n';
import { onboardingMilestone, useOnboardingStore } from './onboarding-client';
import { ContextualPlusHint, OnboardingUI } from './onboarding-ui';

const VIEW_MODULE = {
  plan: "plan",
  planner: "planner", fit: "planner", recipes: "planner",
  shopping: "shopping", map: "shopping",
  records: "records", insights: "records",
  mine: "mine",
} as const;
type View = keyof typeof VIEW_MODULE;
type Module = typeof VIEW_MODULE[View];

const NAV = [
  {id:"plan", label:"navigation.plan", Icon:CalendarDays},
  {id:"planner", label:"navigation.planner", Icon:CookingPot},
  {id:"shopping", label:"navigation.shopping", Icon:ShoppingBasket},
  {id:"records", label:"navigation.records", Icon:ClipboardList},
  {id:"mine", label:"navigation.mine", Icon:CircleUserRound},
] as const;
const MODULE_NAV: Partial<Record<Module, {label: string; pages: {id: View; label: string}[]}>> = {
  planner: {label:"navigation.plannerTools", pages:[{id:"planner",label:"navigation.routine"},{id:"fit",label:"navigation.fit"},{id:"recipes",label:"navigation.recipes"}]},
  shopping: {label:"navigation.shoppingTools", pages:[{id:"shopping",label:"navigation.list"},{id:"map",label:"navigation.map"}]},
  records: {label:"navigation.recordsTools", pages:[{id:"records",label:"navigation.dietLog"},{id:"insights",label:"navigation.insights"}]},
};

function getView(): View {
  const hash = window.location.hash.slice(1);
  return Object.hasOwn(VIEW_MODULE, hash) ? hash as View : "plan";
}

function PrimaryNavigation({mobile, view, navigate}:{mobile?:boolean; view:View; navigate:(view:View)=>void}) {
  const { t } = useI18n();
  return <nav className={mobile ? "mobile-nav" : "desktop-nav"} aria-label={t(mobile ? 'navigation.mobile' : 'navigation.primary')}>
    {NAV.map(({id,label,Icon}) => <button type="button" key={id} onClick={() => navigate(id)}
      aria-current={VIEW_MODULE[view] === id ? (view === id ? "page" : "true") : undefined}>
      <Icon size={mobile ? 21 : 18} aria-hidden="true"/><span>{t(label)}</span>
    </button>)}
  </nav>;
}
type Flight = {key:string; controller:AbortController};
type PlaceSearch = {scope:object; keyword:string; places:MapPlace[]; error:string};
type Config = {deepseek:boolean;qwen:boolean;amap:boolean;googleServer?:boolean;embedKey?:string};
const regions:Record<string,string>={CN:'中国大陆',HK:'中国香港',MO:'中国澳门',TW:'中国台湾',MY:'马来西亚',SG:'新加坡',GB:'英国',US:'美国',JP:'日本',AU:'澳大利亚'};
type Provider = "deepseek" | "qwen";
type SettingsTab = "appearance" | "ai" | "map" | "data";
const SETTINGS_TABS: SettingsTab[] = ['appearance', 'ai', 'map', 'data'];
const DEFAULTS: Preferences = { people:2, days:3, meals:["晚餐"], diet:"balanced", avoid:[], maxMinutes:30, budget:120 };
const MEALS = ["早餐","午餐","晚餐"];
const mealKeys: Record<string, string> = { 早餐: 'breakfast', 午餐: 'lunch', 晚餐: 'dinner' };
const DIETS = [{id:"balanced",Icon:CookingPot},{id:"protein",Icon:Egg},{id:"vegetarian",Icon:Leaf},{id:"quick",Icon:Timer}];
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
async function post<T>(path:string,body:unknown,signal=AbortSignal.timeout(70000),credentials:RequestCredentials='same-origin',member?:string|null,locale?:Locale):Promise<T> {
  const headers=new Headers({'Content-Type':'application/json'});
  if(locale)headers.set('X-Shike-Locale',locale);
  try{const r=await accountFetch(path,{method:'POST',credentials,headers,body:JSON.stringify(body),signal},member);const d=await r.json().catch(()=>null);
    if(r.status===401&&d&&typeof d==='object'&&'code' in d&&d.code==='AUTH_REQUIRED')throw new SharedLoginRequired('登录状态无效，请重新登录。');
    if(!r.ok)throw new Error(errorText(d,'请求失败，请重试。'));return d as T;
  }finally{if(member&&(path==='/api/plan'||path==='/api/fitness'))refreshMembership(member);}
}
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
  const { t } = useI18n();
  const frame=<div className="map-frame"><iframe title={t('maps.nearbyProvider',{provider:label})} src={src} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>;
  return <div className="map-disclosure"><button className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}><MapPin size={17}/>{t(open?'maps.hide':'maps.show')}</button>
    {open&&<>{children}<button className="subtle" onClick={()=>setFull(true)}>{t('maps.fullscreen')}</button>{full?<ShikeDialog className="map-fullscreen" titleId="map-full-title" onDismiss={()=>setFull(false)}><div className="modal-heading"><h2 id="map-full-title">{label}</h2><button className="secondary" onClick={()=>setFull(false)}>{t('maps.exitFullscreen')}</button></div>{frame}</ShikeDialog>:frame}</>}
  </div>;
}

type Resume = {p:Preferences; note:string; fitness?:FitnessProfile};
function softPrompt(s:DietaryProfile['soft']) {
  return ([['喜欢',s.liked],['不喜欢',s.disliked],['已有食材',s.pantry],['菜系',s.cuisines],['设备',s.equipment],['做法',s.methods],['口味',s.flavors],['厨艺',[s.skill]]] as [string,string[]][]).filter(([,v])=>v.some(Boolean)).map(([k,v])=>`${k}：${v.join('、')}`).join('；');
}
type WorkspaceActions = {resume:(input:Resume)=>void};
export default function ShikeApp() {
  const { locale, t, setAccount } = useI18n();
  const homeClock = useBetaHomeClock();
  const guest = isWeaveFox ? null : undefined;
  const [member,setMember]=useState<string|null|undefined>(guest), identity=useRef<string|null|undefined>(guest);
  const epoch=useRef(0),[version,setVersion]=useState(0);
  const current=useCallback(()=>identity.current===member&&epoch.current===version,[member,version]);
  const [profile,setProfile]=useState<ProfileData|null>(null), revision=useRef(0);
  const [profileError,setProfileError]=useState(''), [reload,setReload]=useState(0);
  const [accountRetry,setAccountRetry]=useState<AccountRetry|null>(null), [accountKey,setAccountKey]=useState(0);
  const [message,notify]=useState(''), actions=useRef<WorkspaceActions>(null);
  const [view,setView]=useState<View>('plan');
  const accountActions = useRef<AccountActions>(null);
  useEffect(() => {
    const update = () => setView(getView());
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  const navigate = useCallback((next:View) => {
    if (getView() !== next) window.history.pushState(null, "", `#${next}`);
    setView(next);
    window.scrollTo({top:0});
  }, []);
  const openAccount = (tab?: ProfileTab) => {
    if (isWeaveFox) { window.open(fullSiteUrl(view === 'records' || view === 'insights' ? view : 'mine'), '_blank', 'noopener,noreferrer'); return; }
    accountActions.current?.open(tab);
  };
  const onMemberChange=useCallback((id:string|null)=>{
    if(identity.current===id)return;
    if(identity.current)setAccountRetry(null);
    if(identity.current && id===null)try{sessionStorage.setItem('shike.onboarding.signed-out','1');}catch{}
    try{if(id)sessionStorage.setItem('shike.session-known','1');else sessionStorage.removeItem('shike.session-known');}catch{}
    setVersion(++epoch.current);
    setAccount(id);
    identity.current=id; revision.current++; setMember(id);setProfile(null);setProfileError('');notify('');
  },[setAccount]);
  const expire=useCallback(()=>{onMemberChange(null);setAccountKey(n=>n+1);notify('authentication.expired');},[onMemberChange]);
  const onProfileChange=useCallback((data:ProfileData)=>{if(identity.current===member&&member){revision.current++;setVersion(++epoch.current);setProfile(data);setProfileError('');}},[member]);
  useEffect(()=>{
    if(!member)return;
    const request=new AbortController(), token=revision.current;
    const current=()=>!request.signal.aborted&&identity.current===member&&revision.current===token;
    void (async()=>{try{
      const r=await accountFetch('/api/profile',{cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])},member);
      if(!current())return;if(r.status===401){expire();return;}if(!r.ok)throw Error();
      const data:unknown=await r.json();if(!isProfile(data))throw Error();if(current())onProfileChange(data);
    }catch{if(current())setProfileError('errors.profile');}})();
    return ()=>request.abort();
  },[member,reload,expire,onProfileChange]);
  useEffect(()=>{if(message){const t=setTimeout(()=>notify(''),4500);return()=>clearTimeout(t);}},[message]);
  const requireLogin=(label:string,input:Resume)=>{if(member){expire();return;}setAccountRetry({label,run:()=>actions.current?.resume(input)});setAccountKey(n=>n+1);};
  return <><header className="topbar" data-ecs-beta={homeClock ? '' : undefined}><div className="topbar-inner">
    <a className="skip-link" href="#workspace" onClick={event=>{event.preventDefault();document.getElementById("workspace")?.focus();}}>{t('common.skip')}</a>
    <button className="brand" onClick={()=>navigate('plan')} aria-label={t('common.home')}><Image src="/favicon.svg" width={34} height={34} alt="" unoptimized/><span className="wordmark">{t('common.brand')}{locale==='zh-CN'&&<> <small>SHIKE</small></>}</span></button>
    <PrimaryNavigation view={view} navigate={navigate}/>
    <div className="topbar-actions"><LanguageSwitcher compact/>{!isWeaveFox&&<AccountEntry actions={accountActions} refined={!!homeClock} key={accountKey} retry={accountRetry} clearRetry={()=>setAccountRetry(null)} notify={notify} onMemberChange={onMemberChange} profile={profile} onProfileChange={onProfileChange} onDietLog={()=>navigate('records')}/>}</div>
  </div></header><LocaleSyncNotice/>{message&&<div className="toast" role="status">{t(message)}</div>}{profileError&&<p role="alert">{t(profileError)}<button onClick={()=>setReload(n=>n+1)}>{t('common.retry')}</button></p>}
  {isWeaveFox&&<aside className="weavefox-banner" data-weavefox-banner><p>{t('weavefox.description')}</p><a className="secondary" href={fullSiteUrl()} target="_blank" rel="noopener noreferrer">{t('weavefox.openFull')} <ExternalLink size={16} aria-hidden="true"/></a></aside>}
  <Workspace key={member?`account:${member}`:'guest'} member={member} profile={profile} current={current} actions={actions} requireLogin={requireLogin} expire={expire} onProfileChange={onProfileChange} view={view} goTo={navigate} openAccount={openAccount} homeClock={homeClock}/></>;
}

function Workspace({member,profile,current,actions,requireLogin,expire,onProfileChange,view,goTo,openAccount,homeClock}:{member:string|null|undefined; profile:ProfileData|null;current:()=>boolean;actions:Ref<WorkspaceActions>;requireLogin:(label:string,input:Resume)=>void;expire:()=>void;onProfileChange:(data:ProfileData)=>void;view:View;goTo:(v:View)=>void;openAccount:(tab?:ProfileTab)=>void;homeClock:Date|null}) {
  const { locale, t } = useI18n();
  const [showPlus,setShowPlus]=useState(false);
  const [helpHost, setHelpHost] = useState<HTMLDivElement | null>(null);
  const onboarding = useOnboardingStore(isWeaveFox ? undefined : member);
  const shoppingMilestone = useRef(false);
  const copy = workspaceMessages[locale];
  const details = workspaceDetails[locale];
  const system = (message: string) => workspaceText(t(message), locale);
  const [sharing,setSharing]=useState<"plan"|"favorites"|Recipe|null>(null);
  useEffect(() => {
    if (!isWeaveFox && "serviceWorker" in navigator) void navigator.serviceWorker.register("/recipe-offline-sw.js").catch(() => {});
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
  const homeEnabled = homeClock !== null;
  const homeVisible = homeEnabled && view === "plan";
  const homeDate = homeClock ? localDay(homeClock) : "";
  const todayIntake = useDietDay(member, homeDate, homeVisible || (homeEnabled && view === "records"), homeVisible);
  const [saveFailed,setSaveFailed]=useState(false);
  const [toast,setToast]=useState("");
  const [error,setError]=useState("");
  const [aiError,setAiError]=useState("");
  const [planning,setPlanning]=useState<'local'|'daily'|'fitness'|null>(null);
  const [fitnessError,setFitnessError]=useState("");
  const [fitnessApplied,setFitnessApplied]=useState<FitnessPlan|null>(null);
  const [reports,setReports]=useState<Reports>({});
  const [fitProfile, setFitProfile] = useState<FitnessProfile | null>(null);
  const fitAbort=useRef<AbortController|null>(null);
  const [historyOpen,setHistoryOpen]=useState(false),[sync,setSync]=useState<SyncState>('idle');
  const [active,setActive]=useState<{track:Track;source:Source}|null>(null);
  const latestCurrent=useRef(current),journal=useRef<Journal|null>(null);
  useEffect(()=>{latestCurrent.current=current;},[current]);
  useEffect(()=>{if(!member)return;let live=true;journal.current=new Journal(member,()=>live&&latestCurrent.current(),status=>{setSync(status);if(status==='synced')onboardingMilestone(member,'first_shopping_list');});return()=>{live=false;journal.current=null}},[member]);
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
  const [configReady,setConfigReady]=useState(isWeaveFox);
  const [aiUsage,setAiUsage]=useState<TokenUsage|null>(null);
  const [apiKey,setApiKey]=useState("");
  const [amapKey,setAmapKey]=useState("");
  const [amapKeyDraft,setAmapKeyDraft]=useState("");
  const [prompt,setPrompt]=useState(initialNote);
  const [lastNote,setLastNote]=useState(initialNote);
  if(lastNote!==initialNote){setLastNote(initialNote);setPrompt(initialNote);}
  const [detail,setDetail]=useState<Recipe|null>(null);
  const [detailSlotId, setDetailSlotId] = useState("");
  const [startWithSwap, setStartWithSwap] = useState(false);
  const detailSlot = slots.find(slot => slot.id === detailSlotId);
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
  const [addDraft, setAddDraft] = useState<string | null>(null);
  const [reviewAmounts, setReviewAmounts] = useState<Record<string, number>>({});
  const [dayChoice, setDayChoice] = useState<{start: string; day: number | "all"} | null>(null);
  const [manageMenu, setManageMenu] = useState(false);
  const [purchaseNotice,setPurchaseNotice]=useState("");
  const [resetSnapshot,setResetSnapshot]=useState<string[] | null>(null);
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
  const defaultKeyword=locale==='en'?mapKeywords(locale)[0]:procurement.defaultKeyword;
  const radii=procurement.id==='malaysia'&&mapId==='google'?[3000,5000,10000,20000]:[1000,2000,3000,5000,10000];
  const radius=radii.includes(requestedRadius)?requestedRadius:3000;
  const keywordInput=draftKeyword??defaultKeyword, keyword=submitted??defaultKeyword;
  const compatible=!!location&&validCoordinate(location.lng,location.lat)&&((mapId==='amap'&&location.source!=='Google Geocoding')||(mapId==='google'&&location.coordinateSystem==='WGS84'));
  const mapLabel=mapId==='amap'?copy.amap:'Google Maps';
  const scope=useMemo(()=>({service,location,mode,country,current}),[service,location,mode,country,current]);
  const placeSearch=placeResult?.scope===scope?placeResult:null;
  const externalUrl=location&&compatible&&service?service.externalSearch(location,keywordInput.trim()||defaultKeyword):mapId==='google'?'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:[keywordInput.trim()||defaultKeyword,regions[country]].filter(Boolean).join(' ')}):'';
  const managedModel = config[provider];
  const hasAI = !isWeaveFox && (managedModel || !!apiKey.trim());
  const recipes=useMemo(()=>[...RECIPES,...customRecipes],[customRecipes]);
  const plannedIngredients=useMemo(()=>aggregateIngredients(slots,preferences.people),[slots,preferences.people]);
  const sourceRows=useMemo(()=>[...plannedIngredients,...extras],[plannedIngredients,extras]);
  const extraIds=useMemo(()=>new Set(extras.map(i=>i.id)),[extras]);
  const menuDays = Array.from(new Set(slots.map(slot => slot.day))).sort((a,b) => a-b);
  const todayOffset = menuDayOffset(startDate, ready ? localDay() : "");
  const selectedDay = dayChoice?.start === startDate && (dayChoice.day === "all" || menuDays.includes(dayChoice.day))
    ? dayChoice.day : defaultMenuDay(menuDays, todayOffset);
  const orderedSlots = [...slots].sort((a,b) => a.day-b.day || MEALS.indexOf(a.meal)-MEALS.indexOf(b.meal));
  const checkedSet=useMemo(()=>new Set(checked),[checked]);
  const ingredients=useMemo(()=>groupShoppingRows(sourceRows,checkedSet),[sourceRows,checkedSet]);
  const completed=ingredients.filter(i=>checkedSet.has(i.id)).length;
  const remaining=ingredients.length-completed;
  const suggestions=useMemo(()=>{
    const items=ingredients.filter(i=>!checkedSet.has(i.id));
    const local=procurement.suggestions(items,draftKeyword??'');
    return locale==='en'?[...new Set([...mapKeywords(locale),...local])]:local;
  },[ingredients,checkedSet,procurement,draftKeyword,locale]);
  const recipeFilters = ["全部", "中式", "早餐", "家常", "高蛋白", "素食", "快手", ...(customRecipes.length ? [PERSONAL_RECIPES] : [])];
  const activeRecipeFilter = recipeFilters.includes(recipeFilter) ? recipeFilter : "全部";
  const matchingRecipes = recipes.filter(recipe => {
    const matchesFilter = activeRecipeFilter === "全部" || (activeRecipeFilter === PERSONAL_RECIPES
      ? customRecipes.includes(recipe)
      : recipe.tags.includes(activeRecipeFilter));
    const query = recipeSearch.trim().normalize('NFKC').toLowerCase();
    if (!matchesFilter || !query) return matchesFilter;
    const shown = recipeDisplay(recipe, 'en');
    return [recipe.title,recipe.description,shown.title,shown.description,...recipe.ingredients.flatMap(item=>ingredientSearchAliases(item.name))]
      .some(value=>value.normalize('NFKC').toLowerCase().includes(query));
  });
  const detailPresentation = detail && recipePresentation(detail);
  const guestWorkspace = !member;

  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      setStartDate(localDay());
      if(guestWorkspace)try { setMapDraft(mapMode(localStorage.getItem(mapPreferenceKey))); } catch { /* Session-only preference. */ }
      if(guestWorkspace){
      try { const raw=localStorage.getItem(STORAGE); if(raw){ const s=JSON.parse(raw);if(s.version===1&&s.preferences&&Array.isArray(s.slots)&&s.slots.length>0&&s.slots.length<=21&&s.slots.every((slot:MealSlot)=>safeRecipe(slot.recipe)&&Number.isInteger(slot.day)&&slot.day>=0&&slot.day<7&&["早餐","午餐","晚餐"].includes(slot.meal))){validatePreferences(s.preferences);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setChecked(Array.isArray(s.checked)?s.checked.filter((x:unknown)=>typeof x==="string"):[]);if(Array.isArray(s.extras))setExtras(s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&Number.isFinite(i.quantity)&&i.quantity>0&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)).slice(0,100));if(Array.isArray(s.customRecipes))setCustomRecipes(s.customRecipes.filter(safeRecipe).slice(0,120));if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);if(typeof s.planSource==="string")setPlanSource(s.planSource);if(typeof s.explanation==="string")setExplanation(s.explanation);}} } catch { setToast("未能恢复上次计划，已打开新的用餐计划。"); }
      }
      setReady(true);
    },0);
    if (isWeaveFox) return () => window.clearTimeout(timer);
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
  },[guestWorkspace]);
  useEffect(()=>{checkedRef.current=checked;},[checked]);
  useEffect(()=>{
    if (!ready||member||(member===undefined&&!offlineGuest())||!current()) return;
    let failed = false;
    try { localStorage.setItem(STORAGE,JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation}));
      if(shoppingMilestone.current&&(slots.length||extras.length)){shoppingMilestone.current=false;onboardingMilestone(member,'first_shopping_list');} }
    catch { failed = true; }
    const timer = window.setTimeout(() => setSaveFailed(failed), 0);
    return () => window.clearTimeout(timer);
  },[ready,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation,member,current]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),4200);return()=>clearTimeout(t);},[toast]);

  function clearSearch(){searchFlight.current?.controller.abort();searchFlight.current=null;setSearching(false);setPlaceResult(null);setSelectedPlace(undefined);setEmbedOpen(false);}
  function clearGeo(){geoFlight.current?.controller.abort();geoFlight.current=null;setGeocoding(false);setGeoCandidates([]);}
  useEffect(()=>()=>{
    searchFlight.current?.controller.abort();searchFlight.current=null;
    geoFlight.current?.controller.abort();geoFlight.current=null;
    gpsEpoch.current++;
  },[scope,view]);
  const [mapSession,setMapSession]=useState({scope,view,mapId});
  if(mapSession.scope!==scope||mapSession.view!==view){
    if (mapSession.view !== view) {
      setError("");
      setDetail(null);
      if (view !== "map") setDirectoryIntent("");
    }
    setMapSession({scope,view,mapId});setSearching(false);setGeocoding(false);setLocating(false);setGeoCandidates([]);setSelectedPlace(undefined);setEmbedOpen(false);
    if(mapSession.mapId!==mapId){setKeywordInput(null);setKeyword(null);setRouteMode('walk');setAddress('');}
  }
  async function searchFor(value:string){
    const query=value.trim()||defaultKeyword, key=JSON.stringify([query,radius]);
    if(searchFlight.current?.key===key)return;
    clearSearch();setKeywordInput(query);setKeyword(query);
    if(!service?.nearby||!location||!compatible||!current())return;
    const controller=new AbortController(); searchFlight.current={key,controller};setSearching(true);
    const live=()=>current()&&searchFlight.current?.controller===controller;
    try{const places=await service.nearby(location,query,radius,AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));
      if(live()){const valid=places.filter(p=>p?.provider===mapId&&p.id&&p.name&&validCoordinate(p.longitude,p.latitude));setPlaceResult({scope,keyword:query,places:valid,error:''});if(valid.length)onboardingMilestone(member,'first_store_search');}
    }catch(e){if(live())setPlaceResult({scope,keyword:query,places:[],error:e instanceof TypeError||e instanceof DOMException?'暂时无法查询门店，可在外部地图继续搜索。':(e as Error).message});}
    finally{if(live()){searchFlight.current=null;setSearching(false);}}
  }
  function openSettings(tab: SettingsTab = "data"){
    if(isWeaveFox&&(tab==='ai'||tab==='map')){window.open(fullSiteUrl(tab==='ai'?'planner':'map'),'_blank','noopener,noreferrer');return;}
    setAmapKeyDraft(amapKey);setSettingsTab(tab);setSettings(true);setError("");
  }
  function getPrefs(){return {...draft,avoid:avoidText.split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean).slice(0,20)};}
  function updatePurchases(next: MealSlot[], people: number, message: string) {
    const planned = aggregateIngredients(next, people);
    if(member===null&&planned.length)shoppingMilestone.current=true;
    const nextIngredients = [...planned, ...extras];
    const previousChecks = new Set(checkedRef.current);
    const { increased, removed } = reconcileShoppingChecks(sourceRows, nextIngredients, checkedRef.current);
    setChecked(current => reconcileShoppingChecks(sourceRows, nextIngredients, current).retained);
    setResetSnapshot(null);
    const previouslyRequired = new Map(plannedIngredients.map(item => [item.id, item.quantity]));
    setReviewAmounts(previous => {
      const amounts: Record<string, number> = {};
      for (const item of planned) {
        const old = previousChecks.has(item.id) ? previouslyRequired.get(item.id) : previous[item.id];
        if (old !== undefined && item.quantity > old) amounts[item.id] = old;
      }
      return amounts;
    });
    const changes = [increased ? "有 " + increased + " 项已购食材用量增加，请重新确认。" : "", removed ? "已从清单移出 " + removed + " 项不再需要的已购食材。" : ""].join("");
    setPurchaseNotice(changes);
    setToast(message + changes);
  }
  function showMenu(choice: typeof dayChoice = null) {
    setDayChoice(choice);
    setManageMenu(false);
    goTo("plan");
    requestAnimationFrame(() => {
      menuHeading.current?.focus({preventScroll: true});
      menuHeading.current?.scrollIntoView({block: "start"});
    });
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
      onProfileChange(data);onboardingMilestone(member,'profile_completed');setToast('默认偏好已保存，硬性限制未更改。');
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
      },undefined,member?'same-origin':'omit',member,locale);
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
      onboardingMilestone(member,'first_plan_generated');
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
    track.version=1;track.last=JSON.stringify(snapshot);onboardingMilestone(member,'first_shopping_list');return true;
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
    setPreferences(p);setDraft(p);setAvoidText(p.avoid.join('、'));setStartDate(f.startDate);setFitProfile(f);setReports(r.nutritionReports);setFitnessApplied(r.fitnessPlan);
    setPlanSource('健身规划 · 七天联合优化');setError('');setExplanation('');setAiUsage(null);showMenu();
  }
  async function generateFitnessAI(p: Preferences, profile: FitnessProfile, note:string,localOnly=false) {
    if (isWeaveFox) { window.open(fullSiteUrl('fit'), '_blank', 'noopener,noreferrer'); return; }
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
        "/api/plan", {planId,requestId:globalThis.crypto?.randomUUID?.(),preferences:p,fitness:profile,prompt:note,localOnly:localOnly||!hasAI,...connection},abort.signal,member?'same-origin':'omit',member,locale,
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
      setFitProfile(profile);setReports(result.nutritionReports);
      setFitnessApplied(result.fitnessPlan);
      setPlanSource(result.source==='ai'?`AI 健身规划 · ${result.model}`:'本地健身规划');
      setExplanation(member?result.explanation??'':'');
      setAiUsage(result.usage??null);
      if(result.source==='ai')onboardingMilestone(member,'first_plan_generated');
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
    if (isWeaveFox) { window.open(fullSiteUrl('fit'), '_blank', 'noopener,noreferrer'); return; }
    if(!fitnessApplied||planning)return;if(!fitProfile){setError('此历史计划未关联原始健身输入。请重新确认健身目标再复算。');return;}
    setPlanning('fitness');setError('');
    try{const r=await post<{recipe:Recipe;report:Reports[string]}>('/api/fitness',{action,day:slot.day,meal:slot.meal,fitness:{...fitProfile,startDate},preferences,recipe},undefined,member?'same-origin':'omit',member,locale);
      if(!safeRecipe(r.recipe)||!r.report)throw Error('复算结果不完整，原餐次未更改。');
      if(!current())return;
      if(action==='replace')swapped(slot.recipe,r.recipe);
      const next=slots.map(s=>s.id===slot.id?{...s,recipe:r.recipe}:s);updatePurchases(next,preferences.people,'餐次已复算，采购数量已同步。');setSlots(next);if(weeklyReport)setPlanSource('健身规划 · 餐次已改，原七天评分失效');setReports(prev=>({...prev,[r.recipe.id]:r.report}));if(detail)setDetail(action === 'replace' ? null : r.recipe);
    }catch(e){if(current()){if(member&&e instanceof SharedLoginRequired)expire();else setError((e as Error).message);}}finally{setPlanning(null)}
  }
  function redate(date:string){
    if(!date||planning)return;
    if(fitnessApplied&&!fitProfile){setError('请先重新确认健身目标再修改日期。');return;}
    if(fitnessApplied&&fitProfile){try{const plan=buildFitnessPlan({...fitProfile,startDate:date},preferences.days,preferences.meals);const next={...reports};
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
  function recommendRecipe(slot: MealSlot) {
    const next = chooseLocal(preferences, (pool, seed) => swapRecipe(slots, slot.id, preferences, pool, seed));
    return next.find(meal => meal.id === slot.id)!.recipe;
  }
  function toggleItem(ids: string[]) {
    setChecked(previous => previous.includes(ids[0])
      ? previous.filter(id => !ids.includes(id))
      : [...new Set([...previous, ...ids])]);
    setReviewAmounts(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => !ids.includes(id))));
    setPurchaseNotice("");
  }
  async function copyList(){const text=shoppingText(ingredients,checkedSet,locale);try{await navigator.clipboard.writeText(text);setToast('shellCopy.listCopied');}catch{if(!current())return;download(t('shellCopy.listFile'),text);setToast('shellCopy.listDownloaded');}}
  function exportBackup(){try {const share=member?null:readShareArchive(localStorage);download('shike-meal-plan.json',JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation,...(share&&(share.favorites.length||Object.keys(share.checks).length)?{share}:{})},null,2),'application/json');setToast('计划已导出。');} catch {setError('无法生成备份。');}}
  async function restoreBackup(file?:File){if(!file)return;try{if(file.size>16*1024*1024)throw new Error("文件过大，请使用食刻导出的计划。");const s=JSON.parse(await file.text());if(member||!current())return;if(s.version!==1||!Array.isArray(s.slots)||!s.slots.length||s.slots.length>21||!s.slots.every((v:MealSlot)=>safeRecipe(v.recipe)&&Number.isInteger(v.day)&&v.day>=0&&v.day<7&&["早餐","午餐","晚餐"].includes(v.meal)))throw new Error("不是有效的食刻计划备份。");validatePreferences(s.preferences);if(s.share!==undefined)restoreShareArchive(localStorage,s.share);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setChecked(Array.isArray(s.checked)?s.checked.filter((v:unknown)=>typeof v==="string"):[]);setExtras(Array.isArray(s.extras)?s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)&&Number.isFinite(i.quantity)&&i.quantity>0).slice(0,100):[]);setCustomRecipes(Array.isArray(s.customRecipes)?s.customRecipes.filter(safeRecipe).slice(0,120):[]);if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);setPlanSource(typeof s.planSource==="string"?s.planSource:"已恢复计划");setExplanation(typeof s.explanation==="string"?s.explanation:"");setAiUsage(null);setFitnessApplied(null);setReviewAmounts({});setPurchaseNotice("");setResetSnapshot(null);setSettings(false);goTo("plan");setToast("计划和采购进度已恢复。");}catch(e){setError((e as Error).message);}if(backupInput.current)backupInput.current.value="";}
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
  function addItem(name: string, quantity: number, unit: string) {
    if (!name.trim() || !Number.isFinite(quantity) || quantity <= 0 || quantity > 50000) {
      setToast("请填写食材名称和有效数量。");
      return false;
    }
    if (extras.length >= 100) { setToast("自定义食材最多 100 项。"); return false; }
    setExtras(previous => [...previous, {id: `custom-${crypto.randomUUID()}`, name: name.trim().slice(0,50),
      quantity, unit: unit.trim().slice(0,10) || "份", category: "蔬菜水果", recipes: ["手动添加"]}]);
    setResetSnapshot(null);
    if(member===null)shoppingMilestone.current=true;
    setToast("食材已加入清单。");
    return true;
  }

  function openRecipe(recipe: Recipe, slotId = "", swap = false) {
    setDetailSlotId(slotId);
    setStartWithSwap(swap);
    setDetail(recipe);
    setError("");
  }

  async function applyRecipe(recipe: Recipe, target: MealSlot | undefined, first?: FirstMeal) {
    if (planning || !accountReady || !current() || fitnessApplied || planSource.includes("健身")) return;
    if (target ? !slots.includes(target) : slots.length || !first) return;
    const prefs = first ? {...getPrefs(), days: 1, meals: [first.meal]} : preferences;
    if (containsAvoided(recipe, prefs.avoid) || (member && !recipeAllowedByProfile(recipe, prefs, profile?.dietary ?? null))) {
      setError("这道菜不符合饮食限制，请选择其他菜谱。");
      return;
    }
    setPlanning("local");
    setError("");
    try {
      const next = target ? slots.map(s => s.id === target.id ? {...s, recipe} : s)
        : [{id: `day-0-${first!.meal}`, day: 0, meal: first!.meal, recipe}];
      validatePreferences(prefs);
      if (!await checkLocal(prefs, next)) return;
      if (first) {
        beginHistory(`${first.date} 自选菜单`, {method: "manual"});
        setStartDate(first.date);
        setPreferences(prefs);
        setDraft(prefs);
      } else {
        swapped(target?.recipe, recipe);
        manualOrdinary();
      }
      updatePurchases(next, prefs.people, first ? "已加入计划，采购清单已更新。" : "已替换这餐，采购清单已更新。");
      setSlots(next);
      setPlanSource("自选菜谱组合");
      setExplanation("");
      setAiUsage(null);
      setDetail(null);
      if (!detailSlotId) {
        showMenu({start: first?.date ?? startDate, day: target?.day ?? 0});
      }
    } catch (e) {
      if (current()) setError((e as Error).message);
    } finally {
      if (current()) setPlanning(null);
    }
  }
  const pendingResume=useRef<Resume|null>(null);
  useImperativeHandle(actions,()=>({resume:(input:Resume)=>{
    if(!member||!current())return;goTo(input.fitness?"fit":"planner");pendingResume.current=input;setToast('正在准备重新生成…');
  }}));
  useEffect(()=>{
    const input=pendingResume.current;if(!input||!configReady||!accountReady||planning||!current())return;
    const timer=setTimeout(()=>{if(!current()||pendingResume.current!==input)return;pendingResume.current=null;if(input.fitness)void generateFitnessAI(input.p,input.fitness,input.note);else void generateAI(input);},0);
    return ()=>clearTimeout(timer);
  });

  const sharedRecipe = sharing && typeof sharing !== "string" ? sharing : null;
  const sharedSlot = sharedRecipe ? (detailSlot?.recipe === sharedRecipe ? detailSlot : undefined) ?? {id:`library-${sharedRecipe.id}`,day:0,meal:"食谱",recipe:sharedRecipe} : null;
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
    setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join('、'));setSlots(s.slots);setWeeklyReport(s.weeklyReport??null);setStartDate(s.startDate);setExtras(s.extras);setChecked(s.checked);setReports(s.reports??{});setFitnessApplied(s.fitnessPlan??null);setFitProfile(fitnessInput(s) ?? null);setExplanation(s.explanation??'');setPlanSource(s.mode==='fitness'?'历史健身规划':'历史菜单');setAiUsage(null);setReviewAmounts({});setPurchaseNotice('');setResetSnapshot(null);setHistoryOpen(false);goTo('plan');setToast('已恢复菜单与采购进度。');}
  async function regenerateHistory({snapshot:s}:Saved){if(!member||!current()||planning||!accountReady)return;const p=s.preferences;setHistoryOpen(false);goTo(s.mode==='fitness'?'fit':'planner');setDraft(p);setAvoidText(p.avoid.join('、'));if(s.mode==='fitness'){const input=fitnessInput(s);if(!input){setToast('已载入用餐偏好，请重新确认健身目标后生成。');return}await generateFitnessAI(p,{...input,startDate:s.startDate},'')}else if(s.method==='ai')await generateAI({p,note:''});else await generate(p)}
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
    setExtras(r.next);setChecked(retained);setResetSnapshot(null);setReviewAmounts({});setPurchaseNotice('已导入历史采购清单；新增用量待买，原有勾选已保留。');setHistoryOpen(false);goTo('shopping');setToast('已导入采购清单，当前菜单未更改。');
  }
  const historyTools = member && (
    <div className="plan-toolbar history-tools">
      <button className="secondary" disabled={!accountReady||!!planning} aria-haspopup="dialog" onClick={()=>setHistoryOpen(true)}><History size={17} aria-hidden="true"/>{details.history}</button>
      <span className="fine-print" role="status">{details.sync[sync]}</span>
      {sync==='pending'&&<button className="secondary" onClick={()=>void journal.current?.run()}>{details.syncRetry}</button>}
      {sync==='conflict'&&<button className="secondary" onClick={()=>journal.current?.fork()}>{details.fork}</button>}
    </div>
  );
  const isMalaysia=procurement.id==='malaysia';
  function shopDirectory(){setDirectoryIntent(listIntent(ingredients.filter(i=>!checkedSet.has(i.id))));goTo('map');}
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
  const regionName = (id:string, name:string) => locale==='en'?new Intl.DisplayNames(['en'],{type:'region'}).of(id)??name:name;
  const mapOptions=<><div className="map-selectors"><label>{copy.mapCountry}<select aria-label={copy.mapCountry} value={country} onChange={e=>chooseProcurementCountry(e.target.value)}><option value="">{copy.mapAutoCountry}</option>{Object.entries(regions).map(([id,name])=><option key={id} value={id}>{regionName(id,name)}</option>)}</select></label>
    <label>{copy.mapProvider}<select aria-label={copy.mapProvider} value={mode} disabled={mapSaving} onChange={e=>chooseMapMode(e.target.value)}><option value="auto">{copy.mapAuto}</option><option value="amap">{copy.amap}</option><option value="google">Google Maps</option></select></label></div>
    {!country&&!isMalaysia&&<div className="map-region-shortcut"><button type="button" className="secondary" onClick={()=>chooseProcurementCountry('MY')}><Store size={17} aria-hidden="true"/>{copy.shopInMalaysia}</button></div>}
    {member&&<><button type="button" className="secondary" disabled={!profile||mapSaving} onClick={()=>void saveMapMode()}>{copy.saveMap}</button><p className="fine-print">{copy.saveMapHint}</p></>}
    <p className="map-location-note" id="map-location-note">{!service?copy.mapChoose:copy.mapSelected(mapLabel)+(!compatible?copy.mapCompatible:!service.nearby?copy.mapLiveUnavailable:'')} {copy.mapPrivacyHint}<a href={assetPath('/map-privacy.html')} target="_blank" rel="noopener noreferrer">{copy.mapPrivacy}</a></p></>;
  const moduleNav = MODULE_NAV[VIEW_MODULE[view]];
  const fitnessReady = configReady && ready && accountReady && member !== undefined;
  const reportViewed = useCallback(() => {
    if(!current())return;
    if(member===null){onboardingMilestone(member,'nutrition_viewed');return;}
    if(!member||sync!=='synced'||!active?.track.version)return;
    void accountFetch('/api/onboarding/nutrition',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({planId:active.track.id,version:active.track.version}),signal:AbortSignal.timeout(8000)},member)
      .then(response=>{if(response.ok&&current())onboardingMilestone(member,'nutrition_viewed');}).catch(()=>{});
  },[active,current,member,sync]);
  return <div data-ecs-beta={homeEnabled ? '' : undefined} className={`app-shell view-${view}${homeVisible ? ' ' + homeStyles.page : ''}`}>
    <div className="workspace">
      <main id="workspace" tabIndex={-1}>
        {moduleNav && <nav className="module-nav" aria-label={t(moduleNav.label)}>
          {moduleNav.pages.map(({id,label}) => <button type="button" key={id} onClick={() => goTo(id)}
            aria-current={view === id ? "page" : undefined}>{t(label)}</button>)}
        </nav>}
        {homeVisible && ready && <HomeOverview now={homeClock} nickname={profile?.nickname} member={member}
          menu={homeNutrition(homeDate, startDate, orderedSlots, reports, fitnessApplied, (profile?.history ?? []).map(snapshot => snapshot.result))}
          intake={todayIntake} navigate={goTo} jumpToMenu={() => slots.length ? showMenu() : goTo('planner')}/>}
        {!isWeaveFox&&<OnboardingUI store={onboarding} view={view} compactHome={homeEnabled} helpHost={helpHost} navigate={goTo} openPlus={()=>homeEnabled ? openAccount('membership') : setShowPlus(true)} busy={!!(planning||settings||detail||locationOpen||historyOpen||sharing||preferencesOpen||saving||searching||locating)||!ready||(!!member&&!accountReady)} ai={hasAI} maps={!!service?.nearby} hasNutrition={!!fitnessApplied&&Object.values(reports).some(r=>r?.coverage>0)}/>}
        {member&&historyOpen&&<HistoryLibrary account={member} current={current} close={()=>setHistoryOpen(false)} restore={restoreHistory} regenerate={regenerateHistory} favoriteRecord={favoriteRecord} check={checkReuse} importList={importHistoryList} planned={plannedIngredients} extras={extras} updated={(id,expected,v,title,deleted)=>{if(active?.track.id!==id||active.track.version!==expected)return;if(deleted){setActive(null);setSync('idle')}else setActive({...active,track:{...active.track,version:v,title:title??active.track.title}})}}/>}
        {error&&!settings&&!detail&&!locationOpen&&<div className="error-banner" role="alert"><CircleHelp size={19}/><span>{system(error)}</span><button onClick={()=>setError("")} aria-label={copy.dismissError}><X size={17}/></button></div>}
        {saveFailed&&<div className="error-banner" role="alert"><CircleHelp size={19}/><span>{copy.saveDeviceFailed}</span><button className="subtle" onClick={exportBackup}>{copy.exportBackup}</button></div>}
        <div hidden={view !== "plan"}>
          {slots.length > 0 ? <section className="menu-section menu-first" aria-labelledby="menu-heading">
            <div className="section-heading" data-tour="planned-recipes">
              <div>
                <h1 id="menu-heading" ref={menuHeading} tabIndex={-1}>{t(fitnessApplied ? 'mealPlanner.fitnessMenu' : selectedDay === todayOffset ? 'mealPlanner.todayMenu' : 'mealPlanner.myMenu')}</h1>
                <p>{t('plannerControls.summary',{people:preferences.people,days:preferences.days,meals:slots.length})}</p>
              </div>
              <button className="secondary" aria-expanded={manageMenu} aria-controls="menu-management" onClick={() => setManageMenu(!manageMenu)}>
                <SlidersHorizontal size={16} aria-hidden="true"/>{t('plannerControls.manage')}
              </button>
            </div>
            {manageMenu && <div className="plan-toolbar menu-management" id="menu-management">
              <label className="date-field">{t('plannerControls.startDate')}<input aria-label={t('shellCopy.startDate')} type="date" disabled={!!planning} value={startDate} onChange={e=>redate(e.target.value)}/></label>
              <label className="date-field">{t('plannerControls.menuPeople')}<select disabled={!!planning || !!fitnessApplied || planSource.includes("健身")} value={preferences.people} onChange={e=>{
                const people = Number(e.target.value);
                updatePurchases(slots, people, "已按人数更新采购数量。");
                setPreferences(p => ({...p, people}));
                setDraft(p => ({...p, people}));
              }}>{Array.from({length:8},(_,i)=><option key={i} value={i+1}>{t('plannerControls.people',{count:i+1})}</option>)}</select></label>
              <button className="secondary" onClick={()=>setSharing("plan")}><Download size={16}/>{t('plannerControls.share')}</button>
              {member && active && <button className="secondary" disabled={favoriting} onClick={()=>void addFavorite()}>{t('plannerControls.favorite')}</button>}
              <small>{system(planSource)}</small>
            </div>}
            {fitnessApplied ? <FitnessResults key={startDate} plan={fitnessApplied} slots={orderedSlots} reports={reports}
              visible={view==='plan'} onNutritionViewed={reportViewed} busy={!!planning} open={slot => openRecipe(slot.recipe, slot.id)} replace={slot => openRecipe(slot.recipe, slot.id, true)}/>
              : <MenuCalendar start={startDate} days={menuDays} slots={orderedSlots} selected={selectedDay} todayOffset={todayOffset}
                  select={day => setDayChoice({start: startDate, day})} busy={!!planning}
                  open={slot => openRecipe(slot.recipe, slot.id)} replace={slot => openRecipe(slot.recipe, slot.id, true)}/>}
            {!homeEnabled && <div className="menu-to-list">
              <span><ShoppingBasket size={18} aria-hidden="true"/>{remaining ? t('plannerControls.remaining',{count:remaining}) : t('plannerControls.allReady')}</span>
              <button className="primary" onClick={() => goTo("shopping")}>{t('plannerControls.viewList')}</button>
            </div>}
            {purchaseNotice && <p className="purchase-notice">{system(purchaseNotice)}</p>}
            {weeklyReport&&fitnessApplied&&<WeeklyResults result={{slots,weeklyReport,fitnessPlan:fitnessApplied,nutritionReports:reports}} title={t('plannerControls.optimizationReport')}/>}
            {(explanation||isAiPlan)&&<div className="plan-notes">
              {explanation&&<div><h3>{t('mealPlanner.explanation')}</h3><p>{explanation}</p></div>}
              {isAiPlan&&<details className="token-usage">
                <summary>{copy.usage}</summary>
                {aiUsage ? <dl>
                  <div><dt>{copy.input}</dt><dd>{aiUsage.inputTokens?.toLocaleString(locale)??copy.unavailable}</dd></div>
                  <div><dt>{copy.output}</dt><dd>{aiUsage.outputTokens?.toLocaleString(locale)??copy.unavailable}</dd></div>
                  <div><dt>{copy.total}</dt><dd>{aiUsage.totalTokens?.toLocaleString(locale)??copy.unavailable}</dd></div>
                  {aiUsage.cacheHitTokens!==null&&<div><dt>{copy.cacheHit}</dt><dd>{aiUsage.cacheHitTokens.toLocaleString(locale)}</dd></div>}
                  {aiUsage.cacheMissTokens!==null&&<div><dt>{copy.cacheMiss}</dt><dd>{aiUsage.cacheMissTokens.toLocaleString(locale)}</dd></div>}
                  {aiUsage.reasoningTokens!==null&&<div><dt>{copy.reasoning}</dt><dd>{aiUsage.reasoningTokens.toLocaleString(locale)}</dd></div>}
                </dl> : <p>{copy.noUsage}</p>}
              </details>}
            </div>}
          </section> : <section className="plan-intro" aria-labelledby="plan-title">
            <div className="plan-intro-copy"><h1 id="plan-title">{t('mealPlanner.intro')}</h1><p>{t('mealPlanner.introDetail')}</p></div>
            <div className="plan-intro-image"><Image src="/editorial-kitchen.webp" alt="" width={1050} height={788} unoptimized/></div>
          </section>}
          {homeEnabled ? <HomeQuickLinks remaining={remaining} hasItems={ingredients.length > 0} navigate={goTo}/> : <div className="module-actions">
            <button className={slots.length ? "secondary" : "primary"} onClick={() => goTo("planner")}><CookingPot size={17} aria-hidden="true"/>{t(slots.length ? 'plannerControls.replan' : 'plannerControls.newMenu')}</button>
            <button className="secondary" onClick={() => goTo("records")}><ClipboardList size={17} aria-hidden="true"/>{t('plannerControls.log')}</button>
          </div>}
        </div>
        {view === "plan" && historyTools}
        {view === "fit" && !fitnessReady && <p role="status">{t('plannerControls.loadingFitness')}</p>}
        <div hidden={view !== "fit" || !fitnessReady}>
          <FitnessPanel
            nextCycleRef={nextCycleRef}
            sync={{initial:profile?.fitnessDefaults,version:profile?.updatedAt??'empty',current,write:async(value,version,signal)=>{
              if(!member||!profile||!current())throw Error('PROFILE_VERSION_CONFLICT');
              const r=await accountFetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json','X-Shike-Profile-Version':version},body:JSON.stringify({fitnessDefaults:value}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])},member);
              if(!current()||signal.aborted)throw Error('PROFILE_VERSION_CONFLICT');
              if(r.status===401){expire();throw Error('AUTH_REQUIRED');}if(r.status===409)throw Error('PROFILE_VERSION_CONFLICT');
              const data:unknown=await r.json();if(!r.ok||!isProfile(data))throw Error('PROFILE_UNAVAILABLE');
              if(!current()||signal.aborted)throw Error('PROFILE_VERSION_CONFLICT');
              setFitSeed(old=>({...old,key:JSON.stringify([data.dietary,data.fitness,data.fitnessDefaults])}));onProfileChange(data);onboardingMilestone(member,'profile_completed');
            }}}
            weekly={{account:member,current,revision:menuRevision,apply:applyWeekly,validate:(r,p)=>completeMenu(r.slots,p)&&weeklyDataValid(r,p)}}
            key={JSON.stringify([fitSeed.version,member===undefined?'loading':member===null?'guest':'account:'+member])} dietary={profile?.dietary??null} initialFitness={profile?.fitness??null} onSaveDefaults={member&&profile?saveDefaults:undefined} saving={saving}
            startDate={startDate} busy={!!planning} generating={planning==="fitness"} ready={fitnessReady}
            available={hasAI} error={system(fitnessError)} onCancel={()=>fitAbort.current?.abort()} onSettings={()=>openSettings('ai')} onGenerate={generateFitnessAI}
          />
        </div>
        {view === "planner" && <section className="planner" aria-labelledby="ai-planner-title">
            <div className="planner-heading" data-tour="meal-planner">
              <span className="planner-icon"><Sparkles size={22} aria-hidden="true"/></span>
              <h1 id="ai-planner-title">{t('navigation.routine')}</h1>
            </div>
            <div className="planner-copy">
              <div className="planner-input">
                <label htmlFor="planner-input">{t('plannerControls.aiRequest')}</label>
                <textarea id="planner-input" value={prompt} onChange={e=>setPrompt(e.target.value)} maxLength={2000} placeholder={t('plannerControls.aiExample')} rows={2}/>
              </div>
              <div className="planner-controls" data-tour="planning-budget">
                <button className="preference-link" data-tour="meal-preferences" onClick={() => setPreferencesOpen(true)} aria-haspopup="dialog" disabled={!!planning}>
                  <span className="preference-icon"><SlidersHorizontal size={19} aria-hidden="true"/></span>
                  <span className="preference-copy"><b>{t('mealPlanner.preferences')}</b><small>{t('plannerControls.summary',{people:draft.people,days:draft.days,meals:draft.meals.length})} · {draft.meals.map(meal=>t(`mealPlanner.${mealKeys[meal]}`)).join(locale==='en'?', ':'、')}</small></span>
                  <ChevronRight size={17} aria-hidden="true"/>
                </button>
                <div className="planner-actions">
                  {isWeaveFox ? <a className="primary ai-action" href={fullSiteUrl('planner')} target="_blank" rel="noopener noreferrer"><Sparkles size={18} aria-hidden="true"/> {t('weavefox.openAI')}</a> : <button className="primary ai-action" onClick={()=>void generateAI()} disabled={!!planning||!configReady||!ready||!accountReady||member===undefined}>
                    {planning==="daily"?<LoaderCircle size={18} className="spin" aria-hidden="true"/>:<Sparkles size={18} aria-hidden="true"/>} {t(planning==="daily"?'plannerControls.planning':'plannerControls.generateAI')}
                  </button>}
                  <button className="secondary" onClick={()=>void generate()} disabled={!!planning||!ready||!accountReady}><CookingPot size={18} aria-hidden="true"/>{t('plannerControls.generateLocal')}</button>
                </div>
              </div>
            </div>
            {member && <MembershipPanel compact accountId={member} isCurrent={current} onExpired={expire}
              hint={data=><ContextualPlusHint store={onboarding} data={data} relevant={isAiPlan&&preferences.days===1&&!planning&&!preferencesOpen&&!settings}
                open={()=>{goTo('mine');if(homeEnabled)openAccount('membership');else setShowPlus(true);}}/>}/>}
            {!isWeaveFox&&<p className="planner-note">{t(planning?'plannerControls.pending':'plannerControls.privacy')}</p>}
            {aiError&&<p className="inline-error" role="alert">{system(aiError)}</p>}
        </section>}

        {view === "records" && <DietLogPanel account={member} startDate={startDate} slots={orderedSlots} onLogin={()=>openAccount()} todayData={homeEnabled ? todayIntake : undefined}
          history={sync==='synced'&&active?.track.version?{id:active.track.id,version:active.track.version}:undefined}/>}
        {view === "insights" && <InsightsPanel key={member??'guest'} account={member} onLogin={()=>openAccount()} onNextCycle={(days,end)=>{
          goTo("fit");
          nextCycleRef.current?.(days,end);
        }}/>}
        {view === "mine" && homeEnabled && <MineOverview member={member} nickname={profile?.nickname}
          openAccount={openAccount} openSettings={()=>openSettings()} openAppearance={()=>openSettings('appearance')}
          favorites={()=>setSharing("favorites")} history={historyTools}
          membership={member && <MembershipPanel compact accountId={member} isCurrent={current} onExpired={expire}
            hint={data=><strong>{data.plans.find(plan=>plan.tier===data.tier)?.name}</strong>}/>}
        />}
        {view === "mine" && !homeEnabled && <>
          <section className="page-heading"><div><h1>{t('profile.title')}</h1><p>{t('profile.description')}</p></div></section>
          <div className="module-actions">
            <button className="primary" aria-haspopup={isWeaveFox?undefined:'dialog'} onClick={()=>openAccount()}><CircleUserRound size={18} aria-hidden="true"/>{t(member ? 'shellCopy.account' : 'shellCopy.signIn')}</button>
            {!member && <button className="secondary" onClick={() => setSharing("favorites")} aria-haspopup="dialog"><BookOpen size={17} aria-hidden="true"/>{t('shellCopy.localFavorites')}</button>}
            <button className="secondary" aria-haspopup="dialog" onClick={() => openSettings()}><Settings2 size={18} aria-hidden="true"/>{t('shellCopy.backups')}</button>
          </div>
          {historyTools}
          {member && <MembershipPanel compact={!showPlus} accountId={member} isCurrent={current} onExpired={expire}/>}
        </>}

        {view === "shopping" && <ShoppingList slots={slots} items={ingredients} extraIds={extraIds} checked={checkedSet} review={reviewAmounts}
          addDraft={addDraft} setAddDraft={setAddDraft}
          subtitle={`${planSource.includes('健身') ? copy.fitnessPrefix : ''}${copy.shoppingSubtitle(preferences.people, slots.length)}`}
          notice={system(purchaseNotice)} shopLabel={isMalaysia ? copy.shopMalaysia : copy.shop} onShop={shopDirectory}
          onPlan={() => goTo("plan")} onToggle={toggleItem} onAdd={addItem} onCopy={copyList}
          onDelete={ids => {
            setExtras(previous => previous.filter(item => !ids.includes(item.id)));
            setChecked(previous => previous.filter(id => !ids.includes(id)));
            setResetSnapshot(null);
          }}
          onDownload={() => download(t('shellCopy.listFile'),shoppingText(ingredients,checkedSet,locale))}
          onReset={() => { setResetSnapshot(checked); setChecked([]); setToast("采购勾选已重置。"); }}
          onUndo={resetSnapshot ? () => {
            setChecked(previous => [...new Set([...previous, ...resetSnapshot])]);
            setResetSnapshot(null); setToast("采购勾选已恢复。");
          } : undefined}
          pricePanel={<PriceSnapshotPanel key={JSON.stringify([member,ingredients.map(i=>[i.id,i.name,i.unit,i.quantity]),checked,preferences.avoid,slots.map(s=>s.recipe.id)])} account={member} menu={{minutes:slots.reduce((n,s)=>n+s.recipe.minutes,0),repeats:slots.length-new Set(slots.map(s=>s.recipe.title)).size,restricted:!!preferences.avoid.length||!!fitnessApplied}} lines={ingredients.filter(i=>!checkedSet.has(i.id)).map(({name,unit,quantity})=>({name,unit,quantity}))}/>}
        />}

        {view==="map"&&<>
          <section className="page-heading nearby-heading">
            <div><h1 ref={procurementHeading} tabIndex={-1}>{t(isMalaysia?'maps.malaysia':'maps.local')}</h1><p>{t(isMalaysia?'maps.malaysiaDetail':'maps.localDetail')}</p></div>
            <button className="secondary" onClick={()=>goTo("shopping")}><ShoppingBasket size={17}/>{t('plannerControls.remaining',{count:remaining})}</button>
            {isWeaveFox&&<a className="secondary" href={fullSiteUrl('map')} target="_blank" rel="noopener noreferrer">{t('weavefox.openMaps')}</a>}
          </section>
          {isMalaysia&&<MalaysiaDirectory initialIntent={directoryIntent} onAddIngredient={name=>{setAddDraft(name.slice(0,50));goTo('shopping');}}>{mapOptions}</MalaysiaDirectory>}
          <div className="map-layout">
            <div className="map-main">
              <section className="map-panel" aria-label={t('shellCopy.mapSearch')}>
                {isMalaysia&&<h2 id="my-live-search" tabIndex={-1}>{t('maps.live')}</h2>}
                <div className="map-toolbar" data-tour="nearby-stores">
                  <button className="map-location" aria-haspopup="dialog" onClick={()=>{setLocationOpen(true);setError("");}}>
                    <span className="pin-box"><MapPin size={20}/></span>
                    <span><b>{location?.name||t('shellCopy.chooseLocation')}</b><small>{t(location?.source==='Preset'?'shellCopy.sampleLocation':'shellCopy.chooseLocationHelp')}</small></span>
                    <ChevronDown size={16}/>
                  </button>
                  <button className="secondary locate-button" onClick={locate} disabled={locating} aria-label={t('shellCopy.useLocation')} aria-describedby="map-location-note">
                    {locating?<LoaderCircle size={18} className="spin"/>:<LocateFixed size={18}/>}
                    {t(locating?'shellCopy.locating':'shellCopy.currentLocation')}
                  </button>
                </div>
                {!isMalaysia&&mapOptions}
                {service&&(compatible||mapId==='google')&&<><form className="map-filters" onSubmit={e=>{e.preventDefault();if(compatible&&service.nearby)void searchFor(keywordInput);else externalSearch.current?.click();}}>
                  <div className="keyword-field">
                    <Search size={18}/><input type="search" aria-label={t('shellCopy.keyword')} value={keywordInput} onChange={e=>{clearSearch();setKeywordInput(e.target.value);}} maxLength={80} placeholder={t('shellCopy.keywordExample')}/>
                  </div>
                  {service.nearby&&compatible ? <>
                    <label className="radius-field">{t('shellCopy.range')}<select aria-label={t('shellCopy.radius')} value={radius} onChange={e=>{clearSearch();setRadius(Number(e.target.value));}}>
                      {radii.map(n=><option key={n} value={n}>{t('shellCopy.withinKm',{km:n/1000})}</option>)}
                    </select></label>
                    <button className="primary" type="submit" disabled={!keywordInput.trim()||searching}><Search size={17}/>{t('shellCopy.search')}</button>
                  </> : <a ref={externalSearch} className="primary" href={externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>{t('shellCopy.searchIn',{provider:mapLabel})}</a>}
                </form>
                <div className="store-filters" role="group" aria-label={t('shellCopy.storeTypes')}>
                  {suggestions.map(k=><button key={k} type="button" aria-pressed={keywordInput===k} onClick={()=>void searchFor(k)}>{k}</button>)}
                </div></>}
                <p className="fine-print">{t('shellCopy.mapDisclaimer')}</p>
              </section>

              {location&&compatible&&service?.nearby&&<section className="places-panel" aria-label={t('maps.nearby')} aria-busy={searching}>
                <div className="panel-heading"><h2>{t('maps.nearby')}</h2>{!!placeSearch?.places.length&&<span>{t('maps.stores',{count:placeSearch.places.length})}</span>}</div>
                {!placeSearch&&<p className="places-status" role="status">{searching?<><LoaderCircle size={18} className="spin"/>{t('shellCopy.findingStores')}</>:t('shellCopy.findHelp')}</p>}
                {placeSearch?.error&&<div className="places-status places-error"><p role="alert">{placeSearch.error}</p><button className="secondary" onClick={()=>searchFor(keyword)}>{t('common.retry')}</button></div>}
                {placeSearch&&!placeSearch.error&&placeSearch.places.length===0&&<p className="places-status">{t('shellCopy.noStores',{keyword})}</p>}
                {!!placeSearch?.places.length&&<>
                  <div className="route-modes" role="group" aria-label={t('shellCopy.travelMode')}>
                    {[{id:"walk",Icon:Footprints},{id:"car",Icon:Car},{id:"bus",Icon:Bus}] .map(({id,Icon})=><button type="button" key={id} aria-pressed={routeMode===id} onClick={()=>setRouteMode(id as 'walk'|'car'|'bus')}><Icon size={16}/>{t(`shellCopy.${id}`)}</button>)}
                    {mapId==='google'&&<button type="button" aria-pressed={routeMode==='ride'} onClick={()=>setRouteMode('ride')}>{t('shellCopy.ride')}</button>}
                  </div>
                  {placeSearch.places.map(place=><article className="place-row" key={place.id}>
                    <span className="place-icon"><Store size={20}/></span>
                    <div><h3>{place.name}</h3>{place.address&&<p>{place.address}</p>}{place.category&&<p>{place.category}</p>}{Number.isFinite(place.distanceMeters)&&place.distanceMeters!==null&&<small>{details.distance(place.distanceMeters,place.distanceKind==='straight-line')}</small>}
                    <p className="map-credit">{mapId==='google'?<Image unoptimized className="google-attribution" src="/google-maps-attribution.svg" width={98} height={18} alt="Google Maps"/>:<span>{mapLabel}</span>}{place.attributions?.map((a,i)=><span key={i}> · {a.url&&/^https?:\/\//i.test(a.url)?<a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a>:a.name}</span>)}</p>
                    {mapId==='google'&&service.embed&&<button className="subtle" onClick={()=>{setSelectedPlace(place);setEmbedOpen(true);requestAnimationFrame(()=>document.getElementById('map-preview')?.focus());}}>{t('shellCopy.viewMap')}</button>}</div>
                    <a className="secondary place-navigation" href={service.directions(location,place,routeMode)} target="_blank" rel="noopener noreferrer" aria-label={t('shellCopy.directionsTo',{name:place.name})}><Navigation size={17}/>{t('shellCopy.directions')}</a>
                  </article>)}
                </>}
              </section>}
            </div>
            {location&&compatible&&service&&<section id="map-preview" tabIndex={-1} className="map-access" aria-label={details.mapPreview(mapLabel)}>
              <h2>{mapLabel}</h2>
              {service.nearby&&<a className="secondary" href={externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>{details.mapSearch(mapLabel,keywordInput.trim()||defaultKeyword)}</a>}
              {service.embed&&<MapDisclosure key={mapId} src={service.embed(location,keyword,embedRadius,selectedPlace?.provider===mapId?selectedPlace:undefined)} label={mapLabel} open={embedOpen} setOpen={next=>{setKeyword(keywordInput.trim()||defaultKeyword);setEmbedRadius(radius);setEmbedOpen(next);}}>
                {!service.nearby&&<div className="map-embed-controls"><label className="radius-field">{details.embedRange}<select aria-label={t('shellCopy.radius')} value={radius} onChange={e=>setRadius(Number(e.target.value))}>{radii.map(n=><option key={n} value={n}>{t('shellCopy.withinKm',{km:n/1000})}</option>)}</select></label><button className="secondary" onClick={()=>setEmbedRadius(radius)}>{details.refreshEmbed}</button></div>}
              </MapDisclosure>}
              {!service.embed&&<p className="fine-print">{t('shellCopy.externalMap')}</p>}
            </section>}
          </div>
        </>}

        {view==="recipes"&&<>
          <section className="page-heading recipe-library-heading">
            {(member===null||(member===undefined&&ready&&offlineGuest()))&&<button className="secondary" onClick={()=>setSharing("favorites")} aria-haspopup="dialog"><BookOpen size={17}/>{copy.favoriteRecipes}</button>}
            <div><h1>{t('recipes.title')}</h1><p>{t('recipes.counts',{count:RECIPES.length})}{customRecipes.length > 0 && ' · ' + t('recipes.personalCount',{count:customRecipes.length})}</p></div>
          </section>
          <div className="library-toolbar">
            <div className="keyword-field"><Search size={18}/><input type="search" aria-label={copy.recipeSearch} placeholder={copy.recipeSearch} value={recipeSearch} onChange={e=>setRecipeSearch(e.target.value)}/></div>
            <div className="library-filters" role="group" aria-label={copy.recipeFilters}>
              {recipeFilters.map(filter => <button key={filter} aria-pressed={activeRecipeFilter === filter} onClick={() => setRecipeFilter(filter)}>{system(filter)}</button>)}
            </div>
          </div>
          {matchingRecipes.length ? <div className="recipe-grid library-grid">
            {matchingRecipes.map(recipe => {
              const { title, description, source } = recipeDisplay(recipePresentation(recipe),locale);
              return <article className="recipe-card library-recipe" key={recipe.id}>
                {RECIPES.includes(recipe) && <button type="button" className="recipe-cover" onClick={() => openRecipe(recipe)} aria-label={copy.openRecipe(title)} aria-haspopup="dialog"><FoodArt recipe={recipe}/></button>}
                <div className="recipe-body">
                  {source&&source!=="食刻内置菜谱"&&<span className="recipe-date">{system(source)}</span>}
                  <h2><button className="recipe-title" onClick={() => openRecipe(recipe)}>{title}</button></h2>
                  {description && <p>{description}</p>}
                  <div className="recipe-footer"><span><Clock3 size={16}/>{copy.prep(recipe.minutes)}</span><span>{copy.servings(recipe.servings)}</span></div>
                </div>
              </article>;
            })}
          </div> : <div className="empty-state"><BookOpen size={30}/><h2>{t('recipes.empty')}</h2><p>{t('recipes.searchTip')}</p><button className="secondary" onClick={()=>{setRecipeSearch("");setRecipeFilter("全部");}}>{t('recipes.clear')}</button></div>}
        </>}
        {view === "shopping" && historyTools}
        {member && <GuestImportPrompt accountId={member}/>}
        {homeEnabled && !isWeaveFox && view === 'mine' && <div ref={setHelpHost}/>}
        <footer className="page-footer">{view === 'recipes' && <a href={assetPath('/recipe-images/credits.html')}>{copy.recipeCredits}</a>}<span className="save-status">{member?copy.planInAccount:ready?(saveFailed?copy.saveFailed:copy.planLocal):copy.loading}</span><span>{locale==='en'?'SHIKE':'食刻 SHIKE'}</span></footer>
      </main>
    </div>
    <PrimaryNavigation mobile view={view} navigate={goTo}/>
    {toast&&<div className="toast" role="status"><Check size={19}/>{system(toast)}</div>}

    {sharing&&<RecipeShare exportOnly={member!==null&&!(member===undefined&&ready&&offlineGuest())} plan={{slots:sharedSlot?[sharedSlot]:slots,startDate,people:preferences.people,reports:fitnessApplied?reports:undefined}}
      initialScope={sharedSlot?{kind:"recipe",slotId:sharedSlot.id}:{kind:"plan"}} initialTab={sharing==="favorites"?"favorites":"recipe"} onClose={()=>setSharing(null)}/>}
    {preferencesOpen&&<ShikeDialog titleId="preferences-title" className="preferences-sheet" onDismiss={()=>setPreferencesOpen(false)}>
      <div className="modal-heading"><h2 id="preferences-title">{t('mealPlanner.preferences')}</h2><button className="icon-button" aria-label={t('mealPlanner.closePreferences')} onClick={()=>setPreferencesOpen(false)}><X size={22}/></button></div>
      <div className="settings-content">
        <div className="preference-grid">
          <div className="field"><label htmlFor="people">{copy.diners}</label><div className="stepper"><button aria-label={copy.less} onClick={()=>setDraft(p=>({...p,people:Math.max(1,p.people-1)}))} disabled={draft.people<=1}><Minus size={18}/></button><output id="people">{t('plannerControls.people',{count:draft.people})}</output><button aria-label={copy.more} onClick={()=>setDraft(p=>({...p,people:Math.min(8,p.people+1)}))} disabled={draft.people>=8}><Plus size={18}/></button></div></div>
          <div className="field"><label htmlFor="days">{copy.days}</label><select id="days" value={draft.days} onChange={e=>setDraft(p=>({...p,days:Number(e.target.value)}))}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{copy.dayCount(n)}</option>)}</select></div>
          <fieldset className="field span-two"><legend>{t('plannerControls.meals')}</legend><div className="meal-toggles">{MEALS.map(m=><button key={m} aria-pressed={draft.meals.includes(m)} onClick={()=>setDraft(p=>({...p,meals:p.meals.includes(m)?p.meals.length>1?p.meals.filter(x=>x!==m):p.meals:[...p.meals,m]}))}>{t(`mealPlanner.${mealKeys[m]}`)}</button>)}</div></fieldset>
          <fieldset className="field span-two"><legend>{t('plannerControls.diet')}</legend><div className="diet-options">{DIETS.map(({id,Icon})=><button key={id} onClick={()=>setDraft(p=>({...p,diet:id}))} aria-pressed={draft.diet===id}><Icon size={16} aria-hidden="true"/>{t(`mealPlanner.${id}`)}</button>)}</div></fieldset>
          <div className="field"><label htmlFor="minutes">{copy.prepTime}</label><select id="minutes" value={draft.maxMinutes} onChange={e=>setDraft(p=>({...p,maxMinutes:Number(e.target.value)}))}>{Array.from(new Set([15,30,45,60,draft.maxMinutes])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{copy.maxTime(n)}</option>)}</select></div>
          <div className="field"><label htmlFor="budget">{copy.budget}</label><input id="budget" type="number" min="0" max="100000" inputMode="numeric" value={draft.budget} onChange={e=>setDraft(p=>({...p,budget:Math.max(0,Math.min(100000,Number(e.target.value)||0))}))}/></div>
          <div className="field span-two"><label htmlFor="avoid">{copy.avoid}</label><input id="avoid" value={avoidText} onChange={e=>setAvoidText(e.target.value)} placeholder={copy.avoidExample} maxLength={300}/></div>
        </div>
        <p className="fine-print">{copy.budgetHelp}</p>
        {profile?.dietary&&<p className="fine-print">{copy.restrictions}</p>}
        {member&&<button className="secondary full" disabled={!profile||saving} onClick={()=>void saveDefaults(getPrefs())}>{copy.saveDefaults}</button>}
        <button className="primary full" onClick={()=>setPreferencesOpen(false)}>{copy.done}</button>
      </div>
    </ShikeDialog>}

    {settings&&<ShikeDialog titleId="settings-title" className="settings-modal" onDismiss={()=>setSettings(false)}>
      <div className="modal-heading"><h2 id="settings-title">{t('settings.title')}</h2><button className="icon-button" onClick={()=>setSettings(false)} aria-label={t('shellCopy.closeSettings')}><X size={22}/></button></div>
      <div className="settings-tabs" role="group" aria-label={t('settings.title')}>{SETTINGS_TABS.filter(id=>!isWeaveFox||id==='appearance'||id==='data').map(id=><button key={id} aria-pressed={settingsTab===id} onClick={()=>{setSettingsTab(id);setError("");}}>{id==="appearance"&&<SunMoon size={16} aria-hidden="true"/>}{t(`settings.${id}`)}</button>)}</div>
      {settingsTab==="appearance"?<AppearanceSettings/>:!configReady?<p className="settings-content" role="status">{copy.loadingSettings}</p>:<>
        {error&&<p className="inline-error" role="alert">{system(error)}</p>}
        {settingsTab==="ai"&&<div className="settings-content">
          <div className="field"><label htmlFor="provider">{copy.model}</label><select id="provider" value={provider} onChange={e=>{setProvider(e.target.value==="qwen"?"qwen":"deepseek");setApiKey("");}}><option value="deepseek">DeepSeek</option><option value="qwen">{copy.qwen}</option></select></div>
          {managedModel&&<p className="connection-status"><Check size={18}/>{copy.sharedModel}</p>}
          <div className="field"><label htmlFor="model-key">{copy.modelKey}{managedModel?copy.optional:''}</label><input id="model-key" type="password" autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></div>
          <p className="key-note"><KeyRound size={16}/>{copy.keyNote}</p>
          <button className="primary full" onClick={()=>{setSettings(false);setToast(hasAI?"已选择 AI 规划服务。":"可以直接使用本地菜谱规划。");}}>{copy.doneSettings}</button>
        </div>}
        {settingsTab==="map"&&<div className="settings-content">
          {config.amap ? <p className="connection-status"><Check size={18}/>{copy.amapReady}</p> : <>
            <div className="field"><label htmlFor="amap-key">{copy.amapKey}</label><input id="amap-key" type="password" autoComplete="off" value={amapKeyDraft} onChange={e=>setAmapKeyDraft(e.target.value)}/></div>
            <a className="text-link" href="https://console.amap.com/dev/key/app" target="_blank" rel="noopener noreferrer">{copy.amapConsole}<ExternalLink size={16}/></a>
            <p className="key-note"><KeyRound size={16}/>{copy.keyNote}</p>
          </>}
          <button className="primary full" onClick={()=>{if(!config.amap)setAmapKey(amapKeyDraft.trim());setSettings(false);goTo("map");}}>{config.amap?copy.backToShop:copy.applyAndShop}</button>
        </div>}
        {settingsTab==="data"&&<div className="settings-content backup-settings">
          <p className="fine-print">{copy.backupHelp}</p>
          {isWeaveFox&&<p className="fine-print">{t('weavefox.exportTip')}</p>}
          <button className="primary full" onClick={exportBackup}><Download size={18}/>{copy.exportPlan}</button>
          <button className="secondary full" onClick={()=>backupInput.current?.click()} disabled={!!planning||!!member}><Upload size={18}/>{copy.restorePlan}</button>
          <input className="visually-hidden" type="file" accept=".json,application/json" ref={backupInput} onChange={e=>restoreBackup(e.target.files?.[0])} tabIndex={-1} aria-label={copy.restoreLabel}/>
          <p className="fine-print">{copy.backupWarning}</p>
        </div>}
      </>}
    </ShikeDialog>}

    {detail && detailPresentation && <MealDetail
      recipe={detailPresentation} origin={detailSlot} start={startDate} people={slots.length ? preferences.people : draft.people}
      slots={orderedSlots} library={recipes.filter(r => !containsAvoided(r, preferences.avoid) &&
        (!member || recipeAllowedByProfile(r, preferences, profile?.dietary ?? null)))}
      firstMeal={draft.meals[0]} initialSwap={startWithSwap}
      fitness={!!fitnessApplied || planSource.includes("健身")} canFitSwap={!!fitnessApplied && !!fitProfile}
      busy={!!planning} ready={ready && accountReady && (member !== undefined || offlineGuest())}
      error={system(error)} clearError={() => setError("")} recommend={recommendRecipe} apply={(recipe, target, first) => void applyRecipe(recipe === detailPresentation ? detail : recipe, target, first)}
      fitSwap={slot => void updateFitMeal(slot, "replace")} dismiss={() => { setDetail(null); setError(""); }}
      share={() => { setSharing(detail); setDetail(null); }}
      favorite={member && <button className="secondary" disabled={favoriting} onClick={() => void addFavorite(detail)}>{details.saveFavorite}</button>}
      nutrition={fitnessApplied && detailSlot && reports[detailSlot.recipe.id] && <>
        <ReportDetails r={reports[detailSlot.recipe.id]}/>
        <PortionEditor key={JSON.stringify(detailSlot.recipe.ingredients)} recipe={detailSlot.recipe}
          busy={!!planning} save={r => void updateFitMeal(detailSlot, "recalculate", r)}/>
      </>}/>
    }

    {locationOpen&&<ShikeDialog titleId="location-title" className="location-modal" onDismiss={closeLocation}>
      <div className="modal-heading"><h2 id="location-title">{t('maps.location')}</h2><button className="icon-button" onClick={closeLocation} aria-label={t('maps.closeLocation')}><X size={22}/></button></div>
      <div className="settings-content location-fields">
        {error&&<p className="inline-error" role="alert">{system(error)}</p>}
        <button className="primary full" onClick={locate} disabled={locating}>{locating?<LoaderCircle size={18} className="spin"/>:<LocateFixed size={18}/>} {details.geoUse}</button>
        <p className="fine-print">{details.geoHelp}</p>
        <div className="field"><label htmlFor="city-preset">{details.geoSample}</label><select id="city-preset" value={location?.source==='Preset'?location.name:''} onChange={e=>{const l=PRESET_LOCATIONS.find(p=>p.name===e.target.value);if(l){setCountry('');setLocation({...l,source:'Preset',country:'CN',coordinateSystem:'GCJ02'});setLocationOpen(false);}}}><option value="" disabled>{details.geoChoose}</option>{PRESET_LOCATIONS.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}</select></div>
        {service?.geocode&&<div className="field"><label htmlFor="address">{details.geoAddress}</label><div className="inline-field">
          <input id="address" value={address} onChange={e=>{clearGeo();setError('');setAddress(e.target.value);}} maxLength={200} placeholder={details.geoPlaceholder}/>
          <button className="secondary" onClick={geocode} aria-label={details.geoSearch} disabled={geocoding||!address.trim()}>{geocoding?<LoaderCircle size={17} className="spin"/>:<Search size={17}/>}</button>
        </div>{geoCandidates.length>0&&<p className="map-credit">{mapLabel} · {details.geoPick}</p>}{geoCandidates.map((c,i)=><button className="geo-candidate" key={i} onClick={()=>{setLocation(c);closeLocation();}}><MapPin size={17}/><span>{c.name}{c.level&&<small>{details.geoAccuracy}{c.level}</small>}</span></button>)}</div>}
        <details className="coordinate-details"><summary>{details.geoManual}</summary>
          <label>{details.geoSystem}<select aria-label={details.geoSystem} value={manualSystem} onChange={e=>setManualSystem(e.target.value==='GCJ02'?'GCJ02':'WGS84')}><option>WGS84</option><option>GCJ02</option></select></label>
          <div className="field"><label htmlFor="loc-name">{details.geoName}</label><input id="loc-name" value={manualName} onChange={e=>setManualName(e.target.value)} placeholder={details.geoNameExample}/></div>
          <div className="coordinate-grid"><label>{details.lng}<input inputMode="decimal" value={manualLng} onChange={e=>setManualLng(e.target.value)}/></label><label>{details.lat}<input inputMode="decimal" value={manualLat} onChange={e=>setManualLat(e.target.value)}/></label></div>
          <button className="secondary full" onClick={()=>{const lng=Number(manualLng),lat=Number(manualLat);if(!manualLng.trim()||!manualLat.trim()||!validCoordinate(lng,lat)){setError('请输入有效的经纬度。');return;}setLocation({name:manualName.trim()||'指定位置',city:'',lng,lat,source:'Manual',coordinateSystem:manualSystem});setLocationOpen(false);setError('');}}>{details.geoConfirm}</button>
          <a className="text-link" href="https://lbs.amap.com/tools/picker" target="_blank" rel="noopener noreferrer">{details.coordPicker}<ExternalLink size={16}/></a>
        </details>
      </div>
    </ShikeDialog>}
  </div>;
}
