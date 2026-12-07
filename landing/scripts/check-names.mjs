// Falla si el código usa un nombre que no existe (falta un import, typo en una variable).
// El type-check completo arrastra ~450 errores viejos y el build de prod no corre tsc, así que
// un «X is not defined» llega a producción y truena hasta que alguien pasa por esa línea
// (2026-12-06: el corte con un regalo, GIFT_COLOR sin importar). Aquí solo miramos esos códigos.
import { spawnSync } from "node:child_process";

const UNDEFINED_NAME_CODES = ["TS2304", "TS2552", "TS18004"];

const run = spawnSync("npx", ["tsc", "--noEmit", "--incremental", "false", "-p", "tsconfig.app.json"], {
  encoding: "utf8",
  shell: process.platform === "win32",
  maxBuffer: 64 * 1024 * 1024,
});

if (run.error) {
  console.error("No se pudo correr tsc:", run.error.message);
  process.exit(2);
}

const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
const found = output.split("\n").filter(line => UNDEFINED_NAME_CODES.some(code => line.includes(`error ${code}:`)));

if (found.length > 0) {
  console.error(`Nombres sin definir (${found.length}). Esto truena en el navegador:\n`);
  console.error(found.join("\n"));
  process.exit(1);
}

console.log("check:names OK: ningún nombre sin definir.");
