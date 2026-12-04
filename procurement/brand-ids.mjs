import { matchMalaysiaBrand } from '../lib/malaysia-brands.ts';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
process.stdout.write(JSON.stringify(JSON.parse(input).map(matchMalaysiaBrand)));
