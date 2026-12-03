import {datasetDate, type PremiseCursor, type PremiseSearch, type ProcurementPremiseRepository, type RankedPremise} from './procurement-premise-repository.ts';

export class D1PremiseRepository implements ProcurementPremiseRepository {
  readonly kind = 'd1';

  private readonly db: D1Database;

  constructor(db: D1Database) { this.db = db; }

  async active() {
    const row = await this.db.prepare(`SELECT d.version, d.imported_at, d.report,
      EXISTS (SELECT 1 FROM procurement_premises p WHERE p.dataset_version=d.version AND p.source='pricecatcher'
        AND p.country_code='MY' AND p.eligible=1) AS has_rows
      FROM procurement_active a JOIN procurement_datasets d ON a.dataset_version=d.version
      WHERE a.source='pricecatcher'`).first<{version:string; imported_at:string; report:string; has_rows:number}>();
    if (!row?.has_rows || !/^[0-9a-f]{64}$/.test(row.version) || !datasetDate(row.imported_at)) return null;
    const report = JSON.parse(row.report);
    if (report?.status!=='success' || report.datasetVersion!==row.version ||
        !Number.isSafeInteger(report.eligibleProcurementRows) || report.eligibleProcurementRows<1 ||
        !Number.isSafeInteger(report.validRows) || report.validRows<report.eligibleProcurementRows) return null;
    return {version:row.version,updatedAt:row.imported_at,sourceUpdatedAt:datasetDate(report.sourceLastModified)};
  }

  async find(version: string, {state,district,q,brand,category,limit}: PremiseSearch, after: PremiseCursor | null) {
    const where = ["dataset_version=?", "source='pricecatcher'", "country_code='MY'", 'eligible=1'];
    const values: (string|number)[] = [];
    const rank = q ? 'CASE WHEN normalized_name=? THEN 0 WHEN instr(normalized_name,?)=1 THEN 1 WHEN instr(normalized_name,?)>0 THEN 2 ELSE 3 END' : '0';
    if (q) values.push(q,q,q);
    values.push(version);
    for (const [column, value] of [['state',state],['district',district],['brand_id',brand],['normalized_category',category]] as const) {
      if (value) {
        where.push(`${column} = ?${column === 'district' ? ' COLLATE NOCASE' : ''}`);
        values.push(value);
      }
    }
    if (q) {
      where.push('(instr(normalized_name,?)>0 OR instr(lower(address),?)>0 OR instr(lower(district),?)>0 OR instr(lower(state),?)>0)');
      values.push(q,q,q,q);
    }
    if (after) values.push(after.relevance, after.sourcePremiseCode);
    // The immutable version keeps a page consistent even if the active pointer changes mid-request.
    const {results} = await this.db.prepare(`WITH matches AS (SELECT source_premise_code AS sourcePremiseCode, name, address,
      state, district, brand_id AS brandId, normalized_category AS category, ${rank} AS relevance
      FROM procurement_premises WHERE ${where.join(' AND ')}) SELECT * FROM matches
      ${after ? 'WHERE (relevance,sourcePremiseCode) > (?,?)' : ''} ORDER BY relevance,sourcePremiseCode LIMIT ?`)
      .bind(...values,limit+1).all<RankedPremise>();
    return results;
  }
}
