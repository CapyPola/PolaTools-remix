
// ... (imports remain same)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  ArrowLeft, Upload, Type, Image as ImageIcon, Download, Trash2, 
  Grid, Layers, Plus, X, Check, ZoomIn, ZoomOut, Maximize, 
  Settings, Copy, Loader2, Move, Layout, Eye, ArrowRightLeft, Undo, Hand, Stamp
} from 'lucide-react';
import {
  glassPanelStyle,
  glassPreviewStyle,
  glassHeaderStyle,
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
import { GlassSelect } from './GlassSelect';
import { GlassColorPicker } from './GlassColorPicker';
import { GlassSwitch } from './GlassSwitch';
import { CollapsibleSection } from './CollapsibleSection';

declare global {
  interface Window {
    JSZip: any;
  }
}

interface ImageWatermarkProps {
  onBack: () => void;
  isDark: boolean;
  embedded?: boolean;
}

// ... (interfaces and helper components remain same)
interface WatermarkLayer {
  id: string;
  type: 'text' | 'image';
  name: string;
  text?: string;
  imageSrc?: string;
  imageElement?: HTMLImageElement;
  x: number; // Percentage 0-100
  y: number; // Percentage 0-100
  scale: number;
  rotation: number;
  opacity: number;
  color: string;
  fontSize: number;
  fontFamily: string;
  letterSpacing: number;
  isTiled: boolean;
  tileGapX: number;
  tileGapY: number;
  visible: boolean;
  // Cache dimensions for hit detection
  width?: number; 
  height?: number;
}

interface ImageData {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  imgElement: HTMLImageElement;
  layers: WatermarkLayer[];
}

const FONTS = [
  { name: 'Inter', value: 'Inter, sans-serif' },
  { name: 'Serif', value: 'serif' },
  { name: 'Mono', value: 'monospace' },
  { name: 'Cursive', value: 'cursive' },
  { name: 'Caveat', value: 'Caveat, cursive' },
  { name: 'Pacifico', value: 'Pacifico, cursive' },
  { name: 'Long Cang', value: '"Long Cang", cursive' },
  { name: 'Ma Shan Zheng', value: '"Ma Shan Zheng", cursive' },
];

const DEFAULT_TEXT_LAYER: Omit<WatermarkLayer, 'id'> = {
  type: 'text',
  name: '文字图层',
  text: 'Watermark',
  x: 50, y: 50,
  scale: 1,
  rotation: 0,
  opacity: 0.55,
  color: '#ffffff',
  fontSize: 30,
  fontFamily: 'Pacifico, cursive',
  letterSpacing: 0,
  isTiled: false,
  tileGapX: 100,
  tileGapY: 100,
  visible: true
};

const Slider = ({ label, value, min, max, step = 1, onChange, onAfterChange, unit = '', theme }: any) => {
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) {
      onChange(val);
      if (onAfterChange) onAfterChange();
    }
  };

  return (
    <div className="mb-5">
      <div className="flex justify-between items-center text-[11px] font-medium mb-2.5">
        <span className="opacity-65">{label}</span>
        <div className="relative shrink-0">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={Math.round(value * 100) / 100}
            onChange={handleInputChange}
            className={`w-12 h-7 text-[11px] text-center rounded-[7px] font-mono tabular-nums ${theme.bgInput} ${theme.textMain} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
          />
          {unit && <span className="hidden">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onPointerUp={onAfterChange}
        onKeyUp={onAfterChange}
        onTouchEnd={onAfterChange}
        className={`w-full block ${theme.sliderClass}`}
        style={{ touchAction: 'none' }}
      />
    </div>
  );
};

const ImageWatermark: React.FC<ImageWatermarkProps> = ({ onBack, isDark, embedded = false }) => {
  // --- State ---
  const [images, setImages] = useState<ImageData[]>([]);
  const [activeImgId, setActiveImgId] = useState<string | null>(null);
  
  // Local state for current editing layers - avoids updating global 'images' on every frame
  const [layers, setLayers] = useState<WatermarkLayer[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  
  const [syncSnapshot, setSyncSnapshot] = useState<ImageData[] | null>(null);
  
  // Viewport State
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 }); // Pan offset in pixels
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewSize, setPreviewSize] = useState({ w: 0, h: 0 });

  const [activeTab, setActiveTab] = useState<'images' | 'layers'>('images');

  // Interaction State
  const [interactionMode, setInteractionMode] = useState<'none' | 'dragLayer' | 'panCanvas' | 'pinch'>('none');
  const dragRef = useRef<{ 
    startX: number; 
    startY: number; 
    initialValX: number; // Layer X or Pan X
    initialValY: number; // Layer Y or Pan Y
  } | null>(null);
  
  // Multi-touch refs
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const initialPinchDistance = useRef<number | null>(null);
  const initialZoom = useRef<number>(1);
  
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isPreviewVisible, setIsPreviewVisible] = useState(false);

  const bgCacheRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const layerImgInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // --- Theme ---
  const theme = {
    bgInput: flatInputClass(isDark),
    bgItem: flatSurfaceClass(isDark),
    bgItemHover: isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-black/[0.065]',
    border: flatDividerClass(isDark),
    textMain: isDark ? 'text-white/85' : 'text-[#141416]',
    textHighlight: isDark ? 'text-white' : 'text-[#141416]',
    textMuted: isDark ? 'text-white/50' : 'text-[#6c6c75]',
    btnBg: flatSecondaryBtnClass(isDark),
    primaryBtn: flatPrimaryBtnClass(isDark),
    activeItem: isDark ? 'bg-white/[0.12] text-white' : 'bg-black/[0.08] text-[#141416]',
    sliderClass: flatSliderClass(isDark),
  };

  const uiPanelStyle = glassPanelStyle(isDark);

  const activeImage = images.find(img => img.id === activeImgId);
  const activeLayer = layers.find(l => l.id === activeLayerId);

  // Initialize layers when image changes
  useEffect(() => {
    if (activeImgId) {
        const targetImg = images.find(img => img.id === activeImgId);
        if (targetImg) {
            setLayers(deepCopyLayers(targetImg.layers));
            setActiveLayerId(null);
        }
    } else {
        setLayers([]);
    }
  }, [activeImgId]);

  const deepCopyLayers = (layersToCopy: WatermarkLayer[]): WatermarkLayer[] => {
      return JSON.parse(JSON.stringify(layersToCopy)).map((l: WatermarkLayer) => {
          const original = layersToCopy.find(o => o.id === l.id);
          if (original && original.imageElement) {
              l.imageElement = original.imageElement;
          }
          return l;
      });
  };

  // Sync local layers state to global images list
  const saveLayersToImage = () => {
      if (!activeImgId) return;
      setImages(prev => prev.map(img => 
          img.id === activeImgId ? { ...img, layers: layers } : img
      ));
  };

  // --- Image Handling ---
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newFiles = Array.from(e.target.files) as File[];
      const templateLayers = activeImage ? layers : (layers.length > 0 ? layers : []);

      newFiles.forEach(file => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.src = url;
        img.onload = () => {
          const newImgData: ImageData = {
            id: Math.random().toString(36).substr(2, 9),
            file,
            previewUrl: url,
            width: img.naturalWidth,
            height: img.naturalHeight,
            imgElement: img,
            layers: deepCopyLayers(templateLayers)
          };
          setImages(prev => {
             const updated = [...prev, newImgData];
             if (!activeImgId) setActiveImgId(newImgData.id);
             return updated;
          });
        };
      });
      setActiveTab('images');
    }
  };

  const handleDeleteImage = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const nextImages = images.filter(img => img.id !== id);
    setImages(nextImages);
    
    if (activeImgId === id) {
      const nextId = nextImages.length > 0 ? nextImages[0].id : null;
      setActiveImgId(nextId);
      if (nextId) {
          setZoom(1);
          setPan({x: 0, y: 0});
      }
    }
  };

  const handleSyncToAll = () => {
      if (syncSnapshot) {
          // RESTORE
          const restoredImages = syncSnapshot.map(img => ({
              ...img,
              layers: deepCopyLayers(img.layers)
          }));
          
          setImages(restoredImages);
          if (activeImgId) {
              const revertedActiveImg = restoredImages.find(img => img.id === activeImgId);
              if (revertedActiveImg) {
                  setLayers(deepCopyLayers(revertedActiveImg.layers));
              }
          }
          setSyncSnapshot(null);
      } else {
          // APPLY
          if (!activeImage) return;
          const snapshot = images.map(img => ({
              ...img,
              layers: deepCopyLayers(img.layers)
          }));
          setSyncSnapshot(snapshot);

          const layersTemplate = deepCopyLayers(layers);
          const newImages = images.map(img => ({
              ...img,
              layers: deepCopyLayers(layersTemplate)
          }));
          setImages(newImages);
      }
  };

  // --- Layer Handling ---
  const addTextLayer = () => {
    const newLayer: WatermarkLayer = {
      ...DEFAULT_TEXT_LAYER,
      id: Math.random().toString(36).substr(2, 9),
      name: `文字 ${layers.length + 1}`
    };
    const newLayers = [...layers, newLayer];
    setLayers(newLayers);
    setActiveLayerId(newLayer.id);
    setActiveTab('layers');
    // Auto save on add
    setImages(prev => prev.map(img => img.id === activeImgId ? { ...img, layers: newLayers } : img));
  };

  const addImageLayer = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      img.onload = () => {
        const newLayer: WatermarkLayer = {
          id: Math.random().toString(36).substr(2, 9),
          type: 'image',
          name: `图片 ${layers.length + 1}`,
          imageSrc: url,
          imageElement: img,
          x: 50, y: 50,
          scale: 0.3, 
          rotation: 0, 
          opacity: 0.55,
          color: '', 
          fontSize: 0, 
          fontFamily: '',
          letterSpacing: 0,
          isTiled: false, 
          tileGapX: 100, 
          tileGapY: 100,
          visible: true
        };
        const newLayers = [...layers, newLayer];
        setLayers(newLayers);
        setActiveLayerId(newLayer.id);
        setActiveTab('layers');
        // Auto save on add
        setImages(prev => prev.map(img => img.id === activeImgId ? { ...img, layers: newLayers } : img));
      };
    }
  };

  const updateLayer = (id: string, changes: Partial<WatermarkLayer>) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, ...changes } : l));
  };

  const deleteLayer = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const newLayers = layers.filter(l => l.id !== id);
    setLayers(newLayers);
    if (activeLayerId === id) setActiveLayerId(null);
    saveLayersToImage();
  };

  // --- Canvas Rendering & Preview Logic ---
  useEffect(() => {
    if (activeImage) {
      const MAX_PREVIEW_WIDTH = 1600; 
      let w = activeImage.width;
      let h = activeImage.height;
      if (w > MAX_PREVIEW_WIDTH) {
        const ratio = h / w;
        w = MAX_PREVIEW_WIDTH;
        h = Math.round(w * ratio);
      }
      setPreviewSize({ w, h });
    }
  }, [activeImage]);

  useEffect(() => {
    if (activeImage && previewSize.w > 0) {
       const canvas = document.createElement('canvas');
       canvas.width = previewSize.w;
       canvas.height = previewSize.h;
       const ctx = canvas.getContext('2d');
       if (ctx) {
          ctx.drawImage(activeImage.imgElement, 0, 0, previewSize.w, previewSize.h);
          bgCacheRef.current = canvas;
          const mainCtx = canvasRef.current?.getContext('2d');
          if (mainCtx && canvasRef.current) {
             renderCanvas(mainCtx, previewSize.w, previewSize.h, bgCacheRef.current, layers); 
          }
       }
    }
  }, [activeImage, previewSize]); 

  const renderCanvas = useCallback((
    ctx: CanvasRenderingContext2D, 
    width: number, 
    height: number, 
    backgroundSource: HTMLImageElement | HTMLCanvasElement,
    renderLayers: WatermarkLayer[]
  ) => {
    ctx.clearRect(0, 0, width, height);
    if (backgroundSource) {
        ctx.drawImage(backgroundSource, 0, 0, width, height);
    }

    const baseScale = width / 1000;

    renderLayers.forEach(layer => {
      if (!layer.visible) return;

      const drawSingle = (x: number, y: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.globalAlpha = layer.opacity;

        if (layer.type === 'text' && layer.text) {
          ctx.font = `bold ${layer.fontSize * baseScale * layer.scale}px ${layer.fontFamily}`;
          
          if ('letterSpacing' in ctx) {
             (ctx as any).letterSpacing = `${(layer.letterSpacing || 0) * baseScale * layer.scale}px`;
          }

          ctx.fillStyle = layer.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0,0,0,0.3)';
          ctx.shadowBlur = 4;
          ctx.fillText(layer.text, 0, 0);
          
          // Measure text width for accurate hit detection
          const metrics = ctx.measureText(layer.text);
          layer.width = metrics.width;
          
          const estHeight = layer.fontSize * baseScale * layer.scale;
          layer.height = estHeight;

        } else if (layer.type === 'image' && layer.imageElement) {
          const w = layer.imageElement.naturalWidth * layer.scale * baseScale;
          const h = layer.imageElement.naturalHeight * layer.scale * baseScale;
          try {
             ctx.drawImage(layer.imageElement, -w/2, -h/2, w, h);
             layer.width = w;
             layer.height = h;
          } catch (e) {
             // ignore
          }
        }
        ctx.restore();
      };

      const xPos = (layer.x / 100) * width;
      const yPos = (layer.y / 100) * height;

      if (layer.isTiled) {
        let contentW = 100 * baseScale;
        let contentH = 100 * baseScale;

        if (layer.type === 'text' && layer.text) {
           ctx.save();
           ctx.font = `bold ${layer.fontSize * baseScale * layer.scale}px ${layer.fontFamily}`;
           if ('letterSpacing' in ctx) {
             (ctx as any).letterSpacing = `${(layer.letterSpacing || 0) * baseScale * layer.scale}px`;
           }
           const m = ctx.measureText(layer.text);
           contentW = m.width;
           contentH = layer.fontSize * baseScale * layer.scale;
           ctx.restore();
        } else if (layer.imageElement) {
           contentW = layer.imageElement.naturalWidth * layer.scale * baseScale;
           contentH = layer.imageElement.naturalHeight * layer.scale * baseScale;
        }

        const stepX = contentW + (layer.tileGapX * baseScale);
        const stepY = contentH + (layer.tileGapY * baseScale);
        
        const safeStepX = Math.max(stepX, 10); 
        const safeStepY = Math.max(stepY, 10);

        const diag = Math.sqrt(width*width + height*height);
        const cols = Math.ceil(diag / safeStepX);
        const rows = Math.ceil(diag / safeStepY);

        for (let i = -cols; i <= cols; i++) {
          for (let j = -rows; j <= rows; j++) {
             drawSingle(xPos + (i * safeStepX), yPos + (j * safeStepY));
          }
        }
      } else {
        drawSingle(xPos, yPos);
      }
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeImage || previewSize.w === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (canvas.width !== previewSize.w || canvas.height !== previewSize.h) {
      canvas.width = previewSize.w;
      canvas.height = previewSize.h;
    }

    const bg = bgCacheRef.current || activeImage.imgElement;
    renderCanvas(ctx, previewSize.w, previewSize.h, bg, layers);

  }, [activeImage, layers, previewSize, renderCanvas]);

  // --- Precise Hit Detection ---
  const getHitLayer = (clientX: number, clientY: number): string | null => {
      const canvasEl = canvasRef.current;
      if (!canvasEl) return null;

      const rect = canvasEl.getBoundingClientRect();
      const mouseX = clientX - rect.left;
      const mouseY = clientY - rect.top;

      const scaleX = canvasEl.width / rect.width;
      const scaleY = canvasEl.height / rect.height;
      
      const canvasMouseX = mouseX * scaleX;
      const canvasMouseY = mouseY * scaleY;
      const baseScale = canvasEl.width / 1000;

      for (let i = layers.length - 1; i >= 0; i--) {
          const layer = layers[i];
          if (!layer.visible) continue; 

          const lx = (layer.x / 100) * canvasEl.width;
          const ly = (layer.y / 100) * canvasEl.height;

          const lw = layer.width || 100; 
          const lh = layer.height || 50;

          const checkHit = (cx: number, cy: number) => {
              const rad = -(layer.rotation * Math.PI) / 180;
              const dx = canvasMouseX - cx;
              const dy = canvasMouseY - cy;
              const rotatedX = dx * Math.cos(rad) - dy * Math.sin(rad);
              const rotatedY = dx * Math.sin(rad) + dy * Math.cos(rad);
              return (
                  rotatedX >= -lw / 2 && 
                  rotatedX <= lw / 2 &&
                  rotatedY >= -lh / 2 && 
                  rotatedY <= lh / 2
              );
          };

          if (layer.isTiled) {
              const stepX = lw + (layer.tileGapX * baseScale);
              const stepY = lh + (layer.tileGapY * baseScale);
              const safeStepX = Math.max(stepX, 10);
              const safeStepY = Math.max(stepY, 10);

              const diag = Math.sqrt(canvasEl.width**2 + canvasEl.height**2);
              const cols = Math.ceil(diag / safeStepX);
              const rows = Math.ceil(diag / safeStepY);

              let hit = false;
              for (let c = -cols; c <= cols; c++) {
                  for (let r = -rows; r <= rows; r++) {
                      if (checkHit(lx + (c * safeStepX), ly + (r * safeStepY))) {
                          hit = true;
                          break;
                      }
                  }
                  if (hit) break;
              }
              if (hit) return layer.id;
          } else {
              if (checkHit(lx, ly)) return layer.id;
          }
      }
      return null;
  };

  // --- Interaction Handlers ---
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (!activeImage) return;
    e.stopPropagation();
    const delta = -e.deltaY * 0.001; 
    setZoom(z => Math.max(0.1, Math.min(5, z + delta)));
  }, [activeImage]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!activeImage) return;
    
    // Capture pointer
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch (Pinch)
    if (activePointers.current.size === 2) {
      setInteractionMode('pinch');
      const points = Array.from(activePointers.current.values()) as { x: number; y: number }[];
      if (points.length >= 2) {
        const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        initialPinchDistance.current = dist;
        initialZoom.current = zoom;
      }
      return;
    }

    // Single touch
    if (activePointers.current.size === 1) {
        const hitId = getHitLayer(e.clientX, e.clientY);
        if (hitId) {
            setActiveLayerId(hitId);
            setActiveTab('layers');
            setInteractionMode('dragLayer');
            const layer = layers.find(l => l.id === hitId);
            if (layer) {
                dragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    initialValX: layer.x,
                    initialValY: layer.y
                };
            }
        } else {
            setInteractionMode('panCanvas');
            dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                initialValX: pan.x,
                initialValY: pan.y
            };
        }
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activeImage) return;
    
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Handle Pinch
    if (interactionMode === 'pinch' && activePointers.current.size === 2) {
        e.preventDefault();
        const points = Array.from(activePointers.current.values()) as { x: number; y: number }[];
        if (points.length >= 2) {
            const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
            
            if (initialPinchDistance.current && initialPinchDistance.current > 0) {
                const scaleFactor = dist / initialPinchDistance.current;
                setZoom(Math.max(0.1, Math.min(5, initialZoom.current * scaleFactor)));
            }
        }
        return;
    }

    // Handle Drag/Pan (Single Pointer)
    if (activePointers.current.size === 1 && dragRef.current) {
        e.preventDefault();
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;

        if (interactionMode === 'dragLayer' && activeLayerId) {
            const canvasEl = canvasRef.current;
            if (!canvasEl) return;
            const rect = canvasEl.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return;

            const percentDeltaX = (dx / rect.width) * 100;
            const percentDeltaY = (dy / rect.height) * 100;

            // Only update local layers state, NOT global image state, to avoid lag
            updateLayer(activeLayerId, {
                x: dragRef.current.initialValX + percentDeltaX,
                y: dragRef.current.initialValY + percentDeltaY
            });
        } else if (interactionMode === 'panCanvas') {
            setPan({
                x: dragRef.current.initialValX + dx,
                y: dragRef.current.initialValY + dy
            });
        }
    } else if (interactionMode === 'none') {
        const hit = getHitLayer(e.clientX, e.clientY);
        if (containerRef.current) {
            containerRef.current.style.cursor = hit ? 'move' : (activePointers.current.size > 0 ? 'grabbing' : 'grab');
        }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    activePointers.current.delete(e.pointerId);
    e.currentTarget.releasePointerCapture(e.pointerId);

    // Commit changes if we were dragging a layer
    if (interactionMode === 'dragLayer') {
       saveLayersToImage();
    }

    if (activePointers.current.size < 2 && interactionMode === 'pinch') {
       setInteractionMode('none');
       initialPinchDistance.current = null;
    } else if (activePointers.current.size === 0) {
       setInteractionMode('none');
       dragRef.current = null;
    }
    
    if (containerRef.current && activePointers.current.size === 0) {
        containerRef.current.style.cursor = 'default';
    }
  };

  // --- Auto Fit ---
  useEffect(() => {
    if (activeImage && containerRef.current && previewSize.w > 0) {
        const { width: cw, height: ch } = containerRef.current.getBoundingClientRect();
        const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
        const satPx = typeof window !== 'undefined'
          ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0
          : 0;
        const topReserved = isMobile ? satPx + 50 : 52;
        const availH = Math.max(80, ch - topReserved);
        const scale = Math.min(cw / previewSize.w, availH / previewSize.h);
        setZoom(scale * 0.9);
        setPan({ x: 0, y: topReserved / 2 });
    }
  }, [activeImage, previewSize]);

  // --- Preview Generation ---
  const handleOpenPreview = async () => {
      if (!activeImage) return;
      setIsPreviewLoading(true);
      setTimeout(() => {
          const cvs = document.createElement('canvas');
          cvs.width = activeImage.width;
          cvs.height = activeImage.height;
          const ctx = cvs.getContext('2d');
          if (ctx) {
              // Use current local layers for preview
              renderCanvas(ctx, activeImage.width, activeImage.height, activeImage.imgElement, layers);
              cvs.toBlob((blob) => {
                  if (blob) {
                      const url = URL.createObjectURL(blob);
                      setPreviewUrl(url);
                      setTimeout(() => setIsPreviewVisible(true), 50);
                  }
                  setIsPreviewLoading(false);
              }, activeImage.file.type, 0.9);
          } else {
              setIsPreviewLoading(false);
          }
      }, 50);
  };

  const handleClosePreview = () => {
      setIsPreviewVisible(false);
      setTimeout(() => {
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          setPreviewUrl(null);
      }, 300);
  };

  // --- Export Logic ---
  const handleDownloadSingle = async () => {
    if (!activeImage) return;
    const cvs = document.createElement('canvas');
    cvs.width = activeImage.width;
    cvs.height = activeImage.height;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      // Use local layers state
      renderCanvas(ctx, activeImage.width, activeImage.height, activeImage.imgElement, layers);
      cvs.toBlob(blob => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `watermarked_${activeImage.file.name}`;
          a.click();
          URL.revokeObjectURL(url);
        }
      }, activeImage.file.type, 0.9);
    }
  };

  const handleBatchDownload = async () => {
    if (images.length === 0) return;
    setIsProcessing(true);
    // Before batch download, ensure current image is saved if it's dirty? 
    // Actually setImages logic for switching images handles it if we edit activeImage.
    // But since we decoupled, we might need to sync first if we edited but didn't trigger save.
    // However, handlePointerUp saves on drag, and sliders save on release.
    // So 'images' state should be mostly up to date.
    
    // We explicitly save current layers to active image in 'images' just in case
    const updatedImages = images.map(img => 
        img.id === activeImgId ? { ...img, layers: layers } : img
    );

    try {
      if (!window.JSZip) throw new Error("JSZip not loaded");
      const zip = new window.JSZip();
      const folder = zip.folder("watermarked");
      for (const img of updatedImages) {
        const cvs = document.createElement('canvas');
        cvs.width = img.width;
        cvs.height = img.height;
        const ctx = cvs.getContext('2d');
        if (ctx) {
          renderCanvas(ctx, img.width, img.height, img.imgElement, img.layers);
          const blob = await new Promise<Blob | null>(resolve => cvs.toBlob(resolve, img.file.type, 0.9));
          if (blob) folder.file(img.file.name, blob);
        }
      }
      const content = await zip.generateAsync({ type: 'blob' }) as Blob;
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'batch_watermarked.zip';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert("Batch export failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const resetView = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (activeImage && containerRef.current && previewSize.w > 0) {
        const { width: cw, height: ch } = containerRef.current.getBoundingClientRect();
        const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
        const satPx = typeof window !== 'undefined'
          ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0
          : 0;
        const topReserved = isMobile ? satPx + 50 : 52;
        const availH = Math.max(80, ch - topReserved);
        const scale = Math.min(cw / previewSize.w, availH / previewSize.h);
        setZoom(scale * 0.9);
        setPan({ x: 0, y: topReserved / 2 });
      }
  };

  return (
    <div className={`${embedded ? 'relative w-full h-full' : 'fixed inset-0 z-50'} ${theme.textMain} font-sans flex flex-col overflow-hidden bg-transparent`}>
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: ${isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)'};
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: ${isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)'};
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: ${isDark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.3)'};
        }
        
        /* Image Switch Transition */
        @keyframes img-switch-pop {
          0% { opacity: 0; transform: scale(0.96) translateY(10px); filter: blur(4px); }
          100% { opacity: 1; transform: none; filter: none; }
        }
        .img-anim-enter {
          animation: img-switch-pop 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
        }
      `}</style>
      {!embedded && (
      <header className="relative z-20 h-16 flex items-center justify-between px-4 md:px-6 shrink-0" 
        style={glassHeaderStyle(isDark)}>
            <div className="flex items-center gap-3">
                <button 
                  onClick={onBack} 
                  className={`w-9 h-9 rounded-[10px] ${theme.btnBg} flex items-center justify-center`}
                >
                    <ArrowLeft className={`w-4 h-4 ${theme.textMain}`} />
                </button>
                <h1 className={`text-sm md:text-lg font-semibold tracking-tight ${theme.textHighlight} flex items-center gap-2.5`}>
                   <Stamp className="w-4 h-4 opacity-80" />
                   <span className="whitespace-nowrap">图片水印工具</span>
                </h1>
            </div>
            
            <div className="flex gap-2">
                <button 
                  onClick={handleDownloadSingle}
                  disabled={!activeImage}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[8px] ${theme.btnBg} flex items-center gap-1.5 disabled:opacity-45`}
                >
                   <Download size={13} /> <span className="hidden sm:inline">保存当前</span>
                </button>
                <button 
                  onClick={handleBatchDownload}
                  disabled={images.length === 0 || isProcessing}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[8px] ${theme.primaryBtn} flex items-center gap-1.5 disabled:opacity-45`}
                >
                   {isProcessing ? <Loader2 size={13} className="animate-spin" /> : <Layers size={13} />} 
                   <span>批量导出 ({images.length})</span>
                </button>
            </div>
      </header>
      )}

      <div className="relative z-10 flex flex-1 flex-col lg:flex-row min-h-0 w-full">
        
        <aside 
          className={`w-full ${UNIFIED_SETTINGS_WIDTH} box-border flex flex-col order-2 lg:order-1 h-[45%] lg:h-full relative overflow-hidden lg:border-r border-t lg:border-t-0 ${flatDividerClass(isDark)}`}
          style={uiPanelStyle}
        >
           <div className={`p-3 border-b ${theme.border} shrink-0`}>
             <LiquidSegmented
               value={activeTab}
               onChange={setActiveTab}
               isDark={isDark}
               options={[
                 { value: 'images', label: `图片 (${images.length})`, icon: <ImageIcon size={13} /> },
                 { value: 'layers', label: '图层与设置', icon: <Layers size={13} /> },
               ]}
             />
           </div>

           <div className="flex-1 relative overflow-hidden">
               
               <div className={`absolute inset-0 flex flex-col transition-all duration-300 ${activeTab === 'images' ? 'opacity-100 z-10 translate-x-0' : 'opacity-0 z-0 -translate-x-4 pointer-events-none'}`}>
                   <div className={`px-5 py-4 border-b ${theme.border} flex justify-between items-center`}>
                      <span className={`text-xs font-bold ${theme.textHighlight}`}>文件列表</span>
                      <button onClick={() => fileInputRef.current?.click()} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] ${theme.btnBg} text-xs font-medium`}>
                         <Plus size={12} /> 添加图片
                      </button>
                      <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleImageUpload} accept="image/*" />
                   </div>
                   
                   <div className="flex-1 overflow-y-auto p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-3 space-y-1.5 custom-scrollbar">
                      {images.length === 0 ? (
                         <div className="h-full flex flex-col items-center justify-center opacity-40 p-4 text-center">
                            <ImageIcon size={28} className="mb-2" />
                            <p className="text-xs">请上传图片开始</p>
                         </div>
                      ) : (
                         images.map(img => (
                            <div 
                              key={img.id}
                              onClick={() => {
                                  setActiveImgId(img.id);
                                  setZoom(1);
                                  setPan({x:0, y:0});
                              }}
                              className={`flex items-center gap-3 p-2 rounded-[9px] cursor-pointer transition-colors group ${activeImgId === img.id ? theme.activeItem : `${theme.bgItem} ${theme.bgItemHover}`}`}
                            >
                               <img src={img.previewUrl} className="w-10 h-10 rounded-[6px] object-cover bg-black/20" alt="thumb" />
                               <div className="flex-1 min-w-0">
                                  <p className={`text-xs font-medium truncate ${theme.textMain}`}>{img.file.name}</p>
                                  <p className={`text-[10px] ${theme.textMuted} tabular-nums`}>{img.width} × {img.height}</p>
                                </div>
                                <button 
                                  onClick={(e) => handleDeleteImage(e, img.id)}
                                  className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-red-500/15 hover:text-red-500 rounded-[6px] transition-all"
                                >
                                   <Trash2 size={12} />
                                </button>
                             </div>
                          ))
                       )}
                    </div>
                </div>
 
                <div className={`absolute inset-0 flex flex-col transition-all duration-300 overflow-y-auto custom-scrollbar ${activeTab === 'layers' ? 'opacity-100 z-10 translate-x-0' : 'opacity-0 z-0 translate-x-4 pointer-events-none'}`}>
                    <div className="p-4 md:px-5 md:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-5 space-y-4">
                    <CollapsibleSection
                      title="图层"
                      isDark={isDark}
                      noDivider
                      rightExtra={
                        <div className="flex gap-1.5">
                          <button type="button" onClick={addTextLayer} className={`p-1.5 rounded-[7px] ${theme.btnBg}`} title="添加文字"><Type size={13} /></button>
                          <button type="button" onClick={() => layerImgInputRef.current?.click()} className={`p-1.5 rounded-[7px] ${theme.btnBg}`} title="添加图片"><ImageIcon size={13} /></button>
                          <input type="file" ref={layerImgInputRef} className="hidden" onChange={addImageLayer} accept="image/*" />
                        </div>
                      }
                      contentClassName="pt-3 space-y-2"
                    >
                        {activeImage && images.length > 1 && (
                            <button 
                                onClick={handleSyncToAll}
                                className={`w-full py-1.5 px-2.5 rounded-[8px] text-[11px] flex items-center justify-center gap-1.5 font-medium transition-colors
                                ${syncSnapshot 
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25' 
                                    : theme.btnBg}`}
                            >
                                {syncSnapshot ? <Undo size={12} /> : <ArrowRightLeft size={12} />}
                                {syncSnapshot ? '撤销应用' : '应用到所有图片'}
                            </button>
                        )}
                        <div className="space-y-1.5 max-h-[200px] overflow-y-auto custom-scrollbar">
                          {layers.map((layer) => (
                            <div 
                              key={layer.id}
                              onClick={() => setActiveLayerId(layer.id)}
                              className={`p-2.5 rounded-[9px] cursor-pointer transition-colors ${activeLayerId === layer.id ? theme.activeItem : `${theme.bgItem} ${theme.bgItemHover}`}`}
                            >
                              <div className="flex items-center justify-between mb-0.5">
                                <div className="flex items-center gap-2">
                                  {layer.type === 'text' ? <Type size={12} className="opacity-70"/> : <ImageIcon size={12} className="opacity-70"/>}
                                  <span className={`text-xs font-medium ${theme.textMain}`}>{layer.name}</span>
                                </div>
                                <div className="flex gap-1">
                                  <button onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { visible: !layer.visible }); }} className={`p-1 rounded-[5px] ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/10'} ${layer.visible ? 'text-emerald-500' : theme.textMuted}`}>
                                    <Check size={12} />
                                  </button>
                                  <button onClick={(e) => deleteLayer(e, layer.id)} className={`p-1 rounded-[5px] hover:bg-red-500/15 ${theme.textMuted} hover:text-red-500`}>
                                    <X size={12} />
                                  </button>
                                </div>
                              </div>
                              {layer.type === 'text' && (
                                <p className={`text-[10px] ${theme.textMuted} truncate pl-5`}>{layer.text}</p>
                              )}
                            </div>
                          ))}
                          {layers.length === 0 && (
                            <div className="text-center opacity-40 p-4">
                              <p className="text-[11px]">暂无图层</p>
                            </div>
                          )}
                        </div>
                    </CollapsibleSection>

                    <CollapsibleSection
                      title="属性设置"
                      isDark={isDark}
                      contentClassName={`pt-3 space-y-4 relative z-10 ${!activeLayer ? 'opacity-35 pointer-events-none' : 'opacity-100'}`}
                    >
                           {activeLayer && (
                              <>
                                 {activeLayer.type === 'text' && (
                                    <div className="space-y-1.5">
                                       <label className={`text-[11px] font-medium ${theme.textMuted}`}>内容</label>
                                       <input 
                                          type="text" 
                                          value={activeLayer.text}
                                          onChange={(e) => updateLayer(activeLayer.id, { text: e.target.value })}
                                          onBlur={saveLayersToImage}
                                          className={`w-full ${theme.bgInput} rounded-[8px] px-3 py-2 text-xs relative z-20`}
                                       />
                                    </div>
                                 )}
 
                                 <div className="space-y-1">
                                     <Slider label="水平坐标" value={activeLayer.x} min={0} max={100} onChange={(v: number) => updateLayer(activeLayer.id, { x: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                     <Slider label="垂直坐标" value={activeLayer.y} min={0} max={100} onChange={(v: number) => updateLayer(activeLayer.id, { y: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                 </div>
 
                                 <Slider label="缩放比例" value={activeLayer.scale} min={0.1} max={5} step={0.1} onChange={(v: number) => updateLayer(activeLayer.id, { scale: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                 <Slider label="旋转角度" value={activeLayer.rotation} min={-180} max={180} unit="°" onChange={(v: number) => updateLayer(activeLayer.id, { rotation: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                 
                                 <Slider 
                                    label="不透明度" 
                                    value={Math.round(activeLayer.opacity * 100)} 
                                    min={0} max={100} step={1} 
                                    unit="%" 
                                    onChange={(v: number) => updateLayer(activeLayer.id, { opacity: v / 100 })} 
                                    onAfterChange={saveLayersToImage}
                                    theme={theme} 
                                 />
 
                                 {activeLayer.type === 'text' && (
                                    <>
                                        <Slider 
                                            label="字体大小" 
                                            value={activeLayer.fontSize} 
                                            min={10} max={400} step={1} 
                                            onChange={(v: number) => updateLayer(activeLayer.id, { fontSize: v })} 
                                            onAfterChange={saveLayersToImage}
                                            theme={theme} 
                                        />
                                        
                                        <Slider 
                                            label="字间距" 
                                            value={activeLayer.letterSpacing || 0} 
                                            min={-10} max={100} step={1} 
                                            onChange={(v: number) => updateLayer(activeLayer.id, { letterSpacing: v })} 
                                            onAfterChange={saveLayersToImage}
                                            theme={theme} 
                                        />

                                        <div className={`flex items-end gap-3 pt-3 border-t ${theme.border}`}>
                                            <div className="shrink-0">
                                                <label className={`block text-[11px] font-medium ${theme.textMuted} mb-1.5`}>颜色</label>
                                                <div className="flex items-center gap-2 h-9">
                                                    <GlassColorPicker
                                                      value={activeLayer.color}
                                                      onChange={(color) => {
                                                        const nextLayers = layers.map(l => l.id === activeLayer.id ? { ...l, color } : l);
                                                        setLayers(nextLayers);
                                                        if (activeImgId) {
                                                          setImages(prev => prev.map(img => img.id === activeImgId ? { ...img, layers: nextLayers } : img));
                                                        }
                                                      }}
                                                      isDark={isDark}
                                                    />
                                                    <span className="text-[11px] font-mono opacity-75 uppercase">{activeLayer.color}</span>
                                                </div>
                                            </div>
                                            
                                            <div className="flex-1 min-w-0">
                                                <label className={`block text-[11px] font-medium ${theme.textMuted} mb-1.5`}>字体</label>
                                                <GlassSelect
                                                    value={activeLayer.fontFamily}
                                                    options={FONTS.map(f => ({ value: f.value, label: f.name, fontFamily: f.value }))}
                                                    onChange={(val) => {
                                                        updateLayer(activeLayer.id, { fontFamily: val });
                                                        saveLayersToImage();
                                                    }}
                                                    isDark={isDark}
                                                    direction="up"
                                                />
                                            </div>
                                        </div>
                                    </>
                                 )}
 
                                 <div className={`pt-3 border-t ${theme.border}`}>
                                    <div className="flex items-center justify-between mb-3">
                                       <label className={`text-xs font-bold ${theme.textHighlight}`}>
                                          平铺模式
                                       </label>
                                       <GlassSwitch
                                         checked={activeLayer.isTiled}
                                         onChange={(checked) => {
                                           updateLayer(activeLayer.id, { isTiled: checked });
                                           saveLayersToImage();
                                         }}
                                         isDark={isDark}
                                         ariaLabel="平铺模式"
                                       />
                                    </div>
                                    
                                    {activeLayer.isTiled && (
                                       <div className={`space-y-3 pl-3 border-l ${theme.border}`}>
                                          <Slider label="水平间距" value={activeLayer.tileGapX} min={0} max={500} onChange={(v: number) => updateLayer(activeLayer.id, { tileGapX: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                          <Slider label="垂直间距" value={activeLayer.tileGapY} min={0} max={500} onChange={(v: number) => updateLayer(activeLayer.id, { tileGapY: v })} onAfterChange={saveLayersToImage} theme={theme} />
                                       </div>
                                    )}
                                 </div>
                              </>
                           )}
                           {!activeLayer && <div className="text-center opacity-40 text-xs py-10">请选择图层进行编辑</div>}
                    </CollapsibleSection>
                    </div>
                </div>
            </div>
         </aside>
 
         <main 
            className="flex-1 flex flex-col order-1 lg:order-2 min-h-0 min-w-0 relative isolate overflow-hidden"
         >
            {/* Separate backdrop layer extending past top edge so blur never darkens at y=0 */}
            <div
              aria-hidden="true"
              className="absolute -top-14 bottom-0 inset-x-0 pointer-events-none z-0 overflow-hidden"
              style={glassPreviewStyle(isDark)}
            />
            <div className="pointer-events-none absolute top-0 inset-x-0 flex items-center justify-between px-2 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] pb-2.5 sm:px-3 lg:px-5 lg:py-3.5 gap-1.5 z-30 bg-transparent border-0">
              <div
                className={`pointer-events-auto h-8 inline-flex items-center gap-0 sm:gap-0.5 rounded-[8px] px-1 shrink-0 ${isDark ? 'bg-white/[0.08] text-white/90' : 'bg-black/[0.055] text-[#141416]'}`}
              >
                 <button onClick={() => setZoom(z => Math.max(0.1, z - 0.1))} className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'} transition-colors`} title="缩小"><ZoomOut size={13} /></button>
                 <span className="text-[11px] sm:text-xs font-mono w-8 sm:w-10 text-center tabular-nums select-none">{Math.round(zoom * 100)}%</span>
                 <button onClick={() => setZoom(z => Math.min(5, z + 0.1))} className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'} transition-colors`} title="放大"><ZoomIn size={13} /></button>
                 <div className={`w-px h-3.5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/15'}`}></div>
                 <button onClick={resetView} className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'} transition-colors`} title="重置视图"><Maximize size={13} /></button>
                 <div className={`w-px h-3.5 mx-0.5 ${isDark ? 'bg-white/15' : 'bg-black/15'}`}></div>
                 <button 
                    onClick={handleOpenPreview} 
                    disabled={!activeImage || isPreviewLoading} 
                    className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center ${isDark ? 'hover:bg-white/12' : 'hover:bg-black/[0.08]'} transition-colors disabled:opacity-40`} 
                    title="全屏预览"
                 >
                    {isPreviewLoading ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
                 </button>
              </div>

              {embedded && (
                <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadSingle}
                    disabled={!activeImage}
                    className={`h-8 px-2 sm:px-3 text-[11px] sm:text-xs font-medium rounded-[8px] whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed ${flatSecondaryBtnClass(isDark)}`}
                  >
                    <Download size={12} className="shrink-0" /> <span>保存当前</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchDownload}
                    disabled={images.length === 0 || isProcessing}
                    className={`h-8 px-2 sm:px-3 text-[11px] sm:text-xs font-medium rounded-[8px] whitespace-nowrap ${theme.primaryBtn} inline-flex items-center gap-1 disabled:opacity-45`}
                  >
                    {isProcessing ? <Loader2 size={12} className="animate-spin shrink-0" /> : <Layers size={12} className="shrink-0" />}
                    <span>批量导出 ({images.length})</span>
                  </button>
                </div>
              )}
            </div>
 
            <div 
              ref={containerRef}
              className="flex-1 overflow-hidden relative z-10 flex items-center justify-center bg-transparent"
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ touchAction: 'none' }}
            >
               {!activeImage ? (
                  <div className="text-center opacity-30 select-none pointer-events-none">
                     <ImageIcon size={48} className="mx-auto mb-4" />
                     <p className="text-sm">请选择或上传图片开始</p>
                  </div>
               ) : (
                  <div 
                     key={activeImgId}
                     className="w-full h-full flex items-center justify-center img-anim-enter"
                  >
                      <div 
                         style={{ 
                             transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, 
                             transformOrigin: 'center',
                             boxShadow: '0 0 50px rgba(0,0,0,0.5)',
                             willChange: 'transform',
                         }}
                      >
                         <canvas 
                             ref={canvasRef} 
                             className="block" 
                             style={{ pointerEvents: 'none' }}
                         />
                      </div>
                  </div>
               )}
            </div>
         </main>
 
       </div>

       {previewUrl && (
            <div 
                data-mobile-ignore-scroll="true"
                className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ease-out ${isPreviewVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                style={glassFullscreenBackdropStyle(isDark)}
                onClick={handleClosePreview}
            >
                <button 
                    onClick={(e) => { 
                        e.stopPropagation(); 
                        handleClosePreview();
                    }}
                    className={FULLSCREEN_CLOSE_BTN_CLASS(isDark)}
                    aria-label="关闭全屏预览"
                >
                    <X size={24} />
                </button>

                <img 
                    src={previewUrl} 
                    alt="Final Preview" 
                    draggable={false}
                    onDragStart={(e) => e.preventDefault()}
                    className={`max-w-full max-h-full object-contain shadow-2xl rounded-sm select-none [-webkit-user-drag:none] ${fullscreenContentAnimClass(isPreviewVisible)}`} 
                    onClick={(e) => e.stopPropagation()} 
                />
            </div>
        )}
     </div>
   );
 };
 
 export default ImageWatermark;
