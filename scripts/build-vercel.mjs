// =========================================================
// BUILD PARA VERCEL
// Copia solo los archivos que necesita la app a dist/ y genera
// dist/src/config/env.js con las variables de entorno del proyecto:
//   SUPABASE_URL, SUPABASE_ANON_KEY (obligatorias)
//   STORAGE_BUCKET_SOPORTES, APP_NAME (opcionales)
// No toca src/config/env.js del repositorio, así el entorno local
// sigue apuntando a su propio proyecto de Supabase.
//
// Uso local para probar:  SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/build-vercel.mjs
// =========================================================
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

function fallar(mensaje) {
  console.error(`\n✖ ${mensaje}\n`);
  process.exit(1);
}

const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
const bucket = (process.env.STORAGE_BUCKET_SOPORTES || 'soportes').trim();
const appName = (process.env.APP_NAME || 'EcoEscuela').trim();

if (!url || !key) {
  fallar('Faltan SUPABASE_URL y/o SUPABASE_ANON_KEY. Agrégalas en Vercel → Settings → Environment Variables.');
}
if (!/^https:\/\/[^/]+$/.test(url)) {
  fallar(`SUPABASE_URL no parece válida: "${url}". Debe ser como https://xxxx.supabase.co`);
}

// Nunca publicar la service_role key ni una secret key en el navegador
if (key.startsWith('sb_secret_')) {
  fallar('SUPABASE_ANON_KEY es una secret key. Usa la "anon public" / "publishable" key.');
}
if (key.startsWith('eyJ')) {
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
    if (payload.role !== 'anon') {
      fallar(`SUPABASE_ANON_KEY tiene rol "${payload.role}". Usa la "anon public" key, nunca la service_role.`);
    }
  } catch {
    fallar('SUPABASE_ANON_KEY no es un JWT válido.');
  }
}

// Archivos públicos de la app (database/, docs/ y scripts/ no se publican)
const publicos = ['index.html', 'app.html', 'login.html', 'reset-password.html', 'assets', 'src'];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const item of publicos) {
  cpSync(join(root, item), join(dist, item), { recursive: true });
}
rmSync(join(dist, 'src/config/env.example.js'), { force: true });

const env = `// Generado por scripts/build-vercel.mjs a partir de las variables de entorno de Vercel.
export const ENV = ${JSON.stringify(
  { SUPABASE_URL: url, SUPABASE_ANON_KEY: key, STORAGE_BUCKET_SOPORTES: bucket, APP_NAME: appName },
  null,
  2,
)};
`;
writeFileSync(join(dist, 'src/config/env.js'), env);

console.log(`✔ Build listo en dist/ → ${url}`);
