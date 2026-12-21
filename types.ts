import { LucideIcon } from 'lucide-react';

export interface ToolItem {
  id: string;
  title: string;
  description: string;
  url: string;
  icon: LucideIcon;
  tags: string[];
  isExternal?: boolean;
}

export interface ProfileConfig {
  name: string;
  title: string;
  avatarUrl: string;
  mainBlogUrl: string;
}