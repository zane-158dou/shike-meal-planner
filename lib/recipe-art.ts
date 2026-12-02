/** Offline artwork master. The card only ships a lazy local WebP, not this drawing code. */
import type { Recipe } from './meal-engine.ts';
const p=(d:string,c:string)=>`<path d="${d}" fill="${c}"/>`;
const l=(d:string,c:string,w=1.4)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const e=(x:number,y:number,a:number,b:number,c:string)=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}"/>`;
const g=(s:string,x:number,y:number,r=0,k=1)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">${s}</g>`;
const cube=(top:string,front:string,side:string)=>p('M-13-5 1-11 15-6 14 6 0 12-12 6Z',side)+p('M-13-5 1 0 0 12-12 6Z',front)+p('M-13-5 1-11 15-6 1 0Z',top)+l('M-8-5-3-7m4 11v4','#fff1c4',.8);
const coin=(rim:string,inside:string,mark:string)=>e(0,1,15,10,rim)+e(0,-1,13,8,inside)+l('M-8-2q3-4 7-4m5 8 3-2',mark);
const bean=(c:string,h:string)=>p('M-9 1Q-10-6-2-8 4-11 7-5 14-1 7 5 0 11-7 7Z',c)+l('M-6-1q0-4 5-4',h,2);
const leaf=(c:string,h:string)=>p('M-19 7Q-9 4-6-4-9-12-2-13 4-17 7-12 16-15 17-7 22-2 12 3 12 11 2 8L-16 12Z',c)+l('M-15 9Q1 5 11-7m-9 9-1-8m5 4 6-1',h,1.7);
const slice=(c:string,h:string)=>p('M-23 3Q-17-5-9-5 2-14 16-9 24-8 21-2 14 5 4 5-7 14-15 9Z',c)+l('M-16 4q8-2 13-7m3 7q8-2 14-7',h,2);
const chicken=p('M-28 2Q-21-12-5-15 11-18 24-9 32-3 20 7 6 16-10 15-28 15-28 2Z','#ad572a')+p('M-26 0Q-16-13 2-14 18-17 25-8 21 2 7 8-11 18-24 10Z','#e7ad65')+l('M-18 4q4-2 9-9m2 11q6-4 11-13m1 10q5-2 10-9','#a75c32',2.5)+l('M-20 0q4-5 9-7','#ffe0a3',2);
const broccoli=p('M-7 14-3 2-13-3-9-8 1-2 9-12 12-7 6 2 5 15Z','#82a547')+p('M-18-3q-4-9 4-12 1-9 10-7 7-8 12 0 10-1 10 7 6 7-1 12-8 5-13 0-6 4-10-1Z','#315c37')+p('M-16-8q-2-6 5-7 0-6 5-5 7-6 10 1 9-2 10 4-6-2-10 2-6-4-10 0-6-2-10 5Z','#658849')+l('M-11-13l2-1m6-4 3-1m6 3h2m-8 23 2-6','#a2ae60',1.5);
const shrimp=p('M11-11Q-1-18-12-9-23 0-14 11-8 19 4 14 10 12 10 5L17 2 15 10 20 13 12 15 7 12Q-3 22-15 14-27 3-19-11-10-25 6-20 16-17 14-12Z','#c46640')+p('M11-13Q0-19-10-11-20-3-13 7-6 15 4 9L9 6Q7 15-4 16-19 14-20 1-21-12-9-17 3-24 11-13Z','#f8ad7e')+l('M-11-15l4 4m-10 1 5 3m-7 3 5 1m-4 5 5-1m-1 6 4-3','#ffdfae',2.6);
const mushroom=p('M-15 2Q-13-14 1-14 14-14 18-2 20 4 7 5L7 13Q2 18-3 13L-2 6Q-13 9-15 2Z','#ad7a50')+p('M-14 0Q-8-15 3-13 15-13 17-2 8-6-1 0-8 5-14 0Z','#775039')+p('M-12 3Q-1-4 16 0 13 5 4 4L5 12 0 13 0 4Z','#e7c89d')+l('M-3-8l6-2m-1 1 3 3','#cda37c');
const tomato=p('M-17-6Q-5-16 15-8 18-1 11 7 1 16-14 8Z','#c63d24')+p('M-14-5Q-2-13 13-7 10 3 0 6-9 10-14-5Z','#f77c40')+l('M-8-4q4 7 8 4m4-3 4-3','#ffd27b',2);
const egg=p('M-18-4q4-7 11-6 7-8 12-1 10-2 11 5 6 5-1 11-7 6-14 1-9 7-14 0-8-3-5-10Z','#e5a536')+p('M-16-4q4-6 10-4 5-6 11-1 8-2 11 5-8-2-13 4-7-6-13 0Z','#ffda70')+l('M-8 3q6-4 9-1','#fff0a3',2);
const boiled=e(0,0,22,16,'#d6bf92')+e(0,-2,21,15,'#fff2cb')+e(1,-2,10,8,'#eeb440')+l('M-5-4q2-3 5-3','#ffdb67',2);
const pepper=(c:string)=>l('M-20 4Q-13-9-4-5 5 4 17-8',c,7)+l('M-18 2q6-8 11-6','#f5c46e',1.3);
const fish=p('M-37 1Q-18-20 8-13 19-12 26-5L39-13 36 1 40 11 25 5Q7 23-17 11Z','#7b8874')+p('M-33 1Q-12-12 8-9 21-7 26 0 14 13-7 12Z','#d9ceab')+l('M-18-6q8 5 5 12m11-12-3 9m13-9-4 8','#958b70',2)+e(-24,-1,1.6,1.6,'#3e4234');
const dumpling=p('M-23 8Q-19-11-10-12-7-17-2-12 4-17 8-10 16-11 18-4L24 8Q8 21-16 14Z','#c9ac77')+p('M-22 6Q-15-15-9-10-4-15 0-10 6-14 9-8 18-7 21 6 0 16-22 6Z','#f5dfae')+l('M-13-6l5 9m4-12 4 11m5-10 4 9m4-6 3 5','#c1a377',1.7);
const cake=p('M-31 1Q-33-14-7-18 16-22 30-10 39 3 21 13 0 23-21 15Z','#b57636')+p('M-31-2Q-30-15-7-18 17-21 30-10 35 1 18 10-8 20-28 8Z','#ebba68')+l('M-20-3q4-6 13-6m7 14q6 0 14-4m-3-12 6 1','#c38b46',3);
const forms:[RegExp,string][]=[[/鸡胸|鸡腿|鸡肉/,chicken],[/西兰花/,broccoli],[/虾/,shrimp],[/香菇|平菇/,mushroom],[/番茄/,tomato],[/鸡蛋/,egg],[/肉末|肉丝|猪瘦|排骨|羊肉|牛肉|牛腩/,slice('#88503b','#c38760')],[/彩椒|辣椒/,pepper('#c95130')],[/青椒|芹菜|韭菜/,pepper('#579045')],[/豆腐|豆干/,cube('#f6ddb1','#d9b780','#b69164')],[/茄子/,slice('#65445d','#b08394')],[/木耳/,leaf('#503b39','#846052')],[/青菜|白菜|卷心菜|菠菜|生菜/,leaf('#729449','#c1d382')],[/黄瓜|西葫芦|丝瓜/,coin('#5e884b','#b6c98b','#e6dab0')],[/鱼片|三文鱼/,slice('#df8960','#ffe0aa')],[/鱼/,fish],[/莲藕/,coin('#c2926d','#e8c6a0','#f6d7b0')+[-7,0,7].map(x=>e(x,-2,2,2.7,'#a77f60')).join('')],[/南瓜|胡萝卜/,cube('#efa952','#dc803d','#c96933')],[/土豆|山药|萝卜|冬瓜/,cube('#edcf93','#c8ab72','#ab925d')],[/红薯/,slice('#b66b59','#f8bf65')],[/香蕉/,coin('#d4aa56','#f7df97','#bc9350')],[/苹果|梨/,slice('#e0ad6b','#ffdf9c')],[/洋葱/,l('M-16-6Q-12 13 7 7L17 1','#d6b3ae',4)],[/豌豆/,bean('#73a24e','#b4c582')],[/黑豆|红枣/,bean('#6d443d','#b17859')],[/玉米/,cube('#ffe082','#edb74e','#d3983f')],[/腰果|鹰嘴豆|花生|莲子|扁豆/,bean('#daaa69','#ffe0a0')],[/年糕|肠粉/,slice('#eadab9','#fff1d4')],[/紫菜/,leaf('#354e46','#697966')]];
const filaments=(color:string,light:string,wide:boolean)=>Array.from({length:30},(_,i)=>{const a=i*2.39996,x=Math.cos(a)*Math.sqrt(i/30)*70,y=Math.sin(a)*Math.sqrt(i/30)*38; const d=`M-27 5C-21-18 3-8 8 3S30 10 34-7`;return g(l(d,'#936d49',wide?7:4.3)+l(d,color,wide?5.6:3.1)+l(d,light,.85),x,y,(i%7-3)*12)}).join('');
const texture=`<filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch"/></filter><filter id="shade" x="-50%" y="-50%" width="220%" height="230%"><feGaussianBlur stdDeviation="4"/></filter>`;
/** Reproducible print composition; no serialized user text is inserted into SVG. */
export function recipeIllustration({id,title,ingredients}:Recipe):string {
 let seed=1; for(const c of id)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const has=(re:RegExp)=>re.test(title), names=ingredients.map(i=>i.name), noodles=has(/面|米线|粉丝|河粉|牛河/)&&!has(/面包|面疙瘩/), porridge=has(/粥|燕麦/), soup=has(/汤|煲|馄饨/), pancake=has(/饼/)&&!has(/卷/), toast=has(/吐司|馒头片/), wrap=has(/杂蔬卷|全麦卷|玉米卷/), dumplings=has(/水饺|馄饨/), hotpot=has(/煲|炖|咖喱/), rice=has(/饭/) && !soup;
 const cloth=['#d4c8ab','#b6c3af','#dfbc9e','#c2c6ba','#d2bda5'][Math.floor(rnd()*5)], trim=hotpot?'#945837':['#4c7264','#56747a','#a76e54','#627d66'][Math.floor(rnd()*4)];
 const base=porridge?(has(/黑米/)?'#6f5354':has(/小米|南瓜|玉米/)?'#e6bc68':'#e2d4b2'):soup?(has(/番茄/)?'#c77548':'#c7a977'):hotpot?'#cf9251':rice?'#eddcba':'#e6d5b4';
 let food=e(0,0,102,60,base);
 for(let i=0;i<(rice?450:porridge?240:60);i++){const a=rnd()*6.283,r=Math.sqrt(rnd()),x=98*r*Math.cos(a),y=58*r*Math.sin(a);food+=g(e(0,0,porridge?1.6:2.6,1.05,i%3===0?'#bca27b':'#fff4ce'),x,y,rnd()*140)}
 if(noodles)food+=filaments(has(/荞麦/)?'#a58a61':has(/意面/)?'#ce843c':'#dfb972','#ffdb9a',has(/乌冬|河粉|牛河/));
 if(pancake)food+=g(cake,-11,-12,8,2.65)+g(cake,6,9,-8,2.55);
 if(toast)food+=g(p('M-38 23-42-18Q-48-33-30-36L28-35Q45-32 39-19L38 23Q6 34-38 23Z','#a76436')+p('M-35 19-37-21Q-41-30-26-31L26-30Q36-29 33-18L32 18Q6 26-35 19Z','#ebc588'),0,0,-11,1.65);
 if(wrap)food+=g(p('M-75-20Q-60-37 34-28L75-12 49 25Q-30 38-75-20Z','#dab07b')+l('M-61-14q53-8 94-9M-46 2q37 6 63 18','#af8154',2),0,0,-12);
 if(dumplings){for(const [x,y,r] of [[-46,-21,-22],[10,-28,12],[53,-2,32],[-45,18,16],[12,24,-12]])food+=g(dumpling,x,y,r,1.24)}
 let bits=names.filter(n=>!(/番茄酱|调味|油|酱|粉$|生抽|白糖|食盐|面粉/.test(n))).map(n=>({n,s:forms.find(([re])=>re.test(n))?.[1]})).filter(v=>v.s).slice(0,4);
 if(dumplings)bits=bits.filter(v=>soup&&/青菜|白菜/.test(v.n));
 if(pancake)bits=bits.filter(v=>!/鸡蛋|猪肉|土豆|南瓜/.test(v.n));
 const count=bits.length; const angle=rnd()*2*Math.PI;
 for(let b=0;b<count;b++){const {n,s}=bits[b];const a=angle+b*6.283/count,hero=/鲫鱼|鲈鱼/.test(n), grouped=rice&&!hotpot||toast||wrap||porridge;const cx=wrap?30:grouped?Math.cos(a)*40:0,cy=wrap?-13:grouped?Math.sin(a)*19:0;
 let num=hero?1:wrap?3:porridge?4:count===1?9:count===2?8:6;
 const eggs=/鸡蛋/.test(n)&&has(/煮蛋|配鸡蛋|配煎蛋|夹鸡蛋|芝麻鸡蛋|鸡蛋黄瓜/);if(eggs)num=2;
 for(let j=0;j<num;j++){const theta=(j+b*.42)*2.4+.15*rnd(),radius=Math.sqrt((j+.6)/num),rx=(grouped?32:77)*radius,ry=(grouped?22:43)*radius;let x=cx+Math.cos(theta)*rx,y=cy+Math.sin(theta)*ry,k=(.75+rnd()*.3)*(porridge?.72:1);if(hero){x=0;y=0;k=2.15}if(eggs)k=1; if(pancake)k=.48;if(wrap)k=.65;food+=g(eggs?boiled:s!,x,y,(rnd()-.5)*60,k)}}
 if(has(/红薯配牛奶|蒸玉米豆浆/))food+=g(e(0,2,23,17,'#a49c88')+e(0,-1,23,17,'#fff8df')+e(0,-2,19,13,'#e8d8b7')+l('M18-6q18-7 13 6-3 6-12 6','#f8efd9',4),49,-18);
 if(has(/馒头/)&&!toast)food+=g(p('M-25 8Q-28-9-10-18 10-24 22-9 37 13 12 19-11 26-25 8Z','#fff1cc')+l('M-16-4q6-11 15-11','#d4c4a3'),48,-15);
 if(names.some(n=>/小葱|大葱|韭菜|芝麻/.test(n))||pancake){const sesame=has(/芝麻/)||!names.some(n=>/葱|菠菜|韭菜/.test(n));for(let i=0;i<27;i++){const a=rnd()*6.283,r=Math.sqrt(rnd());food+=g(sesame?e(0,0,1.7,.8,'#aa8354'):l('M-2 0q2 2 4-1','#597844',2.4),Math.cos(a)*70*r,Math.sin(a)*39*r,rnd()*170)}}
 // Clay-pot handles, fluted porcelain and soup-bowl feet have distinct profiles.
 const depth=hotpot||id==='mushroom-tofu-rice'?21:soup||porridge||noodles&&!has(/意面|拌面/)?16:5;
 const vessel=e(3,depth+6,119,67,'#796c57');
 let special='';
 if(hotpot||id==='mushroom-tofu-rice')special=g(l('M-111-13q-36-6-25 15 5 10 24 9m223-24q36-6 25 15-5 10-24 9','#895b42',7),0,2);
 if(has(/意面/))for(let i=0;i<72;i++){const a=i*Math.PI/36;special+=l(`M${108*Math.cos(a)} ${62*Math.sin(a)}l${8*Math.cos(a)} ${4*Math.sin(a)}`,'#af9a78',1.1)}
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 200" width="680" height="400"><defs>${texture}<pattern id="linen" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">${l('M0 0V8m2-8v8','#f6e6cd',.65)}</pattern></defs><rect width="340" height="200" fill="${cloth}"/>${p('M0 0H69L0 178Z','#e6d7bb')}${p('M0 0H69L0 178Z','url(#linen)')}${g(l('M0 0 8 170m4-170 4 170','#826346',3.4)+l('M0 0 1 22m11-22 1 22','#ac805c',3.6),320,20,16)}<g transform="translate(160 97) rotate(${Math.round((rnd()-.5)*18)})"><g filter="url(#shade)" opacity=".36">${vessel}</g>${e(0,depth,120,68,trim)}${e(0,0,124,72,'#f5ead1')}${e(0,0,120,69,trim)}${e(0,-1,117.5,66.8,'#f2e5ca')}${special}${e(0,0,106,61.7,'#c9ba98')}${food}</g><rect width="340" height="200" filter="url(#paper)" opacity=".09" style="mix-blend-mode:multiply"/></svg>`;
}
