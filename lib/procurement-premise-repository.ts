export type PremiseDataset = {
  version: string;
  updatedAt: string;
  sourceUpdatedAt: string | null;
};

export type PremiseSearch = {
  state: string | null;
  district: string | null;
  q: string | null;
  brand: string | null;
  category: string | null;
  limit: number;
};

export type RankedPremise = {
  sourcePremiseCode: number;
  name: string;
  address: string | null;
  state: string | null;
  district: string | null;
  brandId: string | null;
  category: string;
  relevance: number;
};

export type PremiseCursor = Pick<RankedPremise, 'sourcePremiseCode' | 'relevance'>;

export interface ProcurementPremiseRepository {
  readonly kind: 'd1' | 'static';
  active(): Promise<PremiseDataset | null>;
  find(version: string, search: PremiseSearch, after: PremiseCursor | null): Promise<RankedPremise[]>;
}

export function datasetDate(value: unknown) {
  if (typeof value !== 'string') return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}
