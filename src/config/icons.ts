import {
  Building2,
  FileCheck2,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  QrCode,
  Settings,
  Wallet,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Navigation config is consumed by Client Components, and React cannot
 * serialise a component function across the server/client boundary. So the
 * config stores a string key and the mapping to the actual icon lives here,
 * imported directly by the client component that renders it.
 */
export const navIcons = {
  dashboard: LayoutDashboard,
  students: Users,
  applications: FileText,
  documents: FolderOpen,
  letters: FileCheck2,
  agencies: Building2,
  programs: GraduationCap,
  contracts: FileCheck2,
  payments: Wallet,
  verify: QrCode,
  settings: Settings,
} satisfies Record<string, LucideIcon>;

export type NavIconName = keyof typeof navIcons;
