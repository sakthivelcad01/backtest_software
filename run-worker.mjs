import {parentPort,workerData} from 'node:worker_threads';
import {strategyBars} from './market.mjs';
import {runStrategy} from './strategy.mjs';

try {
 const sources=[];
 const result=runStrategy(workerData,strategyBars(workerData,sources));
 parentPort.postMessage({...result,sources});
} catch(error) {
 parentPort.postMessage({error:error.message});
}
