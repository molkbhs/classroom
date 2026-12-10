import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

// ---------- toasts (feedback for every action, with optional Undo) ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, { type = 'ok', action } = {}) => {
    const id = Math.random();
    setItems((i) => [...i, { id, msg, type, action }]);
    setTimeout(() => setItems((i) => i.filter((x) => x.id !== id)), action ? 7000 : 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={'toast ' + t.type}>
            <span>{t.msg}</span>
            {t.action && <button className="link" onClick={() => { t.action.run(); setItems((i) => i.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- modal (Esc closes, focus moves in, focus returns) ----------
export function Modal({ title, onClose, children, wide }) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Fermer"><X size={18} /></button></header>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, message, confirmLabel, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{message}</p>
      <div className="row end">
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn danger" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);
export const Avatar = ({ user, size = 36 }) => (
  <span className="avatar" style={{ background: user.color, width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
    {user.name.replace(/^(Pr\.|Dr\.)\s*/, '').split(' ').map((w) => w[0]).slice(0, 2).join('')}
  </span>
);
export const SubjectTag = ({ subject }) => subject ? <span className="tag" style={{ '--c': subject.color }}>{subject.name}</span> : <span className="tag" style={{ '--c': '#5A6B7A' }}>Général</span>;
export const Empty = ({ title, children }) => <div className="empty"><strong>{title}</strong><p>{children}</p></div>;
export const Loading = () => <div className="loading" role="status">Chargement…</div>;
export const ErrorBox = ({ message, onRetry }) => <div className="errbox" role="alert">{message} <button className="link" onClick={onRetry}>Réessayer</button></div>;

export const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const fmtDate = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} j`;
}
export function inDays(dateStr) {
  const d = Math.round((new Date(dateStr + 'T00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return d === 0 ? 'aujourd’hui' : d === 1 ? 'demain' : d > 0 ? `dans ${d} jours` : `il y a ${-d} jours`;
}
export const weightedAvg = (exams) => {
  const g = exams.filter((e) => e.grade !== null && e.grade !== undefined);
  const w = g.reduce((a, e) => a + e.coef, 0);
  return w ? +(g.reduce((a, e) => a + e.grade * e.coef, 0) / w).toFixed(2) : null;
};

export const dayAfter = (dateStr) => { const d = new Date(dateStr + 'T00:00'); d.setDate(d.getDate() + 1); return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };
export const longDate = (dateStr) => new Date(dateStr + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

// Date limite : temps restant lisible + niveau d'urgence (rouge < 2 h, orange < 24 h)
export function dueIn(iso, now = Date.now()) {
  const ms = new Date(iso) - now, m = Math.round(Math.abs(ms) / 60000);
  const txt = m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${Math.round(m / 1440)} j`;
  return { late: ms < 0, text: ms < 0 ? `en retard de ${txt}` : `encore ${txt}`, level: ms < 0 ? 'late' : ms <= 2 * 3600e3 ? 'urgent' : ms <= 86400e3 ? 'soon' : 'ok' };
}
export const fmtDateTime = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// Lundi de la semaine affichée (décalage en semaines) ; le week-end on montre la semaine suivante.
export function weekDates(offset = 0) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const wd = d.getDay(), toMon = wd === 0 ? 1 : wd === 6 ? 2 : 1 - wd;
  d.setDate(d.getDate() + toMon + offset * 7);
  return [1, 2, 3, 4, 5].map((i) => { const x = new Date(d); x.setDate(d.getDate() + i - 1); return x; });
}
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const holidayFor = (list, date) => (list || []).find((h) => h.from <= date && date <= h.to) || null;
