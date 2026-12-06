'use client';

import { useEffect, useState } from 'react';
import {findIngredient,suggestIngredients} from '@/lib/ingredient-catalogue';
import { directoryBrands, malaysiaMap } from '@/lib/malaysia-directory';
import { useI18n } from './i18n-provider';
import { priceMessages } from '@/locales/procurement/prices';

type Item = { item_code: number; name: string; unit: string };
type Quote = {
  item_code: number;
  item_name: string;
  unit: string;
  premise_code: number;
  premise_name: string;
  address: string;
  state: string;
  district: string;
  collected_on: string;
  price_sen: number;
};
type Page<T> = {
  rows: T[];
  page: number;
  nextPage: number | null;
  version: string;
  latestCollectedOn: string;
  emptyReason?: 'stale'|'no-local-quote';
  lastLocalCollectedOn?: string|null;
  comparable?: boolean;
  matchingStores?: number;
};
type Filters = { region: string; brand: string; age: string; sort: string };
type Resource = 'items' | 'prices' | 'compare';
const defaults = { region: '', brand: '', age: '14', sort: 'price_asc' };
const brandOptions = directoryBrands('');
const source = 'https://data.gov.my/data-catalogue/pricecatcher';
const away = { target: '_blank', rel: 'noopener noreferrer' };
const formatPrice = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR' });
const districts = ['Kota Warisan', 'Sepang', 'Cyberjaya', 'Nilai'];
const states = ['Selangor', 'W.P. Kuala Lumpur', 'W.P. Putrajaya', 'Negeri Sembilan'];

