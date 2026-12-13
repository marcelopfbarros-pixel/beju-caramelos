export interface UnitColorScheme {
  badge: string;
  headerBg: string;
  iconChip: string;
  triggerBorder: string;
  optionActive: string;
}

export const UNIT_COLOR_PALETTE: readonly UnitColorScheme[] = [
  {
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    headerBg: 'bg-amber-100 border-amber-300',
    iconChip: 'bg-amber-500 text-white',
    triggerBorder: 'border-amber-300 hover:border-amber-500',
    optionActive: 'bg-amber-50 text-amber-950 font-bold',
  },
  {
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    headerBg: 'bg-rose-100 border-rose-300',
    iconChip: 'bg-rose-500 text-white',
    triggerBorder: 'border-rose-300 hover:border-rose-500',
    optionActive: 'bg-rose-50 text-rose-950 font-bold',
  },
  {
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    headerBg: 'bg-indigo-100 border-indigo-300',
    iconChip: 'bg-indigo-500 text-white',
    triggerBorder: 'border-indigo-300 hover:border-indigo-500',
    optionActive: 'bg-indigo-50 text-indigo-950 font-bold',
  },
  {
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    headerBg: 'bg-emerald-100 border-emerald-300',
    iconChip: 'bg-emerald-500 text-white',
    triggerBorder: 'border-emerald-300 hover:border-emerald-500',
    optionActive: 'bg-emerald-50 text-emerald-950 font-bold',
  },
  {
    badge: 'bg-purple-100 text-purple-900 border-purple-300',
    headerBg: 'bg-purple-100 border-purple-300',
    iconChip: 'bg-purple-500 text-white',
    triggerBorder: 'border-purple-300 hover:border-purple-500',
    optionActive: 'bg-purple-50 text-purple-950 font-bold',
  },
  {
    badge: 'bg-cyan-100 text-cyan-900 border-cyan-300',
    headerBg: 'bg-cyan-100 border-cyan-300',
    iconChip: 'bg-cyan-600 text-white',
    triggerBorder: 'border-cyan-300 hover:border-cyan-500',
    optionActive: 'bg-cyan-50 text-cyan-950 font-bold',
  },
  {
    badge: 'bg-orange-100 text-orange-900 border-orange-300',
    headerBg: 'bg-orange-100 border-orange-300',
    iconChip: 'bg-orange-500 text-white',
    triggerBorder: 'border-orange-300 hover:border-orange-500',
    optionActive: 'bg-orange-50 text-orange-950 font-bold',
  },
  {
    badge: 'bg-teal-100 text-teal-900 border-teal-300',
    headerBg: 'bg-teal-100 border-teal-300',
    iconChip: 'bg-teal-500 text-white',
    triggerBorder: 'border-teal-300 hover:border-teal-500',
    optionActive: 'bg-teal-50 text-teal-950 font-bold',
  },
];

export function getUnitColorScheme(
  unitId: string,
  units: Array<{ id: string; nome: string }>,
  fallbackName = ''
): UnitColorScheme {
  let idx = units.findIndex(u => u.id === unitId);
  if (idx < 0 && fallbackName) {
    idx = units.findIndex(u => u.nome === fallbackName);
  }
  if (idx < 0) {
    const key = fallbackName || unitId;
    idx = Array.from(key).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  }
  return UNIT_COLOR_PALETTE[Math.abs(idx) % UNIT_COLOR_PALETTE.length];
}

export function getUnitColorSchemeByName(
  unitName: string,
  units: Array<{ id: string; nome: string }>
): UnitColorScheme {
  let idx = units.findIndex(u => u.nome === unitName);
  if (idx < 0) {
    idx = Array.from(unitName).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  }
  return UNIT_COLOR_PALETTE[Math.abs(idx) % UNIT_COLOR_PALETTE.length];
}
