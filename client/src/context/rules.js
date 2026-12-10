// Règles ECA. Seuils d'entrée et de sortie différents (hystérésis) pour éviter les oscillations.
// Les seuils sont des hypothèses à justifier et à tester.
const val = (ctx, key) => ctx[key]?.value ?? null;

const positionDoubtful = (ctx, active) =>
  val(ctx, 'room') === null || ctx.room.confidence < (active.has('confirmRoom') ? 70 : 60);

export const RULES = [
  { id: 'checkin', cond: 'séance ouverte ET salle = salle de la séance ET position fiable (≥ 60 %)', action: 'mettre le pointage en avant', event: 'séance, salle', type: 'navigation', initiative: 'système',
    why: 'La séance est ouverte et vous êtes dans la salle.',
    when: (c, a) => val(c, 'session')?.open === true && !val(c, 'session').checkedIn
      && !positionDoubtful(c, a) && val(c, 'room') === val(c, 'session').room },
  { id: 'confirmRoom', cond: 'séance ouverte ET position inconnue ou peu fiable (< 60 %, sortie ≥ 70 %)', action: 'demander le code du tableau', event: 'salle', type: 'interaction', initiative: 'mixte',
    why: 'Votre position est inconnue ou peu fiable.',
    when: (c, a) => val(c, 'session')?.open === true && !val(c, 'session').checkedIn && positionDoubtful(c, a) },
  { id: 'economy', cond: 'batterie < 10 % (sortie ≥ 15 %)', action: 'thème sombre, animations coupées, actualisation lente (désactivable)', event: 'batterie', type: 'présentation + fonctionnalité', initiative: 'système',
    why: 'La batterie est faible.',
    when: (c, a) => val(c, 'battery') !== null && val(c, 'battery') < (a.has('economy') ? 15 : 10) },
  { id: 'visualAlerts', cond: 'bruit > 75 dB (sortie ≤ 65 dB)', action: 'afficher les notifications en grands bandeaux visuels', event: 'bruit', type: 'interaction', initiative: 'système',
    why: "L'environnement est bruyant.",
    when: (c, a) => val(c, 'noise') !== null && val(c, 'noise') > (a.has('visualAlerts') ? 65 : 75) },
  { id: 'weatherClosure', cond: 'alerte météo active', action: 'suspendre les cours et désactiver le pointage', event: 'météo', type: 'contenu + navigation', initiative: 'système',
    why: 'Une alerte météo suspend les cours aujourd\'hui.',
    when: (c) => val(c, 'weather') === 'alert' },
  { id: 'lightContent', cond: 'réseau faible ou coupé', action: 'masquer photos de profil et pièces jointes', event: 'réseau', type: 'contenu', initiative: 'système',
    why: 'Le réseau est faible ou coupé.',
    when: (c) => ['weak', 'offline'].includes(val(c, 'network')) },
];

// active = identifiants des règles vraies à l'évaluation précédente
export const evaluate = (ctx, active = new Set()) =>
  new Set(RULES.filter((r) => r.when(ctx, active)).map((r) => r.id));
