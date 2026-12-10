import { RULES } from './rules.js';

const GLOBAL = {
  economy: 'Thème sombre, animations coupées, actualisation 10 fois plus lente.',
  visualAlerts: 'Les notifications deviennent de grands bandeaux contrastés.',
  lightContent: 'Photos de profil et pièces jointes masquées.',
  weatherClosure: 'Cours suspendus : les boutons de pointage sont désactivés.',
};
const PAGE = {
  home: { checkin: 'Le bouton « Pointer » du cours est mis en avant.', confirmRoom: 'Le pointage passe par le code du tableau.', weatherClosure: 'Les cours du jour sont remplacés par « Cours suspendus ».' },
  attendance: { checkin: 'Le bouton de pointage est mis en avant.', confirmRoom: 'Une aide demande de saisir le code du tableau.' },
};
export const TITLE = { checkin: 'Pointage mis en avant', confirmRoom: 'Salle à confirmer', economy: 'Mode économie', visualAlerts: 'Alertes visuelles', lightContent: 'Contenu allégé', weatherClosure: 'Alerte météo' };

// Dit, page par page, ce que le contexte modifie réellement.
export default function ContextNotes({ page, applied, hide = [] }) {
  const items = RULES.filter((r) => applied.has(r.id) && !hide.includes(r.id)).map((r) => ({ id: r.id, text: PAGE[page]?.[r.id] ?? GLOBAL[r.id] })).filter((i) => i.text);
  if (!items.length) return null;
  return (
    <section className={'card ctx-notes' + (applied.has('weatherClosure') ? ' closed' : '')} aria-label="Adaptations de cette page">
      <strong>Sur cette page, le contexte modifie :</strong>
      <ul className="plain">{items.map((i) => <li key={i.id}><b>{TITLE[i.id]}</b> : {i.text}</li>)}</ul>
    </section>
  );
}
