import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Upload,
  Download,
  Sparkles,
  Palette,
  History,
  Shuffle,
  RotateCcw,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize,
  X,
  Check,
  Grip,
  Loader2,
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassModalStyle,
  GLASS_FLOATING_BTN_CLASS,
  glassFullscreenBackdropStyle,
  FULLSCREEN_CLOSE_BTN_CLASS,
  fullscreenContentAnimClass,
  flatInputClass,
  flatSurfaceClass,
  flatSliderClass,
  flatPrimaryBtnClass,
  flatSecondaryBtnClass,
  flatDividerClass,
  UNIFIED_SETTINGS_WIDTH,
} from '../utils/glassTheme';
import { LiquidSegmented } from './LiquidSegmented';
import { GlassColorPicker } from './GlassColorPicker';
import { GlassSwitch } from './GlassSwitch';
import { CollapsibleSection } from './CollapsibleSection';

interface HalftonePrinterProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

interface InkPlate {
  name: string;
  hex: string;
  angle: number;
  offsetX: number;
  offsetY: number;
}

interface InkPalette {
  id: string;
  name: string;
  category: 'multi' | 'duo' | 'single' | 'custom';
  colors: string[];
  inks: InkPlate[];
  isCustom?: boolean;
}

interface PrintSettings {
  contrast: number;
  brightness: number;
  grainIntensity: number;
  dotSpacing: number;
  dotSize: number;
  globalAngle: number;
  misregistration: number;
  misregistrationAngle: number;
  independentShift: boolean;
  channelOffsets: Array<{ x: number; y: number }>;
  paperTextureIntensity: number;
  paperColor: string;
  paperColorIntensity: number;
  borderWidth: number;
  cornerRadius: number;
}

interface StyleRecipe {
  id: string;
  title: string;
  tag: string;
  description: string;
  paletteId: string;
  settings: Partial<PrintSettings>;
}

interface HistoryEntry {
  id: string;
  timestamp: number;
  title: string;
  previewThumbnail: string;
  sourceDataUrl: string;
  width: number;
  height: number;
}

const PANTONE_COLORS = [
  { code: 'PANTONE Black 6 C', name: '浓墨炭黑', hex: '#111215' },
  { code: 'PANTONE 286 C', name: '皇家正蓝', hex: '#0033a0' },
  { code: 'PANTONE 806 C', name: '荧光粉红', hex: '#ff2d7a' },
  { code: 'PANTONE 109 C', name: '纯正铭黄', hex: '#ffd100' },
  { code: 'PANTONE 320 C', name: '孔雀青碧', hex: '#009ea0' },
  { code: 'PANTONE Warm Red C', name: '热烈暖红', hex: '#f93822' },
  { code: 'PANTONE 354 C', name: '青翠鲜绿', hex: '#00b140' },
  { code: 'PANTONE 805 C', name: '荧光鲜橙', hex: '#ff5500' },
  { code: 'PANTONE 871 C', name: '复古金属金', hex: '#866d4b' },
  { code: 'PANTONE 299 C', name: '湖水天青', hex: '#00a3e0' },
  { code: 'PANTONE 178 C', name: '西柚珊瑚粉', hex: '#ff585d' },
  { code: 'PANTONE 2685 C', name: '深邃紫罗兰', hex: '#4c12a1' },
  { code: 'PANTONE 3415 C', name: '森林墨绿', hex: '#007749' },
  { code: 'PANTONE 7502 C', name: '复古金棕', hex: '#cbb282' },
  { code: 'PANTONE 2347 C', name: '绯红正红', hex: '#dc143c' },
  { code: 'PANTONE 548 C', name: '深沉藏青', hex: '#003946' },
];

