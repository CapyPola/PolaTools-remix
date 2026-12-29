
import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Timer, Calculator, Play, Pause, RotateCcw, AlertCircle, Watch, ChevronDown, ChevronRight, Volume2, Sliders, Filter as FilterIcon, Plus, Minus, BellOff } from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
  flatInputClass,
  flatSurfaceClass,
  flatSliderClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { CollapsibleSection } from './CollapsibleSection';
import { useCachedState } from '../utils/toolCache';

interface FilmReciprocityCalculatorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface FilmStock {
  id: string;
  name: string;
  brand: string;
  p?: number;
  calculate?: (t: number) => number;
  note?: string;
}

interface FilterOption {
  id: string;
  name: string;
  stops: number; // EV reduction
  color?: string;
}

const FILM_STOCKS: FilmStock[] = [
  // Kodak
  { id: 'portra160', name: 'Portra 160', brand: 'Kodak', p: 1.359, note: '官方数据仅至 1s，此处使用社区公认公式 (t^1.359)' },
  { id: 'portra400', name: 'Portra 400', brand: 'Kodak', p: 1.359, note: '官方数据仅至 1s，此处使用社区公认公式 (t^1.359)' },
  { id: 'ektar100', name: 'Ektar 100', brand: 'Kodak', p: 1.3, note: '色彩偏移可能需要 CC 滤镜补偿' },
  { id: 'tmax100', name: 'T-Max 100', brand: 'Kodak', p: 1.15, note: '倒易率表现优异' },
  { id: 'tmax400', name: 'T-Max 400', brand: 'Kodak', p: 1.3 },
  { id: 'trix400', name: 'Tri-X 400', brand: 'Kodak', calculate: (t) => t > 100 ? t * 8 : (t > 10 ? t * 3 : Math.pow(t, 1.54)), note: '长曝光反差会显著增加' },
  { id: 'gold200', name: 'Gold 200 / ColorPlus', brand: 'Kodak', p: 1.4, note: '消费级胶卷，公式为估算值' },
  
  // Ilford
  { id: 'hp5', name: 'HP5 Plus', brand: 'Ilford', p: 1.31 },
  { id: 'fp4', name: 'FP4 Plus', brand: 'Ilford', p: 1.26 },
  { id: 'delta100', name: 'Delta 100', brand: 'Ilford', p: 1.26 },
  { id: 'delta400', name: 'Delta 400', brand: 'Ilford', p: 1.41 },
  { id: 'delta3200', name: 'Delta 3200', brand: 'Ilford', p: 1.33 },
  { id: 'panf', name: 'Pan F Plus', brand: 'Ilford', p: 1.33 },
  { id: 'xp2', name: 'XP2 Super (C41)', brand: 'Ilford', p: 1.31, note: '宽容度高，类似 HP5' },
  { id: 'sfx200', name: 'SFX 200', brand: 'Ilford', p: 1.43, note: '近红外胶卷，长曝光需增加更多' },
  { id: 'ortho80', name: 'Ortho Plus 80', brand: 'Ilford', p: 1.3 },

  // Fujifilm
  { id: 'acros2', name: 'Neopan Acros II', brand: 'Fujifilm', calculate: (t) => t <= 120 ? t : t + (t-120)/2, note: '120秒内无需补偿，神级胶卷' },
  { id: 'provia100f', name: 'Provia 100F (RDP III)', brand: 'Fujifilm', calculate: (t) => t > 128 ? t * 2.5 : Math.pow(t, 1.05), note: '128秒以内几乎无需补偿' },
  { id: 'velvia50', name: 'Velvia 50', brand: 'Fujifilm', calculate: (t) => t > 60 ? t * 2.5 : (t > 10 ? t * 1.5 : t), note: '极易出现色偏 (偏绿)' },
  { id: 'velvia100', name: 'Velvia 100', brand: 'Fujifilm', calculate: (t) => t > 60 ? t * 2 : t, note: '比 Velvia 50 表现更好，1分钟内无需补偿' },
  { id: 'pro400h', name: 'Pro 400H', brand: 'Fujifilm', p: 1.3, note: '已停产。长曝光偏青色' },
  { id: 'superia400', name: 'Superia X-TRA 400', brand: 'Fujifilm', p: 1.45, note: '消费级胶卷，长曝光色彩偏移严重' },
  { id: 'fuji200', name: 'Fujicolor 200 / C200', brand: 'Fujifilm', p: 1.4, note: '消费级胶卷，性能一般' },

  // Instant (Polaroid & Instax)
  { id: 'pola600', name: 'Polaroid 600 / i-Type', brand: 'Polaroid', calculate: (t) => t < 2 ? t : Math.pow(t, 1.45), note: '极易出现色彩偏移(偏蓝/绿)与反差降低' },
  { id: 'polaSX70', name: 'Polaroid SX-70', brand: 'Polaroid', calculate: (t) => t < 2 ? t : Math.pow(t, 1.5), note: 'ISO较低，长曝光更需稳定' },
  { id: 'instax', name: 'Instax Mini/Wide/Sq', brand: 'Fujifilm Instax', calculate: (t) => t < 15 ? t : Math.pow(t, 1.1), note: '倒易率表现优异，几乎无需补偿' },

  // Fomapan
  { id: 'foma100', name: 'Fomapan 100', brand: 'Foma', calculate: (t) => Math.pow(t, 3), note: '倒易率失效非常严重 (t^3)' },
  { id: 'foma200', name: 'Fomapan 200', brand: 'Foma', calculate: (t) => Math.pow(t, 2.5), note: '倒易率失效严重' },
  { id: 'foma400', name: 'Fomapan 400', brand: 'Foma', calculate: (t) => Math.pow(t, 2.2), note: '倒易率失效严重' },

  // Others
  { id: 'cinestill800t', name: 'CineStill 800T', brand: 'CineStill', p: 1.33 },
  { id: 'kentmere400', name: 'Kentmere 400', brand: 'Kentmere', p: 1.3, note: '类似 HP5 的廉价版' },
];

