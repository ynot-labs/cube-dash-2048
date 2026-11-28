# Cube Dash 2048: Smash & Merge Runner

High-speed 3D 2048 smash & merge skyway runner built with Three.js, TypeScript, and CrazyGames SDK v3.

## Play Online

- **GitHub Pages**: https://achillesos.github.io/cube-dash-2048/

## Controls

- **Mouse / Touch**: Drag horizontally to steer
- **Keyboard**: `A` / `D` or `←` / `→` to steer, `Esc` to pause

## Monorepo Structure

- `packages/game-core`: Pure 3D Three.js engine, dynamic fog-horizon track streamer, spring physics, combo/fever system, 6 cube skins, 4 biomes, and dual-track BGM + SFX audio engine.
- `apps/web-crazygames`: Pure frontend CrazyGames SDK v3 web client (Vite + TypeScript, zero backend dependency).
- `services/backend-cf`: Optional Cloudflare Workers + D1 + KV reference service.

## Local Development

```bash
pnpm install
pnpm build
pnpm test
pnpm --filter @playgod/web-crazygames dev
```
