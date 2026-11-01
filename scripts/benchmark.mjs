import Redis from 'ioredis';
import {RateLimiter} from '../dist/index.js';
import {randomUUID} from 'node:crypto';
const redis=new Redis(process.env.REDIS_URL||'redis://localhost:6379');const limiter=new RateLimiter(redis,randomUUID());
try{for(const algorithm of ['token-bucket','sliding-window']){const start=performance.now();await Promise.all(Array.from({length:1000},(_,i)=>limiter.consume(`subject-${i%10}`,{algorithm,limit:100,windowMs:10000})));const ms=performance.now()-start;console.log(JSON.stringify({algorithm,requests:1000,durationMs:ms,requestsPerSecond:1000000/ms}));}}finally{await redis.quit();}
