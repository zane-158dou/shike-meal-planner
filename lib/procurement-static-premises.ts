import {manifest, shardLoaders} from '../data/procurement/my/active.mts';
import type {PremiseCursor, PremiseSearch, ProcurementPremiseRepository, RankedPremise} from './procurement-premise-repository.ts';

type StaticPremise = {
  premise_code: number;
  premise: string;
  address: string | null;
  state: string | null;
  district: string | null;
  brand_id: string | null;
  normalized_category: string;
};

export class StaticPremiseRepository implements ProcurementPremiseRepository {
  readonly kind = 'static';

  async active() {
    return {version:manifest.datasetVersion,updatedAt:manifest.sourceUpdatedAt ?? manifest.snapshotAt,sourceUpdatedAt:manifest.sourceUpdatedAt};
  }

  async find(version: string, {state,district,q,brand,category,limit}: PremiseSearch, after: PremiseCursor | null) {
    if (version!==manifest.datasetVersion) throw new Error('Static PriceCatcher version changed');
    const shards = manifest.shards.filter(shard=>(!state||shard.state===state) && (!district||shard.districts.includes(district)));
    const raw = await Promise.all(shards.map(({file})=>shardLoaders.get(file)!()));
    const matches: RankedPremise[] = [];
    for (const shard of raw as StaticPremise[][]) {
      for (const row of shard) {
        const rowDistrict = row.district?.toLowerCase();
        if ((district&&rowDistrict!==district)||(brand&&row.brand_id!==brand)||(category&&row.normalized_category!==category)) continue;
        const name = row.premise.toLowerCase();
        const relevance = !q||name===q?0:name.startsWith(q)?1:name.includes(q)?2:3;
        if (q && relevance===3 && !row.address?.toLowerCase().includes(q) && !rowDistrict?.includes(q) && !row.state?.toLowerCase().includes(q)) continue;
        if (after&&(relevance<after.relevance||(relevance===after.relevance&&row.premise_code<=after.sourcePremiseCode))) continue;
        matches.push({sourcePremiseCode:row.premise_code,name:row.premise,address:row.address,state:row.state,
          district:row.district,brandId:row.brand_id,category:row.normalized_category,relevance});
      }
    }
    return matches.sort((a,b)=>a.relevance-b.relevance||a.sourcePremiseCode-b.sourcePremiseCode).slice(0,limit+1);
  }
}
