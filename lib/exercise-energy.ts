// Benchmarks, not personalized intensity thresholds. Codes retain leading zeros.
export const sports = {strength:'力量训练', aerobic:'有氧训练', mixed:'混合训练', running:'跑步', cycling:'骑行', stationaryCycling:'固定单车', walking:'步行', swimming:'游泳', yoga:'瑜伽', pilates:'普拉提', hiit:'高强度间歇训练（HIIT）', other:'其他运动'} as const;
export type Sport = keyof typeof sports;
export const intensities = {low:'较轻', medium:'中等', high:'较强'} as const;
export type Intensity = keyof typeof intensities;
type Row = readonly [code:string, met:number, description:string];
type Benchmarks = readonly [page:string, low:Row, medium:Row, high:Row];
const conditioning = 'conditioning-exercise';
// Two source entries each; share an entry rather than interpolate a third MET.
const pilatesGeneral:Row=['02105',2.8,'一般普拉提（中、高档共用参考）'];
const hiitModerate:Row=['02210',7,'中等用力的间歇训练（低、中档共用参考）'];
const rows:Record<Sport,Benchmarks> = {
  strength:[conditioning,['02056',3,'一般自重训练'],['02054',3.5,'多动作抗阻，每组 8–15 次'],['02050',6,'高强度举重']],
  aerobic:[conditioning,['02005',4.8,'低冲击有氧舞'],['02000',7.3,'一般有氧操'],['02006',8,'高冲击有氧舞']],
  mixed:[conditioning,['02034',3.5,'轻度循环训练'],['02035',5,'中等循环训练'],['02032',6,'自重循环训练']],
  running:['running',['12010',6,'走跑结合（跑段不足 10 分钟）'],['12020',7.5,'自选速度慢跑'],['12050',9.3,'跑速约 9.7–10.1 km/h']],
  cycling:['bicycling',['01015',4.3,'自选轻松速度'],['01016',7,'自选中等速度'],['01017',9,'自选较快速度']],
  stationaryCycling:['bicycling',['01210',3.5,'固定单车 25–30 W'],['01220',6,'固定单车 90–100 W'],['01236',10.8,'固定单车 200–229 W']],
  pilates:[conditioning,['02103',1.8,'传统垫上普拉提'],pilatesGeneral,pilatesGeneral],
  hiit:[conditioning,hiitModerate,hiitModerate,['02214',11,'剧烈间歇训练，如波比跳、登山跑或 Tabata']],
  walking:['walking',['17170',3,'平地约 4 km/h'],['17190',3.8,'平地约 4.5–5.5 km/h'],['17200',4.8,'平地快走约 5.6–6.3 km/h']],
  swimming:['water-activities',['18255',4.8,'休闲仰泳'],['18240',5.8,'慢速自由泳'],['18230',9.8,'快速自由泳']],
  yoga:[conditioning,['02175',2.3,'一般瑜伽'],['02185',2.7,'流瑜伽'],['02160',4,'力量瑜伽']],
  other:[conditioning,['02140',2.5,'参照轻度居家跟练'],['02143',4,'参照中等有氧抗阻跟练'],['02145',6,'参照高强度有氧抗阻跟练']],
};
export function exerciseBenchmark(sport:Sport,intensity:Intensity='medium') {
  const group=rows[sport];
  const [code,met,description]=group[({low:1,medium:2,high:3} as const)[intensity]];
  return {code,met,description,url:`https://pacompendium.com/${group[0]}/`};
}
export function estimateActiveKcal(weightKg:number,minutes:number,sport:Sport,intensity:Intensity='medium') {
  return Math.round((exerciseBenchmark(sport,intensity).met-1)*3.5*weightKg*minutes/200);
}
