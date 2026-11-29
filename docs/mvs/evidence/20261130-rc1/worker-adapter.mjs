import {parentPort,workerData} from 'node:worker_threads';
globalThis.self={postMessage:(result,transfer)=>parentPort.postMessage(result,transfer)};
await import(workerData.module);
parentPort.on('message',data=>globalThis.self.onmessage({data}));
