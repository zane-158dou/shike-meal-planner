"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, ShoppingBasket, MapPin, Settings2, Leaf, Sparkles, Plus, Minus, Check, ChevronDown, Clock3, Users, RefreshCw, Search, LocateFixed, ExternalLink, Download, Upload, X, Copy, CheckCheck, Navigation, SlidersHorizontal, Store, CircleHelp, ChevronRight, Utensils, LoaderCircle, KeyRound, Sprout, CookingPot, Car, Footprints, Bus, Trash2 } from "lucide-react";
import { RECIPES, generatePlan, swapRecipe, aggregateIngredients, formatQuantity, shoppingText, validatePreferences, containsAvoided, type Preferences, type Recipe, type MealSlot, type ShoppingItem } from "@/lib/meal-engine";
import { PRESET_LOCATIONS, getEmbedUrl, getSearchUrl, getNavigationUrl, shoppingSuggestions, wgs84ToGcj02, validCoordinate, type MapLocation } from "@/lib/amap";
import { FoodArt, GroceryArt } from "./food-art";
import type { TokenUsage } from "@/lib/ai-usage";
import { FitnessPanel } from "./fitness-panel";
import type { FitnessProfile, FitnessPlan } from "@/lib/fitness";

type View = "plan" | "shopping" | "map" | "recipes";
type Place = {id:string;name:string;address:string;lng:number;lat:number;distance:number|null;type:string;phone:string};
type PlaceQuery = { location: MapLocation; keyword: string; radius: number; amapKey: string };
type PlaceSearch = { query: PlaceQuery; revision: number; places: Place[]; error: string };
type Config = {deepseek:boolean;qwen:boolean;amap:boolean};
const DEFAULTS: Preferences = { people:2, days:3, meals:["晚餐"], diet:"balanced", avoid:[], maxMinutes:30, budget:120 };
const CATEGORIES = ["蔬菜水果","肉蛋水产","主食杂粮","豆奶制品","调味配料"];
const CATEGORY_ICONS:Record<string,string> = {"蔬菜水果":"🥬","肉蛋水产":"🥚","主食杂粮":"🌾","豆奶制品":"🥛","调味配料":"🧂"};
const DIETS = [{id:"balanced",name:"家常均衡",emoji:"🍚"},{id:"protein",name:"高蛋白",emoji:"🥚"},{id:"vegetarian",name:"素食",emoji:"🥬"},{id:"quick",name:"快捷省时",emoji:"⏱"}];
const NAV = [{id:"plan" as View,label:"用餐计划",Icon:CalendarDays},{id:"shopping" as View,label:"采购清单",Icon:ShoppingBasket},{id:"map" as View,label:"附近超市",Icon:MapPin},{id:"recipes" as View,label:"我的食谱",Icon:BookOpen}];
const STORAGE = "shike.workspace.v1";
const PERSONAL_RECIPES = "个人菜谱";

function download(name:string,content:string,type="text/plain;charset=utf-8") { const u=URL.createObjectURL(new Blob([content],{type})); const a=document.createElement("a"); a.href=u; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(u),1000); }
async function post<T>(path:string,body:unknown,signal=AbortSignal.timeout(70000)):Promise<T> { const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal}); const d=await r.json().catch(()=>({error:"服务暂时不可用，请稍后重试。"})); if(!r.ok) throw new Error(d&&typeof d==="object"&&"error" in d&&typeof d.error==="string"?d.error:"请求失败，请重试。"); return d as T; }
function dateLabel(start:string,day:number) { const d=new Date(`${start}T12:00:00`); d.setDate(d.getDate()+day); return Number.isNaN(d.valueOf()) ? `第 ${day+1} 天` : d.toLocaleDateString("zh-CN",{month:"numeric",day:"numeric",weekday:"short"}); }
function today() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
// Earlier workspaces and backups can contain recipes with up to 100 ingredients.
function safeRecipe(r:unknown):r is Recipe { if(!r||typeof r!=="object")return false;const v=r as Recipe;return typeof v.id==="string"&&typeof v.title==="string"&&typeof v.description==="string"&&Number.isFinite(v.servings)&&v.servings>0&&Number.isFinite(v.minutes)&&Array.isArray(v.tags)&&v.tags.every(t=>typeof t==="string")&&Array.isArray(v.steps)&&v.steps.every(t=>typeof t==="string")&&Array.isArray(v.ingredients)&&v.ingredients.length>0&&v.ingredients.length<=100&&v.ingredients.every(i=>typeof i.name==="string"&&typeof i.unit==="string"&&typeof i.category==="string"&&Number.isFinite(i.quantity)&&i.quantity>=0); }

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

