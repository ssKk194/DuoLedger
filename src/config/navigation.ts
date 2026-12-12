import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  Landmark,
  HandCoins,
  PieChart,
  Repeat,
  ShoppingBag,
  TrainFront,
  FileSpreadsheet,
  BarChart3,
  Shield,
  Layers,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  subtitle: string;
  href: string;
  icon: LucideIcon;
  group: "core" | "modules" | "tools";
  phase: 1 | 2 | 3 | 4 | 5;
}

export const NAV_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    subtitle: "Overview & due alerts",
    href: "/dashboard",
    icon: LayoutDashboard,
    group: "core",
    phase: 1,
  },
  {
    title: "Transactions",
    subtitle: "All personal & synced entries",
    href: "/transactions",
    icon: ArrowLeftRight,
    group: "core",
    phase: 2,
  },
  {
    title: "Shared Ledger",
    subtitle: "2-person splits & settlements",
    href: "/shared-ledger",
    icon: Users,
    group: "core",
    phase: 2,
  },
  {
    title: "Accounts",
    subtitle: "Banks, cash & debit cards",
    href: "/accounts",
    icon: Landmark,
    group: "core",
    phase: 2,
  },
  {
    title: "Long-Term Payments",
    subtitle: "Instalments, interest & due dates",
    href: "/loans",
    icon: HandCoins,
    group: "core",
    phase: 2,
  },
  {
    title: "Budgets",
    subtitle: "Limits & parental funding",
    href: "/budgets",
    icon: PieChart,
    group: "modules",
    phase: 3,
  },
  {
    title: "Recurring Payments",
    subtitle: "Subscriptions & renewals",
    href: "/recurring",
    icon: Repeat,
    group: "modules",
    phase: 3,
  },
  {
    title: "Orders & Purchases",
    subtitle: "Food & shopping items",
    href: "/orders",
    icon: ShoppingBag,
    group: "modules",
    phase: 3,
  },
  {
    title: "Train Tickets",
    subtitle: "PNR, coach & travel log",
    href: "/train-tickets",
    icon: TrainFront,
    group: "modules",
    phase: 3,
  },
  {
    title: "Others",
    subtitle: "External people & flexible entry",
    href: "/others",
    icon: Layers,
    group: "modules",
    phase: 3,
  },
  {
    title: "Imports & Reconciliation",
    subtitle: "PDF, CSV & duplicate checks",
    href: "/imports",
    icon: FileSpreadsheet,
    group: "tools",
    phase: 4,
  },
  {
    title: "Reports & Exports",
    subtitle: "CSV, PDF & full backups",
    href: "/reports",
    icon: BarChart3,
    group: "tools",
    phase: 5,
  },
  {
    title: "Settings & Security",
    subtitle: "Privacy, partner invite & reset",
    href: "/settings",
    icon: Shield,
    group: "tools",
    phase: 1,
  },
];

export const NAV_GROUPS: Array<{
  key: NavItem["group"];
  label: string;
}> = [
  { key: "core", label: "Ledger" },
  { key: "modules", label: "Planning & Tracking" },
  { key: "tools", label: "Reconciliation & Security" },
];
