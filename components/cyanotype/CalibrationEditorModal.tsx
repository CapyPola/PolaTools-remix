import React, { useState, useMemo, useRef } from 'react';
import { X, Undo2, RotateCcw, AlertTriangle, Check, Crosshair } from 'lucide-react';
import {
  CORNER_INDICES,
  CyanotypeProfile,
  EditGroup,
  homographyFrom4Pts,
  isotonic,
  measureTargetFromHomography,
  PATCH_COORDS,
  SampleEdits,
} from '../../utils/cyanotype/core';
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

interface PointEditorModalProps {
  profile: CyanotypeProfile;
  isDark: boolean;
  onClose: () => void;
  onApply: (next: CyanotypeProfile) => void;
}

export const PointEditorModal: React.FC<PointEditorModalProps> = ({
  profile,
  isDark,
  onClose,
  onApply,
}) => {
  const groups = useMemo<EditGroup[]>(() => {
    const list: EditGroup[] = [];
    if (!profile.coarse) list.push('main');
    if (profile.channels) list.push('C', 'M', 'Y', 'K');
    return list;
  }, [profile]);

  const [group, setGroup] = useState<EditGroup>(groups[0] || 'main');
  const [edits, setEdits] = useState<SampleEdits>(() => {
    const clone: SampleEdits = {};
    for (const [k, v] of Object.entries(profile.edits)) {
      if (v) clone[k as EditGroup] = { ...v };
    }
    return clone;
  });
  const [undoStack, setUndoStack] = useState<SampleEdits[]>([]);
  const [selectedKs, setSelectedKs] = useState<number[]>([]);
  const [thresholdPct, setThresholdPct] = useState(4.5);
  const [manualY, setManualY] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isMain = group === 'main';
  const step = isMain ? 1 : 5;
  const kAxis = useMemo(
    () => Array.from({ length: isMain ? 101 : 21 }, (_, i) => i * step),
    [isMain, step]
  );

  const channelIdx = ['C', 'M', 'Y', 'K'].indexOf(group);
  const rawSeries = useMemo(() => {
    if (isMain) return Array.from(profile.raw);
    return profile.channels ? profile.channels[channelIdx] : [];
  }, [isMain, profile, channelIdx]);

  const currentEdits = edits[group] || {};

  // Compute preview curve with current edits applied
  const { workSeries, fitSeries, badFlags, keptFlags } = useMemo(() => {
    const n = rawSeries.length;
    const work = rawSeries.slice();
    const kept = new Array<boolean>(n).fill(true);
    for (const [key, val] of Object.entries(currentEdits)) {
      const idx = Math.round(Number(key) / step);
      if (idx < 0 || idx >= n) continue;
      if (val === null) kept[idx] = false;
      else if (typeof val === 'number') work[idx] = val;
    }
    const goodIdx: number[] = [];
    const goodVal: number[] = [];
    for (let i = 0; i < n; i++) {
      if (kept[i]) {
        goodIdx.push(i);
        goodVal.push(work[i]);
      }
    }
    if (goodIdx.length >= 2) {
      for (let i = 0; i < n; i++) {
        if (kept[i]) continue;
        let lo = goodIdx[0];
        let hi = goodIdx[goodIdx.length - 1];
        for (const g of goodIdx) {
          if (g <= i) lo = g;
          if (g >= i && hi >= g) {
            hi = g;
            break;
          }
        }
        if (lo === hi) work[i] = work[lo];
        else work[i] = work[lo] + ((work[hi] - work[lo]) * (i - lo)) / (hi - lo);
      }
    }
    const fit = Array.from(isotonic(work));
    const span = Math.max(1e-5, fit[fit.length - 1] - fit[0]);
    const bad = work.map((v, i) => {
      const isEdited = currentEdits[String(i * step)] !== undefined && currentEdits[String(i * step)] !== null;
      const noiseV = isMain ? profile.noise[i] : 0;
      const dev = Math.max(Math.abs(fit[i] - v), noiseV);
      return kept[i] && !isEdited && dev > (thresholdPct / 100) * span;
    });
    return { workSeries: work, fitSeries: fit, badFlags: bad, keptFlags: kept };
  }, [rawSeries, currentEdits, step, isMain, profile.noise, thresholdPct]);

  const pushEdits = (next: SampleEdits) => {
    setUndoStack((prev) => [...prev.slice(-19), edits]);
    setEdits(next);
    setErrorMsg(null);
  };

  const toggleSelect = (k: number, multi: boolean) => {
    setSelectedKs((prev) => {
      if (multi) {
        return prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k];
      }
      return prev.length === 1 && prev[0] === k ? [] : [k];
    });
    const curVal = currentEdits[String(k)];
    if (typeof curVal === 'number') setManualY(curVal.toFixed(4));
    else {
      const idx = Math.round(k / step);
      setManualY(workSeries[idx]?.toFixed(4) || '');
    }
  };

  const selectSuspicious = () => {
    const list = kAxis.filter((_, i) => badFlags[i]);
    setSelectedKs(list);
  };

  const excludeSelected = () => {
    if (selectedKs.length === 0) return;
    const nextGroup = { ...currentEdits };
    for (const k of selectedKs) nextGroup[String(k)] = null;
    const remainCount = kAxis.filter((k) => nextGroup[String(k)] !== null).length;
    if (remainCount < 2) {
      setErrorMsg('每条曲线至少要保留两个有效采样点。');
      return;
    }
    pushEdits({ ...edits, [group]: nextGroup });
  };

  const restoreSelected = () => {
    if (selectedKs.length === 0) return;
    const nextGroup = { ...currentEdits };
    for (const k of selectedKs) delete nextGroup[String(k)];
    pushEdits({ ...edits, [group]: nextGroup });
  };

  const applyManualY = () => {
    if (selectedKs.length !== 1) return;
    const val = parseFloat(manualY);
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      setErrorMsg('请输入 0 到 1 之间的线性亮度 Y。');
      return;
    }
    const nextGroup = { ...currentEdits, [String(selectedKs[0])]: val };
    pushEdits({ ...edits, [group]: nextGroup });
  };

  const resetChannel = () => {
    const next = { ...edits };
    delete next[group];
    pushEdits(next);
    setSelectedKs([]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    setEdits(undoStack[undoStack.length - 1]);
    setUndoStack((prev) => prev.slice(0, -1));
  };

  const handleSave = () => {
    try {
      const updated = profile.revised({ edits });
      onApply(updated);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '应用修改失败。');
    }
  };

  // SVG plot geometry
  const svgW = 560;
  const svgH = 220;
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const toX = (k: number) => padL + (k / 100) * plotW;
  const toY = (y: number) => padT + (1 - Math.max(0, Math.min(1, y))) * plotH;

  const fitPath = kAxis
    .map((k, i) => `${i === 0 ? 'M' : 'L'} ${toX(k).toFixed(1)} ${toY(fitSeries[i]).toFixed(1)}`)
    .join(' ');

  const textMain = isDark ? 'text-white/90' : 'text-[#141416]';
  const textMuted = isDark ? 'text-white/50' : 'text-[#6c6c75]';
  const border = flatDividerClass(isDark);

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
        className={`w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border ${border} overflow-hidden shadow-2xl`}
      >
        <div className={`px-5 py-3.5 border-b ${border} flex items-center justify-between gap-3 shrink-0`}>
          <div>
            <h3 className={`text-sm font-semibold ${textMain}`}>数据修点 · 采样曲线编辑</h3>
            <p className={`text-[11px] ${textMuted}`}>
              点击色点选中（按住 Shift 多选），排除反光、划痕或涂布异常点后重新拟合。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${flatSecondaryBtnClass(isDark)}`}
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {groups.length > 1 && (
            <LiquidSegmented<EditGroup>
              isDark={isDark}
              size="xs"
              value={group}
              onChange={(val) => {
                setGroup(val);
                setSelectedKs([]);
              }}
              options={groups.map((g) => ({
                value: g,
                label: g === 'main' ? '单黑 K101' : `${g} 通道`,
              }))}
            />
          )}

          {/* SVG Curve Plot */}
          <div className={`rounded-[12px] p-2.5 ${flatSurfaceClass(isDark)}`}>
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto block select-none">
              {[0, 0.25, 0.5, 0.75, 1].map((yv) => (
                <g key={yv}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={toY(yv)}
                    y2={toY(yv)}
                    stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 6}
                    y={toY(yv) + 3}
                    fontSize={9}
                    textAnchor="end"
                    fill={isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)'}
                  >
                    {yv.toFixed(2)}
                  </text>
                </g>
              ))}
              {[0, 25, 50, 75, 100].map((kv) => (
                <text
                  key={kv}
                  x={toX(kv)}
                  y={svgH - 7}
                  fontSize={9}
                  textAnchor="middle"
                  fill={isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)'}
                >
                  {kv}%
                </text>
              ))}
              <path
                d={fitPath}
                fill="none"
                stroke={isDark ? '#60a5fa' : '#1467af'}
                strokeWidth={2}
              />
              {kAxis.map((k, i) => {
                const cx = toX(k);
                const cy = toY(workSeries[i]);
                const isExcluded = !keptFlags[i];
                const isEdited =
                  currentEdits[String(k)] !== undefined && currentEdits[String(k)] !== null;
                const isBad = badFlags[i];
                const isSel = selectedKs.includes(k);
                const fill = isExcluded
                  ? '#ef4444'
                  : isEdited
                    ? '#10b981'
                    : isBad
                      ? '#f59e0b'
                      : isDark
                        ? '#e5e7eb'
                        : '#102f4c';
                return (
                  <g
                    key={k}
                    className="cursor-pointer"
                    onClick={(e) => toggleSelect(k, e.shiftKey || e.metaKey || e.ctrlKey)}
                  >
                    <circle cx={cx} cy={cy} r={8} fill="transparent" />
                    {isSel && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={6.5}
                        fill="none"
                        stroke={isDark ? '#ffffff' : '#141416'}
                        strokeWidth={1.6}
                      />
                    )}
                    {isExcluded ? (
                      <g stroke="#ef4444" strokeWidth={1.8}>
                        <line x1={cx - 3} y1={cy - 3} x2={cx + 3} y2={cy + 3} />
                        <line x1={cx + 3} y1={cy - 3} x2={cx - 3} y2={cy + 3} />
                      </g>
                    ) : (
                      <circle cx={cx} cy={cy} r={isSel || isBad || isEdited ? 3.5 : 2.3} fill={fill} />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Controls */}
          <div className={`rounded-[12px] p-3.5 ${flatSurfaceClass(isDark)} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`text-[11px] ${textMuted}`}>可疑点偏差阈值</span>
                <span className={`text-[11px] font-mono ${textMain}`}>{thresholdPct.toFixed(1)}%</span>
              </div>
              <button
                type="button"
                onClick={selectSuspicious}
                className={`h-7 px-2.5 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
              >
                <AlertTriangle size={12} />
                <span>选中可疑点 ({badFlags.filter(Boolean).length})</span>
              </button>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              step={0.5}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(parseFloat(e.target.value))}
              className={flatSliderClass(isDark)}
            />

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                disabled={selectedKs.length === 0}
                onClick={excludeSelected}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium disabled:opacity-40 ${flatSecondaryBtnClass(isDark)}`}
              >
                排除所选 ({selectedKs.length})
              </button>
              <button
                type="button"
                disabled={selectedKs.length === 0}
                onClick={restoreSelected}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium disabled:opacity-40 ${flatSecondaryBtnClass(isDark)}`}
              >
                恢复原值
              </button>
              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40 ${flatSecondaryBtnClass(isDark)}`}
              >
                <Undo2 size={12} />
                <span>撤销</span>
              </button>
              <button
                type="button"
                onClick={resetChannel}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 ${flatSecondaryBtnClass(isDark)}`}
              >
                <RotateCcw size={12} />
                <span>重置通道</span>
              </button>
            </div>

            {selectedKs.length === 1 && (
              <div className={`flex items-center gap-2 pt-2 border-t ${border}`}>
                <span className={`text-[11px] shrink-0 ${textMuted}`}>
                  K{selectedKs[0]} 手动亮度 Y (0–1)
                </span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  max="1"
                  value={manualY}
                  onChange={(e) => setManualY(e.target.value)}
                  className={`flex-1 h-8 px-2.5 rounded-[7px] text-xs font-mono border ${border} bg-transparent ${textMain}`}
                />
                <button
                  type="button"
                  onClick={applyManualY}
                  className={`h-8 px-3 rounded-[7px] text-xs font-medium ${flatPrimaryBtnClass(isDark)}`}
                >
                  应用数值
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-red-400 px-1">{errorMsg}</p>
          )}
        </div>

        <div className={`px-5 py-3 border-t ${border} flex items-center justify-end gap-2 shrink-0`}>
          <button
            type="button"
            onClick={onClose}
            className={`h-8 px-3.5 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className={`h-8 px-4 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 ${flatPrimaryBtnClass(isDark)}`}
          >
            <Check size={13} />
            <span>应用修改</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ManualLocatorModalProps {
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
  filename: string;
  isDark: boolean;
  onClose: () => void;
  onCalibrated: (profile: CyanotypeProfile, filename: string) => void;
}

