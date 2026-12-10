// Règles ECA. Seuils d'entrée et de sortie différents (hystérésis) pour éviter les oscillations.
// Les seuils sont des hypothèses à justifier et à tester.
const val = (ctx, key) => ctx[key]?.value ?? null;

const positionDoubtful = (ctx, active) =>
  val(ctx, 'room') === null || ctx.room.confidence < (active.has('confirmRoom') ? 70 : 60);

export const RULES = [
  { id: 'checkin', event: 'séance, salle', type: 'navigation', initiative: 'système',
    why: 'La séance est ouverte et vous êtes dans la salle.',
    when: (c, a) => val(c, 'session')?.open === true && !val(c, 'session').checkedIn
      && !positionDoubtful(c, a) && val(c, 'room') === val(c, 'session').room },
  { id: 'confirmRoom', event: 'salle', type: 'interaction', initiative: 'mixte',
    why: 'Votre position est inconnue ou peu fiable.',
    when: (c, a) => val(c, 'session')?.open === true && !val(c, 'session').checkedIn && positionDoubtful(c, a) },
  { id: 'economy', event: 'batterie', type: 'présentation + fonctionnalité', initiative: 'mixte',
    why: 'La batterie est faible.',
    when: (c, a) => val(c, 'battery') !== null && val(c, 'battery') < (a.has('economy') ? 25 : 20) },
  { id: 'visualAlerts', event: 'bruit', type: 'interaction', initiative: 'système',
    why: "L'environnement est bruyant.",
    when: (c, a) => val(c, 'noise') !== null && val(c, 'noise') > (a.has('visualAlerts') ? 65 : 75) },
  { id: 'lightContent', event: 'réseau', type: 'contenu', initiative: 'système',
    why: 'Le réseau est faible ou coupé.',
    when: (c) => ['weak', 'offline'].includes(val(c, 'network')) },
];

// active = identifiants des règles vraies à l'évaluation précédente
export const evaluate = (ctx, active = new Set()) =>
  new Set(RULES.filter((r) => r.when(ctx, active)).map((r) => r.id));
