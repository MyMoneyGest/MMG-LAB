// La page d'accueil revient à chaque ouverture tant qu'aucun compte n'est lié (Patrick,
// 29/12/2026) : quelqu'un qui a continué sans compte doit pouvoir changer d'avis sans
// chercher dans le menu, et une app qui touche à l'argent accueille avant de montrer.
// Une fois passée, elle ne revient pas avant la prochaine ouverture : rien n'est enregistré.
let passed = false;

export const welcomePassed = () => passed;
export const passWelcome = () => {
  passed = true;
};
