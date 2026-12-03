import { searchDietFoods } from '../../../lib/diet-log.ts';

export function GET(request:Request) {
  const q=new URL(request.url).searchParams.get('q')??'';
  return Response.json({foods:searchDietFoods(q)});
}
