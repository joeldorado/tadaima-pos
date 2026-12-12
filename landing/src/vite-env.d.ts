/**
 * Id único del build, inyectado por `vite.config.ts` (`define`). En `npm run dev`
 * vale "dev" y en los tests no existe: léelo con `currentBuildId()` de
 * `lib/queryPersist.ts`, no directo.
 */
declare const __APP_BUILD__: string | undefined;
