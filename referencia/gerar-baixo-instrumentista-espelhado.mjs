/* Gera src/assets/baixo_instrumentista_espelhado.png a partir da foto
   "professor de frente" do Baixo (baixo_braço_aluno_2.0.png), espelhada
   horizontalmente (flip X) — padroniza o Baixo com Violão/Guitarra,
   que já usam a mesma foto espelhada nas duas visões em vez de 2 fotos
   reais distintas. Script único (não faz parte do build/app), rodar
   de novo só se a foto de origem mudar:
     node scripts/gerar-baixo-instrumentista-espelhado.mjs
   Depende de "jimp" (pura JS, sem binário nativo) — instalar com
   `npm install --no-save jimp` antes de rodar, se não estiver presente. */
import { Jimp } from 'jimp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const origem = path.join(__dirname, '..', 'src', 'assets', 'baixo_braço_aluno_2.0.png');
const destino = path.join(__dirname, '..', 'src', 'assets', 'baixo_instrumentista_espelhado.png');

const img = await Jimp.read(origem);
img.flip({ horizontal: true, vertical: false });
await img.write(destino);
console.log(`Gerado: ${destino} (${img.bitmap.width}x${img.bitmap.height})`);
