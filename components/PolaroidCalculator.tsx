
import React, { useState } from 'react';
import { ArrowLeft, Camera, Calendar, Calculator, Info, AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import { glassPreviewStyle, glassHeaderStyle, flatInputClass, flatPrimaryBtnClass, flatSurfaceClass, flatDividerClass } from '../utils/glassTheme';

import { useCachedState } from '../utils/toolCache';

interface PolaroidCalculatorProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface DecodedInfo {
  modelType: string;
  shutterType: string;
  productionDate: string; // YYYY-MM-DD
  details: string[];
  is690Numeric?: boolean;
}

const PolaroidCalculator: React.FC<PolaroidCalculatorProps> = ({ onBack, isDark, embedded = false }) => {
  const [serial, setSerial] = useCachedState<string>('polaroid_calc:serial', '');
  const [result, setResult] = useState<DecodedInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  // Theme Constants — unified flat VinylCard palette
  const theme = {
    textMain: isDark ? 'text-white/80' : 'text-[#3a3a40]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textSecondary: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    border: flatDividerClass(isDark),
    btnBg: isDark ? 'bg-white/[0.08] hover:bg-white/[0.14]' : 'bg-black/[0.055] hover:bg-black/[0.095]',
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    errorBg: isDark ? 'bg-red-500/12' : 'bg-red-500/[0.08]',
    errorText: isDark ? 'text-red-300' : 'text-red-600',
  };

  const calculate = () => {
    setError(null);
    // Force unmount of result to trigger animation on remount
    setResult(null);
    setIsCalculating(true);

    // Short timeout to ensure state clears and animation plays
    setTimeout(() => {
        setIsCalculating(false);
        let sn = serial.trim().toUpperCase();

        if (!sn) {
          setError('请输入序列号');
          return;
        }

        // Normalization for Standard/680
        let normalizedSn = sn;
        if (sn.length === 10) {
          normalizedSn = '0' + sn;
        }

        if (normalizedSn.length !== 11) {
           setError('序列号长度应为 10 或 11 位');
           return;
        }

        const c1 = normalizedSn.charAt(1);
        const isStandardFormat = /^[A-HJ-M]$/.test(c1); // Check if 2nd char is A-H or J-M (Skip I)

        if (isStandardFormat) {
            parseStandardOr680(normalizedSn);
        } else {
            // Try parsing as SLR 690 Numeric Format
            if (/^\d{3}/.test(normalizedSn)) {
                parse690Numeric(normalizedSn);
            } else {
                setError('无法识别的序列号格式。请检查输入。');
            }
        }
    }, 100);
  };

  const parse690Numeric = (sn: string) => {
      const monthStr = sn.substring(0, 2);
      const yearDigit = sn.substring(2, 3);
      
      const month = parseInt(monthStr, 10);
      const yearVal = parseInt(yearDigit, 10);

      if (isNaN(month) || isNaN(yearVal) || month < 1 || month > 12) {
          setError('SLR 690 格式解析失败：无效的月份');
          return;
      }

      const year = 1990 + yearVal; 

      setResult({
          modelType: 'SLR 690',
          shutterType: 'SLR 690 系统',
          productionDate: `${year}年 ${month}月 · 具体日期未知`,
          details: ['按补充算法计算：前两位为月份，第三位为年份'],
          is690Numeric: true
      });
  };

  const parseStandardOr680 = (sn: string) => {
      const c0 = sn.charAt(0);
      const c1 = sn.charAt(1);
      const c2 = sn.charAt(2);
      const c3 = sn.charAt(3);
      const c9 = sn.charAt(9);
      const c10 = sn.charAt(10);

      // 1. Parse Type
      let typeDesc = '';
      let shutterDesc = '';
      let is680 = false;
      let is690Standard = false;

      switch(c0) {
          case '0': shutterDesc = '混合快门'; break;
          case '1': shutterDesc = 'Delta 混合快门'; break;
          case '2': shutterDesc = '第六代闪光抑制快门'; break;
          case '3': shutterDesc = 'Alpha 2 电路与 Alpha 对焦轮'; break;
          case '4': shutterDesc = 'Alpha 2 电路与混合对焦轮'; break;
          case '5': shutterDesc = 'Alpha 2 电路与 Alpha K 型对焦轮'; break;
          case '6': shutterDesc = 'Alpha 2 电路与电镀塑料机身'; break;
          case '7': 
          case '8': 
              shutterDesc = 'SLR 680 系统'; 
              typeDesc = 'SLR 680';
              is680 = true;
              break;
          case '9': 
              shutterDesc = 'SLR 690 系统'; 
              typeDesc = 'SLR 690';
              is690Standard = true;
              break;
          default: shutterDesc = '未知快门类型';
      }

      // 2. Parse Model (c3) - Only for non-680/690
      if (!is680 && !is690Standard) {
          switch(c3) {
              case '0': typeDesc = 'Original'; break;
              case '1': typeDesc = 'Original 或 Alpha 1'; break;
              case '2': typeDesc = 'Alpha SE、Alpha 2 或 Model 2'; break;
              case '3': typeDesc = 'Model 3'; break;
              case '4': typeDesc = '声纳对焦机型'; break;
              default: typeDesc = `未知机型 ${c3}`;
          }
      }

      // 3. Parse Month (c1)
      const monthMap: Record<string, number> = {
          'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8,
          'J': 9, 'K': 10, 'L': 11, 'M': 12
      };
      const month = monthMap[c1];
      if (!month) {
          setError(`无效的月份代码 ${c1}，序列号规则中跳过字母 I`);
          return;
      }

      // 4. Parse Year (c2)
      let year = 0;
      const c2Num = parseInt(c2, 10);
      if (isNaN(c2Num)) {
          setError('年份代码无效');
          return;
      }

      if (is680) {
          year = 1980 + c2Num;
      } else if (is690Standard) {
          year = 1990 + c2Num; 
      } else {
          if (c2Num >= 2 && c2Num <= 9) {
              year = 1970 + c2Num;
          } else if (c2Num === 0) {
              year = 1980;
          } else if (c2Num === 1) {
              year = 1981;
          }
      }

      // 5. Parse Day (c9, c10)
      const A = parseInt(c9, 10);
      const B = parseInt(c10, 10);
      
      if (isNaN(A) || isNaN(B)) {
          setError('末两位日期校验位无效');
          return;
      }

      const xMap: Record<number, number> = {
          0:0, 1:4, 2:7, 3:10, 4:14, 5:17, 6:20, 7:24, 8:27, 9:30
      };
      const X = xMap[A];
      const Y = Math.ceil(B / 3);
      const day = X + Y;

      if (day > 31) {
          setError(`计算出的日期异常: ${day}日`);
          return;
      }

      setResult({
          modelType: typeDesc,
          shutterType: shutterDesc,
          productionDate: `${year}年 ${month}月 ${day}日`,
          details: [
              `序列号归一化: ${sn}`,
              `第一位 [${c0}]: ${shutterDesc}`,
              `第二位 [${c1}]: ${month}月`,
              `第三位 [${c2}]: ${year}年`,
              `第四位 [${c3}]: ${is680 || is690Standard ? 'N/A' : `机型代码 ${c3}`}`,
              `末两位 [${c9}${c10}]: 计算得出 ${day}日`
          ]
      });
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
      <style>{`
        @keyframes resultPopUp {
           0% { opacity: 0; transform: translateY(20px) scale(0.98); }
           100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .result-enter {
           animation: resultPopUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* HEADER */}
      <header className={`relative z-20 h-16 flex items-center justify-between px-3 md:px-8 shrink-0 ${embedded ? 'lg:hidden' : ''}`} 
        style={glassHeaderStyle(isDark)}>
          <div className="flex items-center gap-2 md:gap-4">
              <button 
                onClick={onBack} 
                className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${theme.btnBg} border ${theme.border} flex items-center justify-center transition-colors group shadow-sm`}
              >
                  <ArrowLeft className={`w-4 h-4 md:w-5 md:h-5 ${theme.textMain} group-hover:-translate-x-0.5 transition-transform`} />
              </button>
              <h1 className={`text-sm md:text-xl font-bold tracking-tight ${theme.textHighlight} flex items-center gap-2 md:gap-3`}>
                 <div className={`p-1.5 md:p-2 rounded-xl border shadow-sm flex items-center justify-center ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-black/5 border-black/5 text-slate-900'}`}>
                   <Calendar className="w-4 h-4 md:w-5 md:h-5" />
                 </div>
                 <span className="whitespace-nowrap">宝丽来生日计算器</span>
              </h1>
          </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto px-4 md:px-10 py-8 md:py-12 custom-scrollbar relative" style={glassPreviewStyle(isDark)}>
        <div className="max-w-2xl mx-auto space-y-8 animate-in fade-in duration-300">
            
            {/* INPUT SECTION — sits directly on module background (no extra nested card box) */}
            <div className={`${theme.textMain}`}>
               <div className="flex flex-col gap-2.5">
                  <label className={`block text-xs font-bold ${theme.textSecondary}`}>
                     序列号
                  </label>
                  
                  <div className="flex gap-2.5 items-stretch">
                      <div className="relative group flex-1">
                         <input 
                            type="text" 
                            value={serial}
                            onChange={(e) => setSerial(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && calculate()}
                            placeholder="示例：5K021529558"
                            className={`w-full h-11 pl-10 pr-4 rounded-[10px] ${theme.bgInput} font-mono text-[15px] uppercase`}
                         />
                         <div className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${theme.textSecondary} pointer-events-none`}>
                            <Search size={16} strokeWidth={1.75} />
                         </div>
                      </div>

                      <button 
                          type="button"
                          onClick={calculate}
                          disabled={isCalculating}
                          className={`px-6 h-11 rounded-[10px] ${theme.primaryBtnBg} font-semibold text-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-50`}
                       >
                          <Calculator size={15} strokeWidth={1.75} className={isCalculating ? "animate-pulse" : ""} /> 
                          <span>{isCalculating ? '...' : '计算'}</span>
                       </button>
                   </div>
                   
                  <p className={`text-xs ${theme.textSecondary}`}>
                     支持 SX-70、Sonar、SLR 680/690，支持 10 位或 11 位序列号。
                  </p>
               </div>

               {error && (
                  <div className={`mt-4 p-3.5 rounded-[10px] ${theme.errorBg} ${theme.errorText} flex items-center gap-2.5 text-sm font-medium animate-in fade-in slide-in-from-top-2`}>
                     <AlertTriangle size={16} strokeWidth={1.75} />
                     {error}
                  </div>
               )}
            </div>

            {/* RESULT SECTION */}
            {result && (
               <div className={`border-t ${theme.border} pt-8 result-enter ${theme.textMain} space-y-6`}>
                  {/* Result Summary */}
                  <div className="flex flex-col gap-5">
                     <div className="min-w-0">
                        <div className={`text-xs font-bold ${theme.textSecondary} mb-1.5`}>
                           机型
                        </div>
                        <h2 className={`text-2xl md:text-3xl font-bold ${theme.textHighlight} whitespace-normal break-words leading-snug`}>{result.modelType}</h2>
                     </div>
                     <div className="min-w-0">
                        <div className={`text-xs font-bold ${theme.textSecondary} mb-1.5`}>
                           生产日期
                        </div>
                        <h2 className={`text-2xl md:text-3xl font-bold ${theme.textHighlight} font-mono whitespace-normal break-words leading-snug`}>{result.productionDate}</h2>
                     </div>
                  </div>

                  {/* Details List */}
                  <div className="space-y-2.5">
                     <h3 className={`text-xs font-bold ${theme.textSecondary}`}>
                        详细解读
                     </h3>
                     
                     <div className="grid gap-1.5">
                        {result.details.map((detail, idx) => (
                           <div key={idx} className={`px-3.5 py-2.5 rounded-[10px] ${theme.bgItem} flex items-center gap-2.5 text-sm`}>
                              <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isDark ? 'bg-white/60' : 'bg-[#141416]/50'}`} />
                              <span>{detail}</span>
                           </div>
                        ))}
                     </div>
                     
                     <div className={`mt-4 p-3.5 rounded-[10px] ${theme.bgItem} text-xs ${theme.textSecondary} leading-relaxed`}>
                         <p className="font-bold mb-1">小知识</p>
                         {result.is690Numeric 
                           ? "SLR 690 的数字序列号格式采用特殊算法：前两位代表月份，第三位代表 1990 至 1999 年份。"
                           : "序列号的第一位决定了快门与电路类型，第二、三位决定生产年月，最后两位通过专用换算公式得出具体日期。"
                         }
                     </div>
                  </div>
               </div>
            )}
        </div>
      </main>
    </div>
  );
};

export default PolaroidCalculator;
