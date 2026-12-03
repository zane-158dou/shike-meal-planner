/** Shared, bounded normalization; keep word boundaries (e.g. NSK is not Minsk). */
export function normalizeProcurementText(input: string): string {
  return input.slice(0, 512).normalize('NFKC').toLowerCase().replace(/['’‘`´]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/gu, ' ');
}

/** Suggestion-only typo tolerance, never used for attributing premises to a brand. */
function oneEdit(a: string, b: string): boolean {
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1 || !/^[a-z]+$/.test(a+b)) return false;
  if (a.length > b.length) return oneEdit(b,a);
  let edits=0, i=0, j=0;
  while(i<a.length && j<b.length) {
    if(a[i]===b[j]) { i++; j++; continue; }
    if(++edits>1) return false;
    if(a.length===b.length) i++;
    j++;
  }
  return edits + (b.length-j) + (a.length-i) <= 1;
}

export function localMatchScore(query: string, terms: readonly string[]): number {
  const q=normalizeProcurementText(query); if(!q) return 0;
  const fields=terms.map(normalizeProcurementText);
  if(fields.includes(q)) return 100;
  const words=fields.flatMap(s=>s.split(' ')), scores=q.split(' ').map(token=>{
    if(words.includes(token)) return 80;
    if(token.length>=2 && words.some(w=>w.startsWith(token))) return 60;
    if(words.some(w=>oneEdit(token,w))) return 30;
    return 0;
  });
  const score=Math.min(...scores);
  return score===30 && fields.some(field=>oneEdit(q,field)) ? 40 : score;
}
