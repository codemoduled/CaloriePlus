import { useState, useEffect, useRef, useMemo, createContext, useContext, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, Calendar, UtensilsCrossed, Target, Ruler, History, Trash2, Check, ArrowLeft, Flame, Footprints, Scale, Sparkles, Search, AlertTriangle, X, Pencil, TrendingUp, TrendingDown, HelpCircle } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Area, AreaChart } from 'recharts';
import { loadData, saveData } from './lib/storage';
import { getEmoji } from './lib/foodEmojis';

// === HESAPLAMALAR ===
const calcBMR = (w, h, a, g) => g === 'Erkek' ? 10*w + 6.25*h - 5*a + 5 : 10*w + 6.25*h - 5*a - 161;
const calcTDEE = (bmr, act) => bmr * ({ 'Hareketsiz':1.2,'Az Aktif':1.375,'Orta Aktif':1.55,'Çok Aktif':1.725,'Aşırı Aktif':1.9 }[act] || 1.375);
const stepsToCalories = (s, w=70) => Math.round(s * 0.0005 * w);
const todayStr = (offset=0) => { const d=new Date(); d.setDate(d.getDate()+offset); return d.toISOString().split('T')[0]; };
const formatDate = (str) => new Date(str).toLocaleDateString('tr-TR', { day:'numeric', month:'long', year:'numeric', weekday:'long' });
const calcCaloriesFromMacros = (p, c, f) => p*4 + c*4 + f*9;

// Yiyecek birimi helper'ları
const getUnit = (food) => food?.unit || 'gram';  // eski kayıtlar için fallback
const getUnitLabel = (unit) => unit === 'piece' ? 'adet' : 'gram';
const getUnitDescription = (unit) => unit === 'piece' ? '1 adet için' : '100g için';
const getDefaultAmount = (unit) => unit === 'piece' ? '1' : '100';
const getRatio = (food, amount) => {
  const u = getUnit(food);
  // gram için 100g bazında, piece için 1 adet bazında
  return u === 'piece' ? parseFloat(amount) : parseFloat(amount) / 100;
};

const ACTIVITY_OPTIONS = [
  { value:'Hareketsiz', desc:'Masa başı iş, neredeyse hiç egzersiz yok' },
  { value:'Az Aktif', desc:'Haftada 1-3 gün hafif egzersiz' },
  { value:'Orta Aktif', desc:'Haftada 3-5 gün gym/spor' },
  { value:'Çok Aktif', desc:'Haftada 6-7 gün yoğun antrenman' },
  { value:'Aşırı Aktif', desc:'Günde 2x antrenman, fiziksel iş' },
];

const EMOJI_CATEGORIES = {
  'Meyve & Sebze': ['🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🥦','🥬','🥒','🌶️','🫑','🌽','🥕','🫒','🧄','🧅','🥔','🍠'],
  'Et & Balık': ['🥩','🍗','🍖','🌭','🥓','🥚','🍳','🧆','🥘','🦞','🦀','🦐','🦑','🐟','🐠','🐡','🍣','🍤'],
  'Tahıl & Hamur': ['🍔','🍟','🍕','🌮','🌯','🥙','🧇','🥞','🍞','🥐','🥖','🫓','🥨','🥯','🍝','🍜','🍙','🍚','🍘','🍥','🥟'],
  'Tatlı': ['🥮','🥠','🍢','🍡','🍧','🍨','🍩','🍪','🎂','🍰','🧁','🥧','🍫','🍬','🍭','🍮','🍯'],
  'İçecek': ['🍼','🥛','☕','🫖','🍵','🍶','🍾','🍷','🍸','🍹','🍺','🍻','🥂','🥃','🥤','🧋','🧃','🧉','🧊','💧'],
  'Genel': ['🍽️','🥣','🥗','🍲','🫕','🥫','🍱','🥡','🥢','🧂','🍴','🔥','✨','💪','🏃','🧘','🥜','🫘','🧈','🧀'],
};

function recalculateAIGoal(goal, weight, gender) {
  if (!goal || goal.type !== 'ai' || !weight || !goal.height || !goal.age) return goal;
  const bmr = calcBMR(weight, goal.height, goal.age, gender);
  const tdee = calcTDEE(bmr, goal.activity);
  let target = tdee, pkg = 1.6;
  if (goal.goalType === 'Yağ kaybı') { target -= 400; pkg = 2.0; }
  else if (goal.goalType === 'Kas kazanımı') { target += 250; pkg = 1.8; }
  const protein = weight * pkg;
  const fat = (target * 0.25) / 9;
  const carbs = (target - protein*4 - fat*9) / 4;
  const fiber = Math.round((target / 1000) * 14);
  return {
    ...goal,
    calories:Math.round(target), protein:Math.round(protein), carbs:Math.round(carbs),
    fat:Math.round(fat), fiber, bmr:Math.round(bmr), tdee:Math.round(tdee),
    lastWeight:weight, updated:new Date().toISOString(),
  };
}

// ============ MODAL CONTEXT ============
const ModalContext = createContext(null);
function useConfirm() { return useContext(ModalContext); }

function ModalProvider({ children }) {
  const [modal, setModal] = useState(null);

  const confirm = useCallback((opts) => {
    return new Promise((resolve) => {
      setModal({
        type: opts.type || 'confirm',
        title: opts.title || 'Emin misin?',
        message: opts.message || '',
        confirmText: opts.confirmText || 'Onayla',
        cancelText: opts.cancelText || 'İptal',
        variant: opts.variant || 'danger',
        icon: opts.icon || null,
        onResolve: resolve,
      });
    });
  }, []);

  const alert = useCallback((opts) => {
    return new Promise((resolve) => {
      setModal({
        type: 'alert',
        title: opts.title || 'Uyarı',
        message: opts.message || '',
        confirmText: opts.confirmText || 'Tamam',
        variant: opts.variant || 'info',
        icon: opts.icon || null,
        onResolve: resolve,
      });
    });
  }, []);

  const handleClose = (result) => {
    if (modal) { modal.onResolve(result); setModal(null); }
  };

  const variantStyles = {
    danger: { bg:'linear-gradient(135deg, rgba(40,15,15,0.98), rgba(20,10,15,0.98))', border:'rgba(239,68,68,0.3)', shadow:'rgba(239,68,68,0.25)', iconBg:'rgba(239,68,68,0.15)', iconBorder:'rgba(239,68,68,0.3)', iconColor:'#f87171', confirmBg:'linear-gradient(135deg, #dc2626, #991b1b)', confirmShadow:'rgba(220,38,38,0.35)' },
    success: { bg:'linear-gradient(135deg, rgba(15,40,30,0.98), rgba(10,25,20,0.98))', border:'rgba(16,185,129,0.3)', shadow:'rgba(16,185,129,0.25)', iconBg:'rgba(16,185,129,0.15)', iconBorder:'rgba(16,185,129,0.3)', iconColor:'#34d399', confirmBg:'linear-gradient(135deg, #10b981, #059669)', confirmShadow:'rgba(16,185,129,0.35)' },
    info: { bg:'linear-gradient(135deg, rgba(15,25,40,0.98), rgba(10,15,25,0.98))', border:'rgba(74,158,255,0.3)', shadow:'rgba(74,158,255,0.25)', iconBg:'rgba(74,158,255,0.15)', iconBorder:'rgba(74,158,255,0.3)', iconColor:'#60a5fa', confirmBg:'linear-gradient(135deg, #3b82f6, #2563eb)', confirmShadow:'rgba(59,130,246,0.35)' },
  };

  const style = modal ? variantStyles[modal.variant] : variantStyles.danger;
  const Icon = modal?.icon || (modal?.variant === 'danger' ? AlertTriangle : modal?.variant === 'success' ? Check : HelpCircle);

  return (
    <ModalContext.Provider value={{ confirm, alert }}>
      {children}
      <AnimatePresence>
        {modal && (
          <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:0.15 }} className="fixed inset-0 z-[200] flex items-center justify-center p-4" style={{ background:'rgba(0,0,0,0.7)', backdropFilter:'blur(8px)' }} onClick={() => handleClose(false)}>
            <motion.div initial={{ scale:0.95, y:10 }} animate={{ scale:1, y:0 }} exit={{ scale:0.95, y:10 }} transition={{ duration:0.15 }} onClick={e => e.stopPropagation()} className="w-full max-w-md rounded-3xl p-7" style={{ background:style.bg, border:`1px solid ${style.border}`, boxShadow:`0 24px 64px ${style.shadow}` }}>
              <div className="flex items-start gap-4 mb-4">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background:style.iconBg, border:`1px solid ${style.iconBorder}` }}>
                  <Icon size={22} style={{ color:style.iconColor }} />
                </div>
                <div className="flex-1 pt-1">
                  <div className="text-lg font-bold text-white">{modal.title}</div>
                </div>
              </div>
              {modal.message && (
                <div className="text-sm text-gray-300 mb-6 leading-relaxed pl-1">{modal.message}</div>
              )}
              <div className="flex gap-3">
                {modal.type === 'confirm' && (
                  <button onClick={() => handleClose(false)} className="flex-1 py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10">
                    <X size={16} />{modal.cancelText}
                  </button>
                )}
                <button onClick={() => handleClose(true)} className="flex-1 py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2" style={{ background:style.confirmBg, boxShadow:`0 8px 24px ${style.confirmShadow}` }}>
                  <Check size={16} />{modal.confirmText}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalContext.Provider>
  );
}

