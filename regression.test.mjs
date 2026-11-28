import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePine} from './pine.mjs';
import {runStrategy} from './strategy.mjs';
import {Worker} from 'node:worker_threads';

const source='//@version=6\nstrategy("Fixture")\nslow = ta.sma(close, 2)\nif ta.crossover(close, slow)\n    strategy.entry("L", strategy.long)';
const config={...compilePine(source),from:'20261102',to:'20261102',minutes:1,balance:10000,units:1000,sl:0,tp:0,spread:1,slippage:0,fee:.1,dailyLimit:0,overnight:true};
test('completed crossover enters next open and reconciles costs',()=>{
 const bars=[1,.999,1.001,1.002,1.004].map((price,i)=>['20261102 090'+i+'00',price,price,price,price]);
 const r=runStrategy(config,bars);
 assert.equal(r.trades.length,1);
 assert.equal(r.trades[0].signal,bars[2][0]);
 assert.equal(r.trades[0].opened,bars[3][0]);
 assert.equal(r.net.toFixed(2),'1.70');
});
test('unsupported Pine reports the source line',()=>{
 assert.throws(()=>compilePine(source+'\nplot(close)'),/Line 6/);
});
for(const pair of ["AUDUSD","EURUSD","GBPUSD","NZDUSD","USDCAD","USDCHF","USDJPY","XAGUSD","XAUUSD"])test('replay and reproducible strategy ledger for synthetic '+pair,async()=>{
 const symbol='Synthetic '+pair;
 const {beginRange}=await import('./range.mjs');
 const session={symbol,from:'20261102',to:'20261106',minutes:5};
 beginRange(session);
 assert.equal(session.chart.length,1);
 const {pipSize,grossUsd}=await import('./execution.mjs');
 assert.equal(pipSize(symbol),pipSize(pair));
 const position={side:1,entry:1,units:100};
 assert.equal(grossUsd(position,2,symbol),grossUsd(position,2,pair));
 async function run(){
  const worker=new Worker(new URL('./run-worker.mjs',import.meta.url),{workerData:{...config,symbol,minutes:5,sl:10,tp:20}});
  return await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);worker.once('exit',()=>reject(Error('Missing result')))});
 }
 const first=await run();
 assert.ok(first.trades?.length,first.error);
 assert.match(first.sources.at(-1).sha256,/^[a-f0-9]{64}$/);
 assert.deepEqual(first,await run());
});
