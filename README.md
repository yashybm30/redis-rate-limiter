# Redis Rate Limiter

[![CI](https://github.com/yashybm30/redis-rate-limiter/actions/workflows/ci.yml/badge.svg)](https://github.com/yashybm30/redis-rate-limiter/actions/workflows/ci.yml)

An independently runnable portfolio project demonstrating atomic lua token bucket and sliding window algorithms using redis server time.

## Implemented behavior

- Atomic Lua token bucket and sliding window algorithms using Redis server time
- Weighted costs, bounded configuration, subject hashing and automatic key expiry
- NestJS guard factory with retry headers and fail-closed dependency handling
- Real Redis concurrency/recovery tests and a runnable comparison benchmark

## Architecture

```mermaid
flowchart LR
 Client --> Guard
 Guard --> Lua[Atomic Redis Lua]
 Lua --> Bucket[Token bucket]
 Lua --> Window[Sliding window]
```

## Requirements and setup

Node.js 24 and npm. Docker Engine with Compose v2 is needed for local databases/queues. Native browser scraping also requires Chromium. Exact dependencies and reproducible versions are in package.json/package-lock.json.

```bash
npm ci
npm run check
```

## Configuration

- `REDIS_URL`: Redis connection for rate-limiter integration tests/benchmark. The utility package has no runtime environment dependencies.

## Usage and contracts

```typescript
import Redis from 'ioredis';
import {RateLimiter, nestGuard} from './dist';
const redis = new Redis(process.env.REDIS_URL!);
const limiter = new RateLimiter(redis);
const decision = await limiter.consume('user-id', {algorithm:'token-bucket',limit:20,windowMs:60000});
// @UseGuards(nestGuard(limiter, {algorithm:'sliding-window',limit:10,windowMs:60000}))
```
Keep each independent quota's limit/window fixed: configuration changes intentionally produce separate Redis keys. Close your Redis connection during application shutdown. The wrapper uses the direct request IP; trusted proxy configuration is a deployment decision.

`npm run benchmark` runs 1,000 concurrent operations per algorithm. One local validation run measured 91.97 ms for token bucket and 40.79 ms for sliding window. Those values are observations of one pipelined run, not universal algorithm rankings or an HTTP throughput guarantee. Rerun against your Redis topology and workload.

## Validation

```bash
npm run check
npm run test:integration  # requires actual local dependencies, where a suite exists
```

Unit tests never imply integration success. Integration suites use disposable namespaces and test signing keys; never point them at production. Tests import compiled application modules to preserve NestJS decorator metadata. See Actions for the current hosted status. External provider calls and cloud deployments are not part of local acceptance.

## Deployment and operations

Distribute the built `dist` package or use `npm pack`. Public package publishing requires separately configured npm access and release controls.

## Security and trade-offs

Validate caller-controlled limits and inputs before use. Do not print environment secret values. Review retry idempotency and Redis failover behavior. Run the dependency audit before releasing. See SECURITY.md for disclosure guidance.

## Known limitations

A single Redis primary is the serialization boundary; distributed Redis failover can lose recent limits. Redis Cluster clients are not separately certified. The package is source-delivered and has not been published to npm.

## Roadmap

Expand failure-mode coverage, validate external integrations in a staging account, add deployment-specific telemetry and retention policy, and review action/dependency updates regularly. Features described above are implemented; this roadmap is not a completion claim.

MIT licensed. See CONTRIBUTING.md and SECURITY.md.
