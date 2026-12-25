// Vérifie que chaque texte de FICHE.md respecte les limites d'Apple et les mots interdits du projet.
// Usage : node docs/app-store/verifier-fiche.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const fiche = fs.readFileSync(new URL('./FICHE.md', import.meta.url), 'utf8');
const bloc = (nom) => {
  const trouve = fiche.match(new RegExp('```' + nom + '\\n([\\s\\S]*?)\\n```'));
  assert.ok(trouve, `bloc « ${nom} » introuvable`);
  return trouve[1];
};
const limites = [
  ['nom', 30, 'caractères'],
  ['sous-titre', 30, 'caractères'],
  ['promo', 170, 'caractères'],
  ['description', 4000, 'caractères'],
  ['mots-cles', 100, 'octets'],
  ['notes', 4000, 'octets'],
];
for (const [nom, max, unite] of limites) {
  const texte = bloc(nom);
  const taille = unite === 'octets' ? Buffer.byteLength(texte, 'utf8') : [...texte].length;
  assert.ok(taille <= max, `${nom} : ${taille} ${unite}, maximum ${max}`);
  console.log(`${nom} : ${taille}/${max} ${unite}`);
}
for (const mot of bloc('mots-cles').split(',')) {
  assert.ok([...mot].length > 2, `mot-clé trop court : ${mot}`);
}
// Textes publics : ni version d'essai, ni autre plateforme, ni prix, ni promesse.
for (const nom of ['nom', 'sous-titre', 'promo', 'description', 'mots-cles']) {
  assert.doesNotMatch(
    bloc(nom),
    /gratuit|bêta|TestFlight|Android|Play Store|Google|phase de test|garanti|16 pays|rendement/i,
    `mot interdit dans « ${nom} »`,
  );
}
console.log('Fiche App Store : longueurs et mots interdits validés.');
