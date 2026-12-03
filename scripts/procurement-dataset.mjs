import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { matchMalaysiaBrand } from '../lib/malaysia-brands.ts';

export const officialUrl = 'https://storage.data.gov.my/pricecatcher/lookup_premise.csv';
const maxBytes = 12 * 1024 * 1024;
const fields = ['premise_code', 'premise', 'address', 'premise_type', 'state', 'district'];
const categories = new Map(Object.entries({
  'pasar mini': 'minimarket', 'pasar raya / supermarket': 'supermarket', 'kedai runcit': 'grocery',
  'pasar basah': 'wet_market', hypermarket: 'hypermarket', borong: 'wholesale', 'kedai serbaneka': 'convenience',
}));
const hash = input => createHash('sha256').update(input).digest('hex');
const clean = s => s.normalize('NFKC').replace(/\s+/gu, ' ').trim();

export async function loadInput(file) {
  if (file) {
    const info = await stat(file);
    if (!info.isFile() || info.size > maxBytes) throw new Error('Invalid cached CSV size or type');
    return { bytes: await readFile(file), provenance: { input: 'local-copy', downloadedAt: null, fileModifiedAt: info.mtime.toISOString() } };
  }
  const response = await fetch(officialUrl, { redirect: 'error', signal: AbortSignal.timeout(60000) });
  if (response.status !== 200 || !response.body || /html/i.test(response.headers.get('content-type') ?? '')) throw new Error(`Invalid dataset HTTP response: ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('Official download exceeds size limit');
    chunks.push(chunk);
  }
  return { bytes: Buffer.concat(chunks), provenance: { input: 'official-download', downloadedAt: new Date().toISOString(), sourceLastModified: response.headers.get('last-modified') } };
}

export function prepareDataset(bytes, provenance = {}) {
  if (!bytes.length || bytes.length > maxBytes) throw new Error('Invalid CSV size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (text.includes('\0')) throw new Error('Unexpected NUL in CSV');
  const records = parse(text, { bom: true, skip_empty_lines: true, max_record_size: 16000, columns(header) {
    if (header.length !== fields.length || !fields.every(f => header.includes(f))) throw new Error('Unexpected CSV schema');
    return header;
  } });
  const report = {
    source: 'pricecatcher', sourceUrl: officialUrl, ...provenance, sha256: hash(bytes), totalRows: records.length,
    attribution: { dataset: 'PriceCatcher Premise Lookup', providers: ['Ministry of Domestic Trade, Malaysia (KPDN)', 'Department of Statistics Malaysia (DOSM)'],
      catalogue: 'https://data.gov.my/data-catalogue/lookup_premise', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
    validRows: 0, invalidRows: 0, duplicateRows: 0, eligibleProcurementRows: 0, excludedNonProcurementRows: 0,
    matchedBrandRows: 0, unmatchedBrandRows: 0, missingAddressRows: 0, missingDistrictRows: 0, missingStateRows: 0,
  };
  const byCode = new Map(), states = new Set();
  for (const raw of records) {
    const code = Number(raw.premise_code.trim()), name = clean(raw.premise);
    if (!/^\d+$/.test(raw.premise_code.trim()) || !Number.isSafeInteger(code) || !name || /^unknown premise$/i.test(name)) { report.invalidRows++; continue; }
    const rawFields = JSON.stringify(raw);
    if (byCode.has(code)) {
      if (byCode.get(code).raw_fields !== rawFields) throw new Error(`Conflicting records for premise code ${code}`);
      report.duplicateRows++; continue;
    }
    const address = clean(raw.address) || null, state = clean(raw.state) || null, district = clean(raw.district) || null;
    const type = clean(raw.premise_type).toLowerCase();
    const category = categories.get(type) ?? (/^(restoran\b|food\s*court\b|medan selera\b)/.test(type) ? 'restaurant' : 'other');
    const eligible = Number(categories.has(type));
    const brand = matchMalaysiaBrand(name), flags = [];
    if (!address) { flags.push('missing_address'); report.missingAddressRows++; }
    if (!state) { flags.push('missing_state'); report.missingStateRows++; } else states.add(state);
    if (!district) { flags.push('missing_district'); report.missingDistrictRows++; }
    report[eligible ? 'eligibleProcurementRows' : 'excludedNonProcurementRows']++;
    report[brand ? 'matchedBrandRows' : 'unmatchedBrandRows']++;
    byCode.set(code, {source: 'pricecatcher', country_code: 'MY', source_premise_code: code, raw_fields: rawFields,
      name, normalized_name: name.toLowerCase(), brand_id: brand, address, raw_premise_type: raw.premise_type,
      normalized_category: category, eligible, state, district, postcode: address?.match(/\b\d{5}\b/)?.[0] ?? null,
      quality_flags: JSON.stringify(flags)});
  }
  const rows = [...byCode.values()].sort((a,b) => a.source_premise_code - b.source_premise_code);
  if (!rows.length || !report.eligibleProcurementRows) throw new Error('No valid procurement rows');
  // Transform changes (including brand aliases) produce a fresh immutable version even for the same CSV.
  const datasetVersion = hash(report.sha256 + JSON.stringify(rows));
  return { report: { ...report, validRows: rows.length, stateCoverage: [...states].sort(), datasetVersion }, rows };
}

export function checkCoverage(report, previous) {
  if (report.validRows < Math.max(1000, (previous?.validRows ?? 0) * .8) || report.stateCoverage.length < 12 ||
      report.invalidRows > report.totalRows * .05 || report.eligibleProcurementRows < report.validRows * .5) {
    throw new Error('Dataset coverage unexpectedly small or quality changed; inspect before activation');
  }
}
