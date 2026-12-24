import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { INDIA_STATE_NAME } from '../data/banks/helpers';
import { INDIA_STATE_FACTS } from '../data/facts/indiaStates';
import type { UnitFact } from '../data/facts/types';

interface CompareModalProps {
  initialLeftId?: string;
  onClose: () => void;
}

const STATE_OPTIONS = Object.entries(INDIA_STATE_NAME)
  .filter(([id]) => Boolean(INDIA_STATE_FACTS[id]))
  .sort((a, b) => a[1].localeCompare(b[1]));

interface CompareRow {
  label: string;
  get: (f: UnitFact) => string;
}

const ROWS: CompareRow[] = [
  { label: 'Capital', get: (f) => f.capital ?? '—' },
  { label: 'Physical & Relief', get: (f) => f.physical ?? '—' },
  { label: 'Rivers & Dams', get: (f) => f.rivers?.join('; ') || '—' },
  { label: 'Mines & Minerals', get: (f) => f.minerals?.join('; ') || '—' },
  { label: 'Crops & Soil', get: (f) => f.crops?.join('; ') || '—' },
  { label: 'Industries & Ports', get: (f) => f.industries?.join('; ') || '—' },
  { label: 'Parks & Reserves', get: (f) => f.parks?.join('; ') || '—' },
  { label: 'History & Heritage', get: (f) => f.history?.join('; ') || '—' },
  { label: 'Polity & Governance', get: (f) => f.polity ?? '—' },
  { label: 'Exam Tip', get: (f) => f.examTip ?? '—' },
];

export function CompareModal({ initialLeftId = 'mh', onClose }: CompareModalProps) {
  const safeLeft = INDIA_STATE_FACTS[initialLeftId] ? initialLeftId : 'mh';
  const [leftId, setLeftId] = useState(safeLeft);
  const [rightId, setRightId] = useState(safeLeft === 'ka' ? 'tn' : 'ka');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const leftFact = useMemo(() => INDIA_STATE_FACTS[leftId], [leftId]);
  const rightFact = useMemo(() => INDIA_STATE_FACTS[rightId], [rightId]);

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/45 backdrop-blur-[3px] animate-backdrop-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Compare Indian states side by side"
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] bg-white rounded-2xl overflow-hidden flex flex-col shadow-[0_24px_60px_-15px_rgba(15,23,42,0.32)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-[#f9fbfd] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Side-by-Side Comparison</h2>
            <p className="text-xs text-slate-500">Compare minerals, rivers, crops, parks, industries &amp; history across any two Indian states/UTs.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-5 py-3 border-b border-slate-200 bg-white">
          <select
            aria-label="First state or union territory"
            value={leftId}
            onChange={(e) => setLeftId(e.target.value)}
            className="atlas-select h-10 px-3 text-sm border border-slate-300 rounded-lg text-slate-900 bg-white"
          >
            {STATE_OPTIONS.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Second state or union territory"
            value={rightId}
            onChange={(e) => setRightId(e.target.value)}
            className="atlas-select h-10 px-3 text-sm border border-slate-300 rounded-lg text-slate-900 bg-white"
          >
            {STATE_OPTIONS.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-y-auto flex-1">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="w-36 sm:w-44 px-4 py-3 font-semibold text-slate-600">Dimension</th>
                <th className="px-4 py-3 font-semibold text-sky-900 border-l border-slate-200">
                  {INDIA_STATE_NAME[leftId]}
                </th>
                <th className="px-4 py-3 font-semibold text-emerald-900 border-l border-slate-200">
                  {INDIA_STATE_NAME[rightId]}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ROWS.map((row) => (
                <tr key={row.label} className="align-top">
                  <th className="px-4 py-3 font-medium text-slate-700 bg-slate-50/50">{row.label}</th>
                  <td className="px-4 py-3 text-slate-800 border-l border-slate-200 leading-relaxed">
                    {leftFact ? row.get(leftFact) : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-800 border-l border-slate-200 leading-relaxed">
                    {rightFact ? row.get(rightFact) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
