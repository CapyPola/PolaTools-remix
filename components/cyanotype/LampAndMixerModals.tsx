import React, { useState, useEffect, useRef } from 'react';
import { X, Download, Sparkles, Loader2, FileDown, BookOpen } from 'lucide-react';
import { buildLampMap, CyanotypeProfile } from '../../utils/cyanotype/core';
import { generateMixedTrialPdf } from '../../utils/cyanotype/mixed';
import { triggerBlobDownload } from '../../utils/cyanotype/pdfWriter';
import {
  flatDividerClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatSliderClass,
  flatSurfaceClass,
  glassFullscreenBackdropStyle,
  glassPanelStyle,
} from '../../utils/glassTheme';
import { LiquidSegmented } from '../LiquidSegmented';
import { GlassSwitch } from '../GlassSwitch';

interface LampModalProps {
  profile: CyanotypeProfile;
  isDark: boolean;
  onClose: () => void;
  onApply: (strength: number, turn: number, radial: boolean) => void;
}

export const LampModal: React.FC<LampModalProps> = ({ profile, isDark, onClose, onApply }) => {
  const [strength, setStrength] = useState(profile.strength);
  const [turn, setTurn] = useState(profile.turn);
  const [radial, setRadial] = useState(profile.radial || !profile.valid);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const W = 240;
    const H = 170;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const map = buildLampMap(profile, W, H, turn === -1 ? 0 : turn, radial);
    const img = ctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const t = Math.max(0, Math.min(1, (map[i] - 0.72) / 0.62));
      const o = i * 4;
      // Deeper blue = stronger UV irradiance
      img.data[o] = Math.round(238 - t * 224);
      img.data[o + 1] = Math.round(244 - t * 188);
      img.data[o + 2] = Math.round(250 - t * 116);
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [profile, turn, radial]);

  const border = flatDividerClass(isDark);
  const textMain = isDark ? 'text-white/90' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';

  return (
    <div
      data-mobile-ignore-scroll="true"
      style={glassFullscreenBackdropStyle(isDark)}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        style={glassPanelStyle(isDark)}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border ${border} overflow-hidden shadow-2xl flex flex-col`}
      >
        <div className={`px-5 py-3.5 border-b ${border} flex items-center justify-between`}>
          <h3 className={`text-sm font-semibold ${textMain}`}>晒相灯均匀度补正</h3>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${flatSecondaryBtnClass(isDark)}`}
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className={`text-[11px] leading-relaxed ${textMuted}`}>
            紫外灯通常「中间亮、四周暗」，会导致成片中间过曝发深。开启补正后，软件会自动把负片中间区域画得更密，让整张晒出来更均匀。
          </p>
          <div className={`rounded-[12px] p-3 ${flatSurfaceClass(isDark)} flex flex-col items-center gap-2`}>
            <canvas ref={canvasRef} className="w-full max-w-[260px] h-auto rounded-[6px]" />
            <span className={`text-[10px] ${textMuted}`}>
              深蓝代表紫外曝光更强，对应位置会在负片上增加遮光量
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className={`text-xs font-medium ${textMain}`}>径向中心灯模型</div>
              <div className={`text-[10px] ${textMuted}`}>
                {profile.valid ? '关闭时使用行间底蓝实测曲面' : '当前无有效间隙数据，默认使用径向模型'}
              </div>
            </div>
            <GlassSwitch
              checked={radial}
              disabled={!profile.valid}
              onChange={setRadial}
              isDark={isDark}
              ariaLabel="径向中心灯模型"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px]">
              <span className={textMuted}>补正强度</span>
              <span className={`font-mono ${textMain}`}>
                {strength}%{profile.autoStrength ? `（建议 ${profile.autoStrength}%）` : ''}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={strength}
              onChange={(e) => setStrength(Number(e.target.value))}
              className={flatSliderClass(isDark)}
            />
          </div>

          <div className="space-y-1.5">
            <span className={`text-[11px] ${textMuted}`}>灯分布方向</span>
            <LiquidSegmented<string>
              isDark={isDark}
              size="xs"
              value={String(turn)}
              onChange={(v) => setTurn(Number(v))}
              options={[
                { value: '-1', label: '自动' },
                { value: '0', label: '0°' },
                { value: '90', label: '90°' },
                { value: '180', label: '180°' },
                { value: '270', label: '270°' },
              ]}
            />
          </div>
        </div>

        <div className={`px-5 py-3 border-t ${border} flex items-center justify-end gap-2`}>
          <button
            type="button"
            onClick={onClose}
            className={`h-8 px-3.5 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(strength, turn, radial);
              onClose();
            }}
            className={`h-8 px-4 rounded-[8px] text-xs font-medium ${flatPrimaryBtnClass(isDark)}`}
          >
            应用补正
          </button>
        </div>
      </div>
    </div>
  );
};

interface CmykMixerModalProps {
  profile: CyanotypeProfile;
  isDark: boolean;
  onClose: () => void;
  onApplyRecipe: (recipe: number[] | null) => void;
}

export const CmykMixerModal: React.FC<CmykMixerModalProps> = ({
  profile,
  isDark,
  onClose,
  onApplyRecipe,
}) => {
  const rec = profile.channels ? profile.recommend() : [25, 25, 35, 100];
  const [c, setC] = useState(profile.recipe ? profile.recipe[0] : rec[0]);
  const [m, setM] = useState(profile.recipe ? profile.recipe[1] : rec[1]);
  const [y, setY] = useState(profile.recipe ? profile.recipe[2] : rec[2]);
  const [isGenPdf, setIsGenPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const total = c + m + y + 100;
  const overLimit = total > 300 || total <= 100;

  const handleDownloadTrialPdf = async () => {
    if (overLimit) return;
    setIsGenPdf(true);
    setErrorMsg(null);
    try {
      const pdfBlob = await generateMixedTrialPdf([c, m, y, 100]);
      triggerBlobDownload(pdfBlob, `CMYK-Trial-C${c}-M${m}-Y${y}-K100.pdf`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成混合色靶失败。');
    } finally {
      setIsGenPdf(false);
    }
  };

  const border = flatDividerClass(isDark);
  const textMain = isDark ? 'text-white/90' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';

  return (
    <div
      data-mobile-ignore-scroll="true"
      style={glassFullscreenBackdropStyle(isDark)}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        style={glassPanelStyle(isDark)}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border ${border} overflow-hidden shadow-2xl flex flex-col`}
      >
        <div className={`px-5 py-3.5 border-b ${border} flex items-center justify-between`}>
          <h3 className={`text-sm font-semibold ${textMain}`}>四色增密试配 · CMYK 混合</h3>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${flatSecondaryBtnClass(isDark)}`}
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className={`text-[11px] leading-relaxed ${textMuted}`}>
            如果单用黑墨（K）挡不住紫外线、成片留白不够白，可以叠加青/品红/黄（CMY）墨水一起阻光，先生成混合靶实晒验证效果。
          </p>
          <div className={`rounded-[12px] p-3.5 ${flatSurfaceClass(isDark)} flex items-center justify-between`}>
            <div>
              <div className={`text-xs font-medium ${textMain}`}>总墨量限制（≤ 300%）</div>
              <div className={`text-[10px] ${textMuted}`}>K 固定 100%，叠加 C/M/Y 提升紫外阻光密度</div>
            </div>
            <span className={`text-sm font-mono font-semibold ${overLimit ? 'text-red-400' : textMain}`}>
              {total}%
            </span>
          </div>

          {[
            { label: 'C 青色墨量', val: c, set: setC },
            { label: 'M 品红墨量', val: m, set: setM },
            { label: 'Y 黄色墨量', val: y, set: setY },
          ].map((item) => (
            <div key={item.label} className="space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className={textMuted}>{item.label}</span>
                <span className={`font-mono ${textMain}`}>{item.val}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={item.val}
                onChange={(e) => item.set(Number(e.target.value))}
                className={flatSliderClass(isDark)}
              />
            </div>
          ))}

          <div className="flex flex-wrap gap-2 pt-1">
            {profile.channels && (
              <button
                type="button"
                onClick={() => {
                  const r = profile.recommend();
                  setC(r[0]);
                  setM(r[1]);
                  setY(r[2]);
                }}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
              >
                <Sparkles size={12} />
                <span>填入推荐配方</span>
              </button>
            )}
            <button
              type="button"
              disabled={overLimit || isGenPdf}
              onClick={handleDownloadTrialPdf}
              className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 ${flatSecondaryBtnClass(isDark)}`}
            >
              {isGenPdf ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              <span>生成混合靶 PDF</span>
            </button>
          </div>

          {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
        </div>

        <div className={`px-5 py-3 border-t ${border} flex items-center justify-between gap-2`}>
          <button
            type="button"
            onClick={() => {
              onApplyRecipe(null);
              onClose();
            }}
            className={`h-8 px-3 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
          >
            恢复纯 K
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`h-8 px-3 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
            >
              取消
            </button>
            <button
              type="button"
              disabled={overLimit}
              onClick={() => {
                onApplyRecipe([c, m, y, 100]);
                onClose();
              }}
              className={`h-8 px-4 rounded-[8px] text-xs font-medium disabled:opacity-40 ${flatPrimaryBtnClass(isDark)}`}
            >
              应用试配
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const TARGET_FILES = [
  { name: '单黑 101 格色靶 (A5)', file: 'K-A5-1pct.pdf', desc: '1% 步进基础单黑密度校准' },
  { name: '四色色靶 (A5)', file: 'CMYK-A5-5pct.pdf', desc: '5% 步进 C/M/Y/K 四通道阻光测试' },
  { name: '四色＋单黑拼版 (A4)', file: 'CMYK-K-A4.pdf', desc: '同页合并 101 档 K 与四色条' },
  { name: '手机白场定位页 (A4)', file: 'A4-White-Field.pdf', desc: '无扫描仪时固定机位校正光照不均' },
  { name: '叠片校准靶 (A4)', file: 'Stack-K101-A4.pdf', desc: '2/3 片叠加校准与外框套准标记' },
];

export const TargetsGuideModal: React.FC<{ isDark: boolean; onClose: () => void }> = ({
  isDark,
  onClose,
}) => {
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const border = flatDividerClass(isDark);
  const textMain = isDark ? 'text-white/90' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';

  const handleDownloadTarget = async (file: string) => {
    setDownloadingFile(file);
    setDownloadError(null);
    try {
      const resp = await fetch(`/assets/cyanotype-targets/${file}`, { cache: 'no-store' });
      if (!resp.ok) {
        throw new Error(`下载失败（HTTP ${resp.status}）`);
      }
      const buf = await resp.arrayBuffer();
      const head = new Uint8Array(buf, 0, Math.min(5, buf.byteLength));
      const sig = String.fromCharCode(...head);
      if (!sig.startsWith('%PDF-')) {
        throw new Error('返回内容不是有效的 PDF 文件，请刷新页面后重试。');
      }
      const blob = new Blob([buf], { type: 'application/pdf' });
      triggerBlobDownload(blob, file);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : '下载色靶 PDF 失败，请重试。');
    } finally {
      setDownloadingFile(null);
    }
  };

  return (
    <div
      data-mobile-ignore-scroll="true"
      style={glassFullscreenBackdropStyle(isDark)}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        style={glassPanelStyle(isDark)}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border ${border} overflow-hidden shadow-2xl`}
      >
        <div className={`px-5 py-3.5 border-b ${border} flex items-center justify-between`}>
          <h3 className={`text-sm font-semibold ${textMain} flex items-center gap-1.5`}>
            <BookOpen size={14} />
            <span>校准色靶下载与通俗使用指南</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${flatSecondaryBtnClass(isDark)}`}
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className={`p-3.5 rounded-[10px] ${flatSurfaceClass(isDark)} space-y-1.5 text-[11px] leading-relaxed ${textMuted}`}>
            <p className={`font-semibold ${textMain}`}>这工具是干什么用的？</p>
            <p>
              蓝晒需要把照片打印成透明黑白「负片」再去晒太阳。但不同纸张、药水、打印机和紫外灯的显色曲线不一样，直接反相往往偏黑或没层次。这个工具通过「先晒一张标准色卡 → 扫描测光 → 自动反算负片曲线」，让成片层次还原得更准。
            </p>
            <p className="pt-0.5">
              如果只是先体验效果，不用打印色靶，直接用内置示例曲线上传照片就能预览和导出负片。
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className={`text-xs font-semibold ${textMain}`}>标准校准色靶（PDF）</span>
              <span className={`text-[10px] ${textMuted}`}>打印时务必选「100% 实际大小」</span>
            </div>
            {TARGET_FILES.map((t) => {
              const busy = downloadingFile === t.file;
              return (
                <button
                  key={t.file}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadTarget(t.file)}
                  className={`w-full text-left p-3 rounded-[10px] ${flatSurfaceClass(isDark)} flex items-center justify-between gap-3 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer`}
                >
                  <div className="min-w-0">
                    <div className={`text-xs font-medium ${textMain}`}>{t.name}</div>
                    <div className={`text-[10px] ${textMuted}`}>{t.desc}</div>
                  </div>
                  <span className={`h-7 px-2.5 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1 shrink-0 ${flatSecondaryBtnClass(isDark)}`}>
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <FileDown size={12} />}
                    <span>{busy ? '下载中' : '下载'}</span>
                  </span>
                </button>
              );
            })}
            {downloadError && (
              <p className="text-[11px] text-red-400 px-1">{downloadError}</p>
            )}
          </div>

          <div className={`p-3.5 rounded-[10px] ${flatSurfaceClass(isDark)} space-y-1.5 text-[11px] leading-relaxed ${textMuted}`}>
            <p className={`font-semibold ${textMain}`}>四步上手流程</p>
            <p>1. <span className={textMain}>打印并晒色靶：</span>下载「单黑 101 格色靶」，按 100% 大小打印在透明菲林上，正常涂药、曝光、水洗晾干。</p>
            <p>2. <span className={textMain}>扫描建档：</span>把晒好的蓝晒色卡扫描成图片，点「导入色靶」即可自动识别曲线（如有划痕/反光可用「数据修点」剔除），建议保存一份 JSON 以后复用。</p>
            <p>3. <span className={textMain}>上传原稿看效果：</span>切换「蓝晒估样」看成片模拟，「负片预览」看实际要打印的菲林效果；灯不均匀可开「灯补」，高光透不过紫外线可试「四色增密」或「叠片模式」。</p>
            <p>4. <span className={textMain}>导出打印：</span>首选「CMYK PDF」直接打印到菲林（打印时关闭色彩管理与自动缩放）；勾选「负片水平镜像」可让墨面贴纸晒版，减少重影。</p>
          </div>

          <p className={`text-[10px] leading-relaxed ${textMuted}`}>
            算法与色靶基于开源项目 frank19776/CyanotypeStudio（CC BY-SA 3.0）移植至浏览器端本地运行，所有图片与校准数据均不离开您的设备。
          </p>
        </div>
      </div>
    </div>
  );
};
