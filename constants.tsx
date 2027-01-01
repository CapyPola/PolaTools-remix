
import React from 'react';
import { 
  Wrench, 
  Image, 
  Code2, 
  Cpu, 
  Camera, 
  Palette, 
  Type, 
  Globe, 
  Sparkles,
  Stamp,
  Timer,
  Aperture,
  Calendar,
  CalendarDays,
  Layout,
  Disc3,
  LayoutGrid,
  Snowflake,
  Terminal,
  Grip,
  ArrowLeftRight,
  Film,
  SunMedium,
  LucideProps
} from 'lucide-react';
import { ToolItem, ProfileConfig } from './types';

// Custom Polaroid Icon Component matching LucideIcon signature
export const PolaroidIcon = React.forwardRef<SVGSVGElement, LucideProps>(
  ({ size = 24, strokeWidth = 1.75, ...props }, ref) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      ref={ref}
      {...props}
    >
      <rect width="18" height="20" x="3" y="2" rx="2" />
      <rect width="12" height="11" x="6" y="5" rx="0.5" />
    </svg>
  )
);
PolaroidIcon.displayName = 'PolaroidIcon';

export const PROFILE_CONFIG: ProfileConfig = {
  name: "PolaTools",
  title: "小工具集合 & 导航",
  avatarUrl: "/pwa-192x192.png",
  mainBlogUrl: "https://capypola.cn/"
};

export const BACKGROUND_IMAGES = [
  "https://bu.dusays.com/2026/01/06/695d231e41b30.jpg",
  "https://bu.dusays.com/2026/01/06/695d231e40d8d.jpg",
  "https://bu.dusays.com/2026/01/06/695d231e4a358.jpg",
  "https://bu.dusays.com/2026/01/06/695d231e50419.jpg",
  "https://bu.dusays.com/2026/01/11/6962a59f684a6.jpg",
  "https://bu.dusays.com/2025/12/30/6952bd23aa815.jpg"
];