export default function ShikeApp() {
  const [view,setView]=useState<View>("plan");
  const [preferences,setPreferences]=useState<Preferences>(DEFAULTS);
  const [draft,setDraft]=useState<Preferences>(DEFAULTS);
  const [avoidText,setAvoidText]=useState("");
  const [slots,setSlots]=useState<MealSlot[]>(()=>generatePlan(DEFAULTS));
  const [startDate,setStartDate]=useState("");
  const [checked,setChecked]=useState<string[]>([]);
  const [extras,setExtras]=useState<ShoppingItem[]>([]);
  const [customRecipes,setCustomRecipes]=useState<Recipe[]>([]);
  const [planSource,setPlanSource]=useState("本地菜谱规划");
  const [explanation,setExplanation]=useState("");
  const [ready,setReady]=useState(false);
  const [toast,setToast]=useState("");
  const [error,setError]=useState("");
  const [aiError,setAiError]=useState("");
  const [fitnessError,setFitnessError]=useState("");
  const [fitnessApplied,setFitnessApplied]=useState<FitnessPlan|null>(null);
  const [busy,setBusy]=useState("");
  const [settings,setSettings]=useState(false);
  const [settingsTab,setSettingsTab]=useState("ai");
  const [config,setConfig]=useState<Config>({deepseek:false,qwen:false,amap:false});
  const [provider,setProvider]=useState("deepseek");
  const [configReady,setConfigReady]=useState(false);
  const [aiUsage,setAiUsage]=useState<TokenUsage|null>(null);
  const [apiKey,setApiKey]=useState("");
  const [amapKey,setAmapKey]=useState("");
  const [prompt,setPrompt]=useState("");
  const [detail,setDetail]=useState<Recipe|null>(null);
  const [targetSlot,setTargetSlot]=useState("");
  const [location,setLocation]=useState<MapLocation>(PRESET_LOCATIONS[0]);
  const [locationOpen,setLocationOpen]=useState(false);
  const [manualName,setManualName]=useState("");
  const [manualLng,setManualLng]=useState("");
  const [manualLat,setManualLat]=useState("");
  const [keywordInput,setKeywordInput]=useState("超市");
  const [keyword,setKeyword]=useState("超市");
  const [radius,setRadius]=useState(3000);
  const [placeResult,setPlaceResult]=useState<PlaceSearch|null>(null);
  const [searchRevision,setSearchRevision]=useState(0);
  const [routeMode,setRouteMode]=useState<"walk"|"car"|"bus">("walk");
  const [address,setAddress]=useState("");
  const [geoCandidates,setGeoCandidates]=useState<{name:string;lng:number;lat:number;level:string;city?:string}[]>([]);
  const [recipeSearch,setRecipeSearch]=useState("");
  const [recipeFilter,setRecipeFilter]=useState("全部");
  const [showPurchased,setShowPurchased]=useState(true);
  const [addItemOpen,setAddItemOpen]=useState(false);
  const [itemName,setItemName]=useState("");
  const [itemQty,setItemQty]=useState("1");
  const [itemUnit,setItemUnit]=useState("份");
  const backupInput=useRef<HTMLInputElement>(null);
  const seed=useRef(0);
  const modalRef=useRef<HTMLDivElement>(null);
  const hasAmap=!!amapKey.trim()||config.amap;
  const placeQuery = useMemo(() => ({ location, keyword, radius, amapKey }), [location, keyword, radius, amapKey]);
  const placeSearch = placeResult?.query === placeQuery && placeResult.revision === searchRevision ? placeResult : null;
  const hasAI=config.deepseek||!!apiKey.trim()||(provider==="qwen"&&config.qwen);
  const settingsTabs = [
    ...(!config.deepseek ? [{id:"ai",label:"AI 规划"}] : []),
    ...(!config.amap ? [{id:"map",label:"地图增强"}] : []),
    {id:"data",label:"计划备份"},
  ];
  const activeSettingsTab = settingsTabs.some(tab => tab.id === settingsTab) ? settingsTab : "data";
  const recipes=useMemo(()=>[...RECIPES,...customRecipes],[customRecipes]);
  const ingredients=useMemo(()=>[...aggregateIngredients(slots,preferences.people),...extras],[slots,preferences.people,extras]);
  const checkedSet=useMemo(()=>new Set(checked),[checked]);
  const completed=ingredients.filter(i=>checkedSet.has(i.id)).length;
  const remaining=ingredients.length-completed;
  const suggestions=useMemo(()=>shoppingSuggestions(ingredients.filter(i=>!checkedSet.has(i.id))),[ingredients,checkedSet]);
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
    setStartDate(today());
    try { const raw=localStorage.getItem(STORAGE); if(raw){ const s=JSON.parse(raw);if(s.version===1&&s.preferences&&Array.isArray(s.slots)&&s.slots.length>0&&s.slots.length<=21&&s.slots.every((slot:MealSlot)=>safeRecipe(slot.recipe)&&Number.isInteger(slot.day)&&slot.day>=0&&slot.day<7&&["早餐","午餐","晚餐"].includes(slot.meal))){validatePreferences(s.preferences);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setChecked(Array.isArray(s.checked)?s.checked.filter((x:unknown)=>typeof x==="string"):[]);if(Array.isArray(s.extras))setExtras(s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&Number.isFinite(i.quantity)&&i.quantity>0&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)).slice(0,100));if(Array.isArray(s.customRecipes))setCustomRecipes(s.customRecipes.filter(safeRecipe).slice(0,120));if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);if(typeof s.planSource==="string")setPlanSource(s.planSource);if(typeof s.explanation==="string")setExplanation(s.explanation);}} } catch { setToast("未能恢复上次计划，已打开新的用餐计划。"); }
    setReady(true); fetch("/api/config").then(r=>r.ok?r.json():null).then(d=>{if(d&&typeof d==="object"){const c=d as Record<string,unknown>;setConfig({deepseek:c.deepseek===true,qwen:c.qwen===true,amap:c.amap===true});}}).catch(()=>{}).finally(()=>setConfigReady(true));
  },[]);
  useEffect(()=>{if(!ready)return;try{localStorage.setItem(STORAGE,JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation}));}catch{setToast("浏览器存储空间不足，请导出计划备份。");}},[ready,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation]);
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
  }, []);

  useEffect(() => {
    if (view !== "map" || !hasAmap) return;
    const request = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => request.abort(), 25_000);
    const { location, keyword, radius, amapKey } = placeQuery;
    post<{ places: Place[] }>("/api/places", {
      action: "search", key: amapKey, lng: location.lng, lat: location.lat, keywords: keyword, radius,
    }, request.signal).then(({ places }) => {
      if (active) setPlaceResult({ query: placeQuery, revision: searchRevision, places, error: "" });
    }).catch(error => {
      if (active) setPlaceResult({
        query: placeQuery,
        revision: searchRevision,
        places: [],
        error: request.signal.aborted || error instanceof TypeError
          ? "暂时无法查询门店，请重试或在高德查看。"
          : (error as Error).message,
      });
    }).finally(() => window.clearTimeout(timer));
    return () => {
      active = false;
      request.abort();
      window.clearTimeout(timer);
    };
  }, [view, hasAmap, placeQuery, searchRevision]);
  useEffect(()=>{
    if(!settings&&!detail&&!locationOpen)return;
    const previous=document.activeElement as HTMLElement|null; const old=document.body.style.overflow;document.body.style.overflow="hidden";
    const timer=setTimeout(()=>modalRef.current?.querySelector<HTMLElement>("button,input,select")?.focus(),0);
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){setSettings(false);setDetail(null);setLocationOpen(false);}if(e.key==="Tab"){const list=modalRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,select,textarea,[tabindex="0"]');if(!list?.length)return;const first=list[0],last=list[list.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
    document.addEventListener("keydown",key);return()=>{clearTimeout(timer);document.removeEventListener("keydown",key);document.body.style.overflow=old;previous?.focus();};
  },[settings,detail,locationOpen]);

  function navigate(next: View) {
    if (view !== next) window.history.pushState(null, "", `#${next}`);
    setView(next);
    setError("");
    window.scrollTo({ top: 0 });
  }

  function searchFor(value: string) {
    const query = value.trim() || "超市";
    setKeywordInput(query);
    setKeyword(query);
    if (query === keyword) setSearchRevision(revision => revision + 1);
  }
  function openSettings(tab="data"){setSettingsTab(tab);setSettings(true);setError("");}
  function getPrefs(){return {...draft,avoid:avoidText.split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean).slice(0,20)};}
  function generate(){try{const p=getPrefs();const result=generatePlan(p,recipes,++seed.current);setSlots(result);setFitnessApplied(null);setPreferences(p);setChecked([]);setPlanSource("本地菜谱规划");setExplanation("");setAiUsage(null);setError("");setToast("用餐计划已更新，食材清单已同步。");}catch(e){setError((e as Error).message);}}
  async function generateAI() {
    setAiError("");
    if (!hasAI) {
      openSettings("ai");
      setToast("先连接你的模型，就能按自然语言定制计划。");
      return;
    }
    setBusy("ai");
    setError("");
    try {
      const p = getPrefs();
      const connection = config.deepseek ? {} : { provider, ...(apiKey.trim() ? { apiKey } : {}) };
      const result = await post<{ slots: MealSlot[]; model: string; explanation: string; usage: TokenUsage | null }>("/api/plan", {
        preferences: p, prompt, ...connection,
      });
      if (!Array.isArray(result.slots) || !result.slots.length || !result.slots.every(slot => safeRecipe(slot.recipe))) {
        throw new Error("收到的方案不完整，请重试。");
      }
      setSlots(result.slots);
      setFitnessApplied(null);
      setPreferences(p);
      setChecked([]);
      setPlanSource(`AI 规划 · ${result.model}`);
      setExplanation(result.explanation);
      setAiUsage(result.usage ?? null);
      setToast("AI 计划已生成，采购清单已同步。");
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        setAiError("模型请求超时，请减少天数后重试。");
      } else if (error instanceof Error && !(error instanceof TypeError)) {
        setAiError(error.message);
      } else {
        setAiError("暂时无法连接用餐规划服务，请稍后重试。");
      }
    } finally {
      setBusy("");
    }
  }
  async function generateFitnessAI(p: Preferences, profile: FitnessProfile) {
    setFitnessError("");
    setError("");
    if (!hasAI) { openSettings("ai"); return; }
    setBusy("fitness");
    try {
      const connection = config.deepseek ? {} : { provider, ...(apiKey.trim() ? { apiKey } : {}) };
      const result = await post<{slots:MealSlot[];model:string;explanation:string;usage:TokenUsage|null;fitnessPlan:FitnessPlan}>("/api/plan", {preferences:p,fitness:profile,...connection});
      if (!Array.isArray(result.slots) || result.slots.length !== p.days*p.meals.length || !result.slots.every(slot=>safeRecipe(slot.recipe)) || !result.fitnessPlan?.days) throw new Error("健身方案不完整，请重试。");
      setSlots(result.slots); setPreferences(p); setDraft(p); setAvoidText(p.avoid.join("、"));
      setStartDate(profile.startDate); setChecked([]); setFitnessApplied(result.fitnessPlan);
      setPlanSource("AI 健身规划 · "+result.model);
      setExplanation(result.explanation+"（本方案依据营养目标设计，实际食谱营养未通过成分数据库核算；请按食材标签或专业工具复核。）");
      setAiUsage(result.usage??null);
      setToast("健身餐已生成，采购清单已同步。");
    } catch (e) {
      setFitnessError(e instanceof Error && e.name==="TimeoutError"?"模型请求超时，请减少天数后重试。":e instanceof Error && !(e instanceof TypeError)?e.message:"暂时无法连接 AI 规划服务，请稍后重试。");
    } finally { setBusy(""); }
  }
  function replace(slotId:string){try{const changed=swapRecipe(slots,slotId,preferences,recipes,++seed.current);setSlots(changed);setFitnessApplied(null);setChecked([]);setPlanSource("菜谱组合规划");setExplanation("");setAiUsage(null);setToast("已换一道，采购清单已重新计算。");}catch(e){setError((e as Error).message);}}
  function toggleItem(id:string){setChecked(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id]);}
  async function copyList(){try{await navigator.clipboard.writeText(shoppingText(ingredients,checkedSet));setToast("采购清单已复制。");}catch{download("食刻-采购清单.txt",shoppingText(ingredients,checkedSet));setToast("已改为下载清单文件。");}}
  function exportBackup(){download("shike-meal-plan.json",JSON.stringify({version:1,preferences,slots,checked,extras,customRecipes,startDate,planSource,explanation},null,2),"application/json");setToast("计划已导出，可在连接设置中恢复。");}
  async function restoreBackup(file?:File){if(!file)return;try{if(file.size>16*1024*1024)throw new Error("文件过大，请使用食刻导出的计划。");const s=JSON.parse(await file.text());if(s.version!==1||!Array.isArray(s.slots)||!s.slots.length||s.slots.length>21||!s.slots.every((v:MealSlot)=>safeRecipe(v.recipe)&&Number.isInteger(v.day)&&v.day>=0&&v.day<7&&["早餐","午餐","晚餐"].includes(v.meal)))throw new Error("不是有效的食刻计划备份。");validatePreferences(s.preferences);setPreferences(s.preferences);setDraft(s.preferences);setAvoidText(s.preferences.avoid.join("、"));setSlots(s.slots);setFitnessApplied(null);setChecked(Array.isArray(s.checked)?s.checked.filter((v:unknown)=>typeof v==="string"):[]);setExtras(Array.isArray(s.extras)?s.extras.filter((i:ShoppingItem)=>typeof i.id==="string"&&typeof i.name==="string"&&typeof i.unit==="string"&&typeof i.category==="string"&&Array.isArray(i.recipes)&&Number.isFinite(i.quantity)&&i.quantity>0).slice(0,100):[]);setCustomRecipes(Array.isArray(s.customRecipes)?s.customRecipes.filter(safeRecipe).slice(0,120):[]);if(typeof s.startDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.startDate))setStartDate(s.startDate);setPlanSource(typeof s.planSource==="string"?s.planSource:"已恢复计划");setExplanation(typeof s.explanation==="string"?s.explanation:"");setAiUsage(null);setSettings(false);navigate("plan");setToast("计划和采购进度已恢复。");}catch(e){setError((e as Error).message);}if(backupInput.current)backupInput.current.value="";}
  async function locate(){if(!navigator.geolocation){setToast("浏览器不支持定位，请选择城市或填写坐标。");setLocationOpen(true);return;}setBusy("location");navigator.geolocation.getCurrentPosition(p=>{const [lng,lat]=wgs84ToGcj02(p.coords.longitude,p.coords.latitude);setLocation({name:"我的当前位置",city:"",lng,lat,source:"geolocation"});setLocationOpen(false);setBusy("");setToast("已更新位置；定位精度以设备与高德地图为准。");},e=>{setBusy("");setToast(e.code===1?"定位未授权，可选择城市或填写高德坐标。":"暂时无法取得位置，请选择城市或填写坐标。");setLocationOpen(true);},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});}
  async function geocode(){if(!address.trim())return;if(!hasAmap){setToast("精确地址解析需要高德 Web 服务 Key，也可以填写高德坐标。");return;}setBusy("geocode");try{const d=await post<{locations:{name:string;lng:number;lat:number;level:string;city?:string}[]}>("/api/places",{action:"geocode",key:amapKey,address,city:location.city});setGeoCandidates(d.locations||[]);if(!d.locations?.length)setToast("没有找到该地址，请补充城市和街道。");}catch(e){setError((e as Error).message);}finally{setBusy("");}}
  function addItem(){const q=Number(itemQty);if(!itemName.trim()||!Number.isFinite(q)||q<=0||q>50000){setToast("请填写食材名称和有效数量。");return;}if(extras.length>=100){setToast("自定义食材最多 100 项。");return;}setExtras(s=>[...s,{id:`custom-${Date.now()}`,name:itemName.trim().slice(0,50),quantity:q,unit:itemUnit.trim().slice(0,10)||"份",category:"蔬菜水果",recipes:["手动添加"]}]);setItemName("");setItemQty("1");setAddItemOpen(false);setToast("食材已加入清单。");}
  function openRecipe(r:Recipe,slot?:string){setDetail(r);setTargetSlot(slot||slots[0]?.id||"");setError("");}
  function applyRecipe(){if(!detail||!targetSlot)return;if(containsAvoided(detail,preferences.avoid)){setError("这道菜包含你已排除的食材，请选择其他菜谱。");return;}setSlots(old=>old.map(s=>s.id===targetSlot?{...s,recipe:detail}:s));setFitnessApplied(null);setChecked([]);setPlanSource("自选菜谱组合");setExplanation("");setAiUsage(null);setDetail(null);setToast("已加入计划，请核对这道菜的食材是否符合你的偏好。");}

  return <div className={`app-shell view-${view}`}>
    <aside className="sidebar">
      <button className="brand" onClick={()=>navigate("plan")} aria-label="食刻首页"><img src="/favicon.svg" width="43" height="43" alt=""/><span><b>食刻</b><small>SHIKE · DAILY TABLE</small></span></button>
      <div className="sidebar-label">我的厨房</div>
      <nav aria-label="主要导航">{NAV.map(({id,label,Icon})=><button key={id} className={`nav-item ${view===id?"active":""}`} onClick={()=>navigate(id)} aria-current={view===id?"page":undefined}><Icon size={20}/><span>{label}</span>{id==="shopping"&&<span className="nav-count">{ingredients.length-completed}</span>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="small-note"><Sprout size={25}/><b>让好好吃饭，<br/>成为轻松的日常。</b><p>从一份菜谱，<br/>到一趟顺路的采购。</p></div><button className="nav-item" onClick={()=>openSettings()}><Settings2 size={19}/>连接与设置</button><div className="sidebar-foot"><span>食刻 v1.0</span><span>高德地图版</span></div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="breadcrumb"><span>我的厨房</span><ChevronRight size={14}/><strong>{NAV.find(n=>n.id===view)?.label}</strong></div><div className="top-actions"><span className="save-status"><Check size={14}/>{ready?"计划保存在此设备":"正在准备"}</span><button className="location-pill" onClick={()=>{setLocationOpen(true);setError("");}}><MapPin size={15}/><span>{location.source==="preset"?`${location.city} · 示例位置`:location.name}</span><ChevronDown size={14}/></button><button className="avatar" onClick={()=>openSettings()} aria-label="打开连接设置">我</button></div></header>
      <main>
        {error&&!settings&&!detail&&!locationOpen&&<div className="error-banner" role="alert"><CircleHelp size={19}/><span>{error}</span><button onClick={()=>setError("")} aria-label="关闭错误提示"><X size={17}/></button></div>}
        {view==="plan"&&<>
          <section className="hero"><div className="hero-copy"><div className="eyebrow"><span/> 一日三餐，认真对待</div><h1>好好吃饭，<span>顺路采购。</span></h1><p>把今天的灵感，变成餐桌上的好味道。<br className="mobile-only"/>菜谱、清单、附近超市，一次安排好。</p><div className="hero-chips"><span><CookingPot size={15}/>安排每一餐</span><span><ShoppingBasket size={15}/>合并食材</span><span><Navigation size={15}/>高德指路</span></div></div><GroceryArt/></section>
          <section className="step-strip" aria-label="采购流程"><button className="current" onClick={()=>navigate("plan")}><CalendarDays size={19}/><span><b>安排用餐</b><small>{slots.length} 餐已计划</small></span><Check size={16}/></button><span className="step-line"/><button onClick={()=>navigate("shopping")}><ShoppingBasket size={19}/><span><b>整理食材</b><small>{ingredients.length} 项已汇总</small></span><ChevronRight size={16}/></button><span className="step-line"/><button onClick={()=>navigate("map")}><MapPin size={19}/><span><b>找到附近超市</b><small>高德地图指引</small></span><ChevronRight size={16}/></button></section>
          <FitnessPanel startDate={startDate} busy={!!busy} ready={configReady} available={hasAI} error={fitnessError} onSettings={()=>openSettings("ai")} onGenerate={generateFitnessAI}/>
          <div className="plan-layout">
            <section className="panel preferences"><div className="panel-heading"><h2><SlidersHorizontal size={18}/>用餐偏好</h2><span>按你的节奏来</span></div>
              <div className="field"><label htmlFor="people">用餐人数</label><div className="stepper"><button aria-label="减少人数" onClick={()=>setDraft(p=>({...p,people:Math.max(1,p.people-1)}))} disabled={draft.people<=1}><Minus size={16}/></button><output id="people">{draft.people}<span> 人</span></output><button aria-label="增加人数" onClick={()=>setDraft(p=>({...p,people:Math.min(8,p.people+1)}))} disabled={draft.people>=8}><Plus size={16}/></button></div></div>
              <div className="field"><label htmlFor="days">安排几天</label><div className="select-wrap"><select id="days" value={draft.days} onChange={e=>setDraft(p=>({...p,days:Number(e.target.value)}))}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} 天{n===3?" · 刚刚好":n===7?" · 一整周":""}</option>)}</select><ChevronDown size={15}/></div></div>
              <div className="field"><label>需要安排的餐次</label><div className="meal-toggles">{["早餐","午餐","晚餐"].map(m=><button key={m} className={draft.meals.includes(m)?"selected":""} aria-pressed={draft.meals.includes(m)} onClick={()=>setDraft(p=>({...p,meals:p.meals.includes(m)?p.meals.length>1?p.meals.filter(x=>x!==m):p.meals:[...p.meals,m]}))}>{m}</button>)}</div></div>
              <div className="field"><label>饮食偏好</label><div className="diet-options">{DIETS.map(d=><button key={d.id} className={draft.diet===d.id?"selected":""} onClick={()=>setDraft(p=>({...p,diet:d.id}))} aria-pressed={draft.diet===d.id}><span>{d.emoji}</span>{d.name}</button>)}</div></div>
              <div className="field"><label htmlFor="minutes">每餐备餐时间</label><div className="select-wrap"><select id="minutes" value={draft.maxMinutes} onChange={e=>setDraft(p=>({...p,maxMinutes:Number(e.target.value)}))}>{[15,30,45,60].map(n=><option key={n} value={n}>{n} 分钟以内</option>)}</select><ChevronDown size={15}/></div></div>
              <div className="field"><label htmlFor="avoid">不想吃的食材 <span>选填</span></label><input id="avoid" value={avoidText} onChange={e=>setAvoidText(e.target.value)} placeholder="例如：花生、香菜" maxLength={300}/></div>
              <div className="field"><label htmlFor="budget">采购预算参考 <span>元</span></label><input id="budget" type="number" min="0" max="10000" value={draft.budget} onChange={e=>setDraft(p=>({...p,budget:Math.max(0,Math.min(10000,Number(e.target.value)||0))}))}/><small>用于优先选择食材，不代表门店实际价格。</small></div>
              <button className="primary full" onClick={generate} disabled={!!busy}><RefreshCw size={17}/>生成用餐计划</button>
            </section>
            <div className="plan-content"><section className="section-heading"><div><div className="eyebrow muted">YOUR DAILY MENU</div><h2>这几天，吃点什么？</h2><p>{preferences.people} 人 · {preferences.days} 天 · {slots.length} 餐，已经为你安排妥当</p></div><button className="subtle" onClick={exportBackup}><Download size={16}/>导出计划</button></section>
              <div className="plan-toolbar"><span className="source-label"><Leaf size={14}/>{planSource}</span><label className="date-field">开始日期<input aria-label="计划开始日期" type="date" value={startDate} onChange={e=>{if(e.target.value){setStartDate(e.target.value);if(fitnessApplied){setFitnessApplied(null);setToast("开始日期已改变，请重新生成健身计划以匹配新的训练日。");}}}}/></label></div>
              <div className="recipe-grid">{slots.map(slot=>{
                const { description, tags } = recipePresentation(slot.recipe);
                const fitDay=fitnessApplied?.days.find(d=>d.day===slot.day);
                const fitTarget=fitDay?.meals.find(m=>m.meal===slot.meal)?.target;
                return <article className="recipe-card" key={slot.id}><div className="recipe-visual"><FoodArt tone={slot.recipe.tone}/><span className="day-tag">第 {slot.day+1} 天 · {slot.meal}</span><button className="icon-button recipe-open" aria-label={`查看${slot.recipe.title}做法`} onClick={()=>openRecipe(slot.recipe,slot.id)}><BookOpen size={16}/></button></div><div className="recipe-body"><div className="recipe-date">{dateLabel(startDate,slot.day)}</div><button className="recipe-title" onClick={()=>openRecipe(slot.recipe,slot.id)}>{slot.recipe.title}</button>{description && <p>{description}</p>}{fitTarget&&<div className="fit-meal-target"><b>{fitDay?.training?"训练日":"休息日"} · 餐次目标 {fitTarget.kcal} kcal</b><small>蛋白质 {fitTarget.protein}g · 碳水 {fitTarget.carbs}g · 脂肪 {fitTarget.fat}g（非菜谱实测值）</small></div>}<div className="recipe-tags">{tags.slice(0,2).map(t=><span key={t}>{t}</span>)}</div><div className="recipe-footer"><span><Clock3 size={14}/>{slot.recipe.minutes} 分钟</span><button onClick={()=>replace(slot.id)} aria-label={`替换${slot.recipe.title}`}><RefreshCw size={14}/>换一道</button></div></div></article>;
              })}</div>
              {explanation&&<div className="ai-explanation"><Sparkles size={19}/><div><b>这份搭配的思路</b><p>{explanation}</p>{aiUsage&&<p>本次用量 · 输入 {aiUsage.inputTokens.toLocaleString("zh-CN")} · 输出 {aiUsage.outputTokens.toLocaleString("zh-CN")} · 合计 {aiUsage.totalTokens.toLocaleString("zh-CN")} tokens</p>}</div></div>}
              <section className="ai-panel">
                <div className="ai-panel-title">
                  <div><span className="spark-box"><Sparkles size={18}/></span><div><h3>有想法？交给 AI 定制</h3><p>告诉它你的口味、安排和特殊偏好。</p></div></div>

                </div>
                <textarea aria-label="AI 用餐需求" value={prompt} onChange={e=>setPrompt(e.target.value)} maxLength={2000} placeholder="例如：这几天想吃清淡一些，晚餐别太复杂，尽量复用食材。" rows={2}/>
                <div className="ai-bottom">
                  <span>仅点击 AI 定制时调用模型</span>
                  <button className="dark-button" onClick={generateAI} disabled={!!busy||!configReady}>
                    {busy==="ai"?<LoaderCircle size={16} className="spin"/>:<Sparkles size={16}/>} {busy==="ai"?"正在规划…":"AI 定制计划"}
                  </button>
                </div>
                {aiError&&<p className="inline-error" role="alert">{aiError}</p>}
              </section>
              <button className="next-step-card" onClick={()=>navigate("shopping")}><span className="basket-circle"><ShoppingBasket size={24}/></span><span><b>食材清单已经准备好</b><small>{ingredients.length} 项食材已合并，带上清单就出发。</small></span><span className="next-step-label">查看清单<ChevronRight size={17}/></span></button>
            </div>
          </div>
        </>}

        {view==="shopping"&&<>
          <section className="page-heading shopping-heading">
            <div><h1>采购清单</h1><p>{preferences.people} 人 · {slots.length} 餐</p></div>
            <div className="button-row">
              <button className="secondary" onClick={copyList}><Copy size={16}/>复制清单</button>
              <button className="secondary" onClick={()=>download("食刻-采购清单.txt",shoppingText(ingredients,checkedSet))}><Download size={16}/>下载</button>
            </div>
          </section>
          <section className="shopping-mobile-progress" aria-label="采购进度">
            <div><strong>{remaining} 项待买</strong><span>已买 {completed} / {ingredients.length} 项</span></div>
            <progress value={completed} max={ingredients.length || 1} aria-label="已采购食材"/>
          </section>
          <div className="shopping-layout"><div><div className="shopping-toolbar"><button className="subtle" onClick={()=>setAddItemOpen(!addItemOpen)}><Plus size={17}/>添加食材</button><label className="check-label"><input type="checkbox" checked={showPurchased} onChange={e=>setShowPurchased(e.target.checked)}/>显示已买到</label></div>{addItemOpen&&<form className="add-item-form panel" onSubmit={e=>{e.preventDefault();addItem();}}><label>食材<input value={itemName} onChange={e=>setItemName(e.target.value)} placeholder="例如：苹果" required maxLength={50}/></label><label>数量<input type="number" min="0.01" step="any" value={itemQty} onChange={e=>setItemQty(e.target.value)} required/></label><label>单位<input value={itemUnit} onChange={e=>setItemUnit(e.target.value)} maxLength={10}/></label><button className="primary" type="submit">添加</button></form>}
              {CATEGORIES.map(category=>{const items=ingredients.filter(i=>i.category===category&&(showPurchased||!checkedSet.has(i.id)));if(!items.length)return null;return <section className="ingredient-group panel" key={category}><h2><span>{CATEGORY_ICONS[category]}</span>{category}<small>{items.length} 项</small></h2>{items.map(item=><div className={`ingredient-row ${checkedSet.has(item.id)?"done":""}`} key={item.id}><label><input type="checkbox" checked={checkedSet.has(item.id)} onChange={()=>toggleItem(item.id)} aria-label={`已买到${item.name}`}/><span className="custom-check"><Check size={15}/></span><span className="ingredient-copy"><b>{item.name}</b><small>{item.recipes.join(" · ")}</small></span><strong>{formatQuantity(item.quantity,item.unit)}</strong></label>{item.id.startsWith("custom-")&&<button className="icon-button" aria-label={`删除自定义食材${item.name}`} onClick={()=>setExtras(s=>s.filter(i=>i.id!==item.id))}><Trash2 size={15}/></button>}</div>)}</section>;})}
              {completed===ingredients.length&&ingredients.length>0&&<div className="all-done"><CheckCheck size={30}/><h3>食材买齐了，回家开饭吧。</h3><button className="subtle" onClick={()=>navigate("plan")}>回到用餐计划</button></div>}
            </div><aside className="shopping-aside"><section className="panel progress-card"><span className="large-icon"><ShoppingBasket size={26}/></span><h2>这一趟，要买的</h2><div className="progress-number">{completed}<span> / {ingredients.length} 项</span></div><div className="progress-track"><span style={{width:`${ingredients.length?completed/ingredients.length*100:0}%`}}/></div><p>{ingredients.length-completed} 项待采购 · 进度自动保存在本机</p><button className="primary full" onClick={()=>navigate("map")}><MapPin size={17}/>找附近超市</button></section><button className="subtle full reset-purchased" onClick={()=>setChecked([])} disabled={!checked.length}>重置采购勾选</button><section className="shopping-note"><Leaf size={21}/><h3>按需购买，少一点浪费</h3><p>蔬菜、肉类用量是备料参考。包装大小和实际采购量，请在门店确认；已有调料也可以直接勾选。</p></section></aside></div>
        </>}

        {view==="map"&&<>
          <section className="page-heading nearby-heading">
            <div><h1>附近超市</h1><p>选一家门店，打开高德查看路线。</p></div>
            <button className="secondary" onClick={()=>navigate("shopping")}><ShoppingBasket size={17}/>清单 · {remaining} 项待买</button>
          </section>
          <div className="map-layout">
            <div className="map-main">
              <section className="panel map-panel">
                <div className="map-toolbar">
                  <button className="map-location" onClick={()=>{setLocationOpen(true);setError("");}}>
                    <span className="pin-box"><MapPin size={19}/></span>
                    <span><b>{location.name}</b><small>{location.source==="preset"?"示例位置 · 点此更换":"当前搜索中心"}</small></span>
                    <ChevronDown size={16}/>
                  </button>
                  <button className="subtle locate-button" onClick={locate} disabled={busy==="location"}>
                    {busy==="location"?<LoaderCircle size={17} className="spin"/>:<LocateFixed size={17}/>}
                    {busy==="location"?"定位中":"用当前位置"}
                  </button>
                </div>
                <form className="map-filters" onSubmit={e=>{e.preventDefault();searchFor(keywordInput);}}>
                  <div className="keyword-field"><Search size={17}/><input type="search" aria-label="门店关键词" value={keywordInput} onChange={e=>setKeywordInput(e.target.value)} maxLength={40} placeholder="搜超市、菜市场或门店名"/></div>
                  <div className="select-wrap radius-select"><select aria-label="搜索半径" value={radius} onChange={e=>setRadius(Number(e.target.value))}>
                    {[1000,2000,3000,5000,10000].map(n=><option key={n} value={n}>{n/1000} 公里内</option>)}
                  </select><ChevronDown size={14}/></div>
                  <button className="primary" type="submit" disabled={!keywordInput.trim()}><Search size={16}/>搜索</button>
                </form>
                <div className="store-filters" role="group" aria-label="门店类型">
                  {suggestions.map(s=><button key={s.keyword} type="button" aria-pressed={keyword===s.keyword} onClick={()=>searchFor(s.keyword)}>{s.keyword}</button>)}
                </div>
                <div className="map-external"><a className={hasAmap?"secondary":"primary"} href={getSearchUrl(location,keyword)} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/>在高德搜索「{keyword}」</a></div>
              </section>

              {hasAmap&&<section className="panel places-panel" aria-label="附近门店" aria-busy={placeSearch===null}>
                <div className="panel-heading"><h2><Store size={18}/>附近门店</h2>{placeSearch?.places.length ? <span>{placeSearch.places.length} 家 · 按搜索距离</span> : null}</div>
                {!placeSearch&&<p className="places-status" role="status"><LoaderCircle size={17} className="spin"/>正在查找门店…</p>}
                {placeSearch?.error&&<div className="places-status places-error"><p role="alert">{placeSearch.error}</p><button className="secondary" onClick={()=>searchFor(keyword)}>重试</button></div>}
                {placeSearch&&!placeSearch.error&&placeSearch.places.length===0&&<p className="places-status">没有找到「{keyword}」门店。试试扩大范围或换个关键词。</p>}
                {!!placeSearch?.places.length&&<>
                  <div className="route-modes" role="group" aria-label="出行方式">
                    {[{id:"walk" as const,label:"步行",Icon:Footprints},{id:"car" as const,label:"驾车",Icon:Car},{id:"bus" as const,label:"公交",Icon:Bus}].map(({id,label,Icon})=><button type="button" key={id} aria-pressed={routeMode===id} className={routeMode===id?"selected":""} onClick={()=>setRouteMode(id)}><Icon size={16}/>{label}</button>)}
                  </div>
                  {placeSearch.places.map(place=><article className="place-row" key={place.id}>
                    <span className="place-icon"><Store size={21}/></span>
                    <div><h3>{place.name}</h3><p>{place.address||"门店地址以高德为准"}</p>{place.distance!==null&&<small>距搜索中心 {place.distance>=1000?`${(place.distance/1000).toFixed(1)} 公里`:`${Math.round(place.distance)} 米`}</small>}</div>
                    <a className="secondary place-navigation" href={getNavigationUrl(location,place,routeMode)} target="_blank" rel="noopener noreferrer" aria-label={`导航到${place.name}`}><Navigation size={17}/>导航</a>
                  </article>)}
                </>}
              </section>}

              <section className="panel map-access" aria-label="高德地图">
                <details className="map-disclosure">
                  <summary><MapPin size={17}/>查看嵌入地图<ChevronDown size={17}/></summary>
                  <div className="map-frame">
                    <iframe title="高德地图附近门店" src={getEmbedUrl(location,keyword,radius)} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
                  </div>
                </details>
              </section>
            </div>
            <aside className="map-aside">
              <section className="panel mini-list"><h2><ShoppingBasket size={19}/>待买食材</h2>{ingredients.filter(i=>!checkedSet.has(i.id)).slice(0,7).map(i=><label key={i.id}><input type="checkbox" checked={false} onChange={()=>toggleItem(i.id)}/><span>{i.name}</span><b>{formatQuantity(i.quantity,i.unit)}</b></label>)}{remaining===0&&<p>已全部买齐。</p>}<button className="subtle full" onClick={()=>navigate("shopping")}>查看完整清单<ChevronRight size={15}/></button></section>
              {!hasAmap&&<button className="map-upgrade" onClick={()=>openSettings("map")}><Settings2 size={19}/><span><b>在食刻查看门店列表</b><small>连接高德 Web 服务 Key</small></span></button>}
            </aside>
          </div>
        </>}

        {view==="recipes"&&<>
          <section className="page-heading recipe-library-heading">
            <div><h1>我的食谱</h1><p>{RECIPES.length} 份内置家常菜谱{customRecipes.length > 0 && ` · ${customRecipes.length} 份个人菜谱`}</p></div>
          </section>
          <div className="library-toolbar">
            <div className="library-filters" role="group" aria-label="菜谱分类">
              {recipeFilters.map(filter => <button key={filter} className={activeRecipeFilter === filter ? "selected" : ""} aria-pressed={activeRecipeFilter === filter} onClick={() => setRecipeFilter(filter)}>{filter}</button>)}
            </div>
            <div className="keyword-field"><Search size={17}/><input aria-label="搜索菜谱或食材" placeholder="搜索菜谱或食材" value={recipeSearch} onChange={e=>setRecipeSearch(e.target.value)}/></div>
          </div>
          {matchingRecipes.length ? <div className="recipe-grid library-grid">
            {matchingRecipes.map(recipe => {
              const { description, source } = recipePresentation(recipe);
              return <article className="recipe-card" key={recipe.id}>
                <button className="recipe-art-button" aria-label={`查看${recipe.title}`} onClick={() => openRecipe(recipe)}><FoodArt tone={recipe.tone}/></button>
                <div className="recipe-body">
                  <span className="recipe-date">{source || PERSONAL_RECIPES}</span>
                  <button className="recipe-title" onClick={() => openRecipe(recipe)}>{recipe.title}</button>
                  {description && <p>{description}</p>}
                  <div className="recipe-footer"><span><Clock3 size={14}/>{recipe.minutes} 分钟</span><button onClick={() => openRecipe(recipe)}><Plus size={15}/>加入计划</button></div>
                </div>
              </article>;
            })}
          </div> : <div className="empty-state"><BookOpen size={36}/><h3>没有找到食谱</h3><p>试试其他菜名、食材或分类。</p></div>}
        </>}
        <footer className="page-footer"><span>食刻 SHIKE · 把日子过得有滋有味</span><span>菜谱插画仅作示意 · 采购信息以门店为准</span></footer>
      </main>
    </div>
    {view==="shopping"&&<div className="shopping-mobile-action">
      <button className="primary full" onClick={()=>navigate("map")}><MapPin size={19}/>找附近超市</button>
    </div>}
    <nav className="mobile-nav" aria-label="手机导航">{NAV.map(({id,label,Icon})=><button key={id} className={view===id?"active":""} onClick={()=>navigate(id)} aria-current={view===id?"page":undefined}><Icon size={20}/><span>{label}</span></button>)}<button onClick={()=>openSettings()}><Settings2 size={20}/><span>设置</span></button></nav>
    <input className="visually-hidden" type="file" accept=".json,application/json" ref={backupInput} onChange={e=>restoreBackup(e.target.files?.[0])} tabIndex={-1} aria-label="恢复食刻计划备份"/>
    {toast&&<div className="toast" role="status"><Check size={18}/>{toast}</div>}

    {settings&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setSettings(false);}}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={modalRef}>
        <div className="modal-heading"><h2 id="settings-title">连接与设置</h2><button className="icon-button" onClick={()=>setSettings(false)} aria-label="关闭设置"><X size={21}/></button></div>
        {!configReady&&<div className="settings-content" role="status">正在加载设置…</div>}
        {configReady&&<>
          {settingsTabs.length > 1 && <div className="settings-tabs">{settingsTabs.map(t=><button key={t.id} className={activeSettingsTab===t.id?"selected":""} onClick={()=>{setSettingsTab(t.id);setError("");}}>{t.label}</button>)}</div>}
          {error&&<div className="inline-error" role="alert">{error}</div>}
          {activeSettingsTab==="ai"&&<div className="settings-content">
            <div className="field"><label htmlFor="provider">模型服务</label><div className="select-wrap"><select id="provider" value={provider} onChange={e=>{setProvider(e.target.value);setApiKey("");}}><option value="deepseek">DeepSeek</option><option value="qwen">通义千问 · 阿里云百炼</option></select><ChevronDown size={15}/></div></div>
            {!(provider==="qwen"&&config.qwen)&&<>
              <div className="field"><label htmlFor="model-key">API Key</label><input id="model-key" type="password" autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)}/></div>
              <p className="key-note"><KeyRound size={15}/>密钥仅保留在当前页面，用于向所选模型服务发送请求。</p>
            </>}
            <button className="primary full" onClick={()=>{setSettings(false);setToast(hasAI?"模型已连接，可使用 AI 定制。":"可以先使用本地菜谱规划。");}}>完成设置</button>
          </div>}
          {activeSettingsTab==="map"&&<div className="settings-content">
            <div className="settings-intro"><MapPin size={25}/><div><h3>在食刻查看高德门店</h3><p>连接高德 Web 服务后，可在食刻解析地址和查看门店列表。</p></div></div>
            <div className="field"><label htmlFor="amap-key">高德 Web 服务 API Key</label><input id="amap-key" type="password" autoComplete="off" value={amapKey} onChange={e=>setAmapKey(e.target.value)}/></div>
            <a className="text-link" href="https://console.amap.com/dev/key/app" target="_blank" rel="noopener noreferrer">高德开放平台<ExternalLink size={14}/></a>
            <p className="key-note"><KeyRound size={15}/>密钥仅保留在当前页面。地图查询会把搜索中心和关键词发送给高德。</p>
            <button className="primary full" onClick={()=>{setSettings(false);navigate("map");}}>返回地图</button>
          </div>}
          {activeSettingsTab==="data"&&<div className="settings-content"><div className="settings-intro"><Download size={25}/><div><h3>计划备份</h3><p>可在另一台设备恢复计划、个人菜谱和采购进度。</p></div></div><button className="primary full" onClick={exportBackup}><Download size={17}/>导出完整计划备份</button><button className="secondary full spaced" onClick={()=>backupInput.current?.click()}><Upload size={17}/>恢复计划备份</button><div className="data-summary"><span>当前计划</span><b>{slots.length} 餐 · {ingredients.length} 项食材</b>{customRecipes.length > 0 && <><span>{PERSONAL_RECIPES}</span><b>{customRecipes.length} 份</b></>}</div></div>}
        </>}
      </div>
    </div>}

    {detailPresentation&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setDetail(null);}}><div className="modal recipe-modal" role="dialog" aria-modal="true" aria-labelledby="recipe-detail-title" ref={modalRef}><div className="detail-art"><FoodArt tone={detailPresentation.tone}/><button className="icon-button" onClick={()=>setDetail(null)} aria-label="关闭食谱详情"><X size={21}/></button></div><div className="detail-content">{error&&<p className="inline-error" role="alert">{error}</p>}<span className="source-label">{detailPresentation.source||PERSONAL_RECIPES}</span><h2 id="recipe-detail-title">{detailPresentation.title}</h2>{detailPresentation.description && <p>{detailPresentation.description}</p>}<div className="detail-meta"><span><Clock3 size={16}/>{detailPresentation.minutes} 分钟</span><span><Users size={16}/>{preferences.people} 人份</span>{detailPresentation.tags.slice(0,3).map(t=><span key={t}>{t}</span>)}</div><h3>准备这些食材</h3><div className="detail-ingredients">{detailPresentation.ingredients.map((i,k)=><div key={k}><span>{i.name}</span><b>{formatQuantity(i.quantity*preferences.people/detailPresentation.servings,i.unit)}</b></div>)}</div><h3>开始下厨</h3><ol className="cooking-steps">{detailPresentation.steps.map((step,i)=><li key={i}><span>{i+1}</span><p>{step}</p></li>)}</ol><div className="detail-apply"><div className="select-wrap"><select aria-label="选择要替换的餐次" value={targetSlot} onChange={e=>setTargetSlot(e.target.value)}>{slots.map(s=><option key={s.id} value={s.id}>第 {s.day+1} 天 {s.meal} · {s.recipe.title}</option>)}</select><ChevronDown size={15}/></div><button className="primary" onClick={applyRecipe}><Plus size={16}/>用这道菜</button></div><p className="fine-print">手动选菜会替换上述餐次，请自行确认忌口和搭配。</p></div></div></div>}

    {locationOpen&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setLocationOpen(false);}}><div className="modal location-modal" role="dialog" aria-modal="true" aria-labelledby="location-title" ref={modalRef}><div className="modal-heading"><div><span className="eyebrow muted">WHERE SHALL WE GO?</span><h2 id="location-title">设置采购位置</h2></div><button className="icon-button" onClick={()=>setLocationOpen(false)} aria-label="关闭位置设置"><X size={21}/></button></div><div className="settings-content">{error&&<p className="inline-error" role="alert">{error}</p>}<button className="primary full" onClick={locate} disabled={busy==="location"}>{busy==="location"?<LoaderCircle size={17} className="spin"/>:<LocateFixed size={17}/>}使用我的当前位置</button><p className="fine-print">仅在点击后申请浏览器定位；搜索时位置会发送给高德，不保存进计划备份。</p><div className="field"><label htmlFor="city-preset">或选择一个示例城区</label><div className="select-wrap"><select id="city-preset" value={location.source==="preset"?location.name:""} onChange={e=>{const l=PRESET_LOCATIONS.find(p=>p.name===e.target.value);if(l){setLocation(l);setLocationOpen(false);setToast(`已切换到${l.name}，这是示例搜索中心。`);}}}><option value="" disabled>选择城市与城区</option>{PRESET_LOCATIONS.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}</select><ChevronDown size={15}/></div></div>{hasAmap&&<div className="field"><label htmlFor="address">查找具体地址</label><div className="inline-field"><input id="address" value={address} onChange={e=>setAddress(e.target.value)} placeholder="城市、街道与门牌号"/><button className="secondary" onClick={geocode} aria-label="查找地址" disabled={busy==="geocode"}>{busy==="geocode"?<LoaderCircle size={16} className="spin"/>:<Search size={16}/>}</button></div>{geoCandidates.map((c,i)=><button className="geo-candidate" key={i} onClick={()=>{setLocation({name:c.name,lng:c.lng,lat:c.lat,city:c.city||"",source:"manual"});setLocationOpen(false);}}><MapPin size={16}/><span>{c.name}<small>地址精度：{c.level||"以高德返回为准"}</small></span></button>)}</div>}<details className="coordinate-details"><summary>使用高德经纬度（精确指定地点）</summary><div className="field"><label htmlFor="loc-name">位置名称</label><input id="loc-name" value={manualName} onChange={e=>setManualName(e.target.value)} placeholder="例如：公司楼下"/></div><div className="coordinate-grid"><label>经度<input aria-label="高德经度" inputMode="decimal" value={manualLng} onChange={e=>setManualLng(e.target.value)} placeholder="114.057868"/></label><label>纬度<input aria-label="高德纬度" inputMode="decimal" value={manualLat} onChange={e=>setManualLat(e.target.value)} placeholder="22.543099"/></label></div><button className="secondary full" onClick={()=>{const lng=Number(manualLng),lat=Number(manualLat);if(!manualLng.trim()||!manualLat.trim()||!validCoordinate(lng,lat)){setError("请输入有效的高德经度和纬度。");return;}setLocation({name:manualName.trim()||"指定位置",city:"",lng,lat,source:"manual"});setLocationOpen(false);setError("");}}>使用这个位置</button><a className="text-link" href="https://lbs.amap.com/tools/picker" target="_blank" rel="noopener noreferrer">打开高德坐标拾取器<ExternalLink size={13}/></a></details></div></div></div>}
  </div>;
}
