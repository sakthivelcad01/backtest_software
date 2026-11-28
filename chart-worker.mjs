import {parentPort,workerData} from 'node:worker_threads';
import {strategyBars} from './market.mjs';
import {tradeChart} from './trade-chart.mjs';
try{
 const {config,trade,sources}=workerData,used=[];
 const chart=tradeChart(config,trade,strategyBars(config,used));
 if(used.some((source,i)=>source.sha256!==sources[i]?.sha256))throw Error('Archive differs from the saved run');
 parentPort.postMessage(chart);
}catch(error){parentPort.postMessage({error:error.message})}
