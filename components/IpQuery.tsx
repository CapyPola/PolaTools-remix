import React, { useState, useEffect } from 'react';
import { ArrowLeft, Globe, Search, MapPin, Server, Clock, Shield, Wifi, RefreshCw, ExternalLink, AlertTriangle, Home } from 'lucide-react';
import { glassPanelStyle, glassHeaderStyle } from '../utils/glassTheme';

interface IpQueryProps {
  onBack: () => void;
  isDark: boolean;
}

interface IpData {
  ip: string;
  network?: string;
  version?: string;
  city?: string;
  region?: string;
  region_code?: string;
  country?: string;
  country_name?: string;
  country_code?: string;
  country_code_iso3?: string;
  country_capital?: string;
  country_tld?: string;
  continent_code?: string;
  in_eu?: boolean;
  postal?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  utc_offset?: string;
  country_calling_code?: string;
  currency?: string;
  currency_name?: string;
  languages?: string;
  country_area?: number;
  country_population?: number;
  asn?: string;
  org?: string;
  error?: boolean;
  reason?: string;
}

const IpQuery: React.FC<IpQueryProps> = ({ onBack, isDark }) => {
  const [query, setQuery] = useState('');
  const [data, setData] = useState<IpData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Theme Constants (Matched with Base64Converter)
  const theme = {
    textMain: isDark ? 'text-slate-200' : 'text-slate-700',
    textHighlight: isDark ? 'text-white' : 'text-slate-900',
    textSecondary: isDark ? 'text-white/60' : 'text-slate-500',
    bgHeader: isDark ? 'rgba(20, 20, 20, 0.6)' : 'rgba(255, 255, 255, 0.6)',
    bgPanel: isDark ? 'rgba(20, 20, 20, 0.5)' : 'rgba(255, 255, 255, 0.45)',
    bgInput: isDark ? 'bg-black/20' : 'bg-white/40',
    bgItem: isDark ? 'bg-white/5' : 'bg-white/60',
    border: isDark ? 'border-white/10' : 'border-black/5',
    btnBg: isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-black/5 hover:bg-black/10',
    
    primaryBtnBg: isDark 
      ? 'bg-black hover:bg-gray-900 border border-white/20 text-white' 
      : 'bg-[#F5A6B9] hover:bg-[#E0859D]',
      
    errorBg: isDark ? 'bg-red-500/10 border-red-500/20' : 'bg-red-50 border-red-200',
    errorText: isDark ? 'text-red-400' : 'text-red-600',
  };

  const panelStyle = glassPanelStyle(isDark);

  const fetchIp = async (ipAddress: string = '') => {
    setLoading(true);
    setError(null);
    setData(null);

    try {
      // Using ipapi.co for JSON data. Note: Free tier has rate limits.
      // If ipAddress is empty, it fetches the caller's IP.
      const url = ipAddress 
        ? `https://ipapi.co/${ipAddress}/json/`
        : `https://ipapi.co/json/`;

      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`API Error: ${response.status}`);
      }

      const result = await response.json();

      if (result.error) {
        throw new Error(result.reason || 'Failed to fetch IP data');
      }

      setData(result);
      if (!ipAddress) {
          setQuery(result.ip);
      }
    } catch (err: any) {
      setError(err.message || 'An unknown error occurred');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIp();
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      fetchIp(query.trim());
    }
  };

  const handleMyIp = () => {
    setQuery('');
    fetchIp();
  };

  const InfoCard = ({ icon: Icon, label, value, subValue }: any) => (
    <div className={`p-4 rounded-2xl border ${theme.border} ${theme.bgItem} flex items-start gap-4 transition-all hover:scale-[1.02]`}>
       <div className={`p-3 rounded-xl ${theme.bgInput} ${theme.textHighlight}`}>
         <Icon size={20} />
       </div>
       <div className="flex-1 min-w-0">
         <p className={`text-xs font-bold uppercase tracking-wider ${theme.textSecondary} mb-1`}>{label}</p>
         <p className={`text-sm md:text-base font-medium ${theme.textHighlight} truncate`} title={String(value)}>{value || 'N/A'}</p>
         {subValue && <p className={`text-xs ${theme.textSecondary} mt-0.5 truncate`}>{subValue}</p>}
       </div>
    </div>
  );

  return (
    <div className={`fixed inset-0 z-50 ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
      {/* HEADER */}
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
                   <Globe className="w-4 h-4 md:w-5 md:h-5" />
                 </div>
                 <span className="whitespace-nowrap">IP 地址查询</span>
              </h1>
          </div>
          
          <button 
            onClick={() => fetchIp()}
            className={`p-2 rounded-lg ${theme.btnBg} ${theme.textSecondary} hover:${theme.textHighlight} border ${theme.border} transition-colors`}
            title="Refresh"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto p-4 md:px-6 md:pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6 custom-scrollbar relative">
        <div className="max-w-5xl mx-auto space-y-6">
            
            {/* SEARCH BAR */}
            <form onSubmit={handleSearch} className="relative group rounded-2xl transition-all" style={panelStyle}>
                <div className={`absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none ${theme.textSecondary}`}>
                    <Search size={18} />
                </div>
                <input 
                    type="text" 
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="输入 IP 地址 (例如 8.8.8.8)..."
                    className={`w-full pl-11 pr-36 md:pr-40 py-4 bg-transparent outline-none ${theme.textHighlight} placeholder-slate-500/50 font-mono`}
                />
                <div className="absolute right-2 top-2 bottom-2 flex gap-2">
                    <button
                        type="button"
                        onClick={handleMyIp}
                        className={`px-3 rounded-xl ${theme.btnBg} ${theme.textSecondary} hover:${theme.textHighlight} text-xs font-medium border ${theme.border} transition-colors flex items-center gap-1.5`}
                        title="查看本机 IP"
                    >
                        <Home size={14} />
                        <span className="hidden sm:inline">本机 IP</span>
                    </button>
                    <button 
                        type="submit"
                        disabled={loading}
                        className={`px-4 rounded-xl ${theme.primaryBtnBg} font-medium text-sm shadow-md transition-transform active:scale-95 disabled:opacity-70 ${isDark ? 'text-white' : 'text-slate-900'}`}
                    >
                        {loading ? '...' : '查询'}
                    </button>
                </div>
            </form>

            {/* ERROR MESSAGE */}
            {error && (
                <div className={`rounded-2xl p-4 flex items-center gap-3 ${theme.errorBg} ${theme.errorText} animate-in fade-in slide-in-from-top-2`}>
                    <AlertTriangle size={20} />
                    <span className="text-sm font-medium">{error}</span>
                </div>
            )}

            {/* RESULTS */}
            {data && !error && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    
                    {/* HERO IP CARD */}
                    <div className="p-6 md:p-8 rounded-3xl text-center relative overflow-hidden group" style={panelStyle}>
                         <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${isDark ? 'from-black via-white/50 to-black' : 'from-[#F5A6B9] via-purple-500 to-pink-500'} opacity-80`} />
                         <p className={`text-sm font-bold uppercase tracking-widest ${theme.textSecondary} mb-2`}>IP Address Info</p>
                         <h2 className={`text-4xl md:text-5xl font-mono font-bold ${theme.textHighlight} mb-4 tracking-tight select-all`}>
                            {data.ip}
                         </h2>
                         <div className="flex flex-wrap justify-center gap-2">
                             {data.version && <span className={`px-3 py-1 rounded-full text-xs font-mono border ${theme.border} ${theme.bgInput} ${theme.textSecondary}`}>{data.version}</span>}
                             {data.country_code && <span className={`px-3 py-1 rounded-full text-xs font-mono border ${theme.border} ${theme.bgInput} ${theme.textSecondary}`}>{data.country_code}</span>}
                         </div>
                    </div>

                    {/* DETAILS GRID */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <InfoCard 
                            icon={MapPin} 
                            label="Location" 
                            value={`${data.city || '-'}, ${data.region || '-'}`} 
                            subValue={data.country_name} 
                        />
                        <InfoCard 
                            icon={Server} 
                            label="ISP / Organization" 
                            value={data.org} 
                            subValue={data.asn} 
                        />
                        <InfoCard 
                            icon={Clock} 
                            label="Timezone" 
                            value={data.timezone} 
                            subValue={data.utc_offset} 
                        />
                        <InfoCard 
                            icon={Wifi} 
                            label="Network" 
                            value={data.network} 
                            subValue={data.ip} 
                        />
                        <InfoCard 
                            icon={Globe} 
                            label="Coordinates" 
                            value={`${data.latitude}, ${data.longitude}`} 
                            subValue="Lat, Long" 
                        />
                         <a 
                            href={`https://www.google.com/maps/search/?api=1&query=${data.latitude},${data.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`p-4 rounded-2xl border ${theme.border} ${theme.bgItem} flex items-center justify-center gap-2 transition-all group cursor-pointer ${theme.textSecondary} ${isDark ? 'hover:bg-black hover:text-white hover:border-white/30' : 'hover:bg-[#F5A6B9] hover:text-slate-900 hover:border-[#E0859D]'}`}
                        >
                           <ExternalLink size={20} />
                           <span className="font-bold">Open in Maps</span>
                        </a>
                    </div>

                    {/* RAW DATA EXPANDER */}
                    <div className="rounded-2xl overflow-hidden" style={panelStyle}>
                        <div className={`px-6 py-4 border-b ${theme.border} bg-white/5`}>
                            <h3 className={`text-sm font-bold uppercase tracking-wider ${theme.textSecondary}`}>Raw JSON Response</h3>
                        </div>
                        <div className={`p-6 ${theme.bgInput} overflow-x-auto custom-scrollbar`}>
                            <pre className={`text-xs font-mono leading-relaxed ${theme.textMain}`}>
                                {JSON.stringify(data, null, 2)}
                            </pre>
                        </div>
                    </div>

                </div>
            )}

            {!data && !loading && !error && (
                <div className="flex flex-col items-center justify-center py-20 opacity-50">
                    <Globe size={64} className="mb-4 text-slate-400" strokeWidth={1} />
                    <p className={`text-lg ${theme.textSecondary}`}>Enter an IP address or click Refresh to locate.</p>
                </div>
            )}
        </div>
      </main>
    </div>
  );
};

export default IpQuery;