const CORNER_LABELS = ['K100%（左上）', 'K91%（右上）', 'K10%（左下）', 'K1%（右下）'];

export const ManualLocatorModal: React.FC<ManualLocatorModalProps> = ({
  imageDataUrl,
  imageWidth,
  imageHeight,
  filename,
  isDark,
  onClose,
  onCalibrated,
}) => {
  const [pts, setPts] = useState<[number, number][]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const handleImgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (pts.length >= 4 || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * imageWidth;
    const y = ((e.clientY - rect.top) / rect.height) * imageHeight;
    setPts((prev) => [...prev, [x, y]]);
    setErrorMsg(null);
  };

  const handleConfirm = async () => {
    if (pts.length !== 4) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const img = new Image();
      img.src = imageDataUrl;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('扫描图读取失败。'));
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height);

      const srcCorners = CORNER_INDICES.map((i) => PATCH_COORDS[i]);
      const H = homographyFrom4Pts(srcCorners, pts);
      const { profile } = measureTargetFromHomography(data, H);
      profile.source = filename;
      profile.manual = true;
      onCalibrated(profile, filename);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '定位采样失败，请重新点击四个角块中心。');
    } finally {
      setIsBusy(false);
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
        className={`w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border ${border} overflow-hidden shadow-2xl`}
      >
        <div className={`px-5 py-3.5 border-b ${border} flex items-center justify-between gap-3 shrink-0`}>
          <div>
            <h3 className={`text-sm font-semibold ${textMain} flex items-center gap-1.5`}>
              <Crosshair size={14} />
              <span>手动四角定位 · {filename}</span>
            </h3>
            <p className={`text-[11px] ${textMuted}`}>
              {pts.length < 4
                ? `请依次点击色块中心：${CORNER_LABELS[pts.length]}（${pts.length}/4）`
                : '已完成四角定位，点击「测量并载入校准」。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${flatSecondaryBtnClass(isDark)}`}
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center bg-black/20">
          <div className="relative inline-block cursor-crosshair select-none" onClick={handleImgClick}>
            <img
              ref={imgRef}
              src={imageDataUrl}
              alt="待定位色靶"
              draggable={false}
              className="max-w-full max-h-[62vh] block rounded-[4px]"
            />
            {pts.map(([px, py], i) => (
              <div
                key={i}
                style={{
                  left: `${(px / imageWidth) * 100}%`,
                  top: `${(py / imageHeight) * 100}%`,
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              >
                <div className="w-5 h-5 rounded-full border-2 border-amber-400 bg-black/30 flex items-center justify-center text-[9px] font-bold text-white">
                  {i + 1}
                </div>
              </div>
            ))}
          </div>
        </div>

        {errorMsg && <p className="px-5 py-2 text-xs text-red-400">{errorMsg}</p>}

        <div className={`px-5 py-3 border-t ${border} flex items-center justify-between gap-2 shrink-0`}>
          <button
            type="button"
            onClick={() => setPts((p) => p.slice(0, -1))}
            disabled={pts.length === 0}
            className={`h-8 px-3 rounded-[8px] text-xs font-medium disabled:opacity-40 ${flatSecondaryBtnClass(isDark)}`}
          >
            撤回上一点
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`h-8 px-3.5 rounded-[8px] text-xs font-medium ${flatSecondaryBtnClass(isDark)}`}
            >
              取消
            </button>
            <button
              type="button"
              disabled={pts.length !== 4 || isBusy}
              onClick={handleConfirm}
              className={`h-8 px-4 rounded-[8px] text-xs font-medium disabled:opacity-40 ${flatPrimaryBtnClass(isDark)}`}
            >
              {isBusy ? '采样中…' : '测量并载入校准'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