function useCatalogue<T>(resource: Resource, parameters: string | null) {
  const [result, setResult] = useState<{ key: string; data: Page<T> | null } | null>(null);
  const [attempt, retry] = useState(0);
  const [paging, setPaging] = useState<{ forQuery: string | null; page: number; version?: string }>({ forQuery: null, page: 1 });
  const current = paging.forQuery === parameters ? paging : { page: 1, version: undefined };
  const key = JSON.stringify([resource, parameters, current.page, current.version, attempt]);
  const latest = result?.key === key ? result : null;
  const data = latest?.data ?? null;
  const state = parameters === null ? 'idle' : !latest ? 'loading' : data ? 'ready' : 'error';
  useEffect(() => {
    if (parameters === null) return;
    const controller = new AbortController();
    const params = new URLSearchParams(parameters);
    params.set('page', String(current.page));
    if (current.version) params.set('version', current.version);
    async function load() {
      try {
        const response = await fetch('/api/procurement/catalogue/' + resource + '?' + params, { signal: controller.signal });
        if (response.status === 409 && current.version) {
          setPaging({ forQuery: parameters, page: 1 });
          return;
        }
        if (!response.ok) throw new Error('Catalogue unavailable');
        const result: Page<T> = await response.json();
        if (!Array.isArray(result.rows)) throw new Error('Invalid catalogue response');
        if (!controller.signal.aborted) {
          setResult({ key, data: result });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ key, data: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [current.page, current.version, key, parameters, resource]);
  return {
    data, state, retry: () => retry((value) => value + 1),
    paginate: (page: number) => setPaging({ forQuery: parameters, page, version: page > 1 ? data?.version : undefined }),
  };
}

function PageButtons({ data, move }: { data: Page<unknown>; move: (number: number) => void }) {
  const { locale } = useI18n(), m = priceMessages[locale];
  if (data.page === 1 && !data.nextPage) return null;
  return <div className="button-row">
    <button type="button" className="subtle" disabled={data.page === 1} onClick={() => move(data.page - 1)}>{m.previous}</button>
    <span>{m.page(data.page)}</span>
    <button type="button" className="subtle" disabled={!data.nextPage} onClick={() => move(data.nextPage!)}>{m.next}</button>
  </div>;
}

function QuoteCard({ quote }: { quote: Quote }) {
  const { locale } = useI18n(), m = priceMessages[locale];
  return <article className="my-store">
    <h3>{quote.premise_name}</h3>
    <p>{quote.item_name} · {quote.unit}</p>
    <p className="my-quote-price"><strong>{formatPrice.format(quote.price_sen / 100)}</strong></p>
    <p>{m.collected} <time dateTime={quote.collected_on}>{quote.collected_on}</time> · <a href={source} {...away}>PriceCatcher</a></p>
    <p className="my-address">{quote.address}</p>
    <a className="secondary" href={malaysiaMap([quote.premise_name, quote.address, quote.district, quote.state], 'driving')} {...away}>{m.driving}</a>
  </article>;
}

export default function MalaysiaPrices({mode,onAddIngredient,initialRegion,initialDistrict}: {mode:'prices'|'compare';onAddIngredient:(name:string)=>void;initialRegion:string;initialDistrict:string}) {
  const { locale } = useI18n(), m = priceMessages[locale], language = locale === 'en' ? 'en' : 'zh';
  const initialScope=[initialDistrict,initialRegion].filter(Boolean).join(', ');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState<string | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [filters, setFilters] = useState<Filters>({...defaults,region:initialScope});
  const [submitted, setSubmitted] = useState<Filters>({...defaults,region:initialScope});
  const term=query?new URLSearchParams(query).get('q')??'':'';
  const ingredient=findIngredient(term);
  const localChoices=term&&!ingredient?suggestIngredients(term):[];
  const itemSearch = useCatalogue<Item>('items', query);
  let priceParams: string | null = null;
  if (item) {
    const params = new URLSearchParams({
      item_code: String(item.item_code), max_age_days: submitted.age, sort: submitted.sort, limit: '12',
    });
    if (initialDistrict && submitted.region===initialScope) {
      params.set('district',initialDistrict);if(initialRegion)params.set('state',initialRegion);
    } else if (submitted.region) {
      params.set(districts.includes(submitted.region) ? 'area' : 'state', submitted.region);
    }
    if (submitted.brand) params.set('brand', submitted.brand);
    priceParams = params.toString();
  }
  const prices = useCatalogue<Quote>(mode, priceParams);
  function search(term:string) {
    if (!term) return;
    const params = new URLSearchParams({ q: term, limit: '12' });
    const nextQuery = params.toString();
    if (query === nextQuery) {
      itemSearch.paginate(1);
      itemSearch.retry();
    }
    setQuery(nextQuery);
    setItem(null);
  }
  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }
  return <section className="my-columns" aria-label={mode === 'compare' ? m.compareLabel : m.priceLabel}>
    <section className="my-finder">
      <h2>{m.chooseSpec}</h2>
      <form className="my-form" onSubmit={e=>{e.preventDefault();search(input.trim());}}>
        <label className="my-price-search">{m.ingredientName}
          <input type="search" placeholder={m.example} maxLength={56} value={input} onChange={(event) => setInput(event.target.value)} required />
        </label>
        <button className="primary" type="submit">{m.search}</button>
      </form>
      {term&&<section aria-label={m.standard}><h3>{ingredient?m.standardTitle(ingredient[language][0]):m.ingredientTitle(term)}</h3>
        {ingredient?<p>{locale==='en'?ingredient.ms[0]:`${ingredient.en[0]} · ${ingredient.ms[0]}`}</p>:localChoices.map(entry=><button className="subtle" key={entry.zh[0]} onClick={()=>{setInput(entry.zh[0]);search(entry.zh[0]);}}>{entry[language][0]} · {locale==='en'?entry.ms[0]:entry.en[0]}</button>)}
        <div className="button-row"><button className="secondary" onClick={()=>onAddIngredient(ingredient?.zh[0]??term)}>{m.add}</button>
        <a className="text-link" href={malaysiaMap(['supermarket',filters.region||'near me'])} {...away}>{m.nearby}</a></div></section>}
      {query&&<h3>{m.specs}</h3>}
      {query && itemSearch.state === 'loading' && <p role="status">{m.dictionaryLoading}</p>}
      {query && itemSearch.state === 'error' && <p role="alert">{m.dictionaryError} <button className="subtle" onClick={itemSearch.retry}>{m.retry}</button></p>}
      {query && itemSearch.data && <div className="my-item-list">
        {itemSearch.data.rows.length === 0 && <p role="status">{m.noSpecs}</p>}
        {itemSearch.data.rows.map((entry) => <button type="button" key={entry.item_code} className="secondary"
          aria-pressed={entry.item_code === item?.item_code} onClick={() => { setItem(entry); setSubmitted(filters); }}>
          {entry.name} · {entry.unit} · #{entry.item_code}
        </button>)}
        <PageButtons data={itemSearch.data} move={itemSearch.paginate} />
      </div>}
    </section>
    <section className="my-results">
      <h2>{mode === 'compare' ? m.compare : m.records}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(filters);
        if (priceParams) prices.paginate(1);
      }}>
        <div className="map-selectors my-price-filters">
          <label>{m.region}<select value={filters.region} onChange={(event) => updateFilter('region', event.target.value)}>
            <option value="">{m.allAreas}</option>
            {initialDistrict&&<option>{initialScope}</option>}
            <optgroup label={m.areas}>{districts.map((area) => <option key={area}>{area}</option>)}</optgroup>
            <optgroup label={m.states}>{[...new Set([...states,...(initialRegion&&!districts.includes(initialRegion)?[initialRegion]:[])])].map((state) => <option key={state}>{state}</option>)}</optgroup>
          </select></label>
          <label>{m.brand}<select value={filters.brand} onChange={(event) => updateFilter('brand', event.target.value)}>
            <option value="">{m.allStores}</option>{brandOptions.map((brand) => <option key={brand.id} value={brand.id}>{brand.displayName}</option>)}
          </select></label>
          <label>{m.age}<select value={filters.age} onChange={(event) => updateFilter('age', event.target.value)}>
            <option value="7">{m.days(7)}</option><option value="14">{m.days(14)}</option><option value="30">{m.days(30)}</option><option value="62">{m.days(62)}</option>
          </select></label>
          <label>{m.sort}<select value={filters.sort} onChange={(event) => updateFilter('sort', event.target.value)}>
            <option value="price_asc">{m.ascending}</option><option value="price_desc">{m.descending}</option><option value="recent">{m.newest}</option>
          </select></label>
        </div>
        <button className="secondary" disabled={!item}>{m.apply}</button>
      </form>
      {item ? <p className="my-selected">{item.name} · {item.unit} · #{item.item_code}</p> : <p>{m.selectItem}</p>}
      {item && prices.state === 'loading' && <p role="status">{m.quotesLoading}</p>}
      {item && prices.state === 'error' && <p role="alert">{m.quotesError} <button className="subtle" onClick={prices.retry}>{m.retry}</button></p>}
      {item && prices.data && <>
        {prices.data.rows.length === 0 && <div className="my-feedback"><p role="status">{prices.data.emptyReason==='stale'?m.stale(prices.data.lastLocalCollectedOn):m.noQuotes}</p>
          {submitted.age!=='62'&&<button className="subtle" onClick={()=>{updateFilter('age','62');setSubmitted(previous=>({...previous,age:'62'}));}}>{m.extend}</button>}
          {submitted.region&&<button className="subtle" onClick={()=>{updateFilter('region','');setSubmitted(previous=>({...previous,region:''}));}}>{m.expand}</button>}</div>}
        {mode === 'compare' && prices.data.matchingStores === 1 && <p role="status" className="my-feedback">{m.single}</p>}
        {mode === 'compare' && prices.data.comparable && <p role="status">{m.comparable(prices.data.matchingStores)}</p>}
        {submitted.region === 'Kota Warisan' && (prices.data.matchingStores ?? prices.data.rows.length) < 2 &&
          <button className="secondary" onClick={() => { updateFilter('region', 'Sepang'); setSubmitted((previous) => ({ ...previous, region: 'Sepang' })); }}>{m.sepang}</button>}
        {prices.data.rows.map((quote) => <QuoteCard key={quote.premise_code} quote={quote} />)}
        <PageButtons data={prices.data} move={prices.paginate} />
      </>}
      {item && <p><a href={malaysiaMap([item.name, submitted.region])} className="text-link" {...away}>{m.map}</a></p>}
      <footer className="my-credit">
        <a href={source} {...away}>{m.source}</a> · <a href="https://creativecommons.org/licenses/by/4.0/" {...away}>CC BY 4.0</a>
        <p>{m.note}</p>
      </footer>
    </section>
  </section>;
}