const BUILTIN_PALETTES: InkPalette[] = [
  {
    id: 'riso-pop',
    name: '806 粉 · 109 黄 · 320 青碧',
    category: 'multi',
    colors: ['#ff2d7a', '#ffd100', '#009ea0'],
    inks: [
      { name: 'PANTONE 806 C (粉)', hex: '#ff2d7a', angle: 75, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 109 C (黄)', hex: '#ffd100', angle: 0, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 320 C (青碧)', hex: '#009ea0', angle: 15, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-cmy',
    name: '2347 绯红 · 109 铭黄 · 286 蓝',
    category: 'multi',
    colors: ['#dc143c', '#ffd100', '#0033a0'],
    inks: [
      { name: 'PANTONE 2347 C', hex: '#dc143c', angle: 75, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 109 C', hex: '#ffd100', angle: 0, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 286 C', hex: '#0033a0', angle: 15, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-acid',
    name: 'Warm Red · 354 绿 · 286 蓝',
    category: 'multi',
    colors: ['#f93822', '#00b140', '#0033a0'],
    inks: [
      { name: 'PANTONE Warm Red C', hex: '#f93822', angle: 75, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 354 C', hex: '#00b140', angle: 0, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 286 C', hex: '#0033a0', angle: 15, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-pink-cyan',
    name: '806 荧光粉 · 299 天青',
    category: 'duo',
    colors: ['#ff2d7a', '#00a3e0'],
    inks: [
      { name: 'PANTONE 806 C', hex: '#ff2d7a', angle: 45, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 299 C', hex: '#00a3e0', angle: 15, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-yellow-blue',
    name: '109 铭黄 · 548 藏青',
    category: 'duo',
    colors: ['#ffd100', '#003946'],
    inks: [
      { name: 'PANTONE 109 C', hex: '#ffd100', angle: 0, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 548 C', hex: '#003946', angle: 45, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-red-black',
    name: 'Warm Red 暖红 · Black 6 浓黑',
    category: 'duo',
    colors: ['#f93822', '#111215'],
    inks: [
      { name: 'PANTONE Warm Red C', hex: '#f93822', angle: 75, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE Black 6 C', hex: '#111215', angle: 45, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-gold-black',
    name: '871 金属金 · Black 6 浓黑',
    category: 'duo',
    colors: ['#866d4b', '#111215'],
    inks: [
      { name: 'PANTONE 871 C', hex: '#866d4b', angle: 15, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE Black 6 C', hex: '#111215', angle: 45, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-blue-orange',
    name: '286 蓝 · 805 荧光橙',
    category: 'duo',
    colors: ['#0033a0', '#ff5500'],
    inks: [
      { name: 'PANTONE 286 C', hex: '#0033a0', angle: 15, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 805 C', hex: '#ff5500', angle: 75, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'riso-duo-green-coral',
    name: '3415 墨绿 · 178 珊瑚粉',
    category: 'duo',
    colors: ['#007749', '#ff585d'],
    inks: [
      { name: 'PANTONE 3415 C', hex: '#007749', angle: 15, offsetX: 0, offsetY: 0 },
      { name: 'PANTONE 178 C', hex: '#ff585d', angle: 75, offsetX: 0, offsetY: 0 },
    ],
  },
  {
    id: 'pantone-black',
    name: 'Black 6 C 浓墨炭黑',
    category: 'single',
    colors: ['#111215'],
    inks: [{ name: 'PANTONE Black 6 C', hex: '#111215', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-blue-286',
    name: '286 C 皇家正蓝',
    category: 'single',
    colors: ['#0033a0'],
    inks: [{ name: 'PANTONE 286 C', hex: '#0033a0', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-warm-red',
    name: 'Warm Red C 暖红',
    category: 'single',
    colors: ['#f93822'],
    inks: [{ name: 'PANTONE Warm Red C', hex: '#f93822', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-green-3415',
    name: '3415 C 森林墨绿',
    category: 'single',
    colors: ['#007749'],
    inks: [{ name: 'PANTONE 3415 C', hex: '#007749', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-pink-806',
    name: '806 C 荧光粉红',
    category: 'single',
    colors: ['#ff2d7a'],
    inks: [{ name: 'PANTONE 806 C', hex: '#ff2d7a', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-ochre-7502',
    name: '7502 C 复古金棕',
    category: 'single',
    colors: ['#cbb282'],
    inks: [{ name: 'PANTONE 7502 C', hex: '#cbb282', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-teal-320',
    name: '320 C 孔雀青碧',
    category: 'single',
    colors: ['#009ea0'],
    inks: [{ name: 'PANTONE 320 C', hex: '#009ea0', angle: 45, offsetX: 0, offsetY: 0 }],
  },
  {
    id: 'pantone-violet-2685',
    name: '2685 C 深邃紫罗兰',
    category: 'single',
    colors: ['#4c12a1'],
    inks: [{ name: 'PANTONE 2685 C', hex: '#4c12a1', angle: 45, offsetX: 0, offsetY: 0 }],
  },
];

const DEFAULT_SETTINGS: PrintSettings = {
  contrast: 8,
  brightness: -2,
  grainIntensity: 16,
  dotSpacing: 2.5,
  dotSize: 1.15,
  globalAngle: 0,
  misregistration: 0,
  misregistrationAngle: 45,
  independentShift: false,
  channelOffsets: [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ],
  paperTextureIntensity: 55,
  paperColor: '#f7f2e7',
  paperColorIntensity: 50,
  borderWidth: 0,
  cornerRadius: 0,
};

const MASTER_RECIPES: StyleRecipe[] = [
  {
    id: 'recipe-mono-charcoal',
    title: '单色印刷 · 经典炭黑老报版',
    tag: '常用单色',
    description: '浓黑炭墨与象牙黄卡纸的纯粹组合，纯正版画木刻网点',
    paletteId: 'pantone-black',
    settings: {
      contrast: 22,
      brightness: 5,
      dotSpacing: 10,
      dotSize: 1.15,
      grainIntensity: 30,
      misregistration: 0,
      paperTextureIntensity: 55,
      paperColor: '#f7f2e7',
      borderWidth: 6,
    },
  },
  {
    id: 'recipe-mono-blue',
    title: '单色印刷 · 联邦深蓝孔版',
    tag: '常用单色',
    description: '深沉优雅的联邦蓝油墨，配合细密圆点与棉浆纸纹',
    paletteId: 'pantone-blue-286',
    settings: {
      contrast: 18,
      brightness: 8,
      dotSpacing: 8,
      dotSize: 1.1,
      grainIntensity: 25,
      misregistration: 0,
      paperTextureIntensity: 50,
      paperColor: '#f4efe4',
      borderWidth: 6,
    },
  },
  {
    id: 'recipe-mono-red',
    title: '单色印刷 · 绯红朱红海报',
    tag: '常用单色',
    description: '热烈张扬的正红网点，常用于复古宣传画与黑白摄影重染色',
    paletteId: 'pantone-warm-red',
    settings: {
      contrast: 20,
      brightness: 6,
      dotSpacing: 9,
      dotSize: 1.15,
      grainIntensity: 35,
      misregistration: 0,
      paperTextureIntensity: 55,
      paperColor: '#d6c4a8',
      borderWidth: 6,
    },
  },
  {
    id: 'recipe-lemon-original',
    title: '南国柠檬 · 三色孔版套印',
    tag: '经典三色',
    description: '荧光粉、明黄与青碧的三色经典叠印，伴随温润纸纹与自然套版微错位',
    paletteId: 'riso-pop',
    settings: {
      contrast: 15,
      brightness: 5,
      dotSpacing: 10,
      dotSize: 1.1,
      grainIntensity: 28,
      misregistration: 6,
      misregistrationAngle: 45,
      paperTextureIntensity: 55,
      paperColor: '#f7f2e7',
      borderWidth: 6,
    },
  },
  {
    id: 'recipe-pop-acid',
    title: '波普酸性 · 鲜活套印',
    tag: '高对比',
    description: '大红与鲜绿、钴蓝的激烈碰撞，搭配粗颗粒与明显错位',
    paletteId: 'riso-acid',
    settings: {
      contrast: 28,
      brightness: 0,
      dotSpacing: 14,
      dotSize: 1.3,
      grainIntensity: 45,
      misregistration: 10,
      misregistrationAngle: 120,
      paperTextureIntensity: 60,
      paperColor: '#f4efe4',
      borderWidth: 6,
    },
  },
  {
    id: 'recipe-duo-warm',
    title: '双色套印 · 森林绿西柚粉',
    tag: '清新版画',
    description: '深沉的森林绿与西柚粉的双色对撞，适合植物与静物写真',
    paletteId: 'riso-duo-green-coral',
    settings: {
      contrast: 12,
      brightness: 6,
      dotSpacing: 8,
      dotSize: 1.05,
      grainIntensity: 22,
      misregistration: 4,
      paperTextureIntensity: 45,
      paperColor: '#fcfaf5',
      borderWidth: 7,
    },
  },
];

const DEFAULT_SAMPLE_IMAGE = 'https://bu.dusays.com/2026/10/26/6adf6fffbb708.jpg';

const STORAGE_SETTINGS_KEY = 'polaprint_settings_v1';
const STORAGE_CUSTOM_PALETTES_KEY = 'polaprint_custom_palettes_v1';
const STORAGE_ACTIVE_PALETTE_KEY = 'polaprint_active_palette_id_v1';

// ---- WebGL Risograph Halftone Shader Engine ----
const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = (a_position + 1.0) * 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform vec2 u_resolution;
uniform vec4 u_imageRect;
uniform float u_dotSize;
uniform float u_dotSpacing;
uniform float u_globalAngle;
uniform float u_cornerRadius;
uniform float u_contrast;
uniform float u_brightness;
uniform float u_grain;
uniform int u_numInks;
uniform vec3 u_inkColors[4];
uniform float u_inkAngles[4];
uniform vec2 u_inkOffsets[4];
uniform vec3 u_paperColor;
uniform float u_paperIntensity;
uniform float u_paperColorIntensity;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 fragCoord = v_uv * u_resolution;
  vec2 imgOrigin = u_imageRect.xy;
  vec2 imgSize = u_imageRect.zw;
  vec2 halfImg = imgSize * 0.5;
  float cornerR = max(u_cornerRadius, 0.0);

  vec2 localPos = (fragCoord - imgOrigin) / imgSize;
  float normScale = 800.0;

  vec3 basePaper = mix(vec3(1.0), u_paperColor, u_paperColorIntensity * 0.01);
  vec3 outColor = basePaper;

  float baseNoise = hash(localPos * normScale * 0.85);
  outColor *= (1.0 - (baseNoise - 0.5) * 0.08 * u_paperIntensity);

  for (int i = 0; i < 4; i++) {
    if (i >= u_numInks) break;
    vec2 offset = u_inkOffsets[i];
    float angle = radians(u_inkAngles[i] + u_globalAngle);
    float cosA = cos(angle);
    float sinA = sin(angle);
    vec2 pShift = fragCoord - offset;
    vec2 pRot = vec2(
      pShift.x * cosA - pShift.y * sinA,
      pShift.x * sinA + pShift.y * cosA
    );
    float spacing = max(u_dotSpacing, 1.2);
    float plateCoverage = 0.0;

    for (int nx = -1; nx <= 1; nx++) {
      for (int ny = -1; ny <= 1; ny++) {
        vec2 cellIndex = floor(pRot / spacing) + vec2(float(nx), float(ny));
        vec2 cellCenterRot = (cellIndex + 0.5) * spacing;
        vec2 cellCenterCanvas = vec2(
          cellCenterRot.x * cosA + cellCenterRot.y * sinA,
          -cellCenterRot.x * sinA + cellCenterRot.y * cosA
        ) + offset;
        vec2 localCenter = cellCenterCanvas - imgOrigin - offset;
        if (localCenter.x < 0.0 || localCenter.x > imgSize.x ||
            localCenter.y < 0.0 || localCenter.y > imgSize.y) {
          continue;
        }
        if (cornerR > 0.0) {
          vec2 q = abs(localCenter - halfImg) - halfImg + vec2(cornerR);
          float distToCorner = cornerR - (length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0));
          if (distToCorner < 0.0) continue;
        }
        vec2 sampleUV = clamp(localCenter / imgSize, vec2(0.001), vec2(0.999));
        vec4 texColor = texture2D(u_image, sampleUV);
        if (texColor.a < 0.05) continue;

        vec3 rgb = texColor.rgb;
        float density = 0.0;
        vec3 inkCol = u_inkColors[i];
        vec3 inkAbs = clamp(vec3(1.0) - inkCol, 0.0, 1.0);
        float inkTotalAbs = max(inkAbs.r + inkAbs.g + inkAbs.b, 0.001);
        vec3 imgDarkness = clamp(vec3(1.0) - rgb, 0.0, 1.0);

        if (u_numInks == 1) {
          float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
          density = 1.0 - lum;
        } else {
          float inkSat = max(max(inkCol.r, inkCol.g), inkCol.b) - min(min(inkCol.r, inkCol.g), inkCol.b);
          bool isDarkKey = (inkSat < 0.12 && inkCol.r < 0.25 && inkCol.g < 0.25 && inkCol.b < 0.25);
          if (isDarkKey) {
            float kVal = min(imgDarkness.r, min(imgDarkness.g, imgDarkness.b));
            density = kVal * 1.15;
          } else {
            density = dot(imgDarkness, inkAbs) / inkTotalAbs;
          }
        }

        density = clamp((density - 0.5) * (1.0 + u_contrast * 1.5) + 0.5 - u_brightness * 0.5, 0.0, 1.0);
        density *= texColor.a;
        if (density <= 0.003) continue;

        vec2 delta = pRot - cellCenterRot;
        float dist = length(delta) / (spacing * 0.5);
        float radius = sqrt(density) * u_dotSize;
        vec2 cellLocalPos = (cellCenterCanvas - imgOrigin) / imgSize;
        float grainVal = (hash(cellLocalPos * normScale + float(i) * 37.1) - 0.5) * u_grain * 0.35;
        float effectiveDist = dist + grainVal;
        float edgeWidth = clamp(0.18 * (spacing / 10.0), 0.08, 0.25);
        float dotCoverage = smoothstep(radius + edgeWidth, radius - edgeWidth, effectiveDist);
        plateCoverage = max(plateCoverage, dotCoverage);
      }
    }

    if (plateCoverage > 0.0) {
      vec3 ink = u_inkColors[i];
      vec3 inkAbsorption = (vec3(1.0) - ink) * plateCoverage * 0.96;
      outColor = clamp(outColor - inkAbsorption * outColor, 0.0, 1.0);
    }
  }

  float microGrain = (hash(localPos * normScale * 1.6) - 0.5) * 0.05 * u_grain;
  outColor = clamp(outColor + vec3(microGrain), 0.0, 1.0);
  gl_FragColor = vec4(outColor, 1.0);
}
`;

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return [0.07, 0.07, 0.08];
  return [
    parseInt(full.substring(0, 2), 16) / 255,
    parseInt(full.substring(2, 4), 16) / 255,
    parseInt(full.substring(4, 6), 16) / 255,
  ];
}

class RisoWebGLEngine {
  gl: WebGLRenderingContext | null = null;
  program: WebGLProgram | null = null;
  texture: WebGLTexture | null = null;
  quadBuffer: WebGLBuffer | null = null;
  uniforms: Record<string, WebGLUniformLocation | null> = {};
  sourceImage: HTMLImageElement | null = null;

  init(canvas: HTMLCanvasElement): boolean {
    const gl = canvas.getContext('webgl', {
      preserveDrawingBuffer: true,
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
    });
    if (!gl) return false;
    this.gl = gl;
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return false;
    const program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    this.program = program;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    this.quadBuffer = buf;
    gl.useProgram(program);

    const names = [
      'u_image',
      'u_resolution',
      'u_imageRect',
      'u_dotSize',
      'u_dotSpacing',
      'u_globalAngle',
      'u_cornerRadius',
      'u_contrast',
      'u_brightness',
      'u_grain',
      'u_numInks',
      'u_paperColor',
      'u_paperIntensity',
      'u_paperColorIntensity',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(program, n);
    }
    for (let i = 0; i < 4; i++) {
      this.uniforms[`u_inkColors[${i}]`] = gl.getUniformLocation(program, `u_inkColors[${i}]`);
      this.uniforms[`u_inkAngles[${i}]`] = gl.getUniformLocation(program, `u_inkAngles[${i}]`);
      this.uniforms[`u_inkOffsets[${i}]`] = gl.getUniformLocation(program, `u_inkOffsets[${i}]`);
    }
    return true;
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    return shader;
  }

  setImage(img: HTMLImageElement) {
    this.sourceImage = img;
    if (!this.gl) return;
    const gl = this.gl;
    if (!this.texture) this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  render(
    canvas: HTMLCanvasElement,
    settings: PrintSettings,
    palette: InkPalette,
    scale = 1,
    targetW?: number,
    targetH?: number
  ) {
    if (!this.gl || !this.program || !this.sourceImage || !this.texture) return;
    const imgW = targetW || this.sourceImage.naturalWidth || this.sourceImage.width || 800;
    const imgH = targetH || this.sourceImage.naturalHeight || this.sourceImage.height || 1000;
    const spacing = Math.max(1.2, settings.dotSpacing * scale);
    const bleed = Math.round(Math.max(16, spacing * 2.5));
    const borderX = Math.round(imgW * ((settings.borderWidth || 0) / 100));
    const borderY = Math.round(imgH * ((settings.borderWidth || 0) / 100));
    const padX = bleed + borderX;
    const padY = bleed + borderY;
    const outW = imgW + padX * 2;
    const outH = imgH + padY * 2;

    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }

    const gl = this.gl;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    const posLoc = gl.getAttribLocation(this.program, 'a_position');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniforms.u_image, 0);
    gl.uniform2f(this.uniforms.u_resolution, canvas.width, canvas.height);
    gl.uniform4f(this.uniforms.u_imageRect, padX, padY, imgW, imgH);
    gl.uniform1f(this.uniforms.u_dotSize, settings.dotSize);
    gl.uniform1f(this.uniforms.u_dotSpacing, spacing);
    gl.uniform1f(this.uniforms.u_globalAngle, settings.globalAngle);
    gl.uniform1f(this.uniforms.u_cornerRadius, (settings.cornerRadius || 0) * scale);
    gl.uniform1f(this.uniforms.u_contrast, settings.contrast / 50);
    gl.uniform1f(this.uniforms.u_brightness, settings.brightness / 50);
    gl.uniform1f(this.uniforms.u_grain, settings.grainIntensity / 100);

    const numInks = Math.min(palette.inks.length, 4);
    gl.uniform1i(this.uniforms.u_numInks, numInks);

    for (let i = 0; i < numInks; i++) {
      const ink = palette.inks[i];
      const [r, g, b] = hexToRgbNorm(ink.hex);
      gl.uniform3f(this.uniforms[`u_inkColors[${i}]`], r, g, b);
      gl.uniform1f(this.uniforms[`u_inkAngles[${i}]`], ink.angle);

      let ox = 0;
      let oy = 0;
      if (settings.independentShift && settings.channelOffsets[i]) {
        ox = settings.channelOffsets[i].x * scale;
        oy = settings.channelOffsets[i].y * scale;
      } else if (settings.misregistration > 0) {
        const dist = settings.misregistration * scale * 1.5;
        const rad =
          numInks === 1
            ? (settings.misregistrationAngle * Math.PI) / 180
            : ((settings.misregistrationAngle + (i * 360) / numInks) * Math.PI) / 180;
        ox = Math.cos(rad) * dist;
        oy = Math.sin(rad) * dist;
      }
      gl.uniform2f(this.uniforms[`u_inkOffsets[${i}]`], ox, oy);
    }

    const [pr, pg, pb] = hexToRgbNorm(settings.paperColor);
    gl.uniform3f(this.uniforms.u_paperColor, pr, pg, pb);
    gl.uniform1f(this.uniforms.u_paperIntensity, settings.paperTextureIntensity / 100);
    gl.uniform1f(this.uniforms.u_paperColorIntensity, settings.paperColorIntensity ?? 50);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy() {
    if (!this.gl) return;
    if (this.texture) this.gl.deleteTexture(this.texture);
    if (this.quadBuffer) this.gl.deleteBuffer(this.quadBuffer);
    if (this.program) this.gl.deleteProgram(this.program);
    this.gl = null;
  }
}

// ---- IndexedDB History Store ----
const DB_NAME = 'PolaPrintDB';
const DB_STORE = 'history';

function openHistoryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readHistory(): Promise<HistoryEntry[]> {
  try {
    const db = await openHistoryDB();
    return new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
      tx.onsuccess = () => {
        const list = (tx.result || []) as HistoryEntry[];
        list.sort((a, b) => b.timestamp - a.timestamp);
        resolve(list);
      };
      tx.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function putHistory(entry: HistoryEntry): Promise<void> {
  try {
    const db = await openHistoryDB();
    await new Promise<void>((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore storage errors
  }
}

async function removeHistory(id: string): Promise<void> {
  try {
    const db = await openHistoryDB();
    await new Promise<void>((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

const HalftonePrinter: React.FC<HalftonePrinterProps> = ({ onBack, isDark, embedded = false }) => {
  const [settings, setSettings] = useState<PrintSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  const [customPalettes, setCustomPalettes] = useState<InkPalette[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_PALETTES_KEY);
      if (saved) return JSON.parse(saved) as InkPalette[];
    } catch {
      // ignore
    }
    return [];
  });

  const [activePaletteId, setActivePaletteId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_PALETTE_KEY) || 'riso-pop';
    } catch {
      return 'riso-pop';
    }
  });

  const [paletteFilter, setPaletteFilter] = useState<'all' | 'multi' | 'duo' | 'single'>('all');
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [historyList, setHistoryList] = useState<HistoryEntry[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modals
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isFullPreviewVisible, setIsFullPreviewVisible] = useState(false);
  const [fullPreviewUrl, setFullPreviewUrl] = useState<string | null>(null);

  // Custom palette editor state
  const [draftInks, setDraftInks] = useState<InkPlate[]>([]);
  const [selectedChannelIdx, setSelectedChannelIdx] = useState(0);

  // Preview pan & zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RisoWebGLEngine | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closePreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const uiPanelStyle = glassPanelStyle(isDark);
  const theme = {
    bgItem: flatSurfaceClass(isDark),
    bgInput: flatInputClass(isDark),
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtnBg: flatPrimaryBtnClass(isDark),
    sliderCls: flatSliderClass(isDark),
  };

  const allPalettes = useMemo(
    () => [...customPalettes, ...BUILTIN_PALETTES],
    [customPalettes]
  );

  const activePalette = useMemo(
    () => allPalettes.find((p) => p.id === activePaletteId) || BUILTIN_PALETTES[0],
    [allPalettes, activePaletteId]
  );

  const filteredPalettes = useMemo(() => {
    if (paletteFilter === 'all') return allPalettes;
    return allPalettes.filter((p) => {
      if (p.category === paletteFilter) return true;
      if (p.isCustom) {
        if (paletteFilter === 'single' && p.inks.length === 1) return true;
        if (paletteFilter === 'duo' && p.inks.length === 2) return true;
        if (paletteFilter === 'multi' && p.inks.length >= 3) return true;
      }
      return false;
    });
  }, [allPalettes, paletteFilter]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    };
  }, []);

  // Persist settings & custom palettes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_PALETTES_KEY, JSON.stringify(customPalettes));
    } catch {
      // ignore
    }
  }, [customPalettes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_PALETTE_KEY, activePaletteId);
    } catch {
      // ignore
    }
  }, [activePaletteId]);

  // Load history + default sample image on mount
  useEffect(() => {
    void readHistory().then(setHistoryList);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setSourceImage(img);
    img.onerror = () => {
      // silently ignore if offline
    };
    img.src = DEFAULT_SAMPLE_IMAGE;
  }, []);

  // Initialize WebGL engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new RisoWebGLEngine();
    if (!engine.init(canvas)) {
      setWebglError(true);
      return;
    }
    engineRef.current = engine;
    if (sourceImage) {
      engine.setImage(sourceImage);
    }
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [sourceImage !== null]);

  // Re-upload texture when image changes
  useEffect(() => {
    if (!sourceImage || !engineRef.current) return;
    engineRef.current.setImage(sourceImage);
  }, [sourceImage]);

  // Render preview on parameter change (normalized to 800px baseline for parity with export)
  useEffect(() => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine || !sourceImage) return;
    const natW = sourceImage.naturalWidth || sourceImage.width || 800;
    const natH = sourceImage.naturalHeight || sourceImage.height || 1000;
    const maxPreview = 1000;
    let pw = natW;
    let ph = natH;
    if (pw > maxPreview || ph > maxPreview) {
      const ratio = Math.min(maxPreview / pw, maxPreview / ph);
      pw = Math.round(pw * ratio);
      ph = Math.round(ph * ratio);
    }
    const scale = pw / 800;
    engine.render(canvas, settings, activePalette, scale, pw, ph);
  }, [sourceImage, settings, activePalette]);

  const updateSetting = <K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const updateChannelOffset = (idx: number, axis: 'x' | 'y', val: number) => {
    setSettings((prev) => {
      const next = [...prev.channelOffsets];
      while (next.length <= idx) next.push({ x: 0, y: 0 });
      next[idx] = { ...next[idx], [axis]: val };
      return { ...prev, channelOffsets: next };
    });
  };

  const saveImageToHistory = async (img: HTMLImageElement, title: string, dataUrl: string) => {
    const thumbMax = 240;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, thumbMax / Math.max(natW, natH));
    const tc = document.createElement('canvas');
    tc.width = Math.max(1, Math.round(natW * scale));
    tc.height = Math.max(1, Math.round(natH * scale));
    tc.getContext('2d')?.drawImage(img, 0, 0, tc.width, tc.height);
    const entry: HistoryEntry = {
      id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      title,
      previewThumbnail: tc.toDataURL('image/jpeg', 0.8),
      sourceDataUrl: dataUrl,
      width: natW,
      height: natH,
    };
    await putHistory(entry);
    const list = await readHistory();
    setHistoryList(list);
  };

  const loadFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast('建议图片控制在 12MB 以内');
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const url = e.target?.result;
      if (typeof url !== 'string') return;
      const img = new Image();
      img.onload = () => {
        setSourceImage(img);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        showToast(`已载入 ${file.name}`);
        void saveImageToHistory(img, file.name, url);
      };
      img.onerror = () => showToast('图片载入失败');
      img.src = url;
    };
    reader.readAsDataURL(file);
  };

  const handleLoadHistory = (item: HistoryEntry) => {
    const img = new Image();
    img.onload = () => {
      setSourceImage(img);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setIsHistoryModalOpen(false);
      showToast(`已载入 ${item.title}`);
    };
    img.src = item.sourceDataUrl;
  };

  const handleDeleteHistory = async (id: string) => {
    await removeHistory(id);
    setHistoryList((prev) => prev.filter((item) => item.id !== id));
    showToast('已从历史记录中删除');
  };

  const handleRandomJitter = () => {
    const dist = Math.round((Math.random() * 10 + 2) * 10) / 10;
    const angle = Math.round(Math.random() * 360);
    setSettings((prev) => ({
      ...prev,
      independentShift: false,
      misregistration: dist,
      misregistrationAngle: angle,
    }));
    showToast(`套印微抖动: ${dist}px @ ${angle}°`);
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
    setActivePaletteId('riso-pop');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    showToast('已重置为默认印刷参数');
  };

  const handleApplyRecipe = (recipe: StyleRecipe) => {
    setActivePaletteId(recipe.paletteId);
    setSettings((prev) => ({
      ...prev,
      independentShift: false,
      ...recipe.settings,
    }));
    setIsRecipeModalOpen(false);
    showToast(`已应用「${recipe.title}」`);
  };

  const openCustomPaletteModal = () => {
    setDraftInks(activePalette.inks.map((i) => ({ ...i })));
    setSelectedChannelIdx(0);
    setIsCustomModalOpen(true);
  };

  const handleAddDraftInk = () => {
    if (draftInks.length >= 4) return;
    const defaults: InkPlate[] = [
      { name: 'PANTONE 806 C 荧光粉', hex: '#ff2d7a', angle: 75, offsetX: 2, offsetY: -2 },
      { name: 'PANTONE 109 C 铭黄', hex: '#ffd100', angle: 0, offsetX: -2, offsetY: 2 },
      { name: 'PANTONE 320 C 青碧', hex: '#009ea0', angle: 15, offsetX: 1, offsetY: -2 },
      { name: 'PANTONE Black 6 C 浓黑', hex: '#111215', angle: 45, offsetX: 0, offsetY: 0 },
    ];
    const nextIdx = draftInks.length;
    setDraftInks([...draftInks, defaults[nextIdx] || defaults[0]]);
    setSelectedChannelIdx(nextIdx);
  };

  const handleSaveCustomPalette = () => {
    if (draftInks.length === 0) return;
    const label = draftInks
      .map((i) => i.name.replace(/^PANTONE\s*/i, ''))
      .join(' · ');
    const newPalette: InkPalette = {
      id: `custom-${Date.now()}`,
      name: `${label} (自定义${draftInks.length}色)`,
      category: 'custom',
      colors: draftInks.map((i) => i.hex),
      inks: draftInks.map((i) => ({ ...i })),
      isCustom: true,
    };
    setCustomPalettes((prev) => [newPalette, ...prev]);
    setActivePaletteId(newPalette.id);
    setIsCustomModalOpen(false);
    showToast('已应用自定义潘通专色');
  };

  const handleDeleteCustomPalette = (id: string) => {
    setCustomPalettes((prev) => prev.filter((p) => p.id !== id));
    if (activePaletteId === id) setActivePaletteId('riso-pop');
    showToast('已删除自定义色板');
  };

  const renderHighResCanvas = (): HTMLCanvasElement | null => {
    if (!sourceImage) return null;
    let outW = sourceImage.naturalWidth || sourceImage.width || 1200;
    let outH = sourceImage.naturalHeight || sourceImage.height || 1600;
    const maxEdge = 3200;
    if (outW > maxEdge || outH > maxEdge) {
      if (outW > outH) {
        outH = Math.round((outH / outW) * maxEdge);
        outW = maxEdge;
      } else {
        outW = Math.round((outW / outH) * maxEdge);
        outH = maxEdge;
      }
    }
    const offscreen = document.createElement('canvas');
    const exporter = new RisoWebGLEngine();
    if (!exporter.init(offscreen)) return null;
    exporter.setImage(sourceImage);
    exporter.render(offscreen, settings, activePalette, outW / 800, outW, outH);
    exporter.destroy();
    return offscreen;
  };

  const handleExport = () => {
    if (!sourceImage || isExporting) return;
    setIsExporting(true);
    setTimeout(() => {
      try {
        const out = renderHighResCanvas();
        if (!out) {
          showToast('导出失败：WebGL 不可用');
          return;
        }
        const url = out.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `polaprint-${Date.now()}.png`;
        link.href = url;
        link.click();
        showToast(`已导出高清 PNG (${out.width}×${out.height})`);
      } catch {
        showToast('导出遇到问题，请重试');
      } finally {
        setIsExporting(false);
      }
    }, 30);
  };

  const handleOpenFullPreview = () => {
    const out = renderHighResCanvas();
    if (!out) return;
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    setFullPreviewUrl(out.toDataURL('image/png'));
    requestAnimationFrame(() => setIsFullPreviewVisible(true));
  };

  const handleCloseFullPreview = () => {
    setIsFullPreviewVisible(false);
    if (closePreviewTimerRef.current) clearTimeout(closePreviewTimerRef.current);
    closePreviewTimerRef.current = setTimeout(() => {
      setFullPreviewUrl(null);
    }, 300);
  };

  return (
    <div className="h-screen w-full overflow-hidden flex flex-col relative bg-transparent">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) loadFile(file);
          e.target.value = '';
        }}
      />

      {/* Toast */}
      {toastMsg && (
        <div
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-[140] px-4 py-2 rounded-full text-xs font-medium shadow-lg backdrop-blur-md pointer-events-none ${
            isDark ? 'bg-white text-[#141416]' : 'bg-[#141416] text-white'
          }`}
        >
          {toastMsg}
        </div>
      )}

      {/* Fullscreen Preview Modal (unified frosted glass + PolaroidFrameGenerator animation) */}
      {fullPreviewUrl && (
        <div
          data-mobile-ignore-scroll="true"
          style={glassFullscreenBackdropStyle(isDark)}
          className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${
            isFullPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={handleCloseFullPreview}
        >
          <button
            type="button"
            onClick={handleCloseFullPreview}
            className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
            aria-label="关闭全屏预览"
          >
            <X size={24} />
          </button>
          <img
            src={fullPreviewUrl}
            alt="网纹印刷高清预览"
            draggable={false}
            onDragStart={(e) => e.preventDefault()}
            onLoad={() => setIsFullPreviewVisible(true)}
            onClick={(e) => e.stopPropagation()}
            className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isFullPreviewVisible)}`}
          />
        </div>
      )}

      {/* Master Recipes Modal */}
      <AnimatePresence>
        {isRecipeModalOpen && (
          <motion.div
            data-mobile-ignore-scroll="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[95] bg-black/65 backdrop-blur-md flex items-center justify-center p-3 md:p-6"
            onClick={() => setIsRecipeModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              style={glassModalStyle(isDark)}
              className="w-full max-w-lg max-h-[85vh] rounded-[26px] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`px-5 py-4 border-b ${theme.border} flex items-center justify-between gap-3 shrink-0`}>
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl border ${theme.border} ${isDark ? 'bg-white/[0.06]' : 'bg-white/50'}`}>
                    <Sparkles size={16} />
                  </div>
                  <h2 className={`text-sm font-bold ${theme.textHighlight}`}>大师印刷风格配方</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRecipeModalOpen(false)}
                  className={`p-2 rounded-xl border ${theme.border} ${theme.btnBg}`}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-4 overflow-y-auto no-scrollbar space-y-2">
                {MASTER_RECIPES.map((recipe) => {
                  const pal = allPalettes.find((p) => p.id === recipe.paletteId) || BUILTIN_PALETTES[0];
                  return (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => handleApplyRecipe(recipe)}
                      className={`w-full p-3 rounded-2xl text-left flex items-start gap-3 transition-colors border ${
                        isDark
                          ? 'bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08]'
                          : 'bg-white/55 hover:bg-white/80 border-black/[0.06]'
                      }`}
                    >
                      <div className="flex -space-x-1.5 shrink-0 mt-0.5">
                        {pal.colors.slice(0, 3).map((hex, i) => (
                          <span
                            key={i}
                            className="w-5 h-5 rounded-full border border-white/50 shadow-sm"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className={`text-xs font-semibold truncate ${theme.textHighlight}`}>
                            {recipe.title}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${theme.btnBg}`}>
                            {recipe.tag}
                          </span>
                        </div>
                        <p className={`text-[11px] leading-relaxed ${theme.textMuted}`}>
                          {recipe.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Pantone Spot Ink Modal */}
      <AnimatePresence>
        {isCustomModalOpen && (
          <motion.div
            data-mobile-ignore-scroll="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[95] bg-black/65 backdrop-blur-md flex items-center justify-center p-3 md:p-6"
            onClick={() => setIsCustomModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              style={glassModalStyle(isDark)}
              className="w-full max-w-xl max-h-[88vh] rounded-[26px] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`px-5 py-4 border-b ${theme.border} flex items-center justify-between gap-3 shrink-0`}>
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl border ${theme.border} ${isDark ? 'bg-white/[0.06]' : 'bg-white/50'}`}>
                    <Palette size={16} />
                  </div>
                  <h2 className={`text-sm font-bold ${theme.textHighlight}`}>自定义潘通专色印版</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCustomModalOpen(false)}
                  className={`p-2 rounded-xl border ${theme.border} ${theme.btnBg}`}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-4 sm:p-5 overflow-y-auto no-scrollbar space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${theme.textMain}`}>
                      潘通标准色卡（点击替换通道 {selectedChannelIdx + 1}）
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {PANTONE_COLORS.map((p) => (
                      <button
                        key={p.code}
                        type="button"
                        onClick={() => {
                          setDraftInks((prev) => {
                            const next = [...prev];
                            if (!next[selectedChannelIdx]) return prev;
                            next[selectedChannelIdx] = {
                              ...next[selectedChannelIdx],
                              name: `${p.code} ${p.name}`,
                              hex: p.hex,
                            };
                            return next;
                          });
                        }}
                        className={`p-2 rounded-xl flex items-center gap-2 text-left transition-colors border ${
                          isDark
                            ? 'bg-white/[0.05] hover:bg-white/[0.11] border-white/[0.08]'
                            : 'bg-white/55 hover:bg-white/85 border-black/[0.06]'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-[6px] shrink-0 border border-black/10"
                          style={{ backgroundColor: p.hex }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className={`text-[10px] font-mono font-semibold truncate ${theme.textHighlight}`}>
                            {p.code.replace('PANTONE ', '')}
                          </div>
                          <div className={`text-[9px] truncate ${theme.textMuted}`}>{p.name}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-medium ${theme.textMain}`}>
                      专色油墨印版（{draftInks.length}/4 色）
                    </span>
                    {draftInks.length < 4 && (
                      <button
                        type="button"
                        onClick={handleAddDraftInk}
                        className={`h-8 px-2.5 rounded-[8px] text-[11px] font-medium inline-flex items-center gap-1 border ${theme.border} ${theme.btnBg}`}
                      >
                        <Plus size={12} />
                        添加印版
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {draftInks.map((ink, idx) => {
                      const selected = idx === selectedChannelIdx;
                      return (
                        <div
                          key={idx}
                          onClick={() => setSelectedChannelIdx(idx)}
                          className={`p-2.5 rounded-2xl flex items-center gap-2 cursor-pointer border transition-colors ${
                            selected
                              ? isDark
                                ? 'border-white/45 bg-white/[0.12]'
                                : 'border-[#141416]/40 bg-white/80'
                              : isDark
                                ? 'border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]'
                                : 'border-black/[0.06] bg-white/50 hover:bg-white/75'
                          }`}
                        >
                          <div onClick={(e) => e.stopPropagation()}>
                            <GlassColorPicker
                              value={ink.hex}
                              onChange={(hex) =>
                                setDraftInks((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, hex } : item))
                                )
                              }
                              isDark={isDark}
                              title={`通道 ${idx + 1} 颜色`}
                            />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[10px] font-semibold ${theme.textMuted}`}>
                                通道 {idx + 1}
                              </span>
                              <span className={`text-[10px] font-mono ${theme.textMuted}`}>
                                {ink.angle}°
                              </span>
                            </div>
                            <input
                              type="text"
                              value={ink.name}
                              onChange={(e) =>
                                setDraftInks((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                                )
                              }
                              className={`w-full h-7 px-2 rounded-[7px] text-[11px] font-mono ${theme.bgInput}`}
                            />
                          </div>
                          {draftInks.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDraftInks((prev) => prev.filter((_, i) => i !== idx));
                                setSelectedChannelIdx((s) => Math.max(0, s >= idx && s > 0 ? s - 1 : s));
                              }}
                              className={`w-7 h-7 rounded-[7px] flex items-center justify-center shrink-0 hover:text-rose-500 ${theme.btnBg}`}
                              title="删除此印版"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className={`px-5 py-3.5 border-t ${theme.border} flex items-center justify-end gap-2 shrink-0`}>
                <button
                  type="button"
                  onClick={() => setIsCustomModalOpen(false)}
                  className={`h-8 px-3.5 rounded-[8px] text-xs font-medium border ${theme.border} ${theme.btnBg}`}
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomPalette}
                  className={`h-8 px-4 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 ${theme.primaryBtnBg}`}
                >
                  <Check size={13} />
                  应用潘通专色
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Upload History Modal */}
      <AnimatePresence>
        {isHistoryModalOpen && (
          <motion.div
            data-mobile-ignore-scroll="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[95] bg-black/65 backdrop-blur-md flex items-center justify-center p-3 md:p-6"
            onClick={() => setIsHistoryModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              style={glassModalStyle(isDark)}
              className="w-full max-w-lg max-h-[82vh] rounded-[26px] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`px-5 py-4 border-b ${theme.border} flex items-center justify-between gap-3 shrink-0`}>
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl border ${theme.border} ${isDark ? 'bg-white/[0.06]' : 'bg-white/50'}`}>
                    <History size={16} />
                  </div>
                  <h2 className={`text-sm font-bold ${theme.textHighlight}`}>
                    历史上传图片 ({historyList.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsHistoryModalOpen(false)}
                  className={`p-2 rounded-xl border ${theme.border} ${theme.btnBg}`}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-4 sm:p-5 overflow-y-auto no-scrollbar">
                {historyList.length === 0 ? (
                  <div className={`py-12 text-center text-xs ${theme.textMuted}`}>
                    暂无历史上传记录
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {historyList.map((item) => (
                      <div
                        key={item.id}
                        className={`group relative rounded-2xl overflow-hidden cursor-pointer border transition-colors ${
                          isDark
                            ? 'bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.08]'
                            : 'bg-white/55 hover:bg-white/80 border-black/[0.06]'
                        }`}
                        onClick={() => handleLoadHistory(item)}
                      >
                        <img
                          src={item.previewThumbnail}
                          alt={item.title}
                          className="w-full aspect-square object-cover"
                        />
                        <div className="p-2">
                          <p className={`text-[11px] font-medium truncate ${theme.textHighlight}`}>
                            {item.title}
                          </p>
                          <p className={`text-[10px] font-mono ${theme.textMuted}`}>
                            {item.width}×{item.height}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteHistory(item.id);
                          }}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/55 backdrop-blur-sm text-white flex items-center justify-center opacity-85 hover:opacity-100 border border-white/15"
                          title="删除记录"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Standalone header only when not embedded */}
      {!embedded && (
        <header
          className={`h-14 px-4 flex items-center justify-between border-b ${theme.border} shrink-0 z-20`}
          style={uiPanelStyle}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className={`h-8 w-8 rounded-[8px] flex items-center justify-center ${theme.btnBg}`}
            >
              <ArrowLeft size={15} />
            </button>
            <Grip size={16} />
            <span className={`text-sm font-semibold ${theme.textHighlight}`}>网纹印刷效果器</span>
          </div>
        </header>
      )}

      {/* MAIN TWO-PANE WORKSPACE */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 w-full relative">
        {/* LEFT SETTINGS PANEL */}
        <aside
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[48%] lg:h-full relative overflow-hidden rounded-none lg:border-r border-t lg:border-t-0 ${theme.border}`}
          style={uiPanelStyle}
        >
          {/* Quick Actions Bar */}
          <div className={`p-3 border-b ${theme.border} shrink-0 grid grid-cols-2 gap-1.5`}>
            <button
              type="button"
              onClick={() => setIsRecipeModalOpen(true)}
              className={`h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${theme.btnBg}`}
            >
              <Sparkles size={13} />
              大师配方
            </button>
            <button
              type="button"
              onClick={openCustomPaletteModal}
              className={`h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1.5 ${theme.btnBg}`}
            >
              <Palette size={13} />
              自定义专色
            </button>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar p-4 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:p-5 lg:pb-5 space-y-4">
            {/* Pantone Palettes */}
            <CollapsibleSection title="油墨色板" isDark={isDark} noDivider defaultOpen>
              <LiquidSegmented
                value={paletteFilter}
                onChange={(val) => setPaletteFilter(val as 'all' | 'multi' | 'duo' | 'single')}
                isDark={isDark}
                size="xs"
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'multi', label: '多色' },
                  { value: 'duo', label: '双色' },
                  { value: 'single', label: '单色' },
                ]}
              />
              <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                {filteredPalettes.map((pal) => {
                  const active = pal.id === activePaletteId;
                  return (
                    <div
                      key={pal.id}
                      onClick={() => setActivePaletteId(pal.id)}
                      className={`px-2.5 py-2 rounded-[10px] flex items-center gap-2 cursor-pointer border transition-colors ${
                        active
                          ? isDark
                            ? 'border-white/50 bg-white/[0.11]'
                            : 'border-[#141416]/45 bg-black/[0.07]'
                          : `border-transparent ${theme.bgItem}`
                      }`}
                    >
                      <div className="flex -space-x-1 shrink-0">
                        {pal.colors.slice(0, 4).map((hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-4 rounded-full border border-white/40"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span className={`flex-1 min-w-0 text-[11px] font-medium truncate ${theme.textMain}`}>
                        {pal.name}
                      </span>
                      {pal.isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomPalette(pal.id);
                          }}
                          className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 hover:text-rose-500 ${theme.btnBg}`}
                          title="删除自定义色板"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>

            {/* Halftone Geometry */}
            <CollapsibleSection title="网点参数" isDark={isDark} defaultOpen>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>网点疏密</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.dotSpacing < 10 ? settings.dotSpacing.toFixed(1) : Math.round(settings.dotSpacing)}px
                  </span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={28}
                  step={0.5}
                  value={settings.dotSpacing}
                  onChange={(e) => updateSetting('dotSpacing', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>着墨深度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.dotSize.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.2}
                  step={0.05}
                  value={settings.dotSize}
                  onChange={(e) => updateSetting('dotSize', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>网点倾角</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.globalAngle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={1}
                  value={settings.globalAngle}
                  onChange={(e) => updateSetting('globalAngle', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
            </CollapsibleSection>

            {/* Tone & Grain */}
            <CollapsibleSection title="影调与颗粒" isDark={isDark} defaultOpen>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>对比度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{settings.contrast}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={settings.contrast}
                  onChange={(e) => updateSetting('contrast', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>亮度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>{settings.brightness}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={settings.brightness}
                  onChange={(e) => updateSetting('brightness', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>油墨颗粒</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.grainIntensity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.grainIntensity}
                  onChange={(e) => updateSetting('grainIntensity', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
            </CollapsibleSection>

            {/* Misregistration */}
            <CollapsibleSection
              title="套印错位"
              isDark={isDark}
              defaultOpen
              rightExtra={
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRandomJitter();
                  }}
                  className={`h-6 px-2 rounded-[6px] text-[10px] font-medium inline-flex items-center gap-1 ${theme.btnBg}`}
                  title="一键随机印刷微抖动"
                >
                  <Shuffle size={10} />
                  随机
                </button>
              }
            >
              <div className="flex items-center justify-between py-0.5">
                <span className={`text-xs font-medium ${theme.textMain}`}>独立通道偏移</span>
                <GlassSwitch
                  checked={settings.independentShift}
                  onChange={(next) => updateSetting('independentShift', next)}
                  isDark={isDark}
                  ariaLabel="独立通道偏移"
                />
              </div>

              {!settings.independentShift ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>错位距离</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.misregistration}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={35}
                      step={0.5}
                      value={settings.misregistration}
                      onChange={(e) => updateSetting('misregistration', parseFloat(e.target.value))}
                      className={theme.sliderCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className={`text-[11px] ${theme.textMuted}`}>错位角度</span>
                      <span className={`text-[11px] font-mono ${theme.textMain}`}>
                        {settings.misregistrationAngle}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={1}
                      value={settings.misregistrationAngle}
                      onChange={(e) =>
                        updateSetting('misregistrationAngle', parseFloat(e.target.value))
                      }
                      className={theme.sliderCls}
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 pt-1">
                  {activePalette.inks.map((ink, idx) => {
                    const offset = settings.channelOffsets[idx] || { x: 0, y: 0 };
                    return (
                      <div key={idx} className={`p-2.5 rounded-[10px] space-y-2 ${theme.bgItem}`}>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: ink.hex }}
                          />
                          <span className={`text-[11px] font-medium truncate ${theme.textHighlight}`}>
                            {ink.name}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-mono">
                              <span className={theme.textMuted}>X</span>
                              <span>{offset.x}px</span>
                            </div>
                            <input
                              type="range"
                              min={-30}
                              max={30}
                              step={0.5}
                              value={offset.x}
                              onChange={(e) => updateChannelOffset(idx, 'x', parseFloat(e.target.value))}
                              className={theme.sliderCls}
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-mono">
                              <span className={theme.textMuted}>Y</span>
                              <span>{offset.y}px</span>
                            </div>
                            <input
                              type="range"
                              min={-30}
                              max={30}
                              step={0.5}
                              value={offset.y}
                              onChange={(e) => updateChannelOffset(idx, 'y', parseFloat(e.target.value))}
                              className={theme.sliderCls}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CollapsibleSection>

            {/* Paper & Frame */}
            <CollapsibleSection title="纸张与版式" isDark={isDark} defaultOpen>
              <div className="space-y-1.5">
                <span className={`text-[11px] ${theme.textMuted}`}>纸张底色</span>
                <div className="flex items-center gap-2">
                  <GlassColorPicker
                    value={settings.paperColor}
                    onChange={(hex) => updateSetting('paperColor', hex)}
                    isDark={isDark}
                    title="选择纸张颜色"
                  />
                  <input
                    type="text"
                    value={settings.paperColor}
                    onChange={(e) => updateSetting('paperColor', e.target.value)}
                    className={`flex-1 h-9 px-3 rounded-[10px] text-xs font-mono ${theme.bgInput}`}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>纸张颜色浓度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.paperColorIntensity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.paperColorIntensity}
                  onChange={(e) => updateSetting('paperColorIntensity', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>纸纹深度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.paperTextureIntensity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.paperTextureIntensity}
                  onChange={(e) => updateSetting('paperTextureIntensity', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>留白宽度</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.borderWidth}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  step={1}
                  value={settings.borderWidth}
                  onChange={(e) => updateSetting('borderWidth', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className={`text-[11px] ${theme.textMuted}`}>圆角</span>
                  <span className={`text-[11px] font-mono ${theme.textMain}`}>
                    {settings.cornerRadius === 0 ? '直角' : `${settings.cornerRadius}px`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={64}
                  step={1}
                  value={settings.cornerRadius}
                  onChange={(e) => updateSetting('cornerRadius', parseFloat(e.target.value))}
                  className={theme.sliderCls}
                />
              </div>
            </CollapsibleSection>
          </div>
        </aside>

        {/* RIGHT PREVIEW WORKSPACE */}
        <main
          className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative isolate overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingFile) setIsDraggingFile(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDraggingFile(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const file = e.dataTransfer.files?.[0];
            if (file) loadFile(file);
          }}
        >
          {/* Separate backdrop layer extending past top edge so blur never darkens at y=0 */}
          <div
            aria-hidden="true"
            className="absolute -top-14 bottom-0 inset-x-0 pointer-events-none z-0 overflow-hidden"
            style={glassPreviewStyle(isDark)}
          />
          {/* Transparent Floating Top Action Bar with Unified h-8 Frosted Glass Buttons */}
          <div className="pointer-events-none absolute top-0 inset-x-0 flex items-center justify-between px-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] pb-2.5 lg:px-5 lg:py-3.5 gap-1.5 z-30 bg-transparent border-0">
            <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
              >
                <Upload size={13} />
                <span>{sourceImage ? '导入图片' : '上传图片'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(true)}
                className={`h-8 px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="历史上传图片"
              >
                <History size={13} />
                <span className="hidden sm:inline">历史</span>
                {historyList.length > 0 && (
                  <span className={`h-4 min-w-[16px] px-1 text-[10px] font-semibold rounded inline-flex items-center justify-center leading-none tabular-nums ${isDark ? 'bg-white/15' : 'bg-black/10'}`}>
                    {historyList.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="重置参数"
                aria-label="重置参数"
              >
                <RotateCcw size={13} />
                <span className="hidden sm:inline">重置</span>
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <div
                className={`hidden sm:inline-flex items-center h-8 gap-0.5 rounded-[8px] px-1 ${GLASS_FLOATING_BTN_CLASS(isDark)}`}
              >
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                  className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center transition-colors ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'}`}
                  title="缩小"
                >
                  <ZoomOut size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`h-6 px-1.5 rounded-[6px] text-[11px] font-mono transition-colors tabular-nums ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'}`}
                  title="复位 100%"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))}
                  className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center transition-colors ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'}`}
                  title="放大"
                >
                  <ZoomIn size={13} />
                </button>
              </div>
              <button
                type="button"
                disabled={!sourceImage || webglError}
                onClick={handleOpenFullPreview}
                className={`h-8 w-8 sm:w-auto sm:px-2.5 rounded-[8px] text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap ${GLASS_FLOATING_BTN_CLASS(isDark)} ${theme.textMain}`}
                title="全屏预览"
                aria-label="全屏预览"
              >
                <Maximize size={13} />
                <span className="hidden sm:inline">预览</span>
              </button>
              <button
                type="button"
                disabled={!sourceImage || webglError || isExporting}
                onClick={handleExport}
                className={`h-8 px-3 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap ${theme.primaryBtnBg}`}
              >
                {isExporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                <span>保存 PNG</span>
              </button>
            </div>
          </div>

          {/* Preview Canvas Stage */}
          <div
            className={`flex-1 w-full h-full min-h-0 relative z-10 flex items-center justify-center p-4 pt-[calc(3.75rem+env(safe-area-inset-top,0px))] pb-4 lg:p-8 lg:pt-[4.5rem] overflow-hidden ${
              zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            onWheel={(e) => {
              if (!sourceImage) return;
              const delta = e.deltaY < 0 ? 0.15 : -0.15;
              setZoom((z) => {
                const next = Math.max(0.5, Math.min(4, Math.round((z + delta) * 100) / 100));
                if (next <= 1) setPan({ x: 0, y: 0 });
                return next;
              });
            }}
            onMouseDown={(e) => {
              if (zoom <= 1) return;
              isPanningRef.current = true;
              panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
            }}
            onMouseMove={(e) => {
              if (!isPanningRef.current) return;
              setPan({
                x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
                y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
              });
            }}
            onMouseUp={() => {
              isPanningRef.current = false;
            }}
            onMouseLeave={() => {
              isPanningRef.current = false;
            }}
          >
            {webglError ? (
              <div className={`px-5 py-4 rounded-xl text-xs ${theme.bgItem} ${theme.textMain}`}>
                当前浏览器不支持 WebGL，无法渲染实时网纹印刷效果。
              </div>
            ) : sourceImage ? (
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                  transition: isPanningRef.current ? 'none' : 'transform 120ms ease-out',
                }}
                className="w-full h-full min-w-0 min-h-0 flex items-center justify-center"
              >
                <canvas
                  ref={canvasRef}
                  className="max-w-full max-h-full w-auto h-auto object-contain block rounded-[4px] shadow-2xl"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`w-[calc(100%-32px)] max-w-md py-12 px-6 rounded-2xl border border-dashed flex flex-col items-center justify-center gap-3 transition-colors ${theme.border} ${theme.bgItem}`}
              >
                <div className={`p-3.5 rounded-full ${theme.btnBg}`}>
                  <Upload size={24} />
                </div>
                <div className="text-center space-y-1">
                  <p className={`text-sm font-semibold ${theme.textHighlight}`}>
                    <span className="lg:hidden">点击上传图片</span>
                    <span className="hidden lg:inline">点击或拖拽上传图片</span>
                  </p>
                  <p className={`text-xs ${theme.textMuted}`}>按原图尺寸无损生成高分辨率网纹印刷 PNG</p>
                </div>
              </button>
            )}

            {isDraggingFile && (
              <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-white/70 bg-black/45 backdrop-blur-sm flex items-center justify-center pointer-events-none">
                <p className="text-sm font-semibold text-white">松开鼠标即可载入图片</p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default HalftonePrinter;