// === ANA UYGULAMA ===
export default function App() {
  const [page, setPage] = useState('today');
  const [menuOpen, setMenuOpen] = useState(false);
  const [settings, setSettings] = useState({ gender:'Erkek', height:null, age:null, dayOffset:0 });
  const [foods, setFoods] = useState([]);
  const [daily, setDaily] = useState({});
  const [measurements, setMeasurements] = useState([]);
  const [goal, setGoal] = useState({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      setSettings(await loadData('settings.json', { gender:'Erkek', height:null, age:null, dayOffset:0 }));
      setFoods(await loadData('foods.json', []));
      setDaily(await loadData('daily.json', {}));
      setMeasurements(await loadData('measurements.json', []));
      setGoal(await loadData('goal.json', {}));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => { if (loaded) saveData('settings.json', settings); }, [settings, loaded]);
  useEffect(() => { if (loaded) saveData('foods.json', foods); }, [foods, loaded]);
  useEffect(() => { if (loaded) saveData('daily.json', daily); }, [daily, loaded]);
  useEffect(() => { if (loaded) saveData('measurements.json', measurements); }, [measurements, loaded]);
  useEffect(() => { if (loaded) saveData('goal.json', goal); }, [goal, loaded]);

  const theme = settings.gender === 'Kadın'
    ? { primary:'#ff4a9e', primaryDark:'#cc3a7e', primaryLight:'#ff7ab8', glow:'rgba(255,74,158,0.4)', gradFrom:'#ff4a9e', gradTo:'#ff8e53' }
    : { primary:'#4a9eff', primaryDark:'#3a7ecc', primaryLight:'#7ab8ff', glow:'rgba(74,158,255,0.4)', gradFrom:'#4a9eff', gradTo:'#8b5cf6' };

  const activeToday = todayStr(settings.dayOffset);

  const getLatestWeight = () => {
    const todayDay = daily[activeToday];
    if (todayDay?.weight) return todayDay.weight;
    return [...measurements].reverse().find(m => m.weight)?.weight;
  };

  useEffect(() => {
    if (!loaded || goal.type !== 'ai') return;
    const w = getLatestWeight();
    if (!w || w === goal.lastWeight) return;
    setGoal(recalculateAIGoal(goal, w, settings.gender));
  }, [daily, measurements, settings.gender, loaded]);

  const menuItems = [
    { id:'today', label:'Bugün', icon:Calendar },
    { id:'foods', label:'Yiyecek Listesi', icon:UtensilsCrossed },
    { id:'goal', label:'Hedef', icon:Target },
    { id:'measurements', label:'Ölçümlerim', icon:Ruler },
    { id:'history', label:'Geçmiş', icon:History },
  ];

  if (!loaded) return <div className="h-screen flex items-center justify-center text-gray-500 bg-[#0a0a14]">Yükleniyor...</div>;

  return (
    <ModalProvider>
      <div className="h-screen flex flex-col overflow-hidden relative" style={{ background:'#0a0a14' }}>
        <div className="absolute inset-0 pointer-events-none opacity-30" style={{ background:`radial-gradient(circle at 0% 0%, ${theme.primary}22 0%, transparent 50%), radial-gradient(circle at 100% 100%, ${theme.gradTo}22 0%, transparent 50%)` }} />

        <div className="h-12 flex items-center border-b border-white/5 relative z-30 select-none" style={{ background:'rgba(10,10,20,0.8)', backdropFilter:'blur(20px)' }}>
          <button onClick={() => setMenuOpen(!menuOpen)} className="w-12 h-12 flex items-center justify-center hover:bg-white/5 transition-colors">
            <Menu size={18} className="text-white/80" />
          </button>
          <div className="flex items-center gap-2 px-2">
            <div className="text-sm font-bold text-white">Calorie Plus</div>
            <div className="text-white/30">·</div>
            <div className="text-sm text-gray-400">{menuItems.find(m => m.id === page)?.label}</div>
          </div>
          <div className="flex-1 h-full" style={{ WebkitAppRegion:'drag' }} />
        </div>

        <div className="flex flex-1 overflow-hidden relative">
          <AnimatePresence>
            {menuOpen && (
              <>
                <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:0.15 }} className="absolute inset-0 bg-black/50 backdrop-blur-sm z-20" onClick={() => setMenuOpen(false)} />
                <motion.div initial={{ x:-280 }} animate={{ x:0 }} exit={{ x:-280 }} transition={{ duration:0.2, ease:'easeOut' }} className="absolute left-0 top-0 bottom-0 w-72 z-30 border-r border-white/10" style={{ background:'rgba(15,15,25,0.95)', backdropFilter:'blur(24px)' }}>
                  <div className="p-4">
                    <div className="text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] mb-4 px-2">Menü</div>
                    {menuItems.map((item) => {
                      const Icon = item.icon;
                      const active = page === item.id;
                      return (
                        <button key={item.id} onClick={() => { setPage(item.id); setMenuOpen(false); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl mb-1.5 transition-all" style={{ background: active ? `linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})` : 'transparent', color:'white', boxShadow: active ? `0 8px 24px ${theme.glow}` : 'none' }} onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }} onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}>
                          <Icon size={17} />
                          <span className="text-sm font-medium">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>

          <div className="flex-1 overflow-y-auto relative z-10">
            <AnimatePresence mode="wait">
              <motion.div key={page} initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:0.15 }} className="p-8 max-w-5xl mx-auto">
                {page === 'today' && <TodayPage date={activeToday} {...{ daily, setDaily, foods, goal, setGoal, measurements, settings, setSettings, theme }} />}
                {page === 'foods' && <FoodsPage {...{ foods, setFoods, theme }} />}
                {page === 'goal' && <GoalPage {...{ goal, setGoal, measurements, daily, activeToday, settings, theme }} />}
                {page === 'measurements' && <MeasurementsPage {...{ measurements, setMeasurements, settings, setSettings, goal, setGoal, theme }} />}
                {page === 'history' && <HistoryPage {...{ daily, setDaily, foods, goal, measurements, settings, setSettings, theme, activeToday }} />}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </ModalProvider>
  );
}

function Card({ children, className='', style={}, hoverable=true, ...rest }) {
  return (
    <div className={`rounded-2xl backdrop-blur-sm transition-all duration-200 ${hoverable ? 'hover:border-white/10' : ''} ${className}`} style={{ background:'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)', border:'1px solid rgba(255,255,255,0.06)', ...style }} {...rest}>
      {children}
    </div>
  );
}

function Emoji({ children, size=24 }) {
  return <span style={{ fontFamily:"'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji','Segoe UI Symbol',EmojiOne,sans-serif", fontSize:size, lineHeight:1, display:'inline-block', fontWeight:'normal', fontStyle:'normal' }}>{children}</span>;
}

function EmojiPicker({ value, onChange, suggested }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} className="w-16 h-16 flex items-center justify-center rounded-2xl transition-all hover:bg-white/5" style={{ background:'rgba(0,0,0,0.4)', border:'1px solid rgba(255,255,255,0.06)' }}>
        <Emoji size={32}>{value}</Emoji>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity:0, y:-4 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-4 }} transition={{ duration:0.12 }} className="absolute top-[72px] left-0 z-50 w-[420px] rounded-2xl p-4 shadow-2xl" style={{ background:'rgba(20,20,35,0.98)', border:'1px solid rgba(255,255,255,0.1)', backdropFilter:'blur(20px)' }}>
            {suggested && (
              <div className="mb-3 pb-3 border-b border-white/5">
                <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-2">Önerilen</div>
                <button type="button" onClick={() => { onChange(suggested); setOpen(false); }} className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors">
                  <Emoji size={22}>{suggested}</Emoji>
                </button>
              </div>
            )}
            <div className="max-h-[280px] overflow-y-auto pr-1">
              {Object.entries(EMOJI_CATEGORIES).map(([cat, emojis]) => (
                <div key={cat} className="mb-3">
                  <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-2">{cat}</div>
                  <div className="grid grid-cols-10 gap-1">
                    {emojis.map((em, idx) => (
                      <button key={`${em}-${idx}`} type="button" onClick={() => { onChange(em); setOpen(false); }} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors">
                        <Emoji size={20}>{em}</Emoji>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ============ FOOD PICKER ============
function FoodPicker({ foods, value, onChange, theme }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setSearch(''); } };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);
  useEffect(() => { if (open && inputRef.current) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);
  const filtered = useMemo(() => {
    if (!search.trim()) return foods;
    const s = search.toLowerCase().trim();
    return foods.filter(f => f.name.toLowerCase().includes(s));
  }, [foods, search]);
  const selected = foods.find(f => f.name === value);
  return (
    <div className="relative flex-1 min-w-[220px]" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-left flex items-center gap-3 transition-colors hover:border-white/20 focus:outline-none focus:border-white/30">
        {selected ? (
          <>
            <Emoji size={20}>{selected.emoji}</Emoji>
            <span className="text-white truncate">{selected.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider" style={{ background:`${theme.primary}22`, color:theme.primary }}>{getUnit(selected) === 'piece' ? 'adet' : 'gram'}</span>
            <span className="text-xs text-gray-500 ml-auto">{selected.calories} kcal</span>
          </>
        ) : (<span className="text-gray-500">Yiyecek seç...</span>)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity:0, y:-4 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-4 }} transition={{ duration:0.12 }} className="absolute top-[52px] left-0 right-0 z-50 rounded-2xl shadow-2xl overflow-hidden" style={{ background:'rgba(20,20,35,0.98)', border:'1px solid rgba(255,255,255,0.1)', backdropFilter:'blur(20px)' }}>
            <div className="p-3 border-b border-white/5">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                <input ref={inputRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Yiyecek ara..." className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-white/30" />
              </div>
            </div>
            <div className="max-h-[300px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="text-center text-gray-500 py-8 text-sm">Sonuç yok</div>
              ) : (filtered.map(f => {
                const active = f.name === value;
                const unit = getUnit(f);
                return (
                  <button key={f.name} type="button" onClick={() => { onChange(f.name); setOpen(false); setSearch(''); }} className="w-full flex items-center gap-3 p-2.5 rounded-xl transition-colors text-left" style={{ background: active ? `${theme.primary}22` : 'transparent' }} onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }} onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}>
                    <Emoji size={22}>{f.emoji}</Emoji>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <div className="text-sm font-semibold text-white truncate">{f.name}</div>
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider flex-shrink-0" style={{ background:`${theme.primary}22`, color:theme.primary }}>{unit === 'piece' ? 'adet' : 'gram'}</span>
                      </div>
                      <div className="text-[11px] text-gray-500">P:{f.protein} K:{f.carbs} Y:{f.fat} L:{f.fiber || 0}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold" style={{ color:theme.primary }}>{f.calories}</div>
                      <div className="text-[10px] text-gray-500">kcal</div>
                    </div>
                  </button>
                );
              }))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CircularProgress({ value, target, theme, label, sublabel }) {
  const size = 240, strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const pct = target ? Math.min(value / target, 1.5) : 0;
  const offset = circumference - Math.min(pct, 1) * circumference;
  const overTarget = target && value > target;
  return (
    <div className="relative flex items-center justify-center" style={{ width:size, height:size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="progressGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={theme.gradFrom} />
            <stop offset="100%" stopColor={theme.gradTo} />
          </linearGradient>
          <filter id="glow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <circle cx={size/2} cy={size/2} r={radius} stroke="rgba(255,255,255,0.05)" strokeWidth={strokeWidth} fill="transparent" />
        <motion.circle cx={size/2} cy={size/2} r={radius} stroke={overTarget ? '#ef4444' : 'url(#progressGrad)'} strokeWidth={strokeWidth} fill="transparent" strokeLinecap="round" strokeDasharray={circumference} initial={false} animate={{ strokeDashoffset:offset }} transition={{ duration:0.8, ease:[0.4,0,0.2,1] }} filter="url(#glow)" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-[10px] font-bold tracking-[0.2em] text-gray-500">{label}</div>
        <div className="text-5xl font-bold mt-1" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>{Math.round(value)}</div>
        <div className="text-xs text-gray-500 mt-1">kcal</div>
        {sublabel && <div className="text-[10px] text-gray-600 mt-2 text-center px-2">{sublabel}</div>}
      </div>
    </div>
  );
}

function MacroBar({ label, value, target, color }) {
  const pct = target ? Math.min((value / target) * 100, 100) : 0;
  const overTarget = target && value > target;
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase">{label}</div>
        {target ? (
          <div className="text-[11px] font-bold" style={{ color: overTarget ? '#ef4444' : color }}>
            <span className="text-white">{Math.round(value)}</span><span className="text-gray-600 mx-0.5">/</span><span style={{ color }}>{target}g</span>
          </div>
        ) : (<div className="text-[11px] text-gray-600">{Math.round(value)}g</div>)}
      </div>
      <div className="text-2xl font-bold mb-3" style={{ color }}>{Math.round(value)}<span className="text-sm text-gray-500 font-normal">g</span></div>
      <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
        <motion.div initial={false} animate={{ width:`${pct}%` }} transition={{ duration:0.6, ease:'easeOut' }} className="h-full rounded-full" style={{ background:`linear-gradient(90deg, ${color}, ${color}99)`, boxShadow:`0 0 12px ${color}66` }} />
      </div>
    </Card>
  );
}

function CalorieWarningModal({ open, onClose, onConfirm, given, calculated, foodName }) {
  if (!open) return null;
  const diff = Math.abs(given - calculated);
  const pctDiff = Math.round((diff / Math.max(calculated, 1)) * 100);
  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background:'rgba(0,0,0,0.7)', backdropFilter:'blur(8px)' }} onClick={onClose}>
          <motion.div initial={{ scale:0.95, y:10 }} animate={{ scale:1, y:0 }} exit={{ scale:0.95, y:10 }} transition={{ duration:0.15 }} onClick={e => e.stopPropagation()} className="w-full max-w-md rounded-3xl p-7" style={{ background:'linear-gradient(135deg, rgba(40,15,15,0.98), rgba(20,10,15,0.98))', border:'1px solid rgba(239,68,68,0.3)', boxShadow:'0 24px 64px rgba(239,68,68,0.25)' }}>
            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)' }}>
                <AlertTriangle size={22} className="text-red-400" />
              </div>
              <div>
                <div className="text-lg font-bold text-white">Kalori uyuşmazlığı</div>
                <div className="text-sm text-gray-400 mt-0.5">{foodName}</div>
              </div>
            </div>
            <div className="text-sm text-gray-300 mb-5 leading-relaxed">
              Girdiğin kalori, makrolardan hesaplanan kaloriyle <span className="text-red-400 font-bold">%{pctDiff}</span> sapma gösteriyor. Yanlış girmiş olabilirsin.
            </div>
            <div className="grid grid-cols-2 gap-3 mb-6">
              <div className="rounded-xl p-4" style={{ background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.06)' }}>
                <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-1">Senin Girdiğin</div>
                <div className="text-2xl font-bold text-white">{Math.round(given)}</div>
                <div className="text-xs text-gray-500">kcal</div>
              </div>
              <div className="rounded-xl p-4" style={{ background:'rgba(74,158,255,0.08)', border:'1px solid rgba(74,158,255,0.2)' }}>
                <div className="text-[10px] font-bold tracking-[0.15em] text-blue-400 uppercase mb-1">Olması Beklenen</div>
                <div className="text-2xl font-bold text-blue-300">~{Math.round(calculated)}</div>
                <div className="text-xs text-gray-500">kcal</div>
              </div>
            </div>
            <div className="text-[11px] text-gray-500 mb-5 leading-relaxed bg-white/3 rounded-lg p-3 border border-white/5">
              <span className="text-gray-400 font-semibold">Hesaplama:</span> Protein 4 kcal/g + Karbonhidrat 4 kcal/g + Yağ 9 kcal/g
            </div>
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2" style={{ background:'linear-gradient(135deg, #dc2626, #991b1b)', boxShadow:'0 8px 24px rgba(220,38,38,0.35)' }}>
                <X size={16} />İptal
              </button>
              <button onClick={onConfirm} className="flex-1 py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2" style={{ background:'linear-gradient(135deg, #10b981, #059669)', boxShadow:'0 8px 24px rgba(16,185,129,0.35)' }}>
                <Check size={16} />Eminim
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ============ BUGÜN ============
function TodayPage({ date, daily, setDaily, foods, goal, setGoal, measurements, settings, setSettings, theme, readOnly=false, onBack=null, onEditToggle=null, isEditing=false }) {
  const { confirm } = useConfirm();
  const day = daily[date] || { entries:[], steps:null, weight:null };
  const [selectedFood, setSelectedFood] = useState('');
  const [amount, setAmount] = useState('100');
  const [stepsInput, setStepsInput] = useState(day.steps != null ? String(day.steps) : '');
  const [weightInput, setWeightInput] = useState(day.weight ? String(day.weight) : '');

  // Seçilen yiyecek değişince amount'u default'a sıfırla (gram→100, adet→1)
  const selectedFoodObj = foods.find(f => f.name === selectedFood);
  const selectedUnit = selectedFoodObj ? getUnit(selectedFoodObj) : 'gram';

  useEffect(() => {
    if (selectedFoodObj) {
      setAmount(getDefaultAmount(getUnit(selectedFoodObj)));
    }
  }, [selectedFood]);

  useEffect(() => {
    setStepsInput(day.steps != null ? String(day.steps) : '');
    setWeightInput(day.weight ? String(day.weight) : '');
  }, [date]);

  const totalCal = day.entries.reduce((s,e) => s + e.calories, 0);
  const totalP = day.entries.reduce((s,e) => s + (e.protein||0), 0);
  const totalC = day.entries.reduce((s,e) => s + (e.carbs||0), 0);
  const totalF = day.entries.reduce((s,e) => s + (e.fat||0), 0);
  const totalFiber = day.entries.reduce((s,e) => s + (e.fiber||0), 0);

  const dayWeight = day.weight || [...measurements].reverse().find(m => m.weight && m.date <= date)?.weight;
  const burned = stepsToCalories(day.steps || 0, dayWeight || 70);
  const netCal = totalCal - burned;

  const updateDay = (patch) => {
    setDaily(prev => {
      const currentDay = prev[date] || { entries:[], steps:null, weight:null };
      return { ...prev, [date]: { ...currentDay, ...patch } };
    });
  };

  const saveSteps = (val) => {
    if (val === '' || val === null) { updateDay({ steps:null }); return; }
    const s = parseInt(val);
    if (!isNaN(s) && s >= 0) updateDay({ steps:s });
  };

  const saveWeight = (val) => {
    if (val === '' || val === null) { updateDay({ weight:null }); return; }
    const w = parseFloat(val);
    if (!isNaN(w) && w > 0) updateDay({ weight:w });
  };

  const addFood = () => {
    if (!selectedFood || !amount) return;
    const food = foods.find(f => f.name === selectedFood);
    if (!food) return;
    const unit = getUnit(food);
    const ratio = getRatio(food, amount);
    const entry = {
      id: Date.now() + Math.random(),
      name:food.name, emoji:food.emoji,
      amount:parseFloat(amount),
      unit,  // entry'de de saklayalım, geçmişte de doğru görünsün
      calories:Math.round(food.calories * ratio),
      protein:+(food.protein * ratio).toFixed(1),
      carbs:+(food.carbs * ratio).toFixed(1),
      fat:+(food.fat * ratio).toFixed(1),
      fiber:+((food.fiber||0) * ratio).toFixed(1),
      time:new Date().toTimeString().slice(0,5),
    };
    setDaily(prev => {
      const currentDay = prev[date] || { entries:[], steps:null, weight:null };
      return { ...prev, [date]: { ...currentDay, entries:[...currentDay.entries, entry] } };
    });
    setSelectedFood('');
    setAmount('100');
  };

  const removeEntry = async (entryId) => {
    const ok = await confirm({
      title: 'Yemeği sil?',
      message: 'Bu yemeği günlük kayıttan kaldırmak istediğine emin misin?',
      confirmText: 'Evet, sil', cancelText: 'Vazgeç',
      variant: 'danger', icon: Trash2,
    });
    if (!ok) return;
    setDaily(prev => {
      const currentDay = prev[date] || { entries:[], steps:null, weight:null };
      return { ...prev, [date]: { ...currentDay, entries: currentDay.entries.filter(e => (e.id ?? `${e.name}-${e.time}`) !== entryId) } };
    });
  };

  const endDay = async () => {
    const ok = await confirm({
      title: 'Günü bitir',
      message: 'Bu günü kapatıp sonraki güne geçilecek. Bugünün verileri Geçmiş\'e taşınacak ve düzenlemek için Geçmiş\'ten açman gerekecek. Devam edilsin mi?',
      confirmText: 'Evet, bitir', cancelText: 'Vazgeç',
      variant: 'success', icon: Check,
    });
    if (!ok) return;
    setSettings({ ...settings, dayOffset:(settings.dayOffset || 0) + 1 });
  };

  const isReadOnly = readOnly && !isEditing;

  return (
    <div className="space-y-5">
      {onBack && (
        <div className="flex items-center justify-between mb-2">
          <button onClick={onBack} className="text-sm text-gray-400 hover:text-white transition-colors flex items-center gap-2 group">
            <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
            Geçmişe Dön
          </button>
          {onEditToggle && (
            isEditing ? (
              <button onClick={onEditToggle} className="px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:brightness-110 active:scale-95 flex items-center gap-2" style={{ background:'linear-gradient(135deg, #10b981, #059669)', boxShadow:'0 6px 16px rgba(16,185,129,0.3)' }}>
                <Check size={14} />Düzenlemeyi Bitir
              </button>
            ) : (
              <button onClick={onEditToggle} className="px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:brightness-110 active:scale-95 flex items-center gap-2" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 6px 16px ${theme.glow}` }}>
                <Pencil size={14} />Düzenle
              </button>
            )
          )}
        </div>
      )}

      <div className="text-sm text-gray-500">{formatDate(date)}{isEditing && <span className="ml-3 text-xs px-2 py-0.5 rounded-full" style={{ background:`${theme.primary}22`, color:theme.primary }}>Düzenleniyor</span>}</div>

      <Card className="p-8" hoverable={false} style={{ background:`linear-gradient(135deg, ${theme.primary}11 0%, transparent 100%)`, border:`1px solid ${theme.primary}22` }}>
        <div className="flex items-center gap-8 flex-wrap">
          <CircularProgress value={netCal} target={goal.calories || null} theme={theme} label="NET KALORİ" sublabel={goal.calories ? `Hedef ${goal.calories} kcal` : 'Hedef belirle'} />
          <div className="flex-1 min-w-[280px] space-y-3">
            {goal.calories && (
              <div className="flex items-center gap-2 mb-1">
                <Target size={14} className="text-purple-400" />
                <div className="text-sm text-gray-400">Hedef: <span className="text-white font-semibold">{goal.calories} kcal</span> <span className="text-gray-600">({goal.calories - netCal > 0 ? `${goal.calories - netCal} kalan` : `${netCal - goal.calories} fazla`})</span></div>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Flame size={14} className="text-orange-400" />
              <div className="text-sm text-gray-400">Alınan: <span className="text-white font-semibold">{totalCal} kcal</span></div>
            </div>
            <div className="flex items-center gap-2">
              <Footprints size={14} className="text-green-400" />
              <div className="text-sm text-gray-400">Yakılan: <span className="text-white font-semibold">{burned} kcal</span> <span className="text-gray-600">({day.steps || 0} adım)</span></div>
            </div>
            <div className="pt-2 text-xs text-gray-500">{day.entries.length} öğün • Net <span style={{ color:theme.primary }} className="font-bold">{netCal} kcal</span></div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-4 gap-3">
        <MacroBar label="Protein" value={totalP} target={goal.protein} color="#ef4444" />
        <MacroBar label="Karbonhidrat" value={totalC} target={goal.carbs} color="#f59e0b" />
        <MacroBar label="Yağ" value={totalF} target={goal.fat} color="#10b981" />
        <MacroBar label="Lif" value={totalFiber} target={goal.fiber} color="#8b5cf6" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Footprints size={14} className="text-green-400" />
            <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase">Adım Sayısı (opsiyonel)</div>
          </div>
          <div className="flex items-center gap-3">
            <input type="number" value={stepsInput} onChange={e => setStepsInput(e.target.value)} onBlur={() => saveSteps(stepsInput)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} disabled={isReadOnly} placeholder="—" className="no-spin w-32 bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xl font-bold text-white focus:outline-none focus:border-white/30 transition-colors disabled:opacity-50" />
            <div className="text-xs text-orange-400 font-medium">→ {burned} kcal</div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Scale size={14} className="text-blue-400" />
            <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase">Kilo (opsiyonel)</div>
          </div>
          <div className="flex items-center gap-3">
            <input type="number" step="0.1" value={weightInput} onChange={e => setWeightInput(e.target.value)} onBlur={() => saveWeight(weightInput)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} disabled={isReadOnly} placeholder="—" className="no-spin w-32 bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 text-xl font-bold text-white focus:outline-none focus:border-white/30 transition-colors disabled:opacity-50" />
            <div className="text-xs text-gray-500">kg</div>
          </div>
        </Card>
      </div>

      {!isReadOnly && (
        <Card className="p-5">
          <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-3">+ Yemek Ekle</div>
          {foods.length === 0 ? (
            <div className="text-sm text-gray-500 py-2">Önce "Yiyecek Listesi" sekmesinden yiyecek ekle</div>
          ) : (
            <div className="flex gap-2 flex-wrap items-center">
              <FoodPicker foods={foods} value={selectedFood} onChange={setSelectedFood} theme={theme} />
              <input
                type="number"
                step={selectedUnit === 'piece' ? '0.5' : '1'}
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder={getDefaultAmount(selectedUnit)}
                className="no-spin w-24 bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-white/30 transition-colors"
              />
              <span className="text-sm font-medium px-2 py-1 rounded-md min-w-[50px] text-center" style={{
                background: selectedFood ? `${theme.primary}15` : 'rgba(255,255,255,0.04)',
                color: selectedFood ? theme.primary : '#666'
              }}>
                {selectedUnit === 'piece' ? 'adet' : 'g'}
              </span>
              <button onClick={addFood} disabled={!selectedFood} className="px-6 py-2.5 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:hover:brightness-100" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 8px 24px ${theme.glow}` }}>Ekle</button>
            </div>
          )}
        </Card>
      )}

      <div>
        <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-3">Yedikleri ({day.entries.length})</div>
        {day.entries.length === 0 ? (
          <div className="text-center text-gray-600 py-12 text-sm">Henüz bir şey eklenmemiş</div>
        ) : (
          <div className="space-y-2">
            <AnimatePresence initial={false}>
              {day.entries.map((e) => {
                const entryId = e.id ?? `${e.name}-${e.time}`;
                const entryUnit = e.unit || 'gram';
                const amountLabel = entryUnit === 'piece' ? `${e.amount} adet` : `${e.amount}g`;
                return (
                  <motion.div key={entryId} initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:0.15 }} className="flex items-center gap-4 p-4 rounded-xl group transition-colors hover:border-white/10" style={{ background:'linear-gradient(135deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))', border:'1px solid rgba(255,255,255,0.06)' }}>
                    <Emoji size={32}>{e.emoji}</Emoji>
                    <div className="flex-1">
                      <div className="font-semibold text-white">{e.name}</div>
                      <div className="text-xs text-gray-500 mt-0.5">{e.time} • {amountLabel} • P:{e.protein}g K:{e.carbs}g Y:{e.fat}g L:{e.fiber || 0}g</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-lg" style={{ color:theme.primary }}>{e.calories}</div>
                      <div className="text-[10px] text-gray-500">kcal</div>
                    </div>
                    {!isReadOnly && (
                      <button onClick={() => removeEntry(entryId)} className="opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-red-500/20 rounded-lg">
                        <Trash2 size={16} className="text-red-400" />
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {!readOnly && (
        <button onClick={endDay} className="w-full py-4 rounded-2xl font-bold text-base transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2" style={{ background:'linear-gradient(135deg, #10b981, #059669)', color:'white', boxShadow:'0 12px 32px rgba(16,185,129,0.35)' }}>
          <Check size={18} />Günü Bitir
        </button>
      )}
    </div>
  );
}

// ============ YİYECEK LİSTESİ ============
function FoodsPage({ foods, setFoods, theme }) {
  const { confirm } = useConfirm();
  const [form, setForm] = useState({ name:'', emoji:'🍽️', unit:'gram', calories:'', protein:'', carbs:'', fat:'', fiber:'' });
  const [emojiManual, setEmojiManual] = useState(false);
  const [search, setSearch] = useState('');
  const [warningOpen, setWarningOpen] = useState(false);
  const [warningData, setWarningData] = useState(null);
  const suggested = getEmoji(form.name);

  useEffect(() => { if (!emojiManual) setForm(f => ({ ...f, emoji:suggested })); }, [form.name, emojiManual, suggested]);

  const filtered = useMemo(() => {
    if (!search.trim()) return foods;
    const s = search.toLowerCase().trim();
    return foods.filter(f => f.name.toLowerCase().includes(s));
  }, [foods, search]);

  const doAddFood = () => {
    setFoods(prev => [...prev, {
      name:form.name, emoji:form.emoji, unit:form.unit,
      calories:parseFloat(form.calories) || 0,
      protein:parseFloat(form.protein) || 0,
      carbs:parseFloat(form.carbs) || 0,
      fat:parseFloat(form.fat) || 0,
      fiber:parseFloat(form.fiber) || 0,
    }]);
    setForm({ name:'', emoji:'🍽️', unit:form.unit, calories:'', protein:'', carbs:'', fat:'', fiber:'' });
    setEmojiManual(false);
  };

  const handleAddClick = () => {
    if (!form.name) return;
    const cal = parseFloat(form.calories) || 0;
    const p = parseFloat(form.protein) || 0;
    const c = parseFloat(form.carbs) || 0;
    const f = parseFloat(form.fat) || 0;
    const hasMacros = p > 0 || c > 0 || f > 0;
    if (hasMacros && cal > 0) {
      const calculated = calcCaloriesFromMacros(p, c, f);
      const diff = Math.abs(cal - calculated);
      const pctDiff = (diff / Math.max(calculated, 1)) * 100;
      if (pctDiff > 25 && diff > 30) {
        setWarningData({ given:cal, calculated, foodName:form.name });
        setWarningOpen(true);
        return;
      }
    }
    doAddFood();
  };

  const confirmWarning = () => { setWarningOpen(false); doAddFood(); };

  const handleDelete = async (foodName) => {
    const ok = await confirm({
      title: 'Yiyeceği sil?',
      message: `"${foodName}" yiyecek listesinden kaldırılacak. Bu işlem geri alınamaz.`,
      confirmText: 'Evet, sil', cancelText: 'Vazgeç',
      variant: 'danger', icon: Trash2,
    });
    if (!ok) return;
    setFoods(prev => prev.filter(f => f.name !== foodName));
  };

  return (
    <div className="space-y-5">
      <CalorieWarningModal open={warningOpen} onClose={() => setWarningOpen(false)} onConfirm={confirmWarning} given={warningData?.given || 0} calculated={warningData?.calculated || 0} foodName={warningData?.foodName || ''} />
      <Card className="p-6" hoverable={false}>
        {/* Üstte birim seçimi */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-1">+ Yeni Yiyecek</div>
            <div className="text-xs text-gray-600">Tüm değerler {form.unit === 'piece' ? '1 adet' : '100g'} için • Emojiye tıklayarak değiştir</div>
          </div>

          {/* Birim toggle - sağ üst */}
          <div className="flex p-1 rounded-xl" style={{ background:'rgba(0,0,0,0.4)', border:'1px solid rgba(255,255,255,0.06)' }}>
            <button
              onClick={() => setForm({ ...form, unit:'gram' })}
              className="px-4 py-2 rounded-lg text-xs font-bold transition-all"
              style={{
                background: form.unit === 'gram' ? `linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})` : 'transparent',
                color: form.unit === 'gram' ? 'white' : '#888',
                boxShadow: form.unit === 'gram' ? `0 4px 12px ${theme.glow}` : 'none',
              }}
            >
              100g
            </button>
            <button
              onClick={() => setForm({ ...form, unit:'piece' })}
              className="px-4 py-2 rounded-lg text-xs font-bold transition-all"
              style={{
                background: form.unit === 'piece' ? `linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})` : 'transparent',
                color: form.unit === 'piece' ? 'white' : '#888',
                boxShadow: form.unit === 'piece' ? `0 4px 12px ${theme.glow}` : 'none',
              }}
            >
              1 Adet
            </button>
          </div>
        </div>

        <div className="flex gap-3 mb-4 items-start">
          <EmojiPicker value={form.emoji} onChange={(em) => { setForm(f => ({ ...f, emoji:em })); setEmojiManual(true); }} suggested={suggested !== form.emoji ? suggested : null} />
          <input value={form.name} onChange={e => setForm({ ...form, name:e.target.value })} placeholder={form.unit === 'piece' ? "Yiyecek adı (ör: Yumurta)" : "Yiyecek adı (ör: Tavuk göğsü)"} className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-white/30 transition-colors h-16" />
        </div>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {['calories','protein','carbs','fat','fiber'].map(k => (
            <div key={k}>
              <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">{ {calories:'Kalori', protein:'Protein', carbs:'Karb', fat:'Yağ', fiber:'Lif'}[k] }</div>
              <input type="number" value={form[k]} onChange={e => setForm({ ...form, [k]:e.target.value })} placeholder="0" className="no-spin w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-white/30 transition-colors" />
            </div>
          ))}
        </div>
        <button onClick={handleAddClick} className="w-full py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99]" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 8px 24px ${theme.glow}` }}>
          + Listeye Ekle
        </button>
      </Card>
      <div>
        <div className="flex items-center justify-between mb-3 gap-3">
          <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase">Yiyeceklerim ({foods.length})</div>
          {foods.length > 3 && (
            <div className="relative w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ara..." className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-white/30 transition-colors" />
            </div>
          )}
        </div>
        {filtered.length === 0 ? (
          <div className="text-center text-gray-600 py-12 text-sm">{foods.length === 0 ? 'Henüz yiyecek yok' : 'Sonuç yok'}</div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filtered.map((f) => {
              const unit = getUnit(f);
              const baseLabel = unit === 'piece' ? '1 adet' : '100g';
              return (
                <div key={f.name} className="flex items-center gap-3 p-4 rounded-xl group transition-colors hover:border-white/10" style={{ background:'linear-gradient(135deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))', border:'1px solid rgba(255,255,255,0.06)' }}>
                  <Emoji size={32}>{f.emoji}</Emoji>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="font-semibold text-white truncate">{f.name}</div>
                      <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider flex-shrink-0" style={{ background:`${theme.primary}22`, color:theme.primary }}>{baseLabel}</span>
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">{f.calories} kcal • P:{f.protein} K:{f.carbs} Y:{f.fat} L:{f.fiber || 0}</div>
                  </div>
                  <button onClick={() => handleDelete(f.name)} className="opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-red-500/20 rounded-lg">
                    <Trash2 size={16} className="text-red-400" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============ HEDEF ============
function GoalPage({ goal, setGoal, measurements, daily, activeToday, settings, theme }) {
  const { alert } = useConfirm();
  const [form, setForm] = useState({ activity:goal.activity || 'Az Aktif', goalType:goal.goalType || 'Yağ kaybı' });
  const [custom, setCustom] = useState({ calories:'', protein:'', carbs:'', fat:'', fiber:'' });
  const todayDay = daily[activeToday];
  const latestWeight = todayDay?.weight || [...measurements].reverse().find(m => m.weight)?.weight;
  const hasProfile = settings.height && settings.age;

  const calcAI = async () => {
    if (!latestWeight || !hasProfile) {
      await alert({ title:'Eksik bilgi', message:'Önce "Ölçümlerim" sekmesinden boy, yaş ve kilo gir.', variant:'info' });
      return;
    }
    const updated = recalculateAIGoal({ type:'ai', age:settings.age, height:settings.height, activity:form.activity, goalType:form.goalType }, latestWeight, settings.gender);
    setGoal(updated);
  };

  const saveCustom = () => {
    if (!custom.calories) return;
    setGoal({
      type:'custom',
      calories:parseInt(custom.calories) || 0,
      protein:parseInt(custom.protein) || 0,
      carbs:parseInt(custom.carbs) || 0,
      fat:parseInt(custom.fat) || 0,
      fiber:parseInt(custom.fiber) || 0,
      updated:new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-5">
      {goal.calories && (
        <div className="rounded-2xl p-8" style={{ background:`linear-gradient(135deg, ${theme.primary}22, ${theme.gradTo}11)`, border:`1px solid ${theme.primary}33`, boxShadow:`0 16px 48px ${theme.glow}` }}>
          <div className="text-[10px] font-bold tracking-[0.2em] text-gray-400 mb-2">AKTİF HEDEF</div>
          <div className="text-6xl font-bold mb-2" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>{goal.calories}</div>
          <div className="text-sm text-gray-400 mb-3">kcal/gün</div>
          <div className="flex gap-4 text-sm flex-wrap">
            <div><span className="text-gray-500">P:</span> <span className="font-bold text-white">{goal.protein}g</span></div>
            <div><span className="text-gray-500">K:</span> <span className="font-bold text-white">{goal.carbs}g</span></div>
            <div><span className="text-gray-500">Y:</span> <span className="font-bold text-white">{goal.fat}g</span></div>
            <div><span className="text-gray-500">L:</span> <span className="font-bold text-white">{goal.fiber || 0}g</span></div>
          </div>
          {goal.type === 'ai' && (
            <div className="mt-4 pt-4 border-t border-white/10 space-y-1.5">
              <div className="text-xs text-green-400 flex items-center gap-1.5"><Sparkles size={12} /> AI Hedef • {goal.goalType} • BMR: {goal.bmr} • TDEE: {goal.tdee}</div>
              <div className="text-xs text-gray-400">Son hesap: <span className="text-white">{goal.lastWeight}kg</span> ile</div>
            </div>
          )}
        </div>
      )}
      <Card className="p-6" hoverable={false} style={{ background:`linear-gradient(135deg, ${theme.primary}08, transparent)`, border:`1px solid ${theme.primary}22` }}>
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 4px 12px ${theme.glow}` }}>
            <Sparkles size={18} className="text-white" />
          </div>
          <div>
            <div className="text-base font-bold text-white">Akıllı Hedef</div>
            <div className="text-xs text-gray-500 mt-0.5">Her kilo değişimine otomatik adapte olur</div>
          </div>
        </div>
        <div className="text-xs text-gray-400 bg-white/5 rounded-xl p-3 mb-5 border border-white/5 leading-relaxed">
          <span className="text-white font-semibold">Nasıl çalışır?</span> Bugün veya Ölçümler sekmesine yeni kilo girdiğinde, kalori ve makro hedeflerin <span className="text-white">otomatik yeniden hesaplanır</span>. Kilo verdikçe hedef kalori azalır, kas kazandıkça artar — diyet plato yapmaz.
        </div>
        {!hasProfile || !latestWeight ? (
          <div className="text-sm text-orange-400 py-3 px-4 rounded-xl bg-orange-500/10 border border-orange-500/20">⚠ Önce <span className="font-bold">Ölçümlerim</span> sekmesinden boy, yaş ve kilo gir</div>
        ) : (
          <>
            <div className="text-xs text-gray-500 mb-4">Profil: <span className="text-white font-semibold">{settings.height}cm</span> • <span className="text-white font-semibold">{settings.age} yaş</span> • <span className="text-white font-semibold">{latestWeight}kg</span></div>
            <div className="mb-4">
              <div className="text-[10px] text-gray-500 mb-2 uppercase tracking-wider">Aktivite Seviyen</div>
              <div className="space-y-2">
                {ACTIVITY_OPTIONS.map(opt => {
                  const active = form.activity === opt.value;
                  return (
                    <button key={opt.value} onClick={() => setForm({ ...form, activity:opt.value })} className="w-full text-left p-3 rounded-xl transition-all" style={{ background: active ? `linear-gradient(135deg, ${theme.primary}22, ${theme.gradTo}11)` : 'rgba(255,255,255,0.02)', border: `1px solid ${active ? theme.primary : 'rgba(255,255,255,0.06)'}` }}>
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-semibold text-white">{opt.value}</div>
                          <div className="text-xs text-gray-500 mt-0.5">{opt.desc}</div>
                        </div>
                        {active && <Check size={16} style={{ color:theme.primary }} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mb-4">
              <div className="text-[10px] text-gray-500 mb-2 uppercase tracking-wider">Hedefin</div>
              <div className="grid grid-cols-3 gap-2">
                {['Yağ kaybı','Korunum','Kas kazanımı'].map(gt => {
                  const active = form.goalType === gt;
                  return (
                    <button key={gt} onClick={() => setForm({ ...form, goalType:gt })} className="py-3 px-3 rounded-xl text-sm font-semibold transition-all" style={{ background: active ? `linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})` : 'rgba(255,255,255,0.04)', color: 'white', border: `1px solid ${active ? 'transparent' : 'rgba(255,255,255,0.06)'}`, boxShadow: active ? `0 4px 12px ${theme.glow}` : 'none' }}>{gt}</button>
                  );
                })}
              </div>
            </div>
            <button onClick={calcAI} className="w-full py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] flex items-center justify-center gap-2" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 8px 24px ${theme.glow}` }}>
              <Sparkles size={16} />Akıllı Hedef Oluştur
            </button>
          </>
        )}
      </Card>
      <Card className="p-6" hoverable={false}>
        <div className="text-base font-bold text-white mb-1">Custom Hedef</div>
        <div className="text-xs text-gray-500 mb-5">Manuel değer gir</div>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {['calories','protein','carbs','fat','fiber'].map(k => (
            <div key={k}>
              <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">{ {calories:'Kalori', protein:'Protein', carbs:'Karb', fat:'Yağ', fiber:'Lif'}[k] }</div>
              <input type="number" value={custom[k]} onChange={e => setCustom({ ...custom, [k]:e.target.value })} placeholder="0" className="no-spin w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-white/30 transition-colors" />
            </div>
          ))}
        </div>
        <button onClick={saveCustom} className="w-full py-3 rounded-xl font-semibold text-white transition-all active:scale-[0.99] bg-white/5 hover:bg-white/10 border border-white/10">Kaydet</button>
      </Card>
    </div>
  );
}

function ProgressChart({ data, dataKey, label, unit, color, goalDirection }) {
  const validData = data.filter(d => d[dataKey] != null);
  if (validData.length < 2) return null;
  const values = validData.map(d => d[dataKey]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const padding = range > 0 ? Math.max(range * 0.3, 0.3) : 1;
  const yMin = +(min - padding).toFixed(1);
  const yMax = +(max + padding).toFixed(1);
  const first = values[0];
  const last = values[values.length - 1];
  const change = +(last - first).toFixed(1);
  const isImprovement = goalDirection === 'down' ? change < 0 : change > 0;
  const isWorse = goalDirection === 'down' ? change > 0 : change < 0;
  const trendColor = isImprovement ? '#10b981' : isWorse ? '#ef4444' : '#6b7280';
  const TrendIcon = change > 0 ? TrendingUp : change < 0 ? TrendingDown : null;
  const gradId = `grad-${dataKey}`;
  return (
    <Card className="p-5" hoverable={false}>
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-0.5">{label}</div>
          <div className="flex items-baseline gap-2">
            <div className="text-2xl font-bold" style={{ color }}>{last}<span className="text-sm text-gray-500 ml-1 font-normal">{unit}</span></div>
            {TrendIcon && (
              <div className="flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold" style={{ background:`${trendColor}22`, color:trendColor }}>
                <TrendIcon size={12} />
                {change > 0 ? '+' : ''}{change}{unit}
              </div>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-gray-500 uppercase tracking-wider">Başlangıç</div>
          <div className="text-sm font-semibold text-gray-400">{first}{unit}</div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={140}>
        <AreaChart data={validData} margin={{ top:5, right:5, bottom:0, left:0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.4}/>
              <stop offset="100%" stopColor={color} stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
          <XAxis dataKey="date" stroke="#555" style={{ fontSize:10 }} tick={{ fill:'#555' }} axisLine={false} tickLine={false} />
          <YAxis domain={[yMin, yMax]} stroke="#555" style={{ fontSize:10 }} tick={{ fill:'#555' }} axisLine={false} tickLine={false} width={35} />
          <Tooltip contentStyle={{ background:'rgba(20,20,35,0.95)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, backdropFilter:'blur(10px)', fontSize:12 }} labelStyle={{ color:'#aaa' }} formatter={(v) => [`${v}${unit}`, label]} />
          <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2.5} fill={`url(#${gradId})`} dot={{ r:3, fill:color, strokeWidth:0 }} activeDot={{ r:5, fill:color, stroke:'white', strokeWidth:2 }} />
        </AreaChart>
      </ResponsiveContainer>
      {isImprovement && Math.abs(change) > 0 && (
        <div className="mt-3 text-xs text-center text-green-400 font-medium flex items-center justify-center gap-1.5">
          <Sparkles size={11} /> Harika gidiyorsun
        </div>
      )}
    </Card>
  );
}

function MeasurementsPage({ measurements, setMeasurements, settings, setSettings, goal, setGoal, theme }) {
  const { confirm } = useConfirm();
  const [form, setForm] = useState({ date:todayStr(settings.dayOffset || 0), weight:'', bodyFat:'', muscle:'' });
  const [profileForm, setProfileForm] = useState({ height:settings.height || '', age:settings.age || '' });

  useEffect(() => { setProfileForm({ height:settings.height || '', age:settings.age || '' }); }, [settings.height, settings.age]);

  const saveProfile = (key, val) => {
    if (val === '') { setSettings({ ...settings, [key]:null }); return; }
    const n = key === 'age' ? parseInt(val) : parseFloat(val);
    if (!isNaN(n) && n > 0) setSettings({ ...settings, [key]:n });
  };

  const addMeasurement = () => {
    if (!form.date) return;
    const m = {
      date:form.date,
      weight:parseFloat(form.weight) || null,
      bodyFat:parseFloat(form.bodyFat) || null,
      muscle:parseFloat(form.muscle) || null,
    };
    setMeasurements(prev => [...prev, m].sort((a,b) => a.date.localeCompare(b.date)));
    setForm({ date:todayStr(settings.dayOffset || 0), weight:'', bodyFat:'', muscle:'' });
  };

  const handleDelete = async (date) => {
    const ok = await confirm({
      title: 'Ölçümü sil?',
      message: `${date} tarihli ölçüm kaldırılacak. Bu işlem geri alınamaz.`,
      confirmText: 'Evet, sil', cancelText: 'Vazgeç',
      variant: 'danger', icon: Trash2,
    });
    if (!ok) return;
    setMeasurements(prev => prev.filter(m => m.date !== date));
  };

  const chartData = measurements.map(m => ({ date:m.date.slice(5), weight:m.weight, bodyFat:m.bodyFat, muscle:m.muscle }));

  return (
    <div className="space-y-5">
      <Card className="p-6" hoverable={false}>
        <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-4">Profil</div>
        <div className="mb-5">
          <div className="text-[10px] text-gray-500 mb-2 uppercase tracking-wider">Cinsiyet</div>
          <div className="flex gap-3">
            {[{ g:'Erkek', c:'#4a9eff' }, { g:'Kadın', c:'#ff4a9e' }].map(({ g, c }) => (
              <button key={g} onClick={() => setSettings({ ...settings, gender:g })} className="px-8 py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.97]" style={{ background: settings.gender === g ? `linear-gradient(135deg, ${c}, ${c}cc)` : 'rgba(255,255,255,0.04)', border: `1px solid ${settings.gender === g ? c : 'rgba(255,255,255,0.08)'}`, boxShadow: settings.gender === g ? `0 8px 24px ${c}55` : 'none' }}>{g}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">Boy (cm)</div>
            <input type="number" value={profileForm.height} onChange={e => setProfileForm({ ...profileForm, height:e.target.value })} onBlur={() => saveProfile('height', profileForm.height)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} placeholder="175" className="no-spin w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-white/30 transition-colors" />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">Yaş</div>
            <input type="number" value={profileForm.age} onChange={e => setProfileForm({ ...profileForm, age:e.target.value })} onBlur={() => saveProfile('age', profileForm.age)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} placeholder="25" className="no-spin w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-white/30 transition-colors" />
          </div>
        </div>
      </Card>

      <Card className="p-6" hoverable={false}>
        <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-4">+ Yeni Ölçüm</div>
        <div className="grid grid-cols-4 gap-3 mb-4">
          {[{ k:'date', l:'Tarih', t:'date' }, { k:'weight', l:'Kilo (kg)', t:'number' }, { k:'bodyFat', l:'Yağ %', t:'number' }, { k:'muscle', l:'Kas (kg)', t:'number' }].map(({ k, l, t }) => (
            <div key={k}>
              <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">{l}</div>
              <input type={t} step="0.1" value={form[k]} onChange={e => setForm({ ...form, [k]:e.target.value })} className="no-spin w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-white/30 transition-colors" />
            </div>
          ))}
        </div>
        <button onClick={addMeasurement} className="w-full py-3 rounded-xl font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99]" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, boxShadow:`0 8px 24px ${theme.glow}` }}>
          + Ekle
        </button>
      </Card>

      {measurements.length >= 2 && (
        <div className="space-y-3">
          <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase">İlerleme Grafikleri</div>
          <ProgressChart data={chartData} dataKey="weight" label="Kilo" unit="kg" color={theme.primary} goalDirection={goal.goalType === 'Kas kazanımı' ? 'up' : 'down'} />
          <ProgressChart data={chartData} dataKey="bodyFat" label="Yağ Oranı" unit="%" color="#f59e0b" goalDirection="down" />
          <ProgressChart data={chartData} dataKey="muscle" label="Kas Kütlesi" unit="kg" color="#10b981" goalDirection="up" />
        </div>
      )}

      <div>
        <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-3">Geçmiş Ölçümler ({measurements.length})</div>
        {measurements.length === 0 ? (
          <div className="text-center text-gray-600 py-12 text-sm">Henüz ölçüm yok</div>
        ) : (
          <div className="space-y-2">
            {[...measurements].reverse().map((m) => (
              <div key={m.date} className="flex items-center gap-4 p-4 rounded-xl group transition-colors hover:border-white/10" style={{ background:'linear-gradient(135deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))', border:'1px solid rgba(255,255,255,0.06)' }}>
                <div className="font-bold text-base" style={{ color:theme.primary }}>{m.date}</div>
                <div className="flex-1 text-sm text-gray-400 flex gap-5 items-center">
                  {m.weight && <span className="flex items-center gap-1.5"><Scale size={14} className="text-blue-400" /><span className="text-white font-semibold">{m.weight} kg</span></span>}
                  {m.bodyFat && <span className="flex items-center gap-1.5"><Flame size={14} className="text-orange-400" /><span className="text-white font-semibold">%{m.bodyFat}</span></span>}
                  {m.muscle && <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-400 inline-block" /><span className="text-white font-semibold">{m.muscle} kg kas</span></span>}
                </div>
                <button onClick={() => handleDelete(m.date)} className="opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-red-500/20 rounded-lg">
                  <Trash2 size={16} className="text-red-400" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HistoryPage({ daily, setDaily, foods, goal, measurements, settings, setSettings, theme, activeToday }) {
  const [selectedDate, setSelectedDate] = useState(null);
  const [editing, setEditing] = useState(false);
  const dates = Object.keys(daily).filter(d => d !== activeToday).sort().reverse();

  if (selectedDate) {
    return <TodayPage
      date={selectedDate}
      daily={daily} setDaily={setDaily}
      foods={foods} goal={goal} setGoal={() => {}}
      measurements={measurements}
      settings={settings} setSettings={setSettings}
      theme={theme}
      readOnly={true}
      isEditing={editing}
      onEditToggle={() => setEditing(!editing)}
      onBack={() => { setSelectedDate(null); setEditing(false); }}
    />;
  }

  return (
    <div>
      <div className="text-[10px] font-bold tracking-[0.15em] text-gray-500 uppercase mb-4">Geçmiş Günler ({dates.length})</div>
      {dates.length === 0 ? (
        <div className="text-center text-gray-600 py-16 text-sm">
          Henüz geçmiş yok<br />
          <span className="text-xs">Bugün'ü bitirince burada görünecek</span>
        </div>
      ) : (
        <div className="space-y-2">
          {dates.map((d) => {
            const day = daily[d];
            const totalCal = day.entries.reduce((s,e) => s + e.calories, 0);
            const dayWeight = day.weight || [...measurements].reverse().find(m => m.weight && m.date <= d)?.weight;
            const burned = stepsToCalories(day.steps || 0, dayWeight || 70);
            const net = totalCal - burned;
            return (
              <button key={d} onClick={() => setSelectedDate(d)} className="w-full flex items-center gap-4 p-5 rounded-2xl text-left transition-colors hover:border-white/15" style={{ background:'linear-gradient(135deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))', border:'1px solid rgba(255,255,255,0.06)' }}>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-white">{formatDate(d)}</div>
                  <div className="text-xs text-gray-500 mt-1">
                    {day.entries.length} yemek • {day.steps || 0} adım
                  </div>
                </div>
                {dayWeight && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl" style={{ background:'rgba(74,158,255,0.08)', border:'1px solid rgba(74,158,255,0.15)' }}>
                    <Scale size={14} className="text-blue-400" />
                    <div>
                      <div className="text-sm font-bold text-white leading-none">{dayWeight}</div>
                      <div className="text-[10px] text-blue-400/70 mt-0.5">kg</div>
                    </div>
                  </div>
                )}
                <div className="text-right">
                  <div className="font-bold text-2xl" style={{ background:`linear-gradient(135deg, ${theme.gradFrom}, ${theme.gradTo})`, WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>{net}</div>
                  <div className="text-[10px] text-gray-500">net kcal</div>
                  <div className="text-[10px] text-orange-400/80 mt-0.5">({totalCal} alındı)</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}