export const TOOLS_LIST: ToolItem[] = [
  {
    id: '5',
    title: '宝丽来生日计算器',
    description: '通过序列号查询 SX-70、SX-70 Sonor、SLR680 相机的生产日期。',
    url: '#',
    icon: Calendar,
    tags: ['Polaroid', 'Tool']
  },
  {
    id: '6',
    title: '宝丽来边框生成器',
    description: '上传照片自动合成精美宝丽来相框，支持滤镜与裁切。',
    url: '#',
    icon: PolaroidIcon,
    tags: ['Photo', 'Editor']
  },
  {
    id: '11',
    title: '宝丽来背景生成器',
    description: '将多张照片随机散布，一键生成精美的宝丽来风格壁纸。',
    url: '#',
    icon: Layout,
    tags: ['Photo', 'Wallpaper']
  },
  {
    id: '18',
    title: '年度拼图编辑器',
    description: '批量上传照片并基于 CIELAB 色彩空间二维全局优化排布为 20×20 渐变照片墙，自动排除白框干扰、仅调整位置不调色不裁切。',
    url: '#',
    icon: LayoutGrid,
    tags: ['Photo', 'Collage', 'CIELAB']
  },
  {
    id: '8',
    title: '胶片倒易率计算器',
    description: '计算长曝光下胶片的倒易律失效补偿时间，内置计时器。',
    url: '#',
    icon: Timer,
    tags: ['Film', 'Photo']
  },
  {
    id: '10',
    title: '曝光参数换算工具',
    description: '曝光参数换算，支持常用滤镜及曝光补偿计算',
    url: '#',
    icon: Aperture,
    tags: ['Photo', 'Tool']
  },
  {
    id: '1',
    title: '图片压缩工具',
    description: '在线无损压缩 PNG/JPG 图片，提升加载速度。',
    url: '#',
    icon: Image,
    tags: ['Image', 'Utility']
  },
  {
    id: '15',
    title: '图片格式转换',
    description: '支持 PNG、JPG、WebP、ICO、BMP、AVIF、SVG 等格式互转与批量打包，内置多尺寸 ICO 生成。',
    url: '#',
    icon: ArrowLeftRight,
    tags: ['Image', 'Convert']
  },
  {
    id: '16',
    title: 'GIF 编辑工具',
    description: '支持 X/Twitter 帖子 GIF 解析导出、视频转 GIF、GIF 转视频、多图合成与 GIF 逐帧拆分。',
    url: '#',
    icon: Film,
    tags: ['GIF', 'Video']
  },
  {
    id: '7',
    title: '图片水印工具',
    description: '为图片添加文字或图片水印，支持全屏平铺与自定义样式。',
    url: '#',
    icon: Stamp,
    tags: ['Image', 'Privacy']
  },
  {
    id: '12',
    title: '日历编辑器',
    description: '自由定制月历比例、排版字体、图片位置与手账拼贴艺术效果，支持批量导出。',
    url: '#',
    icon: CalendarDays,
    tags: ['Photo', 'Calendar']
  },
  {
    id: '14',
    title: '网纹印刷效果器',
    description: 'WebGL 孔版印刷（Risograph）网点模拟，支持潘通专色、叠印套准偏移与纸张质感。',
    url: '#',
    icon: Grip,
    tags: ['Dots', 'Visual']
  },
  {
    id: '17',
    title: '蓝晒制版工具',
    description: '移植自 CyanotypeStudio 的数字化蓝晒负片校准与制版工作台，支持 101 档色靶采样、数据修点、晒相灯补正、四色增密试配、叠片套准与 CMYK PDF/TIFF 导出。',
    url: '#',
    icon: SunMedium,
    tags: ['Cyanotype', 'Negative', 'Print']
  },
  {
    id: '13',
    title: 'ASCII艺术家',
    description: '将图片转换为复古 ASCII 字符艺术作品，支持故障块、质感纹理与选区遮罩。',
    url: '#',
    icon: Terminal,
    tags: ['ASCII', 'Art']
  },
  {
    id: '9',
    title: '毛玻璃CSS生成器',
    description: '在线调试并生成玻璃拟态风格的 CSS 代码。',
    url: 'https://polatools.capypola.cn/glasscss.html',
    icon: Sparkles,
    tags: ['Design', 'CSS']
  },
  {
    id: '4',
    title: 'CSS 渐变生成器',
    description: '可视化的 CSS 背景渐变代码生成工具。',
    url: '#',
    icon: Palette,
    tags: ['Design', 'CSS']
  },
  {
    id: '2',
    title: 'JSON 格式化',
    description: '美化和验证 JSON 数据，支持折叠和高亮。',
    url: '#',
    icon: Code2,
    tags: ['Dev', 'Parser']
  },
  {
    id: '3',
    title: 'Base64 转换',
    description: '支持文本、文件、图片与 Base64 编码之间的互相转换。',
    url: '#',
    icon: Cpu,
    tags: ['Dev', 'Encoder']
  }
];

export const EXTERNAL_LINKS_LIST: ToolItem[] = [
  {
    id: 'ext-vinyl',
    title: 'VinylCard卡片社区',
    description: '黑胶唱片主题展示与播放页面，感受复古唱片质感。',
    url: 'https://vinyl.capypola.cn/',
    icon: Disc3,
    tags: ['Vinyl', 'Music'],
    isExternal: true
  },
  {
    id: 'ext-perlerbead',
    title: '拼豆图纸生成',
    description: '在线拼豆像素图纸工具，将图片转化为拼豆色卡方案。',
    url: 'https://perlerbead.capypola.cn/',
    icon: LayoutGrid,
    tags: ['Pixel', 'Craft'],
    isExternal: true
  },
  {
    id: 'ext-xmas',
    title: '圣诞特别企划',
    description: '圣诞主题互动小页面，沉浸式体验节日氛围。',
    url: 'https://xmas.capypola.cn/',
    icon: Snowflake,
    tags: ['Holiday', 'Fun'],
    isExternal: true
  },
  {
    id: 'ext-gallery',
    title: '摄影画廊',
    description: '精选摄影作品与相册展示空间，浏览影像记录。',
    url: 'https://gallery.capypola.cn/',
    icon: Image,
    tags: ['Photo', 'Gallery'],
    isExternal: true
  }
];