const FILTERS_LIST: FilterOption[] = [
  { id: 'nd2', name: 'ND 2', stops: 1 },
  { id: 'nd4', name: 'ND 4', stops: 2 },
  { id: 'nd8', name: 'ND 8', stops: 3 },
  { id: 'nd64', name: 'ND 64', stops: 6 },
  { id: 'nd1000', name: 'ND 1000', stops: 10 },
  { id: 'cpl', name: '偏振镜', stops: 1.5 },
  { id: 'red25', name: '红镜', stops: 3, color: 'bg-red-500' },
  { id: 'orange21', name: '橙镜', stops: 2, color: 'bg-orange-500' },
  { id: 'yellow8', name: '黄镜', stops: 1, color: 'bg-yellow-400' },
];

const FilmReciprocityCalculator: React.FC<FilmReciprocityCalculatorProps> = ({ onBack, isDark, embedded = false }) => {
  const [selectedFilmId, setSelectedFilmId] = useCachedState<string>('reciprocity:filmId', 'portra400');
  const [meteredTime, setMeteredTime] = useCachedState<number | ''>('reciprocity:meteredTime', '');
  const [calculatedTime, setCalculatedTime] = useState<number | null>(null);
  const [expandedBrands, setExpandedBrands] = useState<Record<string, boolean>>({});
  const [expandedSettings, setExpandedSettings] = useState(true);
  
  // New States for Filters and EV
  const [activeFilterIds, setActiveFilterIds] = useCachedState<string[]>('reciprocity:filters', []);
  const [evCompensation, setEvCompensation] = useCachedState<number>('reciprocity:ev', 0);

  // Timer State
  const [timerRunning, setTimerRunning] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [isRinging, setIsRinging] = useState(false);
  
  const timerRef = useRef<number | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const selectedFilm = FILM_STOCKS.find(f => f.id === selectedFilmId) || FILM_STOCKS[0];

  // Group films by brand
  const groupedFilms = React.useMemo<Record<string, FilmStock[]>>(() => {
      const groups: Record<string, FilmStock[]> = {};
      FILM_STOCKS.forEach(film => {
          if (!groups[film.brand]) groups[film.brand] = [];
          groups[film.brand].push(film);
      });
      return groups;
  }, []);

  // Initialize expanded state
  useEffect(() => {
      const initialExpanded: Record<string, boolean> = {};
      initialExpanded[selectedFilm.brand] = true;
      setExpandedBrands(prev => ({...prev, ...initialExpanded}));
  }, []);

  // Initialize Audio Context on user interaction to handle autoplay policies
  const initAudio = () => {
    if (!audioCtxRef.current) {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContext) {
            audioCtxRef.current = new AudioContext();
        }
    }
    // Try to resume if suspended
    if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume();
    }
  };

  // Realistic Digital Watch Beep Pattern
  const playAlarmSound = () => {
    try {
        const ctx = audioCtxRef.current;
        if (!ctx) return;
        
        const playBeep = (startTime: number, duration: number, freq: number) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            // Square wave sounds more like a piezo buzzer
            osc.type = 'square'; 
            osc.frequency.setValueAtTime(freq, startTime);
            
            gain.gain.setValueAtTime(0.1, startTime);
            gain.gain.setValueAtTime(0.1, startTime + duration - 0.05);
            gain.gain.linearRampToValueAtTime(0, startTime + duration);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start(startTime);
            osc.stop(startTime + duration);
        };

        const now = ctx.currentTime;
        // Beep-Beep-Beep-BEEEEEP pattern (approx 1s duration total)
        playBeep(now, 0.1, 4000);
        playBeep(now + 0.2, 0.1, 4000);
        playBeep(now + 0.4, 0.1, 4000);
        playBeep(now + 0.6, 0.4, 4000); 

    } catch (e) {
        console.error("Audio play failed", e);
    }
  };

  // Theme — unified flat VinylCard palette
  const theme = {
    textMain: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textSecondary: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    activeChip: isDark
      ? 'bg-[#f4f4f5] text-[#141416]'
      : 'bg-[#141416] text-white',
    inactiveChip: isDark
      ? 'bg-white/[0.06] hover:bg-white/[0.11] text-white/75'
      : 'bg-black/[0.045] hover:bg-black/[0.08] text-[#3a3a40]',
  };

  const panelStyle = glassPanelStyle(isDark);

  // --- CALCULATION LOGIC ---
  useEffect(() => {
    if (meteredTime === '' || meteredTime <= 0) {
      setCalculatedTime(null);
      return;
    }

    // 1. Calculate base time with filters and EV
    const activeFilters = FILTERS_LIST.filter(f => activeFilterIds.includes(f.id));
    const filterStops = activeFilters.reduce((sum, f) => sum + f.stops, 0);
    const totalStops = filterStops + evCompensation;
    
    // Formula: Adjusted Time = Metered Time * 2^(Total Stops)
    const timeWithFilters = meteredTime * Math.pow(2, totalStops);

    // 2. Apply Reciprocity Failure to the adjusted time
    let finalTime = 0;
    
    // Usually reciprocity failure kicks in after 1 second (applied to the time hitting the film)
    if (timeWithFilters <= 1) {
        finalTime = timeWithFilters;
    } else {
        if (selectedFilm.calculate) {
            finalTime = selectedFilm.calculate(timeWithFilters);
        } else if (selectedFilm.p) {
            finalTime = Math.pow(timeWithFilters, selectedFilm.p);
        } else {
            finalTime = timeWithFilters; // Fallback
        }
    }
    setCalculatedTime(finalTime);
  }, [meteredTime, selectedFilm, activeFilterIds, evCompensation]);

  // Timer Countdown Logic
  useEffect(() => {
    if (timerRunning && timeLeft > 0) {
      timerRef.current = window.setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            setTimerRunning(false);
            setIsRinging(true); // Start ringing when timer hits 0
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timeLeft === 0 && timerRunning) {
       setTimerRunning(false);
       setIsRinging(true);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerRunning, timeLeft]);

  // Ringing Loop Logic
  useEffect(() => {
      if (isRinging) {
          playAlarmSound(); // Play immediately
          alarmIntervalRef.current = window.setInterval(() => {
              playAlarmSound();
          }, 1500); // Loop every 1.5s
      } else {
          if (alarmIntervalRef.current) clearInterval(alarmIntervalRef.current);
      }
      
      return () => {
          if (alarmIntervalRef.current) clearInterval(alarmIntervalRef.current);
      };
  }, [isRinging]);

  const toggleTimer = () => {
    if (isRinging) {
        setIsRinging(false); // Stop alarm
        return;
    }

    if (timerRunning) {
      setTimerRunning(false);
    } else {
      initAudio(); // Ensure AudioContext is ready on user click
      if (timeLeft <= 0 && calculatedTime) {
        setTimeLeft(Math.ceil(calculatedTime));
      }
      setTimerRunning(true);
    }
  };

  const resetTimer = () => {
    setTimerRunning(false);
    setIsRinging(false); // Stop alarm if ringing
    if (calculatedTime) setTimeLeft(Math.ceil(calculatedTime));
    else setTimeLeft(0);
  };

  // Set time left when calculated time changes and timer is not running
  useEffect(() => {
      if (!timerRunning && !isRinging && calculatedTime) {
          setTimeLeft(Math.ceil(calculatedTime));
      }
  }, [calculatedTime]);

  const toggleBrand = (brand: string) => {
      setExpandedBrands(prev => ({ ...prev, [brand]: !prev[brand] }));
  };

  const toggleFilter = (id: string) => {
      setActiveFilterIds(prev => 
          prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]
      );
  };

  const formatCountdown = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatTimePretty = (seconds: number) => {
      if (seconds < 60) return `${seconds.toFixed(1)}秒`;
      const m = Math.floor(seconds / 60);
      const s = (seconds % 60).toFixed(0);
      return `${m}分 ${s}秒`;
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      {/* HEADER (standalone only) */}
      {!embedded && (
      <header className="relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0" 
        style={glassHeaderStyle(isDark)}>
          <div className="flex items-center gap-2 md:gap-4">
              <button 
                onClick={onBack} 
                className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-colors group shadow-sm`}
              >
                  <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textMain} group-hover:-translate-x-0.5 transition-transform`} />
              </button>
              <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                 <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                   <Timer className="w-4 h-4 md:w-5 md:h-5" />
                 </div>
                 <span className="whitespace-nowrap">胶片倒易率计算器</span>
              </h1>
          </div>
      </header>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto no-scrollbar lg:overflow-hidden flex flex-col lg:flex-row gap-0 p-0 relative w-full">
        
        {/* LEFT: SETTINGS & INPUT — single unified frosted surface, zero nested card boxes */}
        <aside className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col shrink-0 lg:overflow-y-auto no-scrollbar border-b lg:border-b-0 lg:border-r ${theme.border} rounded-none`} style={panelStyle}>
            
            <div className={`p-5 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] md:p-6 lg:pt-6 flex flex-col gap-5 ${theme.textMain}`}>
                
                {/* 测光读数 */}
                <CollapsibleSection title="测光读数" isDark={isDark} noDivider>
                    <div className="relative flex-1">
                        <input 
                            type="number" 
                            min="0"
                            value={meteredTime}
                            onChange={(e) => setMeteredTime(e.target.value === '' ? '' : parseFloat(e.target.value))}
                            placeholder="如: 1"
                            className={`w-full h-11 pl-4 pr-11 rounded-[10px] ${theme.bgInput} font-mono text-lg [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                        />
                        <span className={`absolute right-3.5 top-1/2 -translate-y-1/2 text-xs ${theme.textSecondary}`}>秒</span>
                    </div>
                    <LiquidSegmented
                        value={meteredTime === '' ? -1 : meteredTime}
                        onChange={(v) => setMeteredTime(Number(v))}
                        isDark={isDark}
                        fullWidth={true}
                        size="xs"
                        className="mt-2.5"
                        options={[1, 2, 4, 8, 15, 30, 60].map(t => ({
                            value: t,
                            label: `${t}s`,
                        }))}
                    />
                </CollapsibleSection>

                {/* 曝光补偿与滤镜 */}
                <CollapsibleSection
                    title="曝光补偿与滤镜"
                    isDark={isDark}
                    open={expandedSettings}
                    onToggle={() => setExpandedSettings(!expandedSettings)}
                    contentClassName="pt-4 space-y-5"
                >
                    <div className="space-y-3">
                        <div className="flex justify-between items-center text-xs">
                            <span className={theme.textSecondary}>曝光补偿</span>
                            <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEvCompensation(prev => Number(Math.max(-3, prev - 0.3).toFixed(1)))}
                                  className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 ${theme.btnBg}`}
                                >
                                  <Minus size={12} strokeWidth={1.75} />
                                </button>
                                <span className={`font-mono font-semibold tabular-nums min-w-[36px] text-center ${evCompensation > 0 ? 'text-emerald-500' : evCompensation < 0 ? 'text-rose-500' : theme.textSecondary}`}>
                                    {evCompensation > 0 ? '+' : ''}{evCompensation.toFixed(1)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEvCompensation(prev => Number(Math.min(3, prev + 0.3).toFixed(1)))}
                                  className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 ${theme.btnBg}`}
                                >
                                  <Plus size={12} strokeWidth={1.75} />
                                </button>
                            </div>
                        </div>
                        <input 
                            type="range" min="-3" max="3" step="0.3" value={evCompensation}
                            onChange={(e) => setEvCompensation(parseFloat(e.target.value))}
                            className={`w-full block ${flatSliderClass(isDark)}`}
                        />
                    </div>

                    <div className="space-y-2">
                        <div className="flex justify-between items-center text-xs">
                            <span className={theme.textSecondary}>滤镜</span>
                            <span className={theme.textSecondary}>{activeFilterIds.length > 0 ? `减光 ${activeFilterIds.reduce((acc,id) => acc + (FILTERS_LIST.find(f=>f.id===id)?.stops||0), 0)} 档` : '无'}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {FILTERS_LIST.map(f => {
                                const isActive = activeFilterIds.includes(f.id);
                                return (
                                    <button 
                                        key={f.id}
                                        type="button"
                                        onClick={() => toggleFilter(f.id)}
                                        className={`px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium transition-colors flex items-center gap-1.5 ${isActive ? theme.activeChip : theme.inactiveChip}`}
                                    >
                                        {f.color && <span className={`w-2 h-2 rounded-full ${f.color}`} />}
                                        {f.name}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </CollapsibleSection>

                {/* 选择胶卷 */}
                <CollapsibleSection title="选择胶卷" isDark={isDark} contentClassName="pt-2">
                    <div>
                        {(Object.entries(groupedFilms) as [string, FilmStock[]][]).map(([brand, films]) => {
                            const isOpen = !!expandedBrands[brand];
                            return (
                                <div key={brand} className={`py-1 border-b ${theme.border} last:border-b-0`}>
                                    <button 
                                        type="button"
                                        onClick={() => toggleBrand(brand)}
                                        className={`w-full py-2.5 px-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wider transition-colors ${isOpen ? theme.textHighlight : theme.textSecondary} hover:${theme.textHighlight}`}
                                    >
                                        <span>{brand}</span>
                                        <ChevronDown
                                          size={14}
                                          strokeWidth={1.75}
                                          className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${isOpen ? 'rotate-180' : 'rotate-0'}`}
                                        />
                                    </button>
                                    
                                    <div
                                      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                        isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                      }`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className="pb-2.5 pt-0.5 grid grid-cols-2 gap-1.5">
                                                {films.map(film => {
                                                    const active = selectedFilmId === film.id;
                                                    return (
                                                        <button
                                                            key={film.id}
                                                            type="button"
                                                            onClick={() => setSelectedFilmId(film.id)}
                                                            className={`px-3 py-2 rounded-[8px] text-left text-xs font-medium transition-colors truncate ${active ? theme.activeChip : theme.inactiveChip}`}
                                                            title={film.name}
                                                        >
                                                            {film.name}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </CollapsibleSection>
            </div>
        </aside>

        {/* RIGHT: RESULT & TIMER */}
        <div className="flex-1 flex flex-col gap-0 lg:overflow-y-auto custom-scrollbar pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0 rounded-none" style={glassPreviewStyle(isDark)}>
            
            {/* RESULT CARD */}
            <div className={`flex-1 rounded-none overflow-hidden flex flex-col relative transition-all duration-300 ${calculatedTime ? '' : 'opacity-80'}`}>
                
                <div className={`absolute top-0 right-0 p-6 opacity-10 pointer-events-none`}>
                    <Calculator size={120} />
                </div>

                <div className="p-6 md:p-10 flex-1 flex flex-col justify-center items-center text-center z-10">
                    <p className={`text-sm md:text-base font-bold uppercase tracking-widest ${theme.textSecondary} mb-4`}>
                        修正后曝光时间 (Final Time)
                    </p>
                    
                    {calculatedTime !== null ? (
                        <>
                            <div className={`text-6xl md:text-8xl font-black font-mono tracking-tighter ${theme.textHighlight} mb-2 drop-shadow-xl`}>
                                {calculatedTime < 60 ? calculatedTime.toFixed(1) : Math.round(calculatedTime)}
                                <span className="text-2xl md:text-4xl ml-2 opacity-50 font-normal">s</span>
                            </div>
                            <div className={`text-lg ${theme.textMain} font-medium opacity-80 mb-4`}>
                                ≈ {formatTimePretty(calculatedTime)}
                            </div>

                            {/* Calculation Details Badge */}
                            <div className={`flex flex-wrap justify-center gap-2 opacity-70`}>
                                {(activeFilterIds.length > 0 || evCompensation !== 0) && (
                                    <span className={`px-2 py-1 rounded text-[10px] border ${theme.border} ${theme.textSecondary}`}>
                                        原读数 {meteredTime}s + 滤镜/EV补偿 = {(Number(meteredTime) * Math.pow(2, activeFilterIds.reduce((a,b)=>a+(FILTERS_LIST.find(f=>f.id===b)?.stops||0),0) + evCompensation)).toFixed(1)}s
                                    </span>
                                )}
                                <span className={`px-2 py-1 rounded text-[10px] border ${theme.border} ${theme.textSecondary}`}>
                                    + 倒易率失效补偿
                                </span>
                            </div>
                            
                            {selectedFilm.note && (
                                <div className={`mt-8 px-4 py-2 rounded-lg ${isDark ? 'bg-yellow-500/10 text-yellow-200 border-yellow-500/20' : 'bg-yellow-50 text-yellow-700 border-yellow-200'} border text-xs flex items-center gap-2 max-w-md mx-auto`}>
                                    <AlertCircle size={14} className="shrink-0" />
                                    <span>{selectedFilm.note}</span>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="flex flex-col items-center gap-4 opacity-40">
                            <Watch size={48} />
                            <p>请输入测光时间</p>
                        </div>
                    )}
                </div>

                {/* TIMER SECTION */}
                {calculatedTime !== null && (
                    <div className={`border-t ${theme.border} p-6 md:p-8 ${isDark ? 'bg-black/20' : 'bg-white/40'}`}>
                        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                            <div className="flex items-center gap-4">
                                <div className={`w-16 h-16 rounded-full flex items-center justify-center border-4 ${isRinging ? 'border-red-500 text-red-500 animate-pulse' : (timerRunning ? 'border-green-500 text-green-500' : `border-current ${theme.textSecondary}`)}`}>
                                    <span className="text-xl font-bold font-mono">{timeLeft > 0 ? timeLeft : 0}</span>
                                </div>
                                <div className="text-left">
                                    <p className={`text-xs font-bold uppercase tracking-wider ${theme.textSecondary} mb-1 flex items-center gap-2`}>
                                        倒计时 (Timer) 
                                        {isRinging && <Volume2 size={12} className="animate-ping text-red-500" />}
                                    </p>
                                    <p className={`text-2xl font-mono font-bold ${isRinging ? 'text-red-500' : theme.textHighlight}`}>{formatCountdown(timeLeft)}</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2.5 w-full md:w-auto">
                                <button 
                                    type="button"
                                    onClick={toggleTimer}
                                    className={`flex-1 md:flex-none px-6 h-11 rounded-[10px] font-semibold text-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2 
                                        ${isRinging 
                                            ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse' 
                                            : (timerRunning 
                                                ? 'bg-red-500 hover:bg-red-600 text-white' 
                                                : theme.primaryBtnBg
                                            )
                                        }`}
                                >
                                    {isRinging ? <BellOff size={17} /> : (timerRunning ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />)}
                                    <span>{isRinging ? '停止提示音' : (timerRunning ? '暂停' : '开始计时')}</span>
                                </button>
                                <button 
                                    type="button"
                                    onClick={resetTimer}
                                    className={`h-11 px-4 rounded-[10px] ${theme.btnBg} ${theme.textMain} active:scale-[0.98] transition-all`}
                                    title="重置倒计时"
                                >
                                    <RotateCcw size={17} />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>

      </main>
    </div>
  );
};

export default FilmReciprocityCalculator